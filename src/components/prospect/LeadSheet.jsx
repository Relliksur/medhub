import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ExternalLink, Instagram, Loader2, MessageCircle, MessageSquarePlus, PhoneCall, ShieldAlert } from 'lucide-react';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { bubbles, fillTemplate, hasBlockingIssue, lintMessage } from '@/lib/prospect-templates';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useAssistente } from '@/components/work/abrir';
import { enqueueLead } from '@/lib/prospect-actions';
import { accountsMap, fmtPhone, PHASES, PHASE, TOUCH_TYPES, TOUCH_NAME, fmtDate, igUrl, isBlockedLead, nextStep, phaseAfter, today, waUrl } from '@/lib/prospect';

const sel = 'native-select';

export default function LeadSheet({ lead, menteeHandles, onClose, onChanged, cfg, templates = [], tabs, initialTab = null, statusLabel = null }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const contar = useAssistente();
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
    setForm({ phase: l.phase || '', next_action: l.next_action || '', next_date: l.next_date || '', notes: l.notes || '', whatsapp: l.whatsapp || '', sdr_phone: l.sdr_phone || '', specialty: l.specialty || '', city: l.city || '' });
    setT((x) => ({ ...x, account: l.accounts?.[0] || '' }));
    // mais novos primeiro; dentro do mesmo dia, pela ordem do id (cronológica)
    setTouches([...list].sort((a, b) => `${b.date || ''} ${b.time || ''}`.localeCompare(`${a.date || ''} ${a.time || ''}`) || String(b.created_date || '').localeCompare(String(a.created_date || ''))));
  };
  useEffect(() => { setFull(null); setTouches(null); setError(''); load().catch((e) => setError(e.message)); }, [lead?.id]);

  const l = full || lead;
  const blocked = useMemo(() => isBlockedLead(l, menteeHandles), [l, menteeHandles]);
  const step = l ? nextStep(l, today(), cfg) : null;
  const isMsg = t.type.startsWith('msg-');
  // mensagens prontas: as da etapa atual primeiro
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
      toast({ title: 'Entrou na fila de ligações' });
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
        channel: t.type.startsWith('msg-') || t.type === 'resposta-lead' ? 'instagram' : t.type.startsWith('wa-') || t.type === 'lead-respondeu' ? 'whatsapp' : undefined, text: t.text || undefined,
        by_who: ['resposta-lead', 'lead-respondeu'].includes(t.type) ? 'lead' : who, by_label: user?.display_name || user?.email,
      });
      const patch = {}; // contagem, datas e quem falou por último: o servidor calcula a partir do toque
      const ph = phaseAfter(l.phase, t.type);
      if (ph !== l.phase) patch.phase = ph;
      if (t.type === 'msg-ativacao' && !l.validated_at) patch.validated_at = t.date;
      if (Object.keys(patch).length) await base44.entities.ProspectLead.update(l.id, patch);
      setT((x) => ({ ...x, text: '', time: '' }));
      await load(); onChanged?.();
    } catch (e) { setError(e.response?.data?.message || e.message); } finally { setSaving(false); }
  };

  if (!lead) return null;
  const ig = igUrl(l.handle), wa = waUrl(l.whatsapp || l.sdr_phone);
  const accountOptions = Object.entries({ ...accountsMap(cfg), ...Object.fromEntries((l.accounts || []).map((a) => [a, accountsMap(cfg)[a] || `@${a}`])) });
  const grouped = TOUCH_TYPES.reduce((m, x) => { (m[x.group] ||= []).push(x); return m; }, {});

  const H = ({ children }) => <h4 className="text-[13px] font-medium text-muted-foreground">{children}</h4>;
  const phone = l.sdr_phone || l.whatsapp;
  const dirty = Object.keys(form).some((k) => (form[k] || '') !== (l[k] || ''));
  const field = (k, label, props = {}) => <label className="text-xs text-muted-foreground">{label}<Input value={form[k] || ''} onChange={(e) => setForm({ ...form, [k]: e.target.value })} {...props} /></label>;

  /** Cadastro da pessoa (vai dentro da Visão geral). */
  const dataForm = (
    <section className="mt-6">
      <H>Cadastro</H>
      <div className="mt-2 grid grid-cols-2 gap-3">
        {field('specialty', 'Especialidade')}{field('city', 'Cidade')}
        {field(l.sdr_phone || l.sdr_stage ? 'sdr_phone' : 'whatsapp', 'Telefone ou WhatsApp')}{field('next_date', 'Próximo contato', { type: 'date' })}
        <label className="col-span-2 text-xs text-muted-foreground">O que fazer no próximo contato<Input value={form.next_action || ''} onChange={(e) => setForm({ ...form, next_action: e.target.value })} /></label>
        <label className="col-span-2 text-xs text-muted-foreground">Etapa no Instagram
          <select className={sel} value={form.phase || ''} onChange={(e) => setForm({ ...form, phase: e.target.value })}>
            {!PHASE[form.phase] && <option value={form.phase || ''}>{form.phase || 'Sem etapa'}</option>}{PHASES.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select></label>
        <label className="col-span-2 text-xs text-muted-foreground">Notas<Textarea rows={3} value={form.notes || ''} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
      </div>
      <Button className="mt-3" onClick={saveFields} disabled={saving || !dirty}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Salvar'}</Button>
    </section>
  );

  const main = (
    <>
      <details className="rounded-xl border border-border bg-card p-4" open={touches?.length === 0 || undefined}>
        <summary className="cursor-pointer text-sm font-medium">Registrar um contato</summary>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <label className="col-span-2 text-xs text-muted-foreground">O que aconteceu
            <select className={sel} value={t.type} onChange={(e) => setT({ ...t, type: e.target.value })}>
              {Object.entries(grouped).map(([g, items]) => <optgroup key={g} label={g}>{items.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</optgroup>)}
            </select></label>
          <label className="text-xs text-muted-foreground">Dia<Input type="date" value={t.date} onChange={(e) => setT({ ...t, date: e.target.value })} /></label>
          <label className="text-xs text-muted-foreground">Hora<Input type="time" value={t.time} onChange={(e) => setT({ ...t, time: e.target.value })} /></label>
          <label className="col-span-2 text-xs text-muted-foreground">Conta do Instagram
            <select className={sel} value={t.account} onChange={(e) => setT({ ...t, account: e.target.value })}>
              <option value="">Não informada</option>
              {accountOptions.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select></label>
          {isMsg && templates.length > 0 && (
            <label className="col-span-2 text-xs text-muted-foreground">Mensagem pronta
              <select className={sel} value="" onChange={(e) => applyTemplate(e.target.value)}>
                <option value="">Escolher</option>
                {suggested.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select></label>
          )}
          <label className="col-span-2 text-xs text-muted-foreground">Texto<Textarea rows={4} value={t.text} onChange={(e) => setT({ ...t, text: e.target.value })} placeholder="A mensagem enviada ou a resposta da pessoa" /></label>
          {isMsg && issues.length > 0 && (
            <ul className="col-span-2 space-y-0.5 text-xs">
              {issues.map((i, n) => <li key={n} className={i.level === 'erro' ? 'text-destructive' : i.level === 'aviso' ? 'text-warning' : 'text-muted-foreground'}>{i.msg}</li>)}
            </ul>
          )}
        </div>
        <Button className="mt-3" onClick={addTouch} disabled={saving}>Registrar</Button>
      </details>

      <div className="mt-6"><H>Histórico{touches ? ` (${touches.length})` : ''}</H></div>
      {!touches ? <Loader2 className="mt-3 h-5 w-5 animate-spin text-muted-foreground" /> : touches.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">Nenhum contato registrado ainda.</p> : (
        <ol className="mt-3 space-y-4">
          {touches.map((x) => (
            <li key={x.id} className="grid grid-cols-[4.5rem_1fr] gap-3">
              <span className="pt-0.5 text-xs tabular-nums text-muted-foreground">{fmtDate(x.date)}{x.time ? <span className="block">{x.time}</span> : null}</span>
              <div className="min-w-0">
                <p className="text-sm font-medium">{TOUCH_NAME[x.type] || x.type}{(x.by_label || x.by_who) && x.by_who !== 'lead' ? <span className="font-normal text-muted-foreground">, por {x.by_label || x.by_who}</span> : null}</p>
                {x.text && <p className={`mt-1 w-fit max-w-full whitespace-pre-wrap break-words rounded-xl px-3 py-2 text-sm leading-relaxed ${x.type === 'resposta-lead' || x.type === 'lead-respondeu' ? 'bg-success/10' : 'bg-muted'}`}>{x.text}</p>}
              </div>
            </li>
          ))}
        </ol>
      )}
    </>
  );

  return (
    <Sheet open={!!lead} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl" onOpenAutoFocus={(e) => e.preventDefault()}>
        <SheetHeader className="shrink-0 space-y-1.5 border-b border-border px-6 pb-4 pt-6 text-left sm:text-left">
          <SheetTitle className="pr-8 text-xl">{l.full_name || l.name || (l.handle ? `@${l.handle}` : l.dm_title || 'Carregando…')}</SheetTitle>
          <SheetDescription>{[statusLabel || PHASE[l.phase]?.nome, l.specialty, l.city].filter(Boolean).join(' · ')}</SheetDescription>
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            {ig && <a className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground" href={ig} target="_blank" rel="noreferrer"><Instagram className="h-4 w-4" />@{l.handle}</a>}
            {phone && <span className="tabular-nums text-muted-foreground">{fmtPhone(phone)}</span>}
            {l.accounts?.length > 0 && <span className="text-muted-foreground">Abordado por {l.accounts.map((a) => accountsMap(cfg)[a] || `@${a}`).join(' e ')}</span>}
          </p>
          <div className="flex flex-wrap gap-2 pt-2.5">
            {!blocked && <Button size="sm" onClick={() => { onClose(); navigate(`/inbox?pessoa=${l.id}`); }}><MessageCircle className="h-4 w-4" />Conversar</Button>}
            {contar && <Button size="sm" variant="outline" onClick={() => { onClose(); contar({ pessoa: l }); }}><MessageSquarePlus className="h-4 w-4" />O que aconteceu?</Button>}
            {phone && <Button size="sm" variant="outline" disabled={saving} onClick={toQueue}><PhoneCall className="h-4 w-4" />Pôr na fila de ligações</Button>}
            {l.phase !== 'sdr' && !l.sdr_stage && l.phase !== 'descartado' && <Button size="sm" variant="outline" disabled={saving} onClick={toSdr}>Passar para o Atendimento</Button>}
            {wa && <Button size="sm" variant="ghost" asChild><a href={wa} target="_blank" rel="noreferrer">Abrir WhatsApp<ExternalLink className="h-3.5 w-3.5" /></a></Button>}
          </div>
        </SheetHeader>
        <Tabs defaultValue={initialTab || tabs[0].id} className="flex min-h-0 flex-1 flex-col">
          <TabsList className="mx-6 mt-4 h-auto w-fit max-w-[calc(100%-3rem)] shrink-0 justify-start overflow-x-auto">{tabs.map((x) => <TabsTrigger key={x.id} value={x.id}>{x.label}</TabsTrigger>)}</TabsList>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-8 pt-4">
            <div className="space-y-3 empty:hidden [&:not(:empty)]:mb-5">
              {blocked && <p className="flex items-start gap-2 rounded-lg bg-destructive/10 p-3 text-sm text-destructive"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />Mentorado ou ex-aluno: não abordar. O registro de mensagens fica bloqueado para esta pessoa.</p>}
              {step && <p className="rounded-lg bg-warning/10 px-3 py-2 text-sm text-warning">Próximo passo: <b className="font-semibold">{step.action}</b>, {fmtDate(step.due)}</p>}
              {l.proposed_message && <p className="rounded-lg bg-muted px-3 py-2 text-sm"><b className="font-medium">Mensagem guardada:</b> {l.proposed_message}</p>}
              {error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
            </div>
            {tabs.map((x) => <TabsContent key={x.id} value={x.id} className="mt-0">{x.main ? main : x.render(l, { reload: load, onChanged, dataForm })}</TabsContent>)}
          </div>
        </Tabs>
      </SheetContent>
    </Sheet>
  );
}
