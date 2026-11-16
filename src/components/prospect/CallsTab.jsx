import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Copy, ExternalLink, Loader2, Phone, PhoneCall, PhoneOff, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { CALL_OUTCOMES, agendaConflicts, digits, dueItems, freeSlots, loadOf } from '@/lib/calls';
import { addDays, fmtDate, today, waUrl } from '@/lib/prospect';
import { bubbles, fillTemplate } from '@/lib/prospect-templates';
import { enqueueLead, errMsg, markAnswered, markFollowSent, markNoAnswer, postpone, voipCall } from '@/lib/prospect-actions';
import Md from './Md';

const sel = 'h-9 w-full rounded-md border border-input bg-background px-2 text-sm';
const PRIO = { 1: ['MQL', 'bg-rose-100 text-rose-700'], 2: ['Prioridade 2', 'bg-amber-100 text-amber-700'], 3: ['Prioridade 3', 'bg-slate-100 text-slate-600'] };
const telUrl = (v) => { const d = digits(v); return d.length >= 10 ? `tel:+${d.length <= 11 ? '55' + d : d}` : null; };

export default function CallsTab({ clinicId, cfg, templates = [], onOpenLead }) {
  const { user } = useAuth();
  const [queue, setQueue] = useState(null);
  const [logs, setLogs] = useState([]);
  const [events, setEvents] = useState([]);
  const [voip, setVoip] = useState(null);
  const [err, setErr] = useState('');
  const [date, setDate] = useState(today());
  const [block, setBlock] = useState(cfg.calls.blocks[0]?.id);
  const [openId, setOpenId] = useState(null);
  const [answer, setAnswer] = useState(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');

  const load = useCallback(async () => {
    try {
      const [q, l, e] = await Promise.all([
        base44.entities.CallQueueItem.filter({ clinic_id: clinicId }, 'position', 1000),
        base44.entities.CallLog.filter({ clinic_id: clinicId, date: { $gte: addDays(today(), -30) } }, '-date', 1000),
        base44.entities.AgendaEvent.filter({ clinic_id: clinicId, date: { $gte: today() } }, 'date', 500),
      ]);
      setQueue(q); setLogs(l); setEvents(e); setErr('');
    } catch (x) { setErr(errMsg(x)); }
  }, [clinicId]);
  useEffect(() => { load(); voipCall('voip_status', clinicId).then(setVoip).catch(() => setVoip(null)); }, [load, clinicId]);
  useEffect(() => {
    let t;
    const bump = () => { clearTimeout(t); t = setTimeout(load, 1200); };
    const offs = [base44.entities.CallLog.subscribe(bump), base44.entities.CallQueueItem.subscribe(bump)];
    return () => { offs.forEach((o) => o()); clearTimeout(t); };
  }, [load]);

  // ao abrir: se hoje não tem ligação, vai para o próximo dia que tem fila
  const [jumped, setJumped] = useState(false);
  useEffect(() => {
    if (!queue || jumped) return;
    setJumped(true);
    if (!dueItems(queue, today()).length) {
      const next = queue.filter((q) => (!q.status || q.status === 'ativo') && q.next_date).map((q) => q.next_date).sort()[0];
      if (next) setDate(next);
    }
  }, [queue, jumped]);

  const loadMap = useMemo(() => loadOf(queue || []), [queue]);
  const items = useMemo(() => (queue ? dueItems(queue, date, block) : []), [queue, date, block]);
  const item = useMemo(() => (queue || []).find((q) => q.id === openId) || null, [queue, openId]);
  const pendingFollow = useMemo(() => logs.filter((l) => l.follow_pending && !l.follow_sent), [logs]);
  const pendingOutcome = useMemo(() => logs.filter((l) => l.result === 'atendeu' && !l.outcome), [logs]);
  const todayLogs = useMemo(() => logs.filter((l) => l.date === today()), [logs]);
  const paused = useMemo(() => (queue || []).filter((q) => q.status === 'pausado'), [queue]);
  const limit = cfg.calls.limit_per_block;
  const voipOn = voip?.account?.provider === 'twilio' && voip?.account?.status === 'connected';

  const run = async (fn, ok) => {
    setBusy(true); setErr(''); setToast('');
    try { await fn(); if (ok) setToast(ok); await load(); } catch (x) { setErr(errMsg(x)); } finally { setBusy(false); }
  };
  const dial = (it) => run(async () => { const r = await voipCall('voip_dial', clinicId, { to: it.tel || it.wa, queue_id: it.id }); setToast(r.message); });
  const copy = (txt) => { navigator.clipboard?.writeText(txt).then(() => setToast('Copiado.')).catch(() => {}); };

  if (!queue) return err ? <p className="text-sm text-rose-600">{err}</p> : <Loader2 className="h-6 w-6 animate-spin text-slate-400" />;

  const followText = (it) => it?.msg ? fillTemplate(it.msg, { nome: (it.name || '').replace(/^Dra?\.?\s*/i, '').split(' ')[0], rubens: cfg.company.voice.split(',')[0] }).text : '';

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input type="date" className="h-9 w-40" value={date} onChange={(e) => setDate(e.target.value)} />
        {cfg.calls.blocks.map((b) => {
          const n = loadMap.get(`${date}|${b.id}`) || 0;
          return <Button key={b.id} size="sm" variant={block === b.id ? 'default' : 'outline'} onClick={() => setBlock(b.id)}>{b.label} <span className={`ml-1.5 rounded px-1 text-[11px] ${n > limit ? 'bg-rose-200 text-rose-800' : 'bg-black/10'}`}>{n}/{limit}</span></Button>;
        })}
        <Button size="sm" variant="outline" className="ml-auto" onClick={() => setAdding(true)}><Plus className="mr-1 h-4 w-4" />Adicionar à fila</Button>
      </div>
      {err && <p className="rounded-md bg-rose-50 p-2 text-sm text-rose-700">{err}</p>}
      {toast && <p className="rounded-md bg-emerald-50 p-2 text-sm text-emerald-700">{toast}</p>}

      {(pendingOutcome.length > 0 || pendingFollow.length > 0) && (
        <div className="grid gap-3 md:grid-cols-2">
          {pendingOutcome.length > 0 && (
            <section className="rounded-xl border border-amber-200 bg-amber-50 p-3">
              <h3 className="text-sm font-semibold text-amber-900">Atendidas sem desfecho ({pendingOutcome.length})</h3>
              <ul className="mt-1 space-y-1">
                {pendingOutcome.map((l) => {
                  const q = queue.find((x) => x.id === l.queue_key);
                  return <li key={l.id} className="flex items-center justify-between gap-2 text-sm"><span>{l.name || l.wa} · {fmtDate(l.date)} {l.time}{l.duration ? ` · ${Math.round(l.duration / 60)} min` : ''}</span>
                    {q ? <Button size="sm" variant="outline" onClick={() => setAnswer({ item: q, logId: l.id })}>Registrar desfecho</Button> : <span className="text-xs text-slate-500">fora da fila</span>}</li>;
                })}
              </ul>
            </section>
          )}
          {pendingFollow.length > 0 && (
            <section className="rounded-xl border border-sky-200 bg-sky-50 p-3">
              <h3 className="text-sm font-semibold text-sky-900">Follow pendente — quem não atendeu ({pendingFollow.length})</h3>
              <ul className="mt-1 space-y-2">
                {pendingFollow.map((l) => {
                  const q = queue.find((x) => x.id === l.queue_key);
                  const txt = followText(q);
                  const wa = waUrl(l.wa);
                  return <li key={l.id} className="text-sm">
                    <div className="flex items-center justify-between gap-2"><span className="font-medium">{l.name || l.wa}</span>
                      <span className="flex gap-1">
                        {wa && <a className="inline-flex h-8 items-center rounded-md border border-slate-300 bg-white px-2 text-xs hover:bg-slate-50" href={`${wa}${txt ? `?text=${encodeURIComponent(bubbles(txt)[0] || '')}` : ''}`} target="_blank" rel="noreferrer"><ExternalLink className="mr-1 h-3 w-3" />WhatsApp</a>}
                        <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => markFollowSent({ log: l, user }), 'Follow registrado.')}>Enviei</Button>
                      </span></div>
                    {txt && <button type="button" className="mt-0.5 block w-full text-left text-xs text-slate-600" onClick={() => copy(bubbles(txt).join('\n'))}>{bubbles(txt).join(' / ')} <Copy className="inline h-3 w-3" /></button>}
                  </li>;
                })}
              </ul>
            </section>
          )}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(260px,340px)_1fr]">
        <section>
          <h3 className="text-sm font-semibold text-slate-800">Bloco {cfg.calls.blocks.find((b) => b.id === block)?.label} · {fmtDate(date)}</h3>
          {items.length === 0 ? <p className="mt-2 text-sm text-slate-400">Ninguém na fila deste bloco.</p> : (
            <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
              {items.map((q) => (
                <li key={q.id}>
                  <button type="button" onClick={() => setOpenId(q.id)} className={`w-full p-3 text-left hover:bg-slate-50 ${openId === q.id ? 'bg-slate-50' : ''}`}>
                    <div className="flex items-center gap-2 text-sm font-medium text-slate-900">{q.name || q.wa}
                      <span className={`rounded px-1.5 py-0.5 text-[10px] font-normal ${(PRIO[q.priority] || PRIO[3])[1]}`}>{(PRIO[q.priority] || PRIO[3])[0]}</span></div>
                    <div className="text-xs text-slate-500">{q.attempts ? `${q.attempts} tentativa(s)` : 'primeira ligação'}{q.closer ? ` · ${q.closer}` : ''}{q.origin ? ` · ${q.origin}` : ''}{q.next_date < date ? ` · atrasado desde ${fmtDate(q.next_date)}` : ''}</div>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <h4 className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">Hoje ({todayLogs.length} ligações)</h4>
          <p className="text-xs text-slate-500">Atenderam {todayLogs.filter((l) => l.result === 'atendeu').length} · não atenderam {todayLogs.filter((l) => l.result === 'nao-atendeu').length}</p>
          {paused.length > 0 && <p className="mt-2 text-xs text-slate-500">{paused.length} pausado(s) no follow infinito (6 tentativas sem atender).</p>}
        </section>

        <section>
          {!item ? <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-400">Escolha alguém da lista para ver a ficha, o roteiro e registrar a ligação.</p> : (
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">{item.name || item.wa}</h3>
                  <p className="text-xs text-slate-500">{item.wa}{item.closer ? ` · closer: ${item.closer}` : ''}{item.origin ? ` · origem: ${item.origin}` : ''}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {voipOn && <Button size="sm" disabled={busy} onClick={() => dial(item)}><PhoneCall className="mr-1 h-4 w-4" />Ligar pelo sistema</Button>}
                  {telUrl(item.tel || item.wa) && <a className="inline-flex h-9 items-center rounded-md border border-slate-300 px-3 text-sm hover:bg-slate-50" href={telUrl(item.tel || item.wa)}><Phone className="mr-1 h-4 w-4" />Ligar (telefone)</a>}
                  {waUrl(item.wa) && <a className="inline-flex h-9 items-center rounded-md border border-slate-300 px-3 text-sm hover:bg-slate-50" href={waUrl(item.wa)} target="_blank" rel="noreferrer"><ExternalLink className="mr-1 h-4 w-4" />WhatsApp</a>}
                  {item.lead_id && <Button size="sm" variant="ghost" onClick={() => onOpenLead?.({ id: item.lead_id })}>Ver ficha do lead</Button>}
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" disabled={busy} onClick={() => setAnswer({ item })}>✓ Liguei · atendeu</Button>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => markNoAnswer({ clinicId, cfg, queue, item, date: today(), block, user }), 'Registrado: sem atender. Reagendado com respiro.')}><PhoneOff className="mr-1 h-4 w-4" />✕ Não atendeu</Button>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => postpone({ cfg, queue, item }), 'Adiado para o próximo bloco livre.')}>Adiar</Button>
              </div>
              {item.info && <div className="mt-4"><h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Ficha</h4><Md text={item.info} className="mt-1" /></div>}
              {(item.script?.secoes || item.script?.sections || []).length > 0 && (
                <div className="mt-4"><h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Roteiro</h4>
                  <div className="mt-1 space-y-2">{(item.script.secoes || item.script.sections).map((s, i) => <details key={i} className="rounded-lg border border-slate-200 p-2" open={i === 0}><summary className="cursor-pointer text-sm font-medium text-slate-800">{s.t}</summary><Md text={s.x} className="mt-1" /></details>)}</div></div>
              )}
              {item.msg && <div className="mt-4"><h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Follow se não atender</h4><button type="button" className="mt-1 text-left text-sm text-slate-700" onClick={() => copy(bubbles(followText(item)).join('\n'))}>{bubbles(followText(item)).join(' / ')} <Copy className="inline h-3 w-3" /></button></div>}
              {Array.isArray(item.blocks) && item.blocks.length > 0 && <p className="mt-4 text-xs text-slate-500">Histórico: {item.blocks.map((b) => `${fmtDate(b.date)} ${b.block} ${b.result === 'atendeu' ? 'atendeu' : 'sem atender'}`).join(' · ')}</p>}
            </div>
          )}
        </section>
      </div>

      {answer && <AnswerDialog {...answer} cfg={cfg} events={events} onClose={() => setAnswer(null)} onSave={(a) => run(async () => { await markAnswered({ clinicId, cfg, item: answer.item, logId: answer.logId, user, ...a }); setAnswer(null); }, 'Ligação registrada.')} busy={busy} />}
      {adding && <AddDialog clinicId={clinicId} cfg={cfg} queue={queue} templates={templates} onClose={() => setAdding(false)} onDone={async () => { setAdding(false); await load(); }} />}
    </div>
  );
}

function AnswerDialog({ item, cfg, events, onClose, onSave, busy }) {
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
          <label className="col-span-2 text-xs text-slate-500">Desfecho
            <select className={sel} value={outcome} onChange={(e) => setOutcome(e.target.value)}>{CALL_OUTCOMES.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select></label>
          {o?.needsDate && <>
            <label className="text-xs text-slate-500">Próximo contato<Input type="date" value={nextDate} onChange={(e) => setNextDate(e.target.value)} /></label>
            <label className="text-xs text-slate-500">Bloco<select className={sel} value={nextBlock} onChange={(e) => setNextBlock(e.target.value)}>{cfg.calls.blocks.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}</select></label></>}
          {outcome === 'agendou' && <>
            <label className="text-xs text-slate-500">Reunião com<select className={sel} value={owner} onChange={(e) => setOwner(e.target.value)}>{cfg.agenda.owners.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</select></label>
            <label className="text-xs text-slate-500">Dia<Input type="date" value={mDate} onChange={(e) => setMDate(e.target.value)} /></label>
            <label className="text-xs text-slate-500">Hora<Input type="time" value={mTime} onChange={(e) => setMTime(e.target.value)} /></label>
            <div className="col-span-2 text-xs">
              {conflicts.length > 0 ? <p className="rounded-md bg-rose-50 p-2 text-rose-700">Conflito com: {conflicts.map((c) => `${c.title || c.kind} ${c.time}`).join(', ')}. Escolha outro horário.</p>
                : <p className="text-emerald-700">Agenda livre neste horário.</p>}
              {slots.length > 0 && <p className="mt-1 text-slate-500">Livres: {slots.map((s) => <button key={s.date + s.time} type="button" className="mr-1 rounded bg-slate-100 px-1.5 py-0.5 hover:bg-slate-200" onClick={() => { setMDate(s.date); setMTime(s.time); }}>{fmtDate(s.date)} {s.time}</button>)}</p>}
              <p className="mt-1 text-slate-500">A reunião entra como “pendente”: só vira confirmada com o “ok” do lead.</p>
            </div>
          </>}
          <label className="col-span-2 text-xs text-slate-500">Nota<Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        </div>
        {err && <p className="text-sm text-rose-600">{err}</p>}
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={save} disabled={busy || (outcome === 'agendou' && conflicts.length > 0)}>Salvar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
const addMin = (hm, n) => { const [h, m] = hm.split(':').map(Number); const t = h * 60 + m + n; return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };

function AddDialog({ clinicId, cfg, queue, templates, onClose, onDone }) {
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
          <label className="text-xs text-slate-500">Nome<Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Dra. Ana Souza" /></label>
          <label className="text-xs text-slate-500">Telefone<Input value={f.wa} onChange={(e) => setF({ ...f, wa: e.target.value })} placeholder="(11) 99999-0000" /></label>
          <label className="text-xs text-slate-500">Prioridade<select className={sel} value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}><option value={1}>1 · MQL</option><option value={2}>2</option><option value={3}>3</option></select></label>
          <label className="text-xs text-slate-500">Bloco preferido<select className={sel} value={f.block} onChange={(e) => setF({ ...f, block: e.target.value })}>{cfg.calls.blocks.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}</select></label>
          <label className="text-xs text-slate-500">Origem<Input value={f.origin} onChange={(e) => setF({ ...f, origin: e.target.value })} /></label>
          <label className="text-xs text-slate-500">Quem conduz<select className={sel} value={f.closer} onChange={(e) => setF({ ...f, closer: e.target.value })}><option value="">A definir</option>{cfg.sdr.closers.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className="col-span-2 text-xs text-slate-500">Ficha (perfil, formulário, alertas)<Textarea rows={3} value={f.info} onChange={(e) => setF({ ...f, info: e.target.value })} /></label>
          <label className="col-span-2 text-xs text-slate-500">Follow se não atender
            <select className={sel} value="" onChange={(e) => { const t = follows.find((x) => x.id === e.target.value); if (t) setF({ ...f, msg: t.body }); }}><option value="">Usar mensagem padrão…</option>{follows.map((t) => <option key={t.id} value={t.id}>{t.code} · {t.name}</option>)}</select>
            <Textarea className="mt-1" rows={3} value={f.msg} onChange={(e) => setF({ ...f, msg: e.target.value })} /></label>
        </div>
        {err && <p className="text-sm text-rose-600">{err}</p>}
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={save} disabled={saving}>Adicionar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
