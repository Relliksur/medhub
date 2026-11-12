// Motor de automações: recebe eventos (mensagem, lead novo, mudança de etapa…), cria uma "execução"
// (AutomationRun) por contato e a conduz passo a passo — enviar mensagem, esperar, criar tarefa, mover etapa.
// Esperas e varreduras (conversa parada, agendamentos, leads de formulário) são tocadas por tick(),
// chamado a cada 5 minutos pelo workflow "Automações".
//
// Recebe sempre `b` = base44.asServiceRole, como core.ts, para ser testável com um banco em memória.

import * as core from './core.ts';
import { CoreError } from './core.ts';
import { MetaError, describeMetaError, serviceWindow, DAY, HOUR } from './lib.ts';
import {
  appointmentFireAt, apptStartMs, buildValues, buildWaSendComponents, classifySendError, delayMs, inWindow,
  isOptOut, matchesFilters, matchesTrigger, legacyToSteps, nextWindowOpen, renderText, RETRY_DELAYS_MIN,
} from './autolib.ts';
import { syncClinicTemplates } from './templates.ts';

// ---------- relógio (os testes controlam o tempo) ----------
let clock = () => Date.now();
export const setClock = (fn: (() => number) | null) => { clock = fn || (() => Date.now()); core.setNow(fn); };
const nowMs = () => clock();
const iso = (ms = nowMs()) => new Date(ms).toISOString();

const MAX_DEPTH = 3;           // move_stage dispara stage_change: no máximo 3 encadeamentos
const CLAIM_MS = 10 * 60_000;  // execução "em andamento" há mais que isso é considerada travada
const TICK_LOCK_MS = 60_000;
const IDLE_MAX_HOURS_DEFAULT = 72;
const CRM_STEPS = ['move_stage', 'create_task', 'assign_owner', 'add_tag'];

export interface Budget { sends: number; deadline: number }
const newBudget = (): Budget => ({ sends: 40, deadline: nowMs() + 45_000 });

export interface FireEvent {
  type: string;
  contact_id: string;
  conversation_id?: string;
  channel_id?: string;
  key: string;                     // identifica o disparo: o mesmo (automação, key) nunca executa duas vezes
  data?: Record<string, any>;
  depth?: number;
  rule_id?: string;                // varredores disparam uma automação específica
}
export interface FireResult { started: number; changed: boolean; runs: string[] }

// ---------- caches por chamada ----------
interface Cache { clinic: Map<string, any>; members: Map<string, any[]>; stages: Map<string, any>; channels: Map<string, any>; rules: Map<string, any[]> }
const newCache = (): Cache => ({ clinic: new Map(), members: new Map(), stages: new Map(), channels: new Map(), rules: new Map() });

async function clinicName(b: any, id: string, c: Cache) {
  if (!c.clinic.has(id)) c.clinic.set(id, (await b.entities.Organization.get(id).catch(() => null))?.name || '');
  return c.clinic.get(id);
}
async function ownerName(b: any, clinicId: string, ownerId: string | undefined, c: Cache) {
  if (!ownerId) return '';
  if (!c.members.has(clinicId)) c.members.set(clinicId, await b.entities.ClinicMember.filter({ organization_id: clinicId }).catch(() => []));
  const m = c.members.get(clinicId)!.find((x: any) => x.user_id === ownerId);
  return m?.display_name || m?.email || '';
}
async function stageOf(b: any, id: string | undefined, c: Cache) {
  if (!id) return null;
  if (!c.stages.has(id)) c.stages.set(id, await b.entities.PipelineStage.get(id).catch(() => null));
  return c.stages.get(id);
}
async function channelOf(b: any, id: string | undefined, c: Cache) {
  if (!id) return null;
  if (!c.channels.has(id)) c.channels.set(id, await b.entities.MessagingChannel.get(id).catch(() => null));
  return c.channels.get(id);
}

const histEntry = (event: string, details: string, who: string) => ({ event, date: iso(), details, user_id: null, user_name: who });

// ---------- regras: leitura e migração do formato antigo ----------

export async function migrateRule(b: any, rule: any) {
  if (Array.isArray(rule.steps) && rule.steps.length) return rule;
  const steps = legacyToSteps(rule);
  const patch = {
    steps, version: 2, action_type: 'flow', filters: rule.filters || {}, settings: rule.settings || {},
    activated_at: rule.activated_at || rule.created_date || iso(),
  };
  return b.entities.Automation.update(rule.id, patch);
}

async function loadRules(b: any, clinicId: string, type: string, cache: Cache) {
  const k = `${clinicId}:${type}`;
  if (!cache.rules.has(k)) {
    const list = await b.entities.Automation.filter({ clinic_id: clinicId, trigger_type: type, enabled: true });
    const out: any[] = [];
    for (const r of list) out.push(await migrateRule(b, r));
    cache.rules.set(k, out);
  }
  return cache.rules.get(k)!;
}

