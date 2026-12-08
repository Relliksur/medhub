import React, { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Loader2, MessageCircle, ShieldAlert, Instagram } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { bubbles, fillTemplate, hasBlockingIssue, lintMessage } from '@/lib/prospect-templates';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { enqueueLead } from '@/lib/prospect-actions';
import { accountsMap, defaultAccountKey, PHASES, PHASE, TOUCH_TYPES, TOUCH_NAME, accountsOf, fmtDate, igUrl, isBlockedLead, nextStep, phaseAfter, today, waUrl } from '@/lib/prospect';

const sel = 'h-9 w-full rounded-md border border-input bg-background px-2 text-sm';

export default function LeadSheet({ lead, menteeHandles, onClose, onChanged, cfg, templates = [], tabs = null, initialTab = null, statusLabel = null }) {
  const { user } = useAuth();
  const [full, setFull] = useState(null); // lead completo (a lista traz só um resumo)
  const [touches, setTouches] = useState(null);
  const [form, setForm] = useState({});
  const [t, setT] = useState({ type: 'msg-ativacao', date: today(), time: '', account: '', text: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    if (!lead) return;
    const [one, list] = await Promise.all([
      base44.entities.ProspectLead.filter({ id: lead.id }, undefined, 1),
      base44.entities.ProspectTouch.filter({ lead_id: lead.id }, '-date', 500),
    ]);
    const l = one[0] || lead;
    setFull(l);
    setForm({ phase: l.phase || '', next_action: l.next_action || '', next_date: l.next_date || '', notes: l.notes || '', whatsapp: l.whatsapp || '', specialty: l.specialty || '', city: l.city || '' });
    setT((x) => ({ ...x, account: accountsOf(l, defaultAccountKey(cfg))[0] }));
    // mais novos primeiro; dentro do mesmo dia, pela ordem do id (cronológica)
    setTouches([...list].sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.id.localeCompare(a.id)));
  };
  useEffect(() => { setFull(null); setTouches(null); setError(''); load().catch((e) => setError(e.message)); }, [lead?.id]);

  const l = full || lead;
  const blocked = useMemo(() => isBlockedLead(l, menteeHandles), [l, menteeHandles]);
  const step = l ? nextStep(l, today(), cfg) : null;
  const isMsg = t.type.startsWith('msg-');
  // mensagens padrão: as da fase atual primeiro
  const suggested = useMemo(() => [...templates].filter((x) => x.kind === 'msg' && x.active !== false && x.channel !== 'ligacao')
    .sort((a, b) => (b.phase === l?.phase) - (a.phase === l?.phase) || (a.position || 0) - (b.position || 0)), [templates, l?.phase]);
  const issues = useMemo(() => (t.text ? lintMessage(t.text, { channel: 'instagram', group: t.type === 'msg-ativacao' ? 'ativacao' : t.type === 'msg-mapeamento' ? 'mapeamento' : t.type === 'msg-followup' ? 'followup' : t.type === 'msg-direcionamento' ? 'direcionamento' : '' }) : []), [t.text, t.type]);
  const applyTemplate = (id) => {
    const tpl = templates.find((x) => x.id === id);
    if (!tpl || !l) return;
    const { text } = fillTemplate(tpl.body, { nome: l.name || (l.full_name || '').split(' ')[0], cidade: l.city, especialidade: l.specialty, rubens: cfg?.company?.voice?.split(',')[0] });
    setT((x) => ({ ...x, text: bubbles(text).join('\n') }));
  };

  const toSdr = async () => {
    setSaving(true); setError('');
    try {
      await base44.entities.ProspectLead.update(l.id, { phase: 'sdr', sdr_stage: l.sdr_stage || 'novo', sdr_origin: l.sdr_origin || 'social-selling', sdr_entry_date: l.sdr_entry_date || today() });
      await load(); onChanged?.();
    } catch (e) { setError(e.response?.data?.message || e.message); } finally { setSaving(false); }
  };
  const toQueue = async () => {
    setSaving(true); setError('');
    try {
      const queue = await base44.entities.CallQueueItem.filter({ clinic_id: l.clinic_id }, 'position', 1000);
      if (queue.some((q) => q.lead_id === l.id && q.status !== 'saiu')) { setError('Este lead já está na fila de ligações.'); return; }
      await enqueueLead({ clinicId: l.clinic_id, cfg, queue, lead: l, name: l.full_name || l.name, wa: l.sdr_phone || l.whatsapp, origin: l.sdr_origin || 'social-selling', priority: 2, closer: l.sdr_closer });
      setError('Pronto: o lead entrou na fila de ligações (aba Ligações).');
    } catch (e) { setError(e.response?.data?.message || e.message); } finally { setSaving(false); }
  };

  const saveFields = async () => {
    setSaving(true); setError('');
    try {
      const patch = {};
      for (const k of Object.keys(form)) if ((form[k] || '') !== (l[k] || '')) patch[k] = form[k] || null;
      if (Object.keys(patch).length) { await base44.entities.ProspectLead.update(l.id, patch); await load(); onChanged?.(); }
    } catch (e) { setError(e.response?.data?.message || e.message); } finally { setSaving(false); }
  };

  const addTouch = async () => {
    setError('');
    if (isMsg && blocked) { setError('Mentorado/ex-aluno: não abordar. Registre só uma nota.'); return; }
    if (!t.date) { setError('Informe a data.'); return; }
    if (isMsg && hasBlockingIssue(issues)) { setError('A mensagem quebra uma regra de cópia (veja em vermelho). Ajuste antes de registrar.'); return; }
    setSaving(true);
    try {
      const who = user?.role === 'master' ? 'rubens' : 'equipe';
      await base44.entities.ProspectTouch.create({
        clinic_id: l.clinic_id, lead_id: l.id, type: t.type, date: t.date, time: t.time || undefined, account: t.account || undefined,
        channel: t.type.startsWith('msg-') || t.type === 'resposta-lead' ? 'instagram' : undefined, text: t.text || undefined,
        by_who: t.type === 'resposta-lead' ? 'lead' : who, by_label: user?.display_name || user?.email,
      });
      const patch = { touch_count: (l.touch_count || 0) + 1, last_interaction: t.date };
      if (isMsg) { patch.last_out_date = t.date; patch.last_speaker = 'us'; }
      if (t.type === 'resposta-lead') { patch.last_in_date = t.date; patch.last_speaker = 'lead'; }
      const ph = phaseAfter(l.phase, t.type);
      if (ph !== l.phase) patch.phase = ph;
      if (t.type === 'msg-ativacao' && !l.validated_at) patch.validated_at = t.date;
      await base44.entities.ProspectLead.update(l.id, patch);
      setT((x) => ({ ...x, text: '', time: '' }));
      await load(); onChanged?.();
    } catch (e) { setError(e.response?.data?.message || e.message); } finally { setSaving(false); }
  };

  if (!lead) return null;
  const ig = igUrl(l.handle), wa = waUrl(l.whatsapp || l.sdr_phone);
  const grouped = TOUCH_TYPES.reduce((m, x) => { (m[x.group] ||= []).push(x); return m; }, {});

  const main = (
    <>
        <h4 className="mt-5 text-xs font-semibold uppercase tracking-wide text-slate-500">Dados do lead</h4>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <label className="col-span-2 text-xs text-slate-500">Fase
            <select className={sel} value={form.phase || ''} onChange={(e) => setForm({ ...form, phase: e.target.value })}>
              <option value="">—</option>{PHASES.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </select></label>
          <label className="text-xs text-slate-500">Especialidade<Input value={form.specialty || ''} onChange={(e) => setForm({ ...form, specialty: e.target.value })} /></label>
          <label className="text-xs text-slate-500">Cidade<Input value={form.city || ''} onChange={(e) => setForm({ ...form, city: e.target.value })} /></label>
          <label className="text-xs text-slate-500">Próxima data<Input type="date" value={form.next_date || ''} onChange={(e) => setForm({ ...form, next_date: e.target.value })} /></label>
          <label className="text-xs text-slate-500">WhatsApp (wa.me/55…)<Input value={form.whatsapp || ''} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} /></label>
          <label className="col-span-2 text-xs text-slate-500">Próxima ação<Input value={form.next_action || ''} onChange={(e) => setForm({ ...form, next_action: e.target.value })} /></label>
          <label className="col-span-2 text-xs text-slate-500">Notas<Textarea rows={3} value={form.notes || ''} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
        </div>
        <Button className="mt-2" size="sm" onClick={saveFields} disabled={saving}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Salvar dados'}</Button>

        <div className="mt-4 flex flex-wrap gap-2">
          {l.phase !== 'sdr' && l.phase !== 'descartado' && <Button size="sm" variant="outline" disabled={saving} onClick={toSdr}>Passar para o SDR</Button>}
          {(l.sdr_phone || l.whatsapp) && <Button size="sm" variant="outline" disabled={saving} onClick={toQueue}>Pôr na fila de ligações</Button>}
        </div>

        <h4 className="mt-6 text-xs font-semibold uppercase tracking-wide text-slate-500">Registrar toque</h4>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <label className="col-span-2 text-xs text-slate-500">Tipo
            <select className={sel} value={t.type} onChange={(e) => setT({ ...t, type: e.target.value })}>
              {Object.entries(grouped).map(([g, items]) => <optgroup key={g} label={g}>{items.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</optgroup>)}
            </select></label>
          <label className="text-xs text-slate-500">Data<Input type="date" value={t.date} onChange={(e) => setT({ ...t, date: e.target.value })} /></label>
          <label className="text-xs text-slate-500">Conta
            <select className={sel} value={t.account} onChange={(e) => setT({ ...t, account: e.target.value })}>
              {Object.entries(accountsMap(cfg)).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select></label>
          {isMsg && templates.length > 0 && (
            <label className="col-span-2 text-xs text-slate-500">Usar mensagem padrão
              <select className={sel} value="" onChange={(e) => applyTemplate(e.target.value)}>
                <option value="">Escolher…</option>
                {suggested.map((x) => <option key={x.id} value={x.id}>{x.code} · {x.name}</option>)}
              </select></label>
          )}
          <label className="col-span-2 text-xs text-slate-500">Texto (mensagem enviada ou resposta dele)<Textarea rows={4} value={t.text} onChange={(e) => setT({ ...t, text: e.target.value })} /></label>
          {isMsg && issues.length > 0 && (
            <ul className="col-span-2 space-y-0.5 text-xs">
              {issues.map((i, n) => <li key={n} className={i.level === 'erro' ? 'text-rose-600' : i.level === 'aviso' ? 'text-amber-600' : 'text-slate-500'}>• {i.msg}</li>)}
            </ul>
          )}
        </div>
        <Button className="mt-2" size="sm" variant="outline" onClick={addTouch} disabled={saving}>Registrar</Button>
        <p className="mt-1 text-xs text-slate-400">A fase e os prazos se ajustam sozinhos (a fase é a última etapa enviada).</p>

        <h4 className="mt-6 text-xs font-semibold uppercase tracking-wide text-slate-500">Linha do tempo {touches ? `(${touches.length})` : ''}</h4>
        {!touches ? <Loader2 className="mt-3 h-5 w-5 animate-spin text-slate-400" /> : touches.length === 0 ? <p className="mt-2 text-sm text-slate-400">Nenhum toque registrado.</p> : (
          <ol className="mt-2 space-y-2 border-l-2 border-slate-100 pl-3">
            {touches.map((x) => (
              <li key={x.id} className={x.type === 'resposta-lead' || x.type === 'lead-respondeu' ? 'rounded-md bg-emerald-50 p-2' : 'p-1'}>
                <div className="text-[11px] text-slate-500">{fmtDate(x.date)}{x.time ? ` ${x.time}` : ''} · {TOUCH_NAME[x.type] || x.type}{x.by_label ? ` · ${x.by_label}` : x.by_who ? ` · ${x.by_who}` : ''}</div>
                {x.text && <div className="whitespace-pre-wrap text-sm text-slate-800">{x.text}</div>}
              </li>
            ))}
          </ol>
        )}
    </>
  );

  return (
    <Sheet open={!!lead} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader>
          <SheetTitle className="flex flex-wrap items-center gap-2">
            {l.full_name || l.name || (l.handle ? `@${l.handle}` : l.dm_title || l.id)}
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">{statusLabel || PHASE[l.phase]?.nome || l.phase || 'sem fase'}</span>
          </SheetTitle>
          <p className="text-sm text-slate-500">{[l.specialty, l.city].filter(Boolean).join(' · ') || 'Especialidade/cidade não informadas'}</p>
          <div className="flex flex-wrap gap-2 pt-1">
            {ig && <a className="inline-flex items-center gap-1 text-sm text-blue-600 hover:underline" href={ig} target="_blank" rel="noreferrer"><Instagram className="h-4 w-4" />@{l.handle}<ExternalLink className="h-3 w-3" /></a>}
            {wa && <a className="inline-flex items-center gap-1 text-sm text-emerald-600 hover:underline" href={wa} target="_blank" rel="noreferrer"><MessageCircle className="h-4 w-4" />WhatsApp<ExternalLink className="h-3 w-3" /></a>}
            {accountsOf(l, defaultAccountKey(cfg)).map((a) => <span key={a} className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">{accountsMap(cfg)[a] || a}</span>)}
          </div>
        </SheetHeader>

        {blocked && (
          <div className="mt-3 flex items-start gap-2 rounded-md border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />Mentorado/ex-aluno: nunca abordar. O sistema bloqueia o registro de mensagens para este perfil.
          </div>
        )}
        {step && <p className="mt-3 rounded-md bg-amber-50 p-2 text-sm text-amber-800">Próximo passo: <b>{step.action}</b> · {fmtDate(step.due)}</p>}
        {l.proposed_message && <p className="mt-3 rounded-md bg-slate-50 p-2 text-sm text-slate-700"><b>Mensagem guardada:</b> {l.proposed_message}</p>}
        {error && <p className="mt-3 rounded-md bg-rose-50 p-2 text-sm text-rose-700">{error}</p>}

        {tabs ? (
          <Tabs defaultValue={initialTab || tabs[0].id} className="mt-4">
            <TabsList className="h-auto flex-wrap justify-start">{tabs.map((x) => <TabsTrigger key={x.id} value={x.id}>{x.label}</TabsTrigger>)}</TabsList>
            {tabs.map((x) => <TabsContent key={x.id} value={x.id} className="mt-3">{x.main ? main : x.render(l, { reload: load, onChanged })}</TabsContent>)}
          </Tabs>
        ) : main}
      </SheetContent>
    </Sheet>
  );
}
