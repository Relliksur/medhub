// "O que aconteceu?": a pessoa escreve ou dita, o sistema mostra o que entendeu e só grava quando ela confirma.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUp, Check, Loader2, Mic, Square, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { ToastAction } from '@/components/ui/toast';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/lib/AuthContext';
import { useFlow } from '@/lib/FlowContext';
import { placement } from '@/lib/flow';
import { PEDE_DIA, RESULTADOS, TIPOS, efeito, nomeDe } from '@/lib/acoes';
import { acaoPara, entender, indice, lerHora, norm } from '@/lib/assistente';
import { fmtPhone } from '@/lib/prospect';
import { aplicar, errMsg } from '@/lib/prospect-actions';
import { Notice } from '@/components/shell/Page';
import AchaPessoa from '@/components/work/AchaPessoa';
import { useListas } from '@/components/work/listas';
import { cn } from '@/lib/utils';

const EXEMPLOS = ['A Ana compareceu, vai pensar. Ligar na quinta.', 'Marquei reunião com o Bruno amanhã às 14h', 'Liguei para a Carla e não atendeu', 'O Paulo fechou a mentoria por 25 mil'];
const EXEMPLOS_DELA = ['Não atendeu, ligar amanhã', 'Respondeu no WhatsApp', 'Marquei reunião sexta às 10h', 'Anota que prefere ligação à tarde'];
const PRODUTOS = ['Mentoria', 'Imersão', 'Continuum'];
const Ouvinte = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
const RASCUNHO = 'rubro.contar';
const rascunho = { le: () => { try { return sessionStorage.getItem(RASCUNHO) || ''; } catch { return ''; } }, grava: (t) => { try { if (t) sessionStorage.setItem(RASCUNHO, t); else sessionStorage.removeItem(RASCUNHO); } catch { /* navegação privada */ } } };

/** No Android cada trecho pode vir repetindo o anterior inteiro: fica só o mais completo. */
function juntaFala(trechos) {
  const out = [];
  for (const t of trechos.map((x) => x.trim()).filter(Boolean)) {
    const u = out[out.length - 1];
    if (u && norm(t).startsWith(norm(u))) out[out.length - 1] = t; else if (!u || !norm(u).startsWith(norm(t))) out.push(t);
  }
  return out.join('. ');
}

/** Ditado do próprio navegador (sem custo). `null` quando o navegador não tem. */
function useDitado(onTexto) {
  const [ouvindo, setOuvindo] = useState(false);
  const [erro, setErro] = useState('');
  const ref = useRef(null);
  useEffect(() => () => ref.current?.abort(), []);
  if (!Ouvinte) return null;
  const parar = () => ref.current?.stop();
  const comecar = (base) => {
    const r = new Ouvinte(); r.lang = 'pt-BR'; r.continuous = true; r.interimResults = true; ref.current = r; setErro('');
    r.onresult = (e) => onTexto(`${base?.trim() ? `${base.trim()} ` : ''}${juntaFala([...e.results].map((x) => x[0].transcript))}`);
    r.onerror = (e) => { if (e.error !== 'aborted' && e.error !== 'no-speech') setErro(e.error === 'not-allowed' ? 'Libere o microfone no navegador para ditar.' : 'O ditado parou. Tente de novo ou escreva.'); };
    r.onend = () => setOuvindo(false);
    try { r.start(); setOuvindo(true); } catch { setErro('O ditado não começou. Tente de novo ou escreva.'); }
  };
  return { ouvindo, erro, comecar, parar };
}

