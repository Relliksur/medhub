// Gravação das automações (o navegador nunca escreve na entidade Automation: tudo passa por aqui, com a
// permissão do módulo "Automações" já conferida em entry.ts) e pré-visualização com um lead real.

import { CoreError } from './core.ts';
import {
  STEP_TYPES, VARIABLES, buildValues, buildWaSendComponents, renderText, validateRule,
} from './autolib.ts';
import type { RuleLookups } from './autolib.ts';

const iso = () => new Date().toISOString();
const TRIGGERS = ['stage_change', 'appointment_approaching', 'task_completed', 'new_lead', 'message_received', 'conversation_idle'];

const str = (v: unknown, max = 200) => String(v ?? '').trim().slice(0, max);
const num = (v: unknown, dflt: number, min = 0, max = 100000) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt;
};
const list = (v: unknown, max = 50): string[] => (Array.isArray(v) ? v : []).map((x) => str(x, 100)).filter(Boolean).slice(0, max);
const hm = (v: unknown, dflt: string) => (/^\d{1,2}:\d{2}$/.test(String(v || '')) ? String(v) : dflt);
const days = (v: unknown): number[] => (Array.isArray(v) ? v : []).map(Number).filter((d) => d >= 0 && d <= 6);

function cleanTrigger(type: string, c: any) {
  const o: Record<string, unknown> = {};
  if (type === 'stage_change') o.stage_id = str(c?.stage_id);
  if (type === 'task_completed') o.task_template_id = str(c?.task_template_id);
  if (type === 'message_received') {
    o.scope = ['first', 'any', 'keyword'].includes(c?.scope) ? c.scope : 'first';
    if (o.scope === 'keyword') o.keywords = list(c?.keywords, 20);
  }
  if (type === 'conversation_idle') {
    o.idle_mode = c?.idle_mode === 'awaiting_team' ? 'awaiting_team' : 'awaiting_customer';
    o.idle_minutes = num(c?.idle_minutes, 60, 1, 60 * 24 * 30);
    o.max_idle_hours = num(c?.max_idle_hours, 72, 1, 24 * 60);
  }
  if (type === 'appointment_approaching') {
    o.timing = c?.timing === 'hours' ? 'hours' : 'days';
    if (o.timing === 'hours') o.hours_before = num(c?.hours_before, 2, 0, 24 * 30);
    else { o.days_before = num(c?.days_before, 1, 0, 30); o.at_time = hm(c?.at_time, '09:00'); }
  }
  return o;
}

function cleanFilters(f: any) {
  const o: Record<string, unknown> = {};
  if (list(f?.channel_ids).length) o.channel_ids = list(f.channel_ids);
  if (list(f?.sources).length) o.sources = list(f.sources);
  if (str(f?.pipeline_id)) o.pipeline_id = str(f.pipeline_id);
  if (list(f?.stage_ids).length) o.stage_ids = list(f.stage_ids);
  if (list(f?.tags).length) o.tags = list(f.tags);
  const bh = f?.business_hours;
  if (bh && ['inside', 'outside'].includes(bh.mode)) o.business_hours = { mode: bh.mode, start: hm(bh.start, '08:00'), end: hm(bh.end, '18:00'), days: days(bh.days).length ? days(bh.days) : [1, 2, 3, 4, 5] };
  return o;
}

function cleanSteps(steps: any[], prev: any[] = []) {
  return (Array.isArray(steps) ? steps : []).slice(0, 20).map((s, i) => {
    const type = STEP_TYPES.includes(s?.type) ? s.type : 'wait';
    const o: Record<string, unknown> = { id: str(s?.id, 30) || prev[i]?.id || `s${i + 1}`, type };
    if (type === 'send_message') {
      o.template_id = str(s.template_id); o.channel_mode = s.channel_mode === 'specific' ? 'specific' : 'same';
      if (o.channel_mode === 'specific') o.channel_id = str(s.channel_id);
      if (str(s.fallback_template_id)) o.fallback_template_id = str(s.fallback_template_id);
    } else if (type === 'wait') {
      o.amount = num(s.amount, 1, 0, 100000); o.unit = ['minutes', 'hours', 'days'].includes(s.unit) ? s.unit : 'hours';
    } else if (type === 'create_task') {
      o.title = str(s.title, 150); o.description = str(s.description, 1000); o.assignee_id = str(s.assignee_id);
      o.due_in_days = num(s.due_in_days, 1, 0, 365); o.priority = ['low', 'medium', 'high'].includes(s.priority) ? s.priority : 'medium';
    } else if (type === 'move_stage') o.stage_id = str(s.stage_id);
    else if (type === 'assign_owner') o.user_id = str(s.user_id);
    else if (type === 'add_tag') o.tag = str(s.tag, 50);
    return o;
  });
}

function cleanSettings(s: any) {
  const w = s?.send_window;
  return {
    stop_on_reply: !!s?.stop_on_reply, stop_on_human: !!s?.stop_on_human, once_per_contact: !!s?.once_per_contact,
    cooldown_hours: num(s?.cooldown_hours, 0, 0, 24 * 365), on_error: s?.on_error === 'continue' ? 'continue' : 'stop',
    send_window: w?.enabled ? { enabled: true, start: hm(w.start, '08:00'), end: hm(w.end, '20:00'), days: days(w.days).length ? days(w.days) : [1, 2, 3, 4, 5, 6] } : { enabled: false },
  };
}

