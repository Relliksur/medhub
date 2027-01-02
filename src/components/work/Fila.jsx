// Uma pessoa por vez: por que ela está aqui, o que já aconteceu e o que fazer agora. Resolveu, entra a próxima.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarPlus, CheckCircle2, Clock, Loader2, MessageSquare, MessagesSquare, Phone, Undo2, UserRound, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useFlow } from '@/lib/FlowContext';
import { usePermissions } from '@/lib/permissions';
import { placement } from '@/lib/flow';
import { nomeDe, noSdr, waOf } from '@/lib/acoes';
import { ORDEM } from '@/lib/fila';
import { TOUCH_NAME, fmtDate, fmtPhone, isBlockedLead, today } from '@/lib/prospect';
import { aplicar, errMsg } from '@/lib/prospect-actions';
import { Notice } from '@/components/shell/Page';
import { ComoFoi, Escrever, Ligar, MarcarReuniao, VoltarDepois } from '@/components/work/partes';
import { useListas } from '@/components/work/listas';
import { cn } from '@/lib/utils';

const ha = (n) => (n <= 0 ? 'para hoje' : n === 1 ? 'há 1 dia' : `há ${n} dias`);
const DELE = ['resposta-lead', 'lead-respondeu', 'wa-resposta'];
const agora = () => new Date().toTimeString().slice(0, 5);

/**
 * `feitas` (opcional) = quantas já foram resolvidas hoje, guardado por quem chama; `onFeitas(+1 | -1)` avisa a cada uma.
 * Sem isso, a conta é só desta visita.
 */
