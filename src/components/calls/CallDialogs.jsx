import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { CALL_OUTCOMES, agendaConflicts, digits, freeSlots } from '@/lib/calls';
import { addDays, fmtDate, today } from '@/lib/prospect';
import { enqueueLead, errMsg } from '@/lib/prospect-actions';

const sel = 'native-select';

/** Registro do que aconteceu na ligação atendida. */
export function AnswerDialog({ item, cfg, events, onClose, onSave, busy }) {
  const [outcome, setOutcome] = useState('agendou');
  const [nextDate, setNextDate] = useState(addDays(today(), 1));
  const [nextBlock, setNextBlock] = useState(cfg.calls.blocks[0]?.id);
  const [owner, setOwner] = useState(cfg.agenda.owners[0]?.key);
  const [mDate, setMDate] = useState(addDays(today(), 2));
  const [mTime, setMTime] = useState('10:00');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const o = CALL_OUTCOMES.find((x) => x.id === outcome);
  const cand = { id: '_', date: mDate, time: mTime, end_time: addMin(mTime, 30), owner, kind: 'reuniao' };
  const conflicts = outcome === 'agendou' ? agendaConflicts(events, cand, cfg.agenda.owners) : [];
  const slots = outcome === 'agendou' ? freeSlots(events, owner, cfg.agenda.owners, { from: mDate, days: 2 }).slice(0, 6) : [];

  const save = () => {
    setErr('');
    if (o?.needsDate && !nextDate) { setErr('Informe o dia do próximo contato.'); return; }
    if (outcome === 'agendou' && (!mDate || !mTime)) { setErr('Informe dia e hora da reunião.'); return; }
    onSave({ outcome, nextDate, nextBlock, note, block: item.next_block, ...(outcome === 'agendou' ? { meeting: { date: mDate, time: mTime, end_time: cand.end_time, owner } } : {}) });
  };
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Ligação com {item.name || item.wa}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <label className="col-span-2 text-xs text-muted-foreground">Desfecho
            <select className={sel} value={outcome} onChange={(e) => setOutcome(e.target.value)}>{CALL_OUTCOMES.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select></label>
          {o?.needsDate && <>
            <label className="text-xs text-muted-foreground">Próximo contato<Input type="date" value={nextDate} onChange={(e) => setNextDate(e.target.value)} /></label>
            <label className="text-xs text-muted-foreground">Bloco<select className={sel} value={nextBlock} onChange={(e) => setNextBlock(e.target.value)}>{cfg.calls.blocks.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}</select></label></>}
          {outcome === 'agendou' && <>
            <label className="text-xs text-muted-foreground">Reunião com<select className={sel} value={owner} onChange={(e) => setOwner(e.target.value)}>{cfg.agenda.owners.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</select></label>
            <label className="text-xs text-muted-foreground">Dia<Input type="date" value={mDate} onChange={(e) => setMDate(e.target.value)} /></label>
            <label className="text-xs text-muted-foreground">Hora<Input type="time" value={mTime} onChange={(e) => setMTime(e.target.value)} /></label>
            <div className="col-span-2 text-xs">
              {conflicts.length > 0 ? <p className="rounded-md bg-destructive/10 p-2 text-destructive">Conflito com: {conflicts.map((c) => `${c.title || c.kind} ${c.time}`).join(', ')}. Escolha outro horário.</p>
                : <p className="text-success">Agenda livre neste horário.</p>}
              {slots.length > 0 && <p className="mt-1 text-muted-foreground">Livres: {slots.map((s) => <button key={s.date + s.time} type="button" className="mr-1 rounded bg-muted px-1.5 py-0.5 hover:bg-muted-foreground/20" onClick={() => { setMDate(s.date); setMTime(s.time); }}>{fmtDate(s.date)} {s.time}</button>)}</p>}
              <p className="mt-1 text-muted-foreground">A reunião entra como “pendente”: só vira confirmada com o “ok” do lead.</p>
            </div>
          </>}
          <label className="col-span-2 text-xs text-muted-foreground">Nota<Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        </div>
        {err && <p className="text-sm text-destructive">{err}</p>}
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={save} disabled={busy || (outcome === 'agendou' && conflicts.length > 0)}>Salvar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
const addMin = (hm, n) => { const [h, m] = hm.split(':').map(Number); const t = h * 60 + m + n; return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };

export function AddDialog({ clinicId, cfg, queue, templates, onClose, onDone }) {
  const [f, setF] = useState({ name: '', wa: '', origin: 'jp', priority: 2, closer: '', block: cfg.calls.blocks[0]?.id, info: '', msg: '' });
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const follows = templates.filter((t) => t.group === 'sdr' && t.active !== false);
  const save = async () => {
    setErr('');
    if (!f.name.trim() && !f.wa.trim()) { setErr('Informe o nome ou o telefone.'); return; }
    if (f.wa && digits(f.wa).length < 10) { setErr('Telefone com DDD (10 ou 11 dígitos).'); return; }
    setSaving(true);
    try { await enqueueLead({ clinicId, cfg, queue, ...f, priority: Number(f.priority), closer: f.closer || undefined }); await onDone(); } catch (e) { setErr(errMsg(e)); setSaving(false); }
  };
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Adicionar à fila de ligações</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs text-muted-foreground">Nome<Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Dra. Ana Souza" /></label>
          <label className="text-xs text-muted-foreground">Telefone<Input value={f.wa} onChange={(e) => setF({ ...f, wa: e.target.value })} placeholder="(11) 99999-0000" /></label>
          <label className="text-xs text-muted-foreground">Prioridade<select className={sel} value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}><option value={1}>1 · MQL</option><option value={2}>2</option><option value={3}>3</option></select></label>
          <label className="text-xs text-muted-foreground">Bloco preferido<select className={sel} value={f.block} onChange={(e) => setF({ ...f, block: e.target.value })}>{cfg.calls.blocks.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}</select></label>
          <label className="text-xs text-muted-foreground">Origem<Input value={f.origin} onChange={(e) => setF({ ...f, origin: e.target.value })} /></label>
          <label className="text-xs text-muted-foreground">Quem conduz<select className={sel} value={f.closer} onChange={(e) => setF({ ...f, closer: e.target.value })}><option value="">A definir</option>{cfg.sdr.closers.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className="col-span-2 text-xs text-muted-foreground">Ficha (perfil, formulário, alertas)<Textarea rows={3} value={f.info} onChange={(e) => setF({ ...f, info: e.target.value })} /></label>
          <label className="col-span-2 text-xs text-muted-foreground">Follow se não atender
            <select className={sel} value="" onChange={(e) => { const t = follows.find((x) => x.id === e.target.value); if (t) setF({ ...f, msg: t.body }); }}><option value="">Usar mensagem padrão…</option>{follows.map((t) => <option key={t.id} value={t.id}>{t.code} · {t.name}</option>)}</select>
            <Textarea className="mt-1" rows={3} value={f.msg} onChange={(e) => setF({ ...f, msg: e.target.value })} /></label>
        </div>
        {err && <p className="text-sm text-destructive">{err}</p>}
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={save} disabled={saving}>Adicionar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