// ---------- disparo de eventos ----------

export async function fireEvent(b: any, clinicId: string, ev: FireEvent, budget = newBudget(), cache = newCache()): Promise<FireResult> {
  const res: FireResult = { started: 0, changed: false, runs: [] };
  const depth = ev.depth || 0;
  if (depth > MAX_DEPTH) return res;
  const rules = (await loadRules(b, clinicId, ev.type, cache)).filter((r) => !ev.rule_id || r.id === ev.rule_id);
  if (!rules.length) return res;

  const contact = await b.entities.Contact.get(ev.contact_id).catch(() => null);
  if (!contact || contact.clinic_id !== clinicId || contact.deleted_at) return res;
  const conversation = ev.conversation_id ? await b.entities.Conversation.get(ev.conversation_id).catch(() => null) : null;
  const channel = (await channelOf(b, ev.channel_id || conversation?.channel_id, cache)) || null;

  for (const rule of rules) {
    const ctx = { type: ev.type, contact, channel, conversation, data: ev.data };
    // lead novo só vale para quem chegou depois de a automação ser ativada (não dispara para a base antiga)
    if (ev.type === 'new_lead' && ev.data?.ts && new Date(ev.data.ts).getTime() < new Date(rule.activated_at || rule.created_date).getTime()) continue;
    if (!matchesTrigger(rule, ctx) || !matchesFilters(rule.filters, ctx, nowMs())) continue;
    const run = await startRun(b, rule, contact, conversation, channel, ev, depth);
    if (!run) continue;
    res.started++; res.runs.push(run.id);
    const r = await advance(b, run, rule, budget, cache);
    if (r.changed) res.changed = true;
  }
  return res;
}

async function startRun(b: any, rule: any, contact: any, conv: any, channel: any, ev: FireEvent, depth: number) {
  const prior = await b.entities.AutomationRun.filter({ automation_id: rule.id, contact_id: contact.id });
  if (prior.some((r: any) => r.trigger_key === ev.key)) return null;
  const s = rule.settings || {};
  if (s.once_per_contact && prior.length) return null;
  const cool = Number(s.cooldown_hours) > 0 ? Number(s.cooldown_hours) * HOUR : 0;
  if (cool && prior.some((r: any) => nowMs() - new Date(r.started_at || r.created_date).getTime() < cool)) return null;

  const t = iso();
  const trigTs = ev.data?.ts ? new Date(ev.data.ts).getTime() : nowMs();
  const mine = await b.entities.AutomationRun.create({
    clinic_id: rule.clinic_id, automation_id: rule.id, automation_name: rule.name, contact_id: contact.id,
    contact_name: contact.name || '', conversation_id: conv?.id, channel_id: channel?.id,
    trigger_type: ev.type, trigger_key: ev.key, status: 'running', step_index: 0, attempts: 0,
    started_at: t, claimed_at: t, log: [],
    context: { ...(ev.data || {}), depth, baseline_inbound_at: iso(trigTs) },
  });
  // Dois disparos simultâneos do mesmo evento: o mais antigo vence, o nosso é descartado.
  const same = await b.entities.AutomationRun.filter({ automation_id: rule.id, trigger_key: ev.key });
  if (same.length > 1) {
    same.sort((x: any, y: any) => String(x.created_date).localeCompare(String(y.created_date)) || String(x.id).localeCompare(String(y.id)));
    if (same[0].id !== mine.id) { await b.entities.AutomationRun.delete(mine.id); return null; }
  }
  const runs = (Number(rule.runs) || 0) + 1;
  await b.entities.Automation.update(rule.id, { runs, last_run_at: t });
  rule.runs = runs;
  return mine;
}

// ---------- execução passo a passo ----------

interface StepResult { outcome: 'ok' | 'skip' | 'retry' | 'fail'; message: string; touchedCrm?: boolean }

async function finish(b: any, run: any, status: 'completed' | 'stopped' | 'failed', log: any[], note?: string) {
  if (note) log.push({ at: iso(), step: (run.step_index || 0) + 1, type: 'fim', outcome: status === 'completed' ? 'ok' : 'skip', message: note });
  await b.entities.AutomationRun.update(run.id, {
    status, finished_at: iso(), log, claimed_at: null, next_run_at: null, error: status === 'failed' ? note || '' : '',
  });
}

