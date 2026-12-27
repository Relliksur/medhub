// Gravações do módulo Prospecção (ligações, envios, agenda). A tela só chama estas funções;
// as regras de decisão (respiro, vagas, desfechos) ficam em calls.js e são testadas lá.
import { base44 } from '@/api/base44Client';
import { afterAnswer, afterNoAnswer, last8, loadOf, pickSlot, stageAfterOutcome, canMoveSend } from '@/lib/calls';
import { addDays, phaseAfter, today } from '@/lib/prospect';

const E = () => base44.entities;
const nowHm = () => new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', hour12: false });
export const errMsg = (e) => e?.response?.data?.message || e?.message || 'Erro inesperado';

/** Chama a função do servidor (voip) e devolve o corpo; erro de negócio vira exceção com a mensagem em português. */
export async function voipCall(action, clinicId, extra = {}) {
  const { data } = await base44.functions.invoke('voip', { action, clinic_id: clinicId, ...extra });
  if (data?.ok === false) throw new Error(data.message || 'Não foi possível concluir.');
  return data;
}

async function touchLead(lead, clinicId, type, text, by) {
  if (!lead?.id) return;
  await E().ProspectTouch.create({ clinic_id: clinicId, lead_id: lead.id, type, date: today(), time: nowHm(), channel: 'whatsapp', text: text || undefined, by_who: by.who, by_label: by.label });
}

/** Lead do Funil pelo telefone (8 últimos dígitos), nos campos de WhatsApp e do SDR. */
export async function findLeadByPhone(clinicId, phone) {
  const t = last8(phone);
  if (!t) return null;
  for (const f of ['whatsapp', 'sdr_phone']) {
    const r = (await E().ProspectLead.filter({ clinic_id: clinicId, [f]: { $regex: `${t}$` } }, undefined, 1))[0];
    if (r) return r;
  }
  return null;
}

export const whoOf = (user) => ({ who: user?.role === 'master' ? 'rubens' : 'equipe', label: user?.display_name || user?.email });

/** Registra uma conversa feita fora do sistema (celular): mensagem nossa ou resposta da pessoa. O resumo da ficha é do servidor. */
export async function logTalk({ lead, channel, direction, text, type, user, account }) {
  const by = whoOf(user);
  const kind = direction === 'in' ? (channel === 'whatsapp' ? 'lead-respondeu' : 'resposta-lead') : type || (channel === 'whatsapp' ? 'wa-followup' : 'msg-followup');
  await E().ProspectTouch.create({
    clinic_id: lead.clinic_id, lead_id: lead.id, type: kind, date: today(), time: nowHm(), channel, account: account || undefined, text: text || undefined,
    by_who: direction === 'in' ? 'lead' : by.who, by_label: direction === 'in' ? undefined : by.label,
  });
  const phase = direction === 'out' && channel === 'instagram' ? phaseAfter(lead.phase, kind) : lead.phase;
  const patch = { ...(phase !== lead.phase ? { phase } : {}), ...(direction === 'out' && channel === 'whatsapp' && lead.sdr_stage === 'novo' ? { sdr_stage: 'cadencia' } : {}) };
  if (Object.keys(patch).length) await E().ProspectLead.update(lead.id, patch);
}

// ---------- fila de ligações ----------
/** Põe um lead na fila no primeiro bloco livre (respeitando o limite por bloco). */
export async function enqueueLead({ clinicId, cfg, queue, lead, name, wa, origin, priority = 2, closer, info, msg, block }) {
  const load = loadOf(queue);
  const slot = pickSlot(load, today(), block || cfg.calls.blocks[0]?.id, cfg.calls);
  return E().CallQueueItem.create({
    clinic_id: clinicId, lead_id: lead?.id, name: name || lead?.full_name || lead?.name, wa: wa || lead?.sdr_phone || lead?.whatsapp, origin, closer, priority,
    status: 'ativo', attempts: 0, blocks: [], next_date: slot.date, next_block: slot.block, position: queue.length + 1, info, msg,
  });
}

/** "Liguei, não atendeu": respiro, follow pendente e, na 6ª, pausa + follow infinito. */
export async function markNoAnswer({ clinicId, cfg, queue, item, date = today(), block, user, channel = 'whatsapp' }) {
  const r = afterNoAnswer(item, { date, block: block || item.next_block }, cfg.calls, loadOf(queue.filter((q) => q.id !== item.id)));
  await E().CallQueueItem.update(item.id, r.patch);
  await E().CallLog.create({
    clinic_id: clinicId, queue_key: item.id, lead_id: item.lead_id, name: item.name, wa: item.wa, origin: item.origin, date, time: nowHm(), block: block || item.next_block,
    channel, result: 'nao-atendeu', outcome: '', follow_pending: !!item.msg, follow_sent: false, by_who: whoOf(user).who,
  });
  if (item.lead_id) {
    const lead = (await E().ProspectLead.filter({ id: item.lead_id }, undefined, 1))[0];
    await touchLead(lead, clinicId, 'lig-tentativa', 'Ligação sem atender', whoOf(user));
    if (lead && r.paused) await E().ProspectLead.update(lead.id, { sdr_stage: 'follow-infinito' });
  }
  return r;
}

