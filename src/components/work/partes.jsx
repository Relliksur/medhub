// Peças da fila do dia: escolher o dia da volta, marcar reunião, contar como foi a reunião, ligar e escrever a mensagem.
import React, { useMemo, useState } from 'react';
import { CalendarClock, Copy, Phone, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/use-toast';
import { cn } from '@/lib/utils';
import { RESULTADOS, canalDe, uteis, waOf } from '@/lib/acoes';
import { addDays, fmtPhone, today, waUrl } from '@/lib/prospect';
import { bubbles, fillTemplate, hasBlockingIssue, lintMessage } from '@/lib/prospect-templates';
import { Notice } from '@/components/shell/Page';

const DIA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const diaCurto = (d) => `${DIA[new Date(`${d}T12:00:00`).getDay()]}, ${d.slice(8)}/${d.slice(5, 7)}`;
export const Campo = ({ rotulo, children, className }) => <label className={cn('block text-[13px] text-muted-foreground', className)}>{rotulo}<span className="mt-1 block text-foreground">{children}</span></label>;

/** Dias prontos e, se precisar, outro. */
export function QualDia({ value, onChange, dias = [1, 2, 5, 10], minimo = today() }) {
  const hoje = today();
  const ops = dias.map((n) => uteis(hoje, n));
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Dia">
      {ops.map((d, i) => <Button key={d} type="button" size="sm" variant={value === d ? 'default' : 'outline'} aria-pressed={value === d} onClick={() => onChange(d)}>{i === 0 && d === addDays(hoje, 1) ? 'Amanhã' : diaCurto(d)}</Button>)}
      <Input type="date" aria-label="Outro dia" className={cn('h-9 w-[9.5rem]', value && !ops.includes(value) && 'border-primary')} min={minimo} value={value && !ops.includes(value) ? value : ''} onChange={(e) => e.target.value && onChange(e.target.value)} />
    </div>
  );
}