export async function advance(b: any, run: any, ruleIn: any | null, budget: Budget, cache: Cache): Promise<{ changed: boolean }> {
  let changed = false;
  const log: any[] = [...(run.log || [])];
  const rule = ruleIn || (await b.entities.Automation.get(run.automation_id).catch(() => null));
  if (!rule) { await finish(b, run, 'stopped', log, 'A automação foi excluída.'); return { changed }; }
  if (!rule.enabled) { await finish(b, run, 'stopped', log, 'A automação foi desativada.'); return { changed }; }
  const contact = await b.entities.Contact.get(run.contact_id).catch(() => null);
  if (!contact || contact.deleted_at) { await finish(b, run, 'stopped', log, 'O contato foi excluído.'); return { changed }; }

  const steps: any[] = rule.steps || [];
  let i = Number(run.step_index) || 0;
  let attempts = Number(run.attempts) || 0;

  while (i < steps.length) {
    const why = await stopReason(b, rule, run, contact);
    if (why) { run.step_index = i; await finish(b, run, 'stopped', log, why); return { changed }; }

    const step = steps[i];
    const n = i + 1;

    if (step.type === 'wait') {
      const next = nowMs() + delayMs(step.amount, step.unit);
      log.push({ at: iso(), step: n, type: 'wait', outcome: 'ok', message: `Aguardando até ${iso(next)}.` });
      await b.entities.AutomationRun.update(run.id, { status: 'waiting', step_index: i + 1, attempts: 0, next_run_at: iso(next), log, claimed_at: null });
      return { changed };
    }

    if (step.type === 'send_message') {
      const win = rule.settings?.send_window;
      if (win?.enabled && !inWindow(nowMs(), win)) {
        const next = nextWindowOpen(nowMs(), win);
        if (!log.length || log[log.length - 1].type !== 'janela') log.push({ at: iso(), step: n, type: 'janela', outcome: 'skip', message: `Fora do horário de envio; segue em ${iso(next)}.` });
        await b.entities.AutomationRun.update(run.id, { status: 'waiting', step_index: i, attempts, next_run_at: iso(next), log, claimed_at: null });
        return { changed };
      }
      if (budget.sends <= 0 || nowMs() > budget.deadline) {
        await b.entities.AutomationRun.update(run.id, { status: 'waiting', step_index: i, attempts, next_run_at: iso(nowMs() + 5 * 60_000), log, claimed_at: null });
        return { changed };
      }
    }

    let r: StepResult;
    try {
      r = await execStep(b, rule, run, contact, step, budget, cache);
    } catch (e) {
      r = describeFailure(e);
    }
    if (r.touchedCrm) changed = true;

    if (r.outcome === 'retry') {
      if (attempts < RETRY_DELAYS_MIN.length) {
        const next = nowMs() + RETRY_DELAYS_MIN[attempts] * 60_000;
        log.push({ at: iso(), step: n, type: step.type, outcome: 'retry', message: `${r.message} Nova tentativa em ${RETRY_DELAYS_MIN[attempts]} min.` });
        await b.entities.AutomationRun.update(run.id, { status: 'waiting', step_index: i, attempts: attempts + 1, next_run_at: iso(next), log, claimed_at: null });
        return { changed };
      }
      r = { outcome: 'fail', message: `${r.message} (esgotadas as tentativas)` };
    }

    log.push({ at: iso(), step: n, type: step.type, outcome: r.outcome, message: r.message });
    if (r.outcome === 'fail' && rule.settings?.on_error !== 'continue') {
      run.step_index = i;
      await finish(b, run, 'failed', log, r.message);
      return { changed };
    }
    i++; attempts = 0;
    run.step_index = i;
    // grava o progresso a cada passo: se a função cair no meio, não repete o que já foi feito
    await b.entities.AutomationRun.update(run.id, { step_index: i, attempts: 0, log, claimed_at: iso() });
  }
  await finish(b, run, 'completed', log, 'Fluxo concluído.');
  return { changed };
}

function describeFailure(e: unknown): StepResult {
  if (e instanceof MetaError) {
    const cls = classifySendError({ code: e.code, status: e.status });
    return { outcome: cls, message: describeMetaError(e) };
  }
  if (e instanceof CoreError) {
    const cls = classifySendError({ code: e.code });
    return { outcome: cls, message: e.message };
  }
  return { outcome: 'fail', message: String((e as Error)?.message || 'Erro inesperado.').slice(0, 300) };
}

async function stopReason(b: any, rule: any, run: any, contact: any): Promise<string | null> {
  const s = rule.settings || {};
  if (!s.stop_on_reply && !s.stop_on_human) return null;
  const convs = run.conversation_id
    ? [await b.entities.Conversation.get(run.conversation_id).catch(() => null)].filter(Boolean)
    : await b.entities.Conversation.filter({ contact_id: contact.id });
  if (s.stop_on_reply) {
    const base = new Date(run.context?.baseline_inbound_at || run.started_at).getTime() + 1000;
    if (convs.some((c: any) => c.last_inbound_at && new Date(c.last_inbound_at).getTime() > base)) return 'Interrompido: o cliente respondeu.';
  }
  if (s.stop_on_human) {
    const since = new Date(run.started_at).getTime();
    for (const c of convs) {
      const outs = await b.entities.Message.filter({ conversation_id: c.id, direction: 'out' }, '-timestamp', 10);
      if (outs.some((m: any) => new Date(m.timestamp).getTime() > since && !String(m.sender_id || '').startsWith('automation:'))) {
        return 'Interrompido: a equipe assumiu a conversa.';
      }
    }
  }
  return null;
}