const OPCOES = [...RESULTADOS.map((r) => [`compareceu:${r.id}`, `Veio à reunião: ${r.nome.toLowerCase()}`]), ...Object.entries(TIPOS).filter(([k]) => !['novo', 'compareceu'].includes(k))];
const Tipo = ({ value, onChange, className }) => <select className={cn('native-select', className)} aria-label="O que aconteceu" value={value} onChange={(e) => onChange(e.target.value)}>{!value && <option value="">Escolha o que aconteceu</option>}{OPCOES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>;
const valorTipo = (a) => (a.tipo === 'compareceu' ? `compareceu:${a.resultado}` : a.tipo);
const comTipo = (a, v) => { const [tipo, resultado] = v.split(':'); return { ...a, tipo, resultado, confere: undefined, ...(tipo === 'reuniao' && !a.hora ? { hora: lerHora(a.frase) } : {}) }; };
const fecha = (a) => a.tipo === 'compareceu' && ['fechou', 'nao-quis'].includes(a.resultado);
const semDia = (a) => a.tipo === 'nota' || a.tipo === 'perdeu' || a.tipo === 'follow' || fecha(a);

function Acao({ a, onChange, onRemove, onde }) {
  const [troca, setTroca] = useState(false);
  const novo = a.tipo === 'novo';
  const falta = PEDE_DIA.includes(a.tipo) && !a.data;
  const ef = novo || falta ? null : efeito(a);
  const dia = a.data || ef?.patch.sdr_extra?.adiado?.ate || ''; // o dia que vale se ninguém mexer
  const resumo = novo ? (a.dados.sdr_phone ? `Criar a ficha com o telefone ${fmtPhone(a.dados.sdr_phone)}` : 'Criar a ficha. Sem telefone por enquanto.') : falta ? 'Falta o dia' : ef.resumo;
  const homonimos = novo ? [] : a.outros || [];
  const pega = (l) => { onChange({ ...a, lead: l, outros: [], incerto: false }); setTroca(false); };
  return (
    <li className="rounded-xl border border-border p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          {novo ? <><p className="text-[13px] font-medium text-primary">Lead novo</p><Input className="mt-1 h-9" aria-label="Nome" value={a.dados.full_name} onChange={(e) => onChange({ ...a, dados: { ...a.dados, full_name: e.target.value } })} /></>
            : a.incerto ? (
              <div role="group" aria-label="Quem é?"><p className="text-sm font-medium text-warning">{homonimos.length ? 'Qual destas pessoas?' : 'É esta pessoa?'}</p>
                <div className="mt-2 flex flex-col items-stretch gap-1.5">{[a.lead, ...homonimos].slice(0, 6).map((x) => <Button key={x.id} type="button" variant="outline" className="h-auto justify-between gap-3 px-3 py-2 text-left" onClick={() => pega(x)}><span className="min-w-0 truncate">{nomeDe(x)}</span><span className="shrink-0 text-xs font-normal text-muted-foreground">{[onde(x), x.city].filter(Boolean).join(' · ')}</span></Button>)}</div>
                {troca ? <AchaPessoa onEscolhe={pega} onde={onde} /> : <button type="button" className="mt-2 text-[13px] text-muted-foreground underline underline-offset-4 hover:text-foreground" onClick={() => setTroca(true)}>É outra pessoa</button>}
              </div>
            ) : <p className="text-[15px] font-semibold">{nomeDe(a.lead)} <span className="font-normal text-muted-foreground">{onde(a.lead)}</span> <button type="button" className="ml-1 text-[13px] font-normal text-muted-foreground underline underline-offset-4 hover:text-foreground" onClick={() => setTroca(!troca)}>Trocar</button></p>}
          {!novo && !a.incerto && troca && <AchaPessoa onEscolhe={pega} onde={onde} />}
          {a.confere && <p className="mt-1.5 text-[13px] text-warning">{a.confere}</p>}
          {!novo && <Tipo className="mt-2 h-9 w-full" value={valorTipo(a)} onChange={(v) => onChange(comTipo(a, v))} />}
          {!novo && !semDia(a) && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Input type="date" aria-label="Dia" className={cn('h-9 w-[9.5rem]', falta && 'border-warning')} value={dia} onChange={(e) => onChange({ ...a, data: e.target.value || undefined })} />
              {a.tipo === 'reuniao' && <><Input type="time" aria-label="Horário" className="h-9 w-28" value={a.hora || ''} onChange={(e) => onChange({ ...a, hora: e.target.value })} /><Input aria-label="Com quem" list="closers-a" className="h-9 w-36" placeholder="Com quem" value={a.closer || ''} onChange={(e) => onChange({ ...a, closer: e.target.value })} /></>}
            </div>
          )}
          {a.tipo === 'compareceu' && a.resultado !== 'nao-quis' && <div className="mt-2 flex flex-wrap items-center gap-2"><Input aria-label="Produto" list="produtos-a" className="h-9 w-40" placeholder="Produto" value={a.produto || ''} onChange={(e) => onChange({ ...a, produto: e.target.value })} /><Input aria-label="Valor em reais" type="number" min="0" className="h-9 w-32" placeholder="Valor (R$)" value={a.valor ?? ''} onChange={(e) => onChange({ ...a, valor: e.target.value })} /></div>}
          <p className={cn('mt-2 text-sm', falta ? 'text-warning' : 'text-muted-foreground')}>{resumo}</p>
        </div>
        <button type="button" aria-label="Tirar esta ação" onClick={onRemove} className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"><X className="h-4 w-4" /></button>
      </div>
    </li>
  );
}

