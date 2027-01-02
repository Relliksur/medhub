import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, Loader2, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { agendaConflicts, allConflicts, freeSlots } from '@/lib/calls';
import { addDays, fmtDate, today } from '@/lib/prospect';
import { applyProposal, errMsg } from '@/lib/prospect-actions';

const sel = 'native-select';
const KINDS = { reuniao: 'Reunião', ligacao: 'Ligação', interno: 'Interno', pessoal: 'Pessoal', bloqueio: 'Bloqueio' };
const STATUS = { confirmado: 'Confirmado', pendente: 'Pendente', realizado: 'Realizado', cancelado: 'Cancelado', reagendado: 'Reagendado', 'no-show': 'Não veio' };
const TONE = { confirmado: 'bg-success/10 text-success', pendente: 'bg-warning/10 text-warning', realizado: 'bg-muted text-foreground/80', cancelado: 'bg-muted text-muted-foreground/70 line-through', reagendado: 'bg-muted text-muted-foreground/70', 'no-show': 'bg-destructive/10 text-destructive' };
const addMin = (hm, n) => { const [h, m] = hm.split(':').map(Number); const t = h * 60 + m + n; return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };

export default function AgendaTab({ clinicId, scopeIds = [clinicId], cfg, leads = [], onOpenLead }) {
  const { user } = useAuth();
  const [day, setDay] = useState(today());
  const [events, setEvents] = useState(null);
  const [err, setErr] = useState('');
  const [adding, setAdding] = useState(null);
  const owners = cfg.agenda.owners;
  const scopeKey = scopeIds.join(',');

  const load = useCallback(async () => {
    try { setEvents(await base44.entities.AgendaEvent.filter({ clinic_id: { $in: scopeKey.split(',') }, date: { $gte: addDays(today(), -1) } }, 'date', 1000)); setErr(''); } catch (e) { setErr(errMsg(e)); }
  }, [scopeKey]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    let t;
    const off = base44.entities.AgendaEvent.subscribe(() => { clearTimeout(t); t = setTimeout(load, 1200); });
    return () => { off(); clearTimeout(t); };
  }, [load]);

  const dayEvents = useMemo(() => (events || []).filter((e) => e.date === day).sort((a, b) => (a.time || '').localeCompare(b.time || '')), [events, day]);
  // reuniões anotadas só na ficha do lead (sem compromisso na agenda)
  const loose = useMemo(() => leads.filter((l) => l.sdr_stage === 'agendado' && l.sdr_meeting_date === day && !dayEvents.some((e) => e.lead_id === l.id)), [leads, day, dayEvents]);
  const conflicts = useMemo(() => allConflicts((events || []).filter((e) => e.date >= today()), owners), [events, owners]);
  const proposals = useMemo(() => (events || []).filter((e) => e.proposal && typeof e.proposal === 'object' && Object.keys(e.proposal).length), [events]);
  const run = async (fn) => { setErr(''); try { await fn(); await load(); } catch (e) { setErr(errMsg(e)); } };

  if (!events) return err ? <p className="text-sm text-destructive">{err}</p> : <Loader2 className="h-6 w-6 animate-spin text-muted-foreground/70" />;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="icon" variant="outline" onClick={() => setDay(addDays(day, -1))} aria-label="Dia anterior"><ChevronLeft className="h-4 w-4" /></Button>
        <Input type="date" className="h-9 w-40" value={day} onChange={(e) => setDay(e.target.value)} />
        <Button size="icon" variant="outline" onClick={() => setDay(addDays(day, 1))} aria-label="Próximo dia"><ChevronRight className="h-4 w-4" /></Button>
        <Button size="sm" variant="outline" onClick={() => setDay(today())}>Hoje</Button>
        <Button size="sm" className="ml-auto" onClick={() => setAdding({ date: day, time: '10:00', end_time: '10:30', owner: owners[0]?.key, kind: 'reuniao', status: 'pendente', title: '', notes: '' })}><Plus className="mr-1 h-4 w-4" />Novo compromisso</Button>
      </div>
      {err && <p className="rounded-md bg-destructive/10 p-2 text-sm text-destructive">{err}</p>}

      {conflicts.length > 0 && (
        <section className="rounded-xl border border-destructive/25 bg-destructive/10 p-3">
          <h3 className="flex items-center gap-1 text-sm font-semibold text-destructive"><AlertTriangle className="h-4 w-4" />Conflitos de agenda ({conflicts.length})</h3>
          <ul className="mt-1 space-y-0.5 text-sm text-destructive">{conflicts.slice(0, 8).map(([a, b], i) => <li key={i}>{fmtDate(a.date)} · {a.time} {a.title || KINDS[a.kind]} × {b.time} {b.title || KINDS[b.kind]}</li>)}</ul>
        </section>
      )}
      {proposals.length > 0 && (
        <section className="rounded-xl border border-warning/25 bg-warning/10 p-3">
          <h3 className="text-sm font-semibold text-warning">Propostas de mudança ({proposals.length})</h3>
          <ul className="mt-1 space-y-1">{proposals.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>{e.title || KINDS[e.kind]} · {fmtDate(e.date)} {e.time} → <b>{fmtDate(e.proposal.date || e.date)} {e.proposal.time || e.time}</b>{e.proposal.status ? ` (${STATUS[e.proposal.status] || e.proposal.status})` : ''}</span>
              <span className="flex gap-1"><Button size="sm" onClick={() => run(() => applyProposal(e, user))}>Aprovar</Button><Button size="sm" variant="ghost" onClick={() => run(() => base44.entities.AgendaEvent.update(e.id, { proposal: null }))}>Rejeitar</Button></span>
            </li>))}</ul>
        </section>
      )}

      {loose.length > 0 && (
        <section className="surface p-4">
          <h3 className="text-sm font-semibold">Reuniões marcadas na ficha, sem horário na agenda</h3>
          <ul className="mt-2 space-y-1">{loose.map((l) => <li key={l.id}><button type="button" className="text-sm underline-offset-4 hover:underline" onClick={() => onOpenLead?.(l)}>{l.full_name || l.name || `@${l.handle}`}</button></li>)}</ul>
        </section>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        {owners.map((o) => {
          const list = dayEvents.filter((e) => e.owner === o.key);
          return (
            <section key={o.key} className="rounded-xl border border-border bg-card p-3">
              <h3 className="text-sm font-semibold text-foreground">{o.label} <span className="font-normal text-muted-foreground/70">· {fmtDate(day)}</span></h3>
              {list.length === 0 ? <p className="mt-2 text-xs text-muted-foreground/70">Livre o dia todo.</p> : (
                <ul className="mt-2 space-y-2">{list.map((e) => (
                  <li key={e.id} className="rounded-lg border border-border p-2 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="tabular-nums text-xs text-muted-foreground">{e.time}{e.end_time ? `–${e.end_time}` : ''}</span>
                      <span className={`rounded px-1.5 py-0.5 text-[10px] ${TONE[e.status] || TONE.pendente}`}>{STATUS[e.status] || e.status}</span>
                    </div>
                    <div className="font-medium text-foreground">{e.title || KINDS[e.kind]}</div>
                    <div className="text-[11px] text-muted-foreground">{KINDS[e.kind] || e.kind}{e.event_origin ? ` · ${e.event_origin}` : ''}</div>
                    {e.notes && <div className="mt-0.5 text-xs text-foreground/80">{e.notes}</div>}
                    <div className="mt-1 flex gap-1">
                      <select className="h-7 rounded border border-input bg-background px-1 text-xs" value={e.status || 'pendente'} onChange={(ev) => run(() => base44.entities.AgendaEvent.update(e.id, { status: ev.target.value }))}>{Object.entries(STATUS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
                      <button type="button" aria-label="Excluir" className="text-muted-foreground/70 hover:text-destructive" onClick={() => window.confirm('Excluir este compromisso?') && run(() => base44.entities.AgendaEvent.delete(e.id))}><Trash2 className="h-4 w-4" /></button>
                    </div>
                  </li>))}</ul>
              )}
            </section>
          );
        })}
      </div>
      {adding && <EventDialog value={adding} events={events} cfg={cfg} onClose={() => setAdding(null)} onSave={(v) => run(async () => { await base44.entities.AgendaEvent.create({ clinic_id: clinicId, ...v, end_time: v.end_time || addMin(v.time, 30) }); setAdding(null); })} />}
    </div>
  );
}

function EventDialog({ value, events, cfg, onClose, onSave }) {
  const [v, setV] = useState(value);
  const [err, setErr] = useState('');
  const set = (k, x) => setV((o) => ({ ...o, [k]: x }));
  const conflicts = agendaConflicts(events, { id: '_', ...v, end_time: v.end_time || addMin(v.time || '00:00', 30) }, cfg.agenda.owners);
  const slots = freeSlots(events, v.owner, cfg.agenda.owners, { from: v.date, days: 2 }).slice(0, 6);
  const save = () => { if (!v.date || !v.time) return setErr('Informe dia e hora.'); if (!v.title.trim() && v.kind !== 'bloqueio') return setErr('Dê um título.'); onSave({ ...v, title: v.title.trim() }); };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Novo compromisso</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <label className="col-span-2 text-xs text-muted-foreground">Título<Input value={v.title} onChange={(e) => set('title', e.target.value)} /></label>
          <label className="text-xs text-muted-foreground">Agenda de<select className={sel} value={v.owner} onChange={(e) => set('owner', e.target.value)}>{cfg.agenda.owners.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}</select></label>
          <label className="text-xs text-muted-foreground">Tipo<select className={sel} value={v.kind} onChange={(e) => set('kind', e.target.value)}>{Object.entries(KINDS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
          <label className="text-xs text-muted-foreground">Dia<Input type="date" value={v.date} onChange={(e) => set('date', e.target.value)} /></label>
          <label className="text-xs text-muted-foreground">Situação<select className={sel} value={v.status} onChange={(e) => set('status', e.target.value)}>{Object.entries(STATUS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
          <label className="text-xs text-muted-foreground">Início<Input type="time" value={v.time} onChange={(e) => setV((o) => ({ ...o, time: e.target.value, end_time: addMin(e.target.value, 30) }))} /></label>
          <label className="text-xs text-muted-foreground">Fim<Input type="time" value={v.end_time} onChange={(e) => set('end_time', e.target.value)} /></label>
          <div className="col-span-2 text-xs">
            {conflicts.length ? <p className="rounded-md bg-destructive/10 p-2 text-destructive">Conflito com: {conflicts.map((c) => `${c.time} ${c.title || KINDS[c.kind]}`).join(', ')}</p> : <p className="text-success">Agenda livre neste horário.</p>}
            {slots.length > 0 && <p className="mt-1 text-muted-foreground">Livres: {slots.map((s) => <button key={s.date + s.time} type="button" className="mr-1 rounded bg-muted px-1.5 py-0.5 hover:bg-muted-foreground/20" onClick={() => setV((o) => ({ ...o, date: s.date, time: s.time, end_time: addMin(s.time, 30) }))}>{fmtDate(s.date)} {s.time}</button>)}</p>}
          </div>
          <label className="col-span-2 text-xs text-muted-foreground">Notas<Textarea rows={2} value={v.notes} onChange={(e) => set('notes', e.target.value)} /></label>
        </div>
        {err && <p className="text-sm text-destructive">{err}</p>}
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={save}>Salvar{conflicts.length ? ' mesmo assim' : ''}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