async function execStep(b: any, rule: any, run: any, contact: any, step: any, budget: Budget, cache: Cache): Promise<StepResult> {
  const who = `Automação: ${rule.name}`;
  const clinicId = rule.clinic_id;
  const appt = run.context?.appointment;

  if (step.type === 'send_message') return sendStep(b, rule, run, contact, step, budget, cache);

  if (step.type === 'create_task') {
    const channel = await channelOf(b, run.channel_id, cache);
    const vals = buildValues({
      contact, clinicName: await clinicName(b, clinicId, cache), ownerName: await ownerName(b, clinicId, contact.owner_id, cache),
      stageName: (await stageOf(b, contact.stage_id, cache))?.name, channel, appointment: appt,
    });
    const title = renderText(step.title || 'Tarefa de automação', vals).text;
    const fallbackDesc = appt ? `Consulta de ${contact.name || appt.patient_name || 'paciente'} em ${appt.date} às ${appt.start_time || ''}` : `Disparada automaticamente para o lead ${contact.name}`;
    const description = step.description ? renderText(step.description, vals).text : fallbackDesc;
    const due = appt ? apptStartMs(appt) : nowMs() + Math.max(0, Number(step.due_in_days ?? 1)) * DAY;
    const task: Record<string, unknown> = {
      clinic_id: clinicId, lead_id: contact.id, title, description,
      due_date: iso(isNaN(due) ? nowMs() : due), priority: step.priority || 'medium',
      assignee_id: appt ? (step.assignee_id || appt.doctor_id || contact.owner_id || null) : (step.assignee_id || contact.owner_id || null), status: 'pending',
    };
    if (appt) task.patient_id = contact.id;
    await b.entities.Task.create(task);
    return { outcome: 'ok', message: `Tarefa criada: ${title}`, touchedCrm: true };
  }

  if (step.type === 'move_stage') {
    const r = await moveStage(b, contact, step.stage_id, who, Number(run.context?.depth) || 0, run.id, cache);
    return { outcome: r.moved ? 'ok' : 'skip', message: r.message, touchedCrm: r.moved };
  }

  if (step.type === 'assign_owner') {
    await b.entities.Contact.update(contact.id, {
      owner_id: step.user_id,
      history: [...(contact.history || []), histEntry('Responsável alterado', `Definido pela automação “${rule.name}”.`, who)],
    });
    const convs = await b.entities.Conversation.filter({ contact_id: contact.id });
    for (const c of convs) if (c.status !== 'closed') await b.entities.Conversation.update(c.id, { assigned_to: step.user_id });
    contact.owner_id = step.user_id;
    return { outcome: 'ok', message: 'Responsável definido.', touchedCrm: true };
  }

  if (step.type === 'add_tag') {
    const tag = String(step.tag || '').trim();
    const tags: string[] = contact.tags || [];
    if (tags.includes(tag)) return { outcome: 'skip', message: `Já tinha a tag “${tag}”.` };
    await b.entities.Contact.update(contact.id, {
      tags: [...tags, tag],
      history: [...(contact.history || []), histEntry('Tag adicionada', `“${tag}” pela automação “${rule.name}”.`, who)],
    });
    contact.tags = [...tags, tag];
    return { outcome: 'ok', message: `Tag “${tag}” adicionada.`, touchedCrm: true };
  }
  return { outcome: 'fail', message: `Passo desconhecido: ${step.type}` };
}