async function lookups(b: any, clinicId: string): Promise<RuleLookups> {
  const [tpls, chans, stages] = await Promise.all([
    b.entities.MessageTemplate.filter({ clinic_id: clinicId }, '-created_date', 500),
    b.entities.MessagingChannel.filter({ clinic_id: clinicId }),
    b.entities.PipelineStage.filter({ clinic_id: clinicId }, 'order', 1000),
  ]);
  return {
    templates: Object.fromEntries(tpls.map((t: any) => [t.id, t])),
    channels: Object.fromEntries(chans.filter((c: any) => c.status !== 'disconnected').map((c: any) => [c.id, c])),
    stageIds: new Set(stages.map((s: any) => s.id)),
  };
}

export async function autoSave(b: any, clinicId: string, input: any) {
  const cur = input.id ? await b.entities.Automation.get(String(input.id)).catch(() => null) : null;
  if (input.id && (!cur || cur.clinic_id !== clinicId)) throw new CoreError('not_found', 'Automação não encontrada.');
  const type = TRIGGERS.includes(input.trigger_type) ? input.trigger_type : '';
  const data = {
    name: str(input.name, 120), description: str(input.description, 500), trigger_type: type,
    trigger_config: cleanTrigger(type, input.trigger_config), filters: cleanFilters(input.filters),
    steps: cleanSteps(input.steps, cur?.steps), settings: cleanSettings(input.settings),
    enabled: !!input.enabled, action_type: 'flow', version: 2,
  };
  const lk = await lookups(b, clinicId);
  const { errors, warnings } = validateRule(data, lk);
  if (data.enabled && errors.length) throw new CoreError('invalid_rule', errors.join(' '));
  if (!data.name) throw new CoreError('invalid_rule', 'Dê um nome à automação.');
  if (!type) throw new CoreError('invalid_rule', 'Escolha um gatilho.');
  const patch: Record<string, unknown> = { ...data };
  if (data.enabled && !cur?.enabled) patch.activated_at = iso(); // leads antigos não disparam retroativamente
  const rule = cur
    ? await b.entities.Automation.update(cur.id, patch)
    : await b.entities.Automation.create({ ...patch, clinic_id: clinicId, runs: 0, activated_at: data.enabled ? iso() : undefined });
  return { rule, errors, warnings };
}

export async function autoToggle(b: any, clinicId: string, id: string, enabled: boolean) {
  const cur = await b.entities.Automation.get(id).catch(() => null);
  if (!cur || cur.clinic_id !== clinicId) throw new CoreError('not_found', 'Automação não encontrada.');
  if (enabled) {
    const { errors, warnings } = validateRule(cur, await lookups(b, clinicId));
    if (errors.length) throw new CoreError('invalid_rule', errors.join(' '));
    const rule = await b.entities.Automation.update(cur.id, { enabled: true, activated_at: iso() });
    return { rule, errors, warnings };
  }
  return { rule: await b.entities.Automation.update(cur.id, { enabled: false }), errors: [], warnings: [] };
}

export async function autoDelete(b: any, clinicId: string, id: string) {
  const cur = await b.entities.Automation.get(id).catch(() => null);
  if (!cur || cur.clinic_id !== clinicId) throw new CoreError('not_found', 'Automação não encontrada.');
  for (const status of ['waiting', 'running']) {
    for (const r of await b.entities.AutomationRun.filter({ automation_id: id, status })) {
      await b.entities.AutomationRun.update(r.id, { status: 'stopped', finished_at: iso(), claimed_at: null, next_run_at: null, error: 'A automação foi excluída.' });
    }
  }
  await b.entities.Automation.delete(id);
}

// Mostra, com os dados de um lead real, o que cada passo de mensagem enviaria (sem enviar nada).
export async function previewRule(b: any, clinicId: string, input: any) {
  const contact = await b.entities.Contact.get(String(input.contact_id || '')).catch(() => null);
  if (!contact || contact.clinic_id !== clinicId) throw new CoreError('not_found', 'Escolha um lead da empresa para a pré-visualização.');
  const org = await b.entities.Organization.get(clinicId).catch(() => null);
  const stage = contact.stage_id ? await b.entities.PipelineStage.get(contact.stage_id).catch(() => null) : null;
  const members = await b.entities.ClinicMember.filter({ organization_id: clinicId });
  const owner = members.find((m: any) => m.user_id === contact.owner_id);
  const lk = await lookups(b, clinicId);
  const conv = (await b.entities.Conversation.filter({ contact_id: contact.id }))[0];
  const channel = (conv && lk.channels[conv.channel_id]) || Object.values(lk.channels)[0] || null;
  const appointment = input.trigger_type === 'appointment_approaching' ? { date: iso().slice(0, 10), start_time: '14:30', doctor_name: 'Dra. Ana' } : undefined;
  const values = buildValues({ contact, clinicName: org?.name, ownerName: owner?.display_name || owner?.email, stageName: stage?.name, channel, appointment });
  const steps = cleanSteps(input.steps).map((s: any) => {
    if (s.type === 'send_message') {
      const t = lk.templates[s.template_id as string];
      if (!t) return { type: s.type, problem: 'Mensagem não escolhida.' };
      const r = t.kind === 'whatsapp' ? buildWaSendComponents(t, values) : (() => { const x = renderText(t.body, values); return { preview: x.text, missing: x.missing }; })();
      return { type: s.type, name: t.name, kind: t.kind, status: t.status, text: r.preview, missing: r.missing };
    }
    if (s.type === 'create_task') return { type: s.type, text: renderText(String(s.title || ''), values).text };
    return { type: s.type };
  });
  return { contact: { id: contact.id, name: contact.name }, steps, variables: Object.keys(VARIABLES).filter((k) => values[k]).length };
}