export function MarcarReuniao({ onSave, busy, closers = [], inicial = {}, titulo = 'Quando é a reunião?' }) {
  const [f, setF] = useState({ data: '', hora: inicial.hora || '', closer: inicial.closer || '', texto: '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onSave({ tipo: 'reuniao', ...f }); }}>
      <p className="text-[15px] font-medium">{titulo}</p>
      <QualDia value={f.data} onChange={(data) => setF({ ...f, data })} dias={[1, 2, 3, 4]} />
      <div className="flex flex-wrap gap-3">
        <Campo rotulo="Horário"><Input type="time" className="w-32" value={f.hora} onChange={set('hora')} /></Campo>
        <Campo rotulo="Com quem"><Input list="closers" className="w-48" value={f.closer} onChange={set('closer')} placeholder="Quem faz a reunião" /></Campo>
        <datalist id="closers">{closers.map((x) => <option key={x} value={x} />)}</datalist>
      </div>
      <Button type="submit" disabled={busy || !f.data}><CalendarClock className="mr-1.5 h-4 w-4" />{f.data ? `Marcar para ${diaCurto(f.data)}${f.hora ? `, ${f.hora}` : ''}` : 'Escolha o dia'}</Button>
    </form>
  );
}

/** Resultado da reunião em três toques: veio, o que decidiu, quando voltar. */
export function ComoFoi({ lead, produtos = [], closers = [], busy, onSave }) {
  const deal = lead.sdr_extra?.deal || {};
  const [veio, setVeio] = useState('');
  const [f, setF] = useState({ resultado: '', produto: lead.sdr_product || '', valor: deal.value ?? '', data: '', texto: '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const r = RESULTADOS.find((x) => x.id === f.resultado);
  const abre = (v) => { setVeio(v); setF({ ...f, resultado: '', data: v === 'nao' ? uteis(today(), 1) : '' }); };
  const escolhe = (x) => setF({ ...f, resultado: x.id, data: x.dias ? uteis(today(), x.dias) : '' });
  return (
    <div className="space-y-5">
      <div className="grid max-w-lg grid-cols-3 gap-2" role="group" aria-label="A pessoa veio?">
        {[['sim', 'Veio'], ['nao', 'Não veio'], ['mudou', 'Mudou o dia']].map(([k, t]) => <Button key={k} type="button" className="h-12 px-1.5 text-sm sm:text-[15px]" variant={veio === k ? 'default' : 'secondary'} aria-pressed={veio === k} onClick={() => abre(k)}>{t}</Button>)}
      </div>
      {veio === 'nao' && (
        <div className="space-y-3"><p className="text-[15px] font-medium">Quando chamar para remarcar?</p>
          <QualDia value={f.data} onChange={(data) => setF({ ...f, data })} />
          <Button disabled={busy} onClick={() => onSave({ tipo: 'faltou', data: f.data })}>Salvar</Button></div>
      )}
      {veio === 'mudou' && <MarcarReuniao titulo="Para quando ficou?" busy={busy} closers={closers} inicial={{ hora: lead.sdr_meeting?.hora, closer: lead.sdr_meeting?.closer || lead.sdr_closer }} onSave={onSave} />}
      {veio === 'sim' && (
        <>
          <div className="space-y-2"><p className="text-[15px] font-medium">O que decidiu?</p><div className="flex flex-wrap gap-2" role="group" aria-label="Decisão">{RESULTADOS.map((x) => <Button key={x.id} type="button" variant={f.resultado === x.id ? 'default' : 'outline'} aria-pressed={f.resultado === x.id} onClick={() => escolhe(x)}>{x.nome}</Button>)}</div></div>
          {r && (
            <>
              {r.id !== 'nao-quis' && (
                <div className="flex flex-wrap gap-3">
                  <Campo rotulo="Produto"><Input list="produtos" className="w-52" value={f.produto} onChange={set('produto')} placeholder="O que foi oferecido" /></Campo>
                  <datalist id="produtos">{produtos.map((x) => <option key={x} value={x} />)}</datalist>
                  <Campo rotulo="Valor (R$)"><Input type="number" inputMode="decimal" min="0" className="w-36" value={f.valor} onChange={set('valor')} placeholder="25000" /></Campo>
                </div>
              )}
              {r.dias && <div className="space-y-2"><p className="text-[13px] text-muted-foreground">Voltar a falar em</p><QualDia value={f.data} onChange={(data) => setF({ ...f, data })} /></div>}
              <Campo rotulo={r.id === 'nao-quis' ? 'Por que não quis?' : 'O que ficou combinado (opcional)'}><Textarea rows={2} value={f.texto} onChange={set('texto')} /></Campo>
              <Button disabled={busy} onClick={() => onSave({ tipo: 'compareceu', ...f })}>Salvar</Button>
            </>
          )}
        </>
      )}
    </div>
  );
}

export function VoltarDepois({ busy, onSave }) {
  const [f, setF] = useState({ data: uteis(today(), 1), acao: '' });
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onSave({ tipo: 'remarcar', data: f.data, acao: f.acao.trim() }); }}>
      <QualDia value={f.data} onChange={(data) => setF({ ...f, data })} />
      <Input value={f.acao} onChange={(e) => setF({ ...f, acao: e.target.value })} aria-label="O que fazer nesse dia" placeholder="O que fazer nesse dia? (opcional)" />
      <Button type="submit" disabled={busy}>Voltar {diaCurto(f.data)}</Button>
    </form>
  );
}

/** Liga, diz se atendeu e escolhe o próximo passo. */
export function Ligar({ lead, busy, onSave, onReuniao }) {
  const fone = waOf(lead);
  const [atendeu, setAtendeu] = useState(false);
  const [f, setF] = useState({ data: uteis(today(), 2), texto: '' });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {fone && <Button asChild><a href={`tel:+55${String(fone).replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '')}`}><Phone className="mr-1.5 h-4 w-4" />{fmtPhone(fone)}</a></Button>}
        <Button variant="outline" disabled={busy} onClick={() => onSave({ tipo: 'nao-atendeu' })}>Não atendeu, ligar amanhã</Button>
        <Button variant={atendeu ? 'default' : 'outline'} aria-pressed={atendeu} onClick={() => setAtendeu(!atendeu)}>Atendeu</Button>
      </div>
      {atendeu && (
        <div className="space-y-3">
          <Textarea autoFocus rows={2} aria-label="O que conversaram" placeholder="O que conversaram? (opcional)" value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} />
          <p className="text-[13px] text-muted-foreground">Voltar a falar em</p>
          <QualDia value={f.data} onChange={(data) => setF({ ...f, data })} />
          <div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={() => onSave({ tipo: 'atendeu', ...f })}>Salvar</Button><Button variant="outline" onClick={onReuniao}>Marcou reunião</Button></div>
        </div>
      )}
    </div>
  );
}