// Equivalente, no servidor, ao crmStore.moveContact: tarefas da etapa que saiu são concluídas e as
// da etapa nova são criadas (uma vez por modelo); depois dispara a automação "muda de etapa".
async function moveStage(b: any, contact: any, stageId: string, who: string, depth: number, runId: string, cache: Cache) {
  const stage = await stageOf(b, stageId, cache);
  if (!stage || stage.clinic_id !== contact.clinic_id) return { moved: false, message: 'Etapa de destino não encontrada.' };
  if (contact.stage_id === stage.id) return { moved: false, message: 'O lead já estava nesta etapa.' };
  const fromStageId = contact.stage_id;
  const history = [...(contact.history || [])];
  const patch: Record<string, unknown> = { stage_id: stage.id };

  if (stage.pipeline_id !== contact.pipeline_id) {
    const pipe = await b.entities.Pipeline.get(stage.pipeline_id).catch(() => null);
    patch.pipeline_id = stage.pipeline_id;
    patch.entered_date = new Date(nowMs() - 3 * HOUR).toISOString().slice(0, 10);
    if (pipe?.type === 'sales' && contact.type !== 'lead') patch.type = 'lead';
    else if (pipe?.type === 'post_sale' && contact.type !== 'patient') patch.type = 'patient';
    history.push(histEntry(`Movido para o funil “${pipe?.name || ''}”, etapa “${stage.name}”`, '', who));
  } else {
    history.push(histEntry(`Movido para a etapa “${stage.name}”`, '', who));
  }

  const pending = await b.entities.Task.filter({ lead_id: contact.id, status: 'pending' });
  for (const t of pending) {
    if (!t.template_id) continue;
    const tpl = await b.entities.TaskTemplate.get(t.template_id).catch(() => null);
    if (tpl && tpl.stage_id === fromStageId) {
      await b.entities.Task.update(t.id, { status: 'completed', completed_by_name: who });
      history.push(histEntry(`Tarefa concluída automaticamente ao mudar de etapa: “${t.title}”`, '', who));
    }
  }
  patch.history = history;
  await b.entities.Contact.update(contact.id, patch);
  Object.assign(contact, patch);

  const tpls = (await b.entities.TaskTemplate.filter({ pipeline_id: stage.pipeline_id })).filter((t: any) => t.stage_id === stage.id);
  if (tpls.length) {
    const have = new Set((await b.entities.Task.filter({ lead_id: contact.id })).map((t: any) => t.template_id).filter(Boolean));
    for (const tpl of tpls) {
      if (have.has(tpl.id)) continue;
      await b.entities.Task.create({
        clinic_id: contact.clinic_id, lead_id: contact.id, template_id: tpl.id, stage_id: tpl.stage_id, title: tpl.title,
        description: tpl.description || '', due_date: iso(nowMs() + (tpl.due_offset_days || 0) * DAY), priority: tpl.priority || 'medium',
        assignee_id: tpl.assignee_id || contact.owner_id || null, status: 'pending',
      });
    }
  }
  await fireEvent(b, contact.clinic_id, {
    type: 'stage_change', contact_id: contact.id, key: `stage:${contact.id}:${stage.id}:run:${runId}`,
    data: { stage_id: stage.id }, depth: depth + 1,
  }, newBudget(), cache);
  return { moved: true, message: `Movido para “${stage.name}”.` };
}

// ---------- envio de mensagem ----------

async function resolveTarget(b: any, rule: any, run: any, contact: any, step: any, needsWa: boolean, cache: Cache) {
  const channels = (await b.entities.MessagingChannel.filter({ clinic_id: rule.clinic_id })).filter((c: any) => c.status === 'connected');
  const byId = new Map<string, any>(channels.map((c: any) => [c.id, c]));
  const convsOf = async () => (await b.entities.Conversation.filter({ contact_id: contact.id }))
    .sort((a: any, c: any) => String(c.last_message_at || '').localeCompare(String(a.last_message_at || '')));

  if (step.channel_mode === 'specific') {
    const ch = byId.get(step.channel_id);
    if (!ch) throw new CoreError('channel_off', 'A conta escolhida neste passo está desconectada.');
    const conv = (await convsOf()).find((c: any) => c.channel_id === ch.id) || null;
    return { ch, conv };
  }
  const convs = await convsOf();
  const preferred = run.conversation_id ? convs.find((c: any) => c.id === run.conversation_id) : null;
  const usable = convs.filter((c: any) => byId.has(c.channel_id) && (!needsWa || byId.get(c.channel_id).type === 'whatsapp'));
  const inScope = (c: any) => !rule.filters?.channel_ids?.length || rule.filters.channel_ids.includes(c.channel_id);
  const conv = (preferred && usable.includes(preferred) ? preferred : null) || usable.find(inScope) || usable[0] || null;
  if (conv) return { ch: byId.get(conv.channel_id), conv };

  // contato sem conversa (lead de formulário, agendamento…): só o WhatsApp consegue começar uma
  const was = channels.filter((c: any) => c.type === 'whatsapp');
  const wanted = (rule.filters?.channel_ids || []).map((id: string) => byId.get(id)).filter((c: any) => c?.type === 'whatsapp');
  const ch = wanted[0] || was.find((c: any) => c.id === contact.source_channel_id) || was[0] || null;
  return { ch, conv: null };
}