export default function Fila({ linhas, vazio, contagem, feitas: guardadas, onFeitas }) {
  const { user } = useAuth();
  const { reload, openLead, lic, mods, conf, cfg, menteeHandles, isHoldingView, clinicName, clinicId } = useFlow();
  const { produtos, closers } = useListas();
  const edita = usePermissions().can('Prospecção', 'edit');
  const [fora, setFora] = useState(() => new Set()); // resolvidos agora: somem antes de o servidor responder
  const [pulados, setPulados] = useState([]);
  const [frente, setFrente] = useState(''); // quem a pessoa puxou da lista "A seguir"
  const [aqui, setAqui] = useState(0);
  const [ultima, setUltima] = useState(null); // { nome, desfazer }
  const [modo, setModo] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ctx, setCtx] = useState(null);
  const [motivo, setMotivo] = useState('');
  const [mostra, setMostra] = useState(5);
  const topo = useRef(null);
  const feitas = guardadas ?? aqui;
  const soma = (n) => { setAqui((x) => Math.max(0, x + n)); onFeitas?.(n); };

  const abertas = useMemo(() => {
    const l = linhas.filter((r) => !fora.has(r.lead.id));
    return [...l.filter((r) => !pulados.includes(r.lead.id)), ...pulados.map((id) => l.find((r) => r.lead.id === id)).filter(Boolean)].sort((a, b) => (b.lead.id === frente) - (a.lead.id === frente));
  }, [linhas, fora, pulados, frente]);
  const r = abertas[0];
  const id = r?.lead.id;
  const carrega = useCallback(async () => {
    if (!id) return;
    const [um, toques] = await Promise.all([base44.entities.ProspectLead.filter({ id }, undefined, 1), base44.entities.ProspectTouch.filter({ lead_id: id }, '-date', 12)]);
    setCtx({ id, lead: um[0], toques: toques.sort((a, b) => `${b.date || ''} ${b.time || ''}`.localeCompare(`${a.date || ''} ${a.time || ''}`)) });
  }, [id]);
  useEffect(() => { setCtx(null); setErr(''); setMotivo(''); setModo(''); carrega().catch((e) => setErr(errMsg(e))); }, [carrega]);

  const desfaz = async () => {
    const u = ultima; setBusy(true); setErr('');
    try {
      await u.desfazer(); setUltima(null); soma(-1); setFrente(u.id);
      await reload();
      setFora((s) => { const n = new Set(s); n.delete(u.id); return n; });
    } catch (e) { setErr(`Não deu para desfazer: ${errMsg(e)}`); } finally { setBusy(false); }
  };
  const volta = ultima && <div className="flex items-center justify-between gap-3 px-1 text-sm text-muted-foreground" role="status"><span className="flex min-w-0 items-center gap-2"><CheckCircle2 className="h-4 w-4 shrink-0 text-success" /><span className="truncate"><b className="font-medium text-foreground">{ultima.nome}</b>: {ultima.resumo}</span></span><Button size="sm" variant="ghost" disabled={busy} onClick={desfaz}><Undo2 className="mr-1.5 h-4 w-4" />Desfazer</Button></div>;

  if (!r) return (
    <div className="min-w-0 space-y-3">
      {volta}{err && <Notice>{err}</Notice>}
      <div className="surface grid place-items-center gap-2 px-6 py-16 text-center"><CheckCircle2 className="h-8 w-8 text-success" strokeWidth={1.5} /><p className="text-lg font-semibold">{feitas ? `${feitas} ${feitas === 1 ? 'pessoa resolvida' : 'pessoas resolvidas'}. Fila limpa.` : 'Fila limpa.'}</p>{vazio}</div>
    </div>
  );

  const l = ctx?.id === id && ctx.lead ? ctx.lead : r.lead;
  const at = placement(l, lic, undefined, mods);
  const reuniao = r.tipo === 'desfecho' || r.tipo === 'hoje';
  const hora = l.sdr_meeting?.hora || '';
  const aindaVai = r.tipo === 'hoje' && (!hora || hora > agora()) && modo !== 'foi';
  const bloqueada = !noSdr(l) && isBlockedLead(l, menteeHandles);
  const fone = waOf(l);
  const notas = l.sdr_notes || l.notes || '';
  const pula = () => { setFrente(''); setPulados((p) => [...p.filter((x) => x !== id), id]); };
  const salva = async (acao) => {
    setBusy(true); setErr('');
    try {
      const { desfazer, resumo } = await aplicar({ ...acao, lead: l }, { user, clinicId });
      setFora((s) => new Set(s).add(id)); soma(1); setPulados((p) => p.filter((x) => x !== id)); setFrente('');
      setUltima({ id, nome: nomeDe(l), resumo: resumo.charAt(0).toLowerCase() + resumo.slice(1), desfazer });
      topo.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      reload();
    } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  };
  // o passo mais provável fica em destaque
  const melhor = reuniao || bloqueada ? '' : (r.tipo === 'novo' || at?.col === 'ligacao') && fone ? 'ligar' : 'escrever';
  const botao = (k, Icon, t) => <Button key={k} type="button" variant={modo === k || (!modo && k === melhor) ? 'default' : 'outline'} aria-expanded={modo === k} onClick={() => setModo(modo === k ? '' : k)}><Icon className="mr-1.5 h-4 w-4" />{t}</Button>;
  const total = feitas + abertas.length;

  return (
    <div className="min-w-0 scroll-mt-4 space-y-4" ref={topo}>
      {volta}
      <section className="surface overflow-hidden" aria-label={`Agora: ${nomeDe(l)}`}>
        <div className="flex items-center justify-between gap-3 px-5 py-3 text-[13px] md:px-7">
          <p className="min-w-0 truncate"><span className="font-semibold text-primary">{ORDEM[r.tipo]?.nome || contagem || 'Nesta etapa'}</span>{r.due && <span className="text-muted-foreground"> · {ha(r.atraso)}</span>}</p>
          <p className="shrink-0 tabular-nums text-muted-foreground">{feitas > 0 && `${feitas} ${feitas === 1 ? 'feita' : 'feitas'} · `}{abertas.length === 1 ? 'última da fila' : `faltam ${abertas.length}`}</p>
        </div>
        <div className="h-0.5 bg-border" role="progressbar" aria-label="Andamento da fila" aria-valuemin={0} aria-valuemax={total} aria-valuenow={feitas}><div className="h-full bg-primary transition-[width] duration-500" style={{ width: `${(feitas / total) * 100}%` }} /></div>
        <div className="space-y-6 px-5 py-6 md:px-7">
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
            <div className="min-w-0">
              <h2 className="font-display text-[26px] font-medium leading-tight">{nomeDe(l)}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{[at && mods[at.module].byCol[at.col]?.nome, l.specialty, l.city, l.sdr_score && `nota ${String(l.sdr_score).split(" (")[0]}`, l.sdr_origin, isHoldingView && clinicName(l.clinic_id)].filter(Boolean).join(' · ')}</p>
              {(fone || l.handle) && <p className="mt-0.5 text-sm tabular-nums text-muted-foreground">{[fone && fmtPhone(fone), l.handle && `@${l.handle}`].filter(Boolean).join(' · ')}</p>}
            </div>
            <div className="flex max-md:-ml-3">
              <Button size="sm" variant="ghost" asChild><Link to={`/inbox?pessoa=${id}`}><MessagesSquare className="mr-1.5 h-4 w-4" />Conversa</Link></Button>
              <Button size="sm" variant="ghost" onClick={() => openLead(l)}><UserRound className="mr-1.5 h-4 w-4" />Ficha</Button>
            </div>
          </div>
          {r.acao && !reuniao && <p className="text-[15px]"><span className="text-muted-foreground">O que fazer: </span>{r.acao}</p>}
          {reuniao && l.sdr_meeting_date && <p className="text-[15px]"><span className="text-muted-foreground">Reunião: </span>{l.sdr_meeting_date === today() ? 'hoje' : fmtDate(l.sdr_meeting_date)}{hora ? `, ${hora}` : ''}{l.sdr_meeting?.closer ? `, com ${l.sdr_meeting.closer}` : ''}</p>}

          <div className="space-y-2.5 border-l-2 border-border pl-4 text-sm">
            {!ctx && !err && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="Carregando o histórico" />}
            {notas && <p className="line-clamp-4 whitespace-pre-wrap text-muted-foreground">{notas}</p>}
            {ctx?.toques.slice(0, 4).map((t) => <p key={t.id} className="line-clamp-2"><span className="tabular-nums text-muted-foreground">{t.date ? fmtDate(t.date) : ''} </span><span className={cn(DELE.includes(t.type) && 'font-medium')}>{DELE.includes(t.type) ? 'Respondeu' : TOUCH_NAME[t.type] || t.type}</span>{t.text ? `: ${t.text}` : ''}</p>)}
            {ctx && !notas && ctx.toques.length === 0 && <p className="text-muted-foreground">Ainda não há nada registrado sobre esta pessoa.</p>}
          </div>

          {err && <Notice>{err}</Notice>}
          {bloqueada && <Notice tone="warning">Mentorado ou ex-aluno: não abordar por aqui.</Notice>}
          {edita && (reuniao && ['', 'foi'].includes(modo) ? (
            aindaVai
              ? <div className="space-y-3"><p className="text-[15px]">{hora ? `Ainda não chegou a hora. Depois da reunião, volte aqui e conte como foi.` : 'Depois da reunião, volte aqui e conte como foi.'}</p><div className="flex flex-wrap gap-2">{abertas.length > 1 && <Button onClick={pula}>Seguir com a fila</Button>}<Button variant="outline" onClick={() => setModo('foi')}>Já aconteceu</Button></div></div>
              : <ComoFoi key={id} lead={l} produtos={produtos} closers={closers} busy={busy} onSave={salva} />
          ) : modo && (
            <div key={id + modo} className="rounded-xl bg-muted/50 p-4">
              {modo === 'escrever' && <Escrever lead={l} templates={conf.templates} voz={cfg.company.voice} busy={busy} onSave={salva} />}
              {modo === 'ligar' && <Ligar lead={l} busy={busy} onSave={salva} onReuniao={() => setModo('reuniao')} />}
              {modo === 'reuniao' && <MarcarReuniao busy={busy} closers={closers} inicial={{ closer: l.sdr_closer && !/definir/i.test(l.sdr_closer) ? l.sdr_closer : '' }} onSave={salva} />}
              {modo === 'depois' && <VoltarDepois busy={busy} onSave={salva} />}
              {modo === 'perdi' && <div className="space-y-3"><Input autoFocus value={motivo} onChange={(e) => setMotivo(e.target.value)} aria-label="Motivo" placeholder="Por quê? (sem interesse, preço, não é médico…)" /><div className="flex flex-wrap gap-2"><Button variant="destructive" disabled={busy} onClick={() => salva({ tipo: 'perdeu', texto: motivo })}>Tirar da fila como perdido</Button><Button variant="outline" disabled={busy} onClick={() => salva({ tipo: 'follow', texto: motivo })}>Não agora: follow infinito</Button></div></div>}
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-border px-5 py-4 md:px-7">
          {edita && !bloqueada && botao('escrever', MessageSquare, 'Escrever')}
          {edita && !reuniao && fone && botao('ligar', Phone, 'Ligar')}
          {edita && !reuniao && botao('reuniao', CalendarPlus, 'Marcar reunião')}
          {edita && botao('depois', Clock, 'Voltar depois')}
          {edita && botao('perdi', XCircle, 'Perdi')}
          {abertas.length > 1 && <Button variant="ghost" className="ml-auto" onClick={pula}>Pular</Button>}
        </div>
      </section>
      {abertas.length > 1 && (
        <section aria-label="A seguir"><h2 className="mb-2 px-1 text-[13px] text-muted-foreground">A seguir</h2>
          <ul className="surface divide-y divide-border">{abertas.slice(1, 1 + mostra).map((x) => <li key={x.lead.id}><button type="button" onClick={() => { setFrente(x.lead.id); setPulados((p) => p.filter((y) => y !== x.lead.id)); topo.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }} className="flex w-full items-center justify-between gap-3 px-5 py-2.5 text-left text-sm transition-colors hover:bg-accent/60"><span className="min-w-0 truncate font-medium">{nomeDe(x.lead)}</span><span className="shrink-0 text-[13px] text-muted-foreground">{ORDEM[x.tipo]?.nome || contagem}</span></button></li>)}</ul>
          {abertas.length > 1 + mostra && <Button variant="ghost" size="sm" className="mt-1" onClick={() => setMostra(mostra + 25)}>Ver mais ({abertas.length - 1 - mostra})</Button>}
        </section>
      )}
    </div>
  );
}