const GRUPO = { encontrado: 'ativacao', validado: 'ativacao', ativacao: 'followup', mapeamento: 'mapeamento', direcionamento: 'direcionamento' };
/** Escreve, abre o aplicativo com o texto pronto e só registra quando a pessoa confirma que enviou. */
export function Escrever({ lead, templates = [], voz = '', busy, onSave }) {
  const { toast } = useToast();
  const wa = canalDe(lead) === 'whatsapp';
  const grupo = wa ? 'sdr' : GRUPO[lead.phase] || (/^fu-/.test(lead.phase || '') ? 'followup' : '');
  const [text, setText] = useState('');
  const [foi, setFoi] = useState(false);
  const [data, setData] = useState(uteis(today(), 2));
  const prontas = useMemo(() => templates.filter((t) => t.kind === 'msg' && t.active !== false && t.channel === (wa ? 'whatsapp' : 'instagram')).sort((a, b) => (b.phase === lead.phase) - (a.phase === lead.phase) || (b.group === grupo) - (a.group === grupo) || (a.position || 0) - (b.position || 0)), [templates, wa, lead.phase, grupo]);
  const usar = (id) => { const t = prontas.find((x) => String(x.id) === id); if (t) setText(bubbles(fillTemplate(t.body, { nome: (lead.name || lead.full_name || '').replace(/^Dra?\.?\s*/i, '').split(' ')[0], cidade: lead.city, especialidade: lead.specialty, rubens: voz.split(',')[0] }).text).join('\n')); };
  const avisos = text ? lintMessage(text.replace(/\n+/g, ' / '), { channel: wa ? 'whatsapp' : 'instagram', group: wa ? '' : grupo }) : [];
  const trava = hasBlockingIssue(avisos);
  const url = wa ? waUrl(waOf(lead)) : lead.handle ? `https://ig.me/m/${lead.handle}` : null;
  const copiar = () => navigator.clipboard?.writeText(text).then(() => toast({ title: 'Copiado' })).catch(() => {});
  const abrir = () => { if (!wa) copiar(); window.open(wa && text ? `${url}?text=${encodeURIComponent(text)}` : url, '_blank', 'noopener'); setFoi(true); };
  return (
    <div className="space-y-3">
      {prontas.length > 0 && <select className="native-select w-full" aria-label="Mensagem pronta" value="" onChange={(e) => usar(e.target.value)}><option value="">Usar uma mensagem pronta</option>{prontas.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>}
      <Textarea autoFocus rows={4} aria-label="Mensagem" placeholder={wa ? 'Mensagem para o WhatsApp' : 'Mensagem para o Instagram'} value={text} onChange={(e) => setText(e.target.value)} />
      {avisos.map((a) => <Notice key={a.msg} tone={a.level === 'erro' ? 'destructive' : a.level === 'aviso' ? 'warning' : 'info'}>{a.msg}</Notice>)}
      <div className="flex flex-wrap items-center gap-2">
        {url && <Button type="button" variant={foi ? 'outline' : 'default'} disabled={trava} onClick={abrir}><Send className="mr-1.5 h-4 w-4" />{wa ? 'Abrir no WhatsApp' : 'Copiar e abrir o Instagram'}</Button>}
        <Button type="button" variant="ghost" disabled={!text || trava} onClick={copiar}><Copy className="mr-1.5 h-4 w-4" />Copiar</Button>
      </div>
      <div className="space-y-3 border-t border-border pt-3">
        <p className="text-[13px] text-muted-foreground">Se a pessoa não responder, voltar em</p>
        <QualDia value={data} onChange={setData} />
        <Button type="button" variant={foi ? 'default' : 'outline'} disabled={busy || !text.trim()} onClick={() => onSave({ tipo: 'falei', texto: text.trim(), data })}>Já enviei</Button>
      </div>
    </div>
  );
}