async function sendStep(b: any, rule: any, run: any, contact: any, step: any, budget: Budget, cache: Cache): Promise<StepResult> {
  if (contact.opted_out) return { outcome: 'skip', message: 'O contato pediu para não receber mensagens automáticas.' };
  const tpl = await b.entities.MessageTemplate.get(step.template_id).catch(() => null);
  if (!tpl || tpl.clinic_id !== rule.clinic_id) return { outcome: 'fail', message: 'A mensagem deste passo foi excluída.' };
  const fb = step.fallback_template_id ? await b.entities.MessageTemplate.get(step.fallback_template_id).catch(() => null) : null;

  let { ch, conv } = await resolveTarget(b, rule, run, contact, step, tpl.kind === 'whatsapp', cache);
  const sender = { id: `automation:${rule.id}`, name: `Automação: ${rule.name}` };
  const automation = { id: rule.id, name: rule.name };

  const valuesFor = async (channel: any) => buildValues({
    contact, clinicName: await clinicName(b, rule.clinic_id, cache), ownerName: await ownerName(b, rule.clinic_id, contact.owner_id, cache),
    stageName: (await stageOf(b, contact.stage_id, cache))?.name, channel, appointment: run.context?.appointment,
  });

  // modelo oficial do WhatsApp (principal ou alternativo)
  const sendWaTemplate = async (t: any): Promise<StepResult> => {
    if (t.status !== 'approved') return { outcome: 'fail', message: `O modelo “${t.name}” não está aprovado pela Meta (${t.status}).` };
    let wa = ch && ch.type === 'whatsapp' ? ch : null;
    let wconv = conv && conv.channel_id === wa?.id ? conv : null;
    if (!wa) {
      const t2 = await resolveTarget(b, rule, run, contact, { channel_mode: step.channel_mode, channel_id: step.channel_id }, true, cache);
      if (t2.ch && t2.ch.type === 'whatsapp') { wa = t2.ch; wconv = t2.conv; }
    }
    if (!wa) return { outcome: 'skip', message: 'Sem número de WhatsApp conectado para enviar o modelo.' };
    const { components, missing, preview } = buildWaSendComponents(t, await valuesFor(wa));
    if (missing.length) return { outcome: 'fail', message: `Faltam dados do contato para o modelo: ${missing.join(', ')}.` };
    const template = { name: t.wa_name, language: t.language || 'pt_BR', components, preview };
    const out = wconv
      ? await core.sendOnConversation(b, wconv, { template, sender, automation })
      : (await core.startConversation(b, { channel_id: wa.id, contact_id: contact.id, template, sender, automation })).message;
    budget.sends--;
    await b.entities.AutomationRun.update(run.id, { channel_id: wa.id, conversation_id: out.conversation_id });
    return { outcome: 'ok', message: `Modelo “${t.name}” enviado por ${wa.label || wa.display_phone || wa.name}.` };
  };

  if (tpl.kind === 'whatsapp') return sendWaTemplate(tpl);

  // texto livre: só dentro da janela de resposta do canal
  const win = ch && conv ? serviceWindow(ch.type, conv.last_inbound_at, nowMs()) : null;
  // A tag de atendimento humano (7 dias) é só para respostas de pessoas: automação só usa a janela normal.
  if (ch && conv && win?.open && win.mode === 'free') {
    const { text, missing } = renderText(tpl.body, await valuesFor(ch));
    if (missing.length) return { outcome: 'fail', message: `Faltam dados do contato para a mensagem: ${missing.join(', ')}.` };
    const msg = await core.sendOnConversation(b, conv, { text, sender, automation });
    budget.sends--;
    await b.entities.AutomationRun.update(run.id, { channel_id: ch.id, conversation_id: msg.conversation_id });
    return { outcome: 'ok', message: `Mensagem enviada por ${ch.label || ch.display_phone || (ch.username ? '@' + ch.username : ch.name)}.` };
  }
  if (fb) {
    if (fb.kind !== 'whatsapp') return { outcome: 'fail', message: 'O modelo alternativo precisa ser um modelo oficial do WhatsApp.' };
    const r = await sendWaTemplate(fb);
    return r.outcome === 'ok' ? { ...r, message: `Janela fechada; ${r.message}` } : r;
  }
  return {
    outcome: 'skip',
    message: conv ? 'A janela de resposta de 24 h deste canal está fechada e não há modelo alternativo (a janela de 7 dias é só para atendimento humano).' : 'O contato ainda não conversou por nenhum canal; texto livre só pode ser enviado depois que ele escrever.',
  };
}

// ---------- opt-out (o cliente pediu para sair) ----------

export async function applyOptOut(b: any, contact: any) {
  if (contact.opted_out) return;
  await b.entities.Contact.update(contact.id, {
    opted_out: true, opted_out_at: iso(),
    history: [...(contact.history || []), histEntry('Pediu para não receber mensagens automáticas', 'Detectado na mensagem do cliente.', 'Atendimento')],
  });
  for (const status of ['waiting', 'running']) {
    for (const r of await b.entities.AutomationRun.filter({ contact_id: contact.id, status })) {
      await finish(b, r, 'stopped', [...(r.log || [])], 'Interrompido: o cliente pediu para não receber mensagens.');
    }
  }
}

// Chamado pelo webhook depois de gravar uma mensagem recebida.
export async function onInbound(b: any, info: {
  channel: any; conversation: any; contact_id: string; mid: string; text: string; msg_type: string; ts: number;
  createdContact: boolean; createdConversation: boolean;
}) {
  const clinicId = info.channel.clinic_id;
  const contact = await b.entities.Contact.get(info.contact_id).catch(() => null);
  if (!contact) return;
  if (isOptOut(info.text)) { await applyOptOut(b, contact); return; }
  const base = { contact_id: info.contact_id, conversation_id: info.conversation.id, channel_id: info.channel.id };
  const budget = newBudget(); const cache = newCache();
  if (info.createdContact) await fireEvent(b, clinicId, { ...base, type: 'new_lead', key: `lead:${info.contact_id}`, data: { ts: info.ts } }, budget, cache);
  await fireEvent(b, clinicId, {
    ...base, type: 'message_received', key: `msg:${info.mid}`,
    data: { text: info.text, msg_type: info.msg_type, is_first: info.createdConversation, ts: info.ts },
  }, budget, cache);
}