/** "Liguei, atendeu": desfecho, estágio do lead e (se agendou) a reunião na agenda. */
export async function markAnswered({ clinicId, cfg, item, outcome, nextDate, nextBlock, meeting, note, logId, date = today(), block, user }) {
  const r = afterAnswer(item, { date, block: block || item.next_block, outcome, nextDate, nextBlock }, cfg.calls);
  await E().CallQueueItem.update(item.id, r.patch);
  const log = { clinic_id: clinicId, queue_key: item.id, lead_id: item.lead_id, name: item.name, wa: item.wa, origin: item.origin, date, block: block || item.next_block, result: 'atendeu', outcome, note: note || undefined, follow_pending: false, by_who: whoOf(user).who };
  if (logId) await E().CallLog.update(logId, { outcome, note: note || undefined, follow_pending: false });
  else await E().CallLog.create({ ...log, time: nowHm(), channel: 'whatsapp' });
  if (item.lead_id) {
    const lead = (await E().ProspectLead.filter({ id: item.lead_id }, undefined, 1))[0];
    if (lead) {
      const patch = { sdr_stage: stageAfterOutcome(outcome, lead.sdr_stage) };
      if (outcome === 'retorno' || outcome === 'conversou') { patch.sdr_next_date = nextDate; patch.sdr_next_action = outcome === 'retorno' ? 'Ligar de novo (combinado)' : 'Seguir a conversa'; }
      if (outcome === 'agendou' && meeting) { patch.sdr_meeting_date = meeting.date; patch.sdr_meeting = { data: meeting.date, hora: meeting.time, closer: meeting.owner, status: 'pendente' }; }
      await E().ProspectLead.update(lead.id, patch);
      if (!logId) await touchLead(lead, clinicId, 'sdr-atendeu', `Ligação atendida${note ? `: ${note}` : ''}`, whoOf(user));
    }
  }
  if (outcome === 'agendou' && meeting) {
    await E().AgendaEvent.create({ clinic_id: clinicId, date: meeting.date, time: meeting.time, end_time: meeting.end_time, owner: meeting.owner, kind: 'reuniao', title: `Reunião · ${item.name || ''}`.trim(), status: 'pendente', lead_id: item.lead_id, notes: 'Só vira confirmada com o "ok" do lead.' });
    base44.functions.invoke('voip', { action: 'prospect_event', clinic_id: clinicId, event: 'meeting.scheduled', data: { lead_id: item.lead_id, date: meeting.date, time: meeting.time, owner: meeting.owner } }).catch(() => {});
  }
  return r;
}

/** Adia o item para o próximo bloco livre (depois do último bloco do dia, vai para o primeiro do dia seguinte). */
export async function postpone({ cfg, queue, item }) {
  const load = loadOf(queue.filter((q) => q.id !== item.id));
  const ids = cfg.calls.blocks.map((b) => b.id);
  const i = Math.max(0, ids.indexOf(item.next_block));
  const wrap = i >= ids.length - 1;
  const base = item.next_date && item.next_date > today() ? item.next_date : today();
  const slot = pickSlot(load, wrap ? addDays(base, 1) : base, wrap ? ids[0] : ids[i + 1], cfg.calls);
  await E().CallQueueItem.update(item.id, { next_date: slot.date, next_block: slot.block });
}

export async function markFollowSent({ log, user }) {
  await E().CallLog.update(log.id, { follow_pending: false, follow_sent: true, follow_sent_at: new Date().toISOString() });
  if (log.lead_id) {
    const lead = (await E().ProspectLead.filter({ id: log.lead_id }, undefined, 1))[0];
    await touchLead(lead, log.clinic_id, 'wa-followup', 'Follow depois da ligação sem atender', whoOf(user));
  }
}

// ---------- diário de envios ----------
export async function openDay(clinicId, day, kind = 'sdr') {
  const found = await E().DayLog.filter({ clinic_id: clinicId, day, kind }, undefined, 1);
  if (found[0]) return found[0];
  return E().DayLog.create({ clinic_id: clinicId, day, kind, title: `Diário ${day}`, payload: { envios: {}, blocos: {}, feito: [], aguardandoRubens: {}, checkpoint: {}, agendamentos: {} } });
}

/** Lê o diário mais novo, aplica a mudança e grava (só o que mudou, sem reescrever às cegas). */
export async function patchDay(id, mutate) {
  const cur = (await E().DayLog.filter({ id }, undefined, 1))[0];
  if (!cur) throw new Error('Diário não encontrado.');
  const next = mutate(JSON.parse(JSON.stringify(cur.payload || {}))) || cur.payload;
  return E().DayLog.update(id, { payload: next });
}

export async function moveSend({ dayId, key, to, user, nota }) {
  return patchDay(dayId, (p) => {
    const s = p.envios?.[key];
    if (!s) throw new Error('Envio não encontrado.');
    if (!canMoveSend(s.status, to)) throw new Error(`Não é possível ir de "${s.status}" para "${to}".`);
    s.status = to; s.por = whoOf(user).label; s.quando = nowHm();
    if (to === 'aprovado') { s.aprovadoPor = whoOf(user).label; s.aprovadoEm = nowHm(); }
    if (nota) s.nota = nota;
    return p;
  });
}

/** Marcou como enviado: registra o toque no lead e atualiza a última fala no SDR. */
export async function sentSend({ clinicId, dayId, key, send, via = 'enviado', user }) {
  await moveSend({ dayId, key, to: via, user });
  const lead = send.leadId ? (await E().ProspectLead.filter({ id: send.leadId }, undefined, 1))[0] : await findLeadByPhone(clinicId, send.wa);
  if (lead) {
    await touchLead(lead, clinicId, 'wa-followup', send.texto, whoOf(user));
    await E().ProspectLead.update(lead.id, { sdr_waiting: true });
  }
}

// ---------- agenda ----------
export async function applyProposal(ev, user) {
  const p = ev.proposal || {};
  await E().AgendaEvent.update(ev.id, { ...(p.date ? { date: p.date } : {}), ...(p.time ? { time: p.time } : {}), ...(p.end_time ? { end_time: p.end_time } : {}), status: p.status || 'confirmado', proposal: null, notes: `${ev.notes || ''}${ev.notes ? ' · ' : ''}proposta aprovada por ${whoOf(user).label}` });
}