/** Frase que não deu para entender: a pessoa completa com o nome ou o que aconteceu, sem reescrever. */
function Duvida({ d, onde, onAcao, onLead, onRemove }) {
  const [procura, setProcura] = useState(false);
  const semPessoa = !d.lead && /pessoa/.test(d.motivo);
  return (
    <li className="rounded-xl border border-warning/40 p-4">
      <div className="flex items-start justify-between gap-3"><p className="text-sm"><b className="font-medium">“{d.frase}”</b><span className="mt-0.5 block text-muted-foreground">{d.motivo}</span></p><button type="button" aria-label="Deixar esta frase de lado" onClick={onRemove} className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"><X className="h-4 w-4" /></button></div>
      {semPessoa && (procura ? <AchaPessoa onEscolhe={onLead} onde={onde} /> : <Button type="button" size="sm" variant="outline" className="mt-2" onClick={() => setProcura(true)}>Procurar a pessoa</Button>)}
      {d.lead && <div className="mt-2"><p className="mb-1.5 text-sm font-medium">{nomeDe(d.lead)}</p><Tipo className="h-9 w-full" value="" onChange={onAcao} /></div>}
    </li>
  );
}

export default function Assistente({ inicial = '', ouvir = false, pessoa = null, onClose }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const { leads, lic, mods, reload, openLead, clinicId } = useFlow();
  const { produtos, closers } = useListas();
  const [texto, setTexto] = useState(() => inicial || (ouvir || pessoa ? '' : rascunho.le()));
  const [r, setR] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const idx = useMemo(() => (leads ? indice(leads) : null), [leads]);
  const escreve = (t) => { setTexto(t); setR(null); setErr(''); if (!pessoa) rascunho.grava(t); };
  const dit = useDitado(escreve);
  const todos = useMemo(() => [...new Set([...produtos, ...PRODUTOS])], [produtos]);
  const onde = (l) => { const at = placement(l, lic, undefined, mods); return at ? mods[at.module].byCol[at.col]?.nome || '' : ''; };
  const fim = () => { rascunho.grava(''); onClose(); };
  const ler = (t = texto) => {
    if (!idx || !t.trim()) return;
    dit?.parar();
    const x = entender(t, { idx, produtos: todos, closers, pessoa });
    if (x.ir && !x.acoes.length && !x.ir.outros) { fim(); if (x.ir.lead) openLead(x.ir.lead); else navigate(x.ir.path); return; }
    setErr(''); setR(x);
  };
  const auto = useRef(false);
  useEffect(() => { if (auto.current || !idx) return; auto.current = true; if (ouvir) dit?.comecar(''); else if (inicial) ler(inicial); }, [idx]); // eslint-disable-line react-hooks/exhaustive-deps

  const troca = (i, n) => setR({ ...r, acoes: r.acoes.map((x, j) => (j === i ? n : x)) });
  const resolve = (i, lead, tipo) => {
    const d = r.duvidas[i]; const a = acaoPara(d.frase, lead, { tipo: tipo?.split(':')[0] || '', produtos: todos });
    const outras = r.duvidas.filter((_, j) => j !== i);
    if (a) setR({ ...r, acoes: [...r.acoes, tipo ? comTipo(a, tipo) : a], duvidas: outras });
    else setR({ ...r, duvidas: r.duvidas.map((x, j) => (j === i ? { ...x, lead, motivo: 'Diga o que aconteceu:' } : x)) });
  };
  const pronta = r?.acoes.length > 0 && r.acoes.every((a) => (a.tipo === 'novo' ? a.dados.full_name.trim() : !a.incerto && (!PEDE_DIA.includes(a.tipo) || a.data)));
  const confirma = async () => {
    setBusy(true); setErr('');
    const volta = []; const restam = [...r.acoes]; let dele = '';
    try {
      while (restam.length) { const x = await aplicar(restam[0], { user, clinicId }); volta.push(x.desfazer); dele = `${nomeDe(x.lead)}: ${x.resumo.charAt(0).toLowerCase()}${x.resumo.slice(1)}`; restam.shift(); }
      const n = volta.length;
      toast({ title: n === 1 ? 'Feito' : `${n} ações gravadas`, description: n === 1 ? dele : undefined, action: <ToastAction altText="Desfazer" onClick={async () => { try { while (volta.length) { await volta[volta.length - 1](); volta.pop(); } toast({ title: 'Desfeito' }); await reload(); } catch (e) { toast({ title: 'Não deu para desfazer tudo', description: errMsg(e), variant: 'destructive' }); } }}>Desfazer</ToastAction> });
      reload();
      if (r.duvidas.length) { const t = r.duvidas.map((d) => d.frase).join('. '); escreve(t); setR({ acoes: [], duvidas: r.duvidas, ir: null }); } else fim();
    } catch (e) { setR({ ...r, acoes: restam }); setErr(`${volta.length ? `${volta.length} já gravadas. ` : ''}${errMsg(e)}`); if (volta.length) reload(); } finally { setBusy(false); }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="top-[6%] max-h-[88dvh] max-w-xl translate-y-0 gap-4 overflow-y-auto">
        <DialogTitle>{pessoa ? `O que aconteceu com ${nomeDe(pessoa)}?` : 'O que aconteceu?'}</DialogTitle>
        <DialogDescription className="sr-only">Escreva ou dite, confira o que o sistema entendeu e confirme.</DialogDescription>
        <div className="rounded-xl border border-border focus-within:ring-2 focus-within:ring-ring">
          <textarea autoFocus rows={3} value={texto} aria-label="O que aconteceu" placeholder="Escreva ou fale, do seu jeito" className="w-full resize-none bg-transparent px-4 pt-3 text-[16px] leading-relaxed outline-none placeholder:text-muted-foreground"
            onChange={(e) => escreve(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ler(); } }} />
          <div className="flex items-center justify-between gap-2 px-3 pb-3">
            {dit ? <Button type="button" size="sm" variant={dit.ouvindo ? 'destructive' : 'ghost'} onClick={() => (dit.ouvindo ? dit.parar() : (setR(null), dit.comecar(texto)))}>{dit.ouvindo ? <><Square className="mr-1.5 h-3.5 w-3.5" />Parar</> : <><Mic className="mr-1.5 h-4 w-4" />Ditar</>}</Button> : <span className="text-xs text-muted-foreground">Para ditar, use o microfone do teclado.</span>}
            <Button type="button" size="icon" aria-label="Entender" disabled={!texto.trim() || !idx} onClick={() => ler()}>{idx ? <ArrowUp className="h-4 w-4" /> : <Loader2 className="h-4 w-4 animate-spin" />}</Button>
          </div>
        </div>
        {dit?.erro && <Notice tone="warning">{dit.erro}</Notice>}
        {!r && !texto && <div className="flex flex-wrap gap-2">{(pessoa ? EXEMPLOS_DELA : EXEMPLOS).map((x) => <button key={x} type="button" onClick={() => escreve(x)} className="rounded-full border border-border px-3 py-1.5 text-left text-[13px] text-muted-foreground transition-colors hover:text-foreground">{x}</button>)}</div>}
        {r && (
          <>
            {r.ir?.outros && <div role="group" aria-label="Qual ficha abrir?" className="space-y-1.5"><p className="text-sm font-medium">Qual ficha abrir?</p>{[r.ir.lead, ...r.ir.outros].slice(0, 8).map((x) => <Button key={x.id} type="button" variant="outline" className="h-auto w-full justify-between gap-3 px-3 py-2" onClick={() => { fim(); openLead(x); }}><span className="min-w-0 truncate">{nomeDe(x)}</span><span className="shrink-0 text-xs font-normal text-muted-foreground">{[onde(x), x.city].filter(Boolean).join(' · ')}</span></Button>)}</div>}
            <ul className="space-y-2.5">
              {r.acoes.map((a, i) => <Acao key={`${a.frase}${a.lead?.id || ''}${i}`} a={a} onde={onde} onChange={(n) => troca(i, n)} onRemove={() => setR({ ...r, acoes: r.acoes.filter((_, j) => j !== i) })} />)}
              {r.duvidas.map((d, i) => <Duvida key={`${d.frase}${i}`} d={d} onde={onde} onLead={(l) => resolve(i, l)} onAcao={(t) => resolve(i, d.lead, t)} onRemove={() => setR({ ...r, duvidas: r.duvidas.filter((_, j) => j !== i) })} />)}
            </ul>
            <datalist id="produtos-a">{todos.map((x) => <option key={x} value={x} />)}</datalist><datalist id="closers-a">{closers.map((x) => <option key={x} value={x} />)}</datalist>
            {err && <Notice>{err}</Notice>}
            {r.acoes.length > 0 && <div className="sticky -bottom-6 -mx-6 -mb-6 flex justify-end gap-2 border-t border-border bg-background px-6 py-4"><Button disabled={busy || !pronta} onClick={confirma}>{busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Check className="mr-1.5 h-4 w-4" />}{r.acoes.length > 1 ? `Confirmar as ${r.acoes.length}` : 'Confirmar'}</Button></div>}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