// ---------- varredores (tick) ----------

async function scanNewLeads(b: any, clinicId: string, rules: any[], budget: Budget, cache: Cache) {
  const since = Math.min(...rules.map((r) => new Date(r.activated_at || r.created_date).getTime()));
  const contacts = await b.entities.Contact.filter({ clinic_id: clinicId }, '-created_date', 200);
  // contatos que todas as regras já processaram não precisam nem ser relidos
  const done = new Map<string, Set<string>>();
  for (const r of rules) {
    done.set(r.id, new Set((await b.entities.AutomationRun.filter({ automation_id: r.id }, '-created_date', 1000)).map((x: any) => x.trigger_key)));
  }
  let started = 0;
  for (const c of contacts) {
    if (c.deleted_at || new Date(c.created_date).getTime() < since) continue;
    if (rules.every((r) => done.get(r.id)!.has(`lead:${c.id}`))) continue;
    if (nowMs() > budget.deadline) break;
    const r = await fireEvent(b, clinicId, { type: 'new_lead', contact_id: c.id, key: `lead:${c.id}`, data: { ts: c.created_date } }, budget, cache);
    started += r.started;
  }
  return started;
}

async function scanIdle(b: any, clinicId: string, rules: any[], budget: Budget, cache: Cache) {
  const convs = await b.entities.Conversation.filter({ clinic_id: clinicId, status: 'open' }, '-last_message_at', 300);
  let started = 0;
  for (const rule of rules) {
    const cfg = rule.trigger_config || {};
    const idleMs = Math.max(1, Number(cfg.idle_minutes) || 0) * 60_000;
    const maxMs = Math.max(1, Number(cfg.max_idle_hours) || IDLE_MAX_HOURS_DEFAULT) * HOUR;
    const floor = new Date(rule.activated_at || rule.created_date).getTime();
    const toTeam = cfg.idle_mode === 'awaiting_team';
    for (const c of convs) {
      if (nowMs() > budget.deadline) return started;
      const last = new Date(c.last_message_at || 0).getTime();
      if (!last || nowMs() - last < idleMs || nowMs() - last > maxMs || last < floor) continue;
      if (toTeam ? c.last_direction !== 'in' || !(Number(c.unread_count) > 0) : c.last_direction !== 'out') continue;
      if (!toTeam) {
        const lastMsg = (await b.entities.Message.filter({ conversation_id: c.id }, '-timestamp', 1))[0];
        if (lastMsg?.sender_id === `automation:${rule.id}`) continue; // não conversa sozinha em loop
      }
      const r = await fireEvent(b, clinicId, {
        type: 'conversation_idle', contact_id: c.contact_id, conversation_id: c.id, channel_id: c.channel_id,
        key: `idle:${c.id}:${c.last_message_at}`, rule_id: rule.id, data: { mode: toTeam ? 'team' : 'customer', ts: c.last_message_at },
      }, budget, cache);
      started += r.started;
    }
  }
  return started;
}

async function scanAppointments(b: any, clinicId: string, rules: any[], budget: Budget, cache: Cache) {
  const appts = (await b.entities.Appointment.filter({ clinic_id: clinicId }, '-date', 500))
    .filter((a: any) => ['scheduled', 'confirmed'].includes(a.status));
  let started = 0;
  for (const rule of rules) {
    for (const a of appts) {
      if (nowMs() > budget.deadline) return started;
      const at = appointmentFireAt(rule.trigger_config, a);
      const start = apptStartMs(a);
      if (isNaN(at) || at > nowMs() || nowMs() - at > 12 * HOUR || start < nowMs() - HOUR) continue;
      if (!a.patient_id) continue;
      const r = await fireEvent(b, clinicId, {
        type: 'appointment_approaching', contact_id: a.patient_id, key: `appt:${a.id}:${a.date}T${a.start_time}`, rule_id: rule.id,
        data: { appointment: { id: a.id, date: a.date, start_time: a.start_time, doctor_id: a.doctor_id, doctor_name: a.doctor_name, patient_name: a.patient_name } },
      }, budget, cache);
      started += r.started;
    }
  }
  return started;
}

async function takeTickLock(b: any) {
  const rows = await b.entities.ChannelSecret.filter({ owner_type: 'system', owner_id: 'automation_tick', kind: 'lock' });
  const cur = rows[0];
  if (cur && nowMs() - new Date(cur.value).getTime() < TICK_LOCK_MS) return false;
  const value = iso();
  if (cur) await b.entities.ChannelSecret.update(cur.id, { value });
  else await b.entities.ChannelSecret.create({ clinic_id: 'system', owner_type: 'system', owner_id: 'automation_tick', kind: 'lock', value });
  return true;
}

export async function tick(b: any) {
  if (!(await takeTickLock(b))) return { ok: true, skipped: 'throttled' };
  const budget = newBudget(); const cache = newCache();
  const out: Record<string, number> = { resumed: 0, new_leads: 0, idle: 0, appointments: 0, templates_synced: 0 };

  // 1) retoma execuções que estavam esperando (e destrava as que ficaram "em andamento" por queda)
  const waiting = await b.entities.AutomationRun.filter({ status: 'waiting' }, 'next_run_at', 300);
  const stuck = (await b.entities.AutomationRun.filter({ status: 'running' }, 'created_date', 500))
    .filter((r: any) => nowMs() - new Date(r.claimed_at || r.started_at || 0).getTime() > CLAIM_MS);
  for (const run of [...waiting.filter((r: any) => r.next_run_at && new Date(r.next_run_at).getTime() <= nowMs()), ...stuck]) {
    if (nowMs() > budget.deadline) break;
    await b.entities.AutomationRun.update(run.id, { status: 'running', claimed_at: iso() });
    try { await advance(b, { ...run, status: 'running' }, null, budget, cache); out.resumed++; } catch (e) {
      console.error('automation resume error:', (e as Error)?.message);
      await b.entities.AutomationRun.update(run.id, { status: 'failed', finished_at: iso(), error: String((e as Error)?.message).slice(0, 200), claimed_at: null });
    }
  }

  // 2) varre cada empresa que tem automações ativas de varredura
  const active = (await b.entities.Automation.filter({ enabled: true })).filter((r: any) => !r.deleted_at);
  const byClinic = new Map<string, any[]>();
  for (const r of active) {
    const m = await migrateRule(b, r);
    (byClinic.get(m.clinic_id) || byClinic.set(m.clinic_id, []).get(m.clinic_id)!).push(m);
  }
  for (const [clinicId, rules] of byClinic) {
    if (nowMs() > budget.deadline) break;
    try {
      const of = (t: string) => rules.filter((r) => r.trigger_type === t);
      if (of('new_lead').length) out.new_leads += await scanNewLeads(b, clinicId, of('new_lead'), budget, cache);
      if (of('conversation_idle').length) out.idle += await scanIdle(b, clinicId, of('conversation_idle'), budget, cache);
      if (of('appointment_approaching').length) out.appointments += await scanAppointments(b, clinicId, of('appointment_approaching'), budget, cache);
    } catch (e) { console.error('automation scan error:', (e as Error)?.message); }
  }

  // 3) modelos do WhatsApp ainda em análise: confere o status (caso o webhook não tenha chegado)
  try { out.templates_synced = await syncPendingTemplates(b); } catch (e) { console.error('template sync error:', (e as Error)?.message); }
  return { ok: true, ...out };
}

const TEMPLATE_SYNC_EVERY_MS = 10 * 60_000;
async function syncPendingTemplates(b: any) {
  const pend = (await b.entities.MessageTemplate.filter({ kind: 'whatsapp', status: 'pending' }));
  const clinics = new Set<string>();
  for (const t of pend) {
    if (nowMs() - new Date(t.last_synced_at || t.submitted_at || 0).getTime() > TEMPLATE_SYNC_EVERY_MS) clinics.add(t.clinic_id);
  }
  let n = 0;
  for (const id of clinics) n += (await syncClinicTemplates(b, id)).updated;
  return n;
}

export async function cancelRun(b: any, clinicId: string, runId: string) {
  const run = await b.entities.AutomationRun.get(runId).catch(() => null);
  if (!run || run.clinic_id !== clinicId) throw new CoreError('not_found', 'Execução não encontrada.');
  if (!['waiting', 'running'].includes(run.status)) return run;
  await finish(b, run, 'stopped', [...(run.log || [])], 'Cancelado manualmente.');
  return b.entities.AutomationRun.get(runId);
}

// ---------- ação do navegador: stage_change / task_completed ----------

export async function clientEvent(b: any, clinicId: string, input: { type: string; contact_id: string; stage_id?: string; template_id?: string; event_id?: string }) {
  if (!['stage_change', 'task_completed'].includes(input.type)) throw new CoreError('bad_event', 'Evento inválido.');
  const id = String(input.event_id || nowMs());
  const key = input.type === 'stage_change' ? `stage:${input.contact_id}:${input.stage_id}:${id}` : `task:${input.contact_id}:${input.template_id}:${id}`;
  return fireEvent(b, clinicId, {
    type: input.type, contact_id: input.contact_id, key, data: { stage_id: input.stage_id, template_id: input.template_id },
  });
}
