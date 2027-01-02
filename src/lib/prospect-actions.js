// Gravações do módulo Prospecção (ligações, envios, agenda). A tela só chama estas funções;
// as regras de decisão (respiro, vagas, desfechos) ficam em calls.js e são testadas lá.
import { base44 } from '@/api/base44Client';
import { afterAnswer, afterNoAnswer, last8, loadOf, pickSlot, stageAfterOutcome, canMoveSend } from '@/lib/calls';
import { addDays, phaseAfter, today } from '@/lib/prospect';
import { antes, efeito } from '@/lib/acoes';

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

// ---------- o que aconteceu (fila do dia e assistente) ----------
// o servidor recalcula estes campos a partir dos toques e só avança: para desfazer é preciso devolvê-los à mão
const RESUMO = ['last_interaction', 'touch_count', 'last_out_date', 'last_in_date', 'last_speaker', 'sdr_last_speech_date', 'sdr_last_speaker'];
const FIM = ['realizado', 'cancelado', 'reagendado', 'no-show'];

/** Grava uma ação e devolve { lead, desfazer }. Se algo falhar no meio, desfaz o que já tinha gravado. */
export async function aplicar(acao, { user, clinicId }) {
  if (acao.tipo === 'novo') {
    const ja = acao.dados.sdr_phone ? await findLeadByPhone(clinicId, acao.dados.sdr_phone) : null;
    if (ja) throw new Error(`Esse telefone já é de ${ja.full_name || ja.name || 'outra ficha'}.`);
    const l = await E().ProspectLead.create({ clinic_id: clinicId, source_type: 'manual', phase: 'sdr', sdr_stage: 'novo', sdr_entry_date: today(), ...acao.dados });
    return { lead: l, desfazer: () => E().ProspectLead.delete(l.id), resumo: 'Ficha criada' };
  }
  // sempre sobre a ficha de agora, não a que estava na tela
  const lead = (await E().ProspectLead.filter({ id: acao.lead.id }, undefined, 1))[0];
  if (!lead) throw new Error('Esta ficha não existe mais.');
  const ef = efeito({ ...acao, lead });
  const by = whoOf(user);
  const volta = [];
  const desfazer = async () => {
    while (volta.length) await volta.pop()();
    await E().ProspectLead.update(lead.id, { ...antes(lead, ef.patch), ...Object.fromEntries(RESUMO.map((k) => [k, lead[k] ?? null])) });
  };
  try {
    if (ef.toque) {
      const { lead: dela, ...t } = ef.toque;
      const criado = await E().ProspectTouch.create({ clinic_id: lead.clinic_id, lead_id: lead.id, date: today(), time: nowHm(), ...t, text: t.text || undefined, account: t.channel === 'instagram' ? lead.accounts?.[0] : undefined, by_who: dela ? 'lead' : by.who, by_label: dela ? undefined : by.label });
      volta.push(() => E().ProspectTouch.delete(criado.id));
    }
    if (Object.keys(ef.patch).length) await E().ProspectLead.update(lead.id, ef.patch);
    if (ef.fecha) {
      const abertos = (await E().AgendaEvent.filter({ lead_id: lead.id, kind: 'reuniao' }, '-date', 20)).filter((e) => !FIM.includes(e.status) && (ef.fecha.todos || e.date <= today()));
      for (const e of abertos) {
        await E().AgendaEvent.update(e.id, { status: ef.fecha.status });
        volta.push(() => E().AgendaEvent.update(e.id, { status: e.status }));
      }
    }
    if (ef.evento) {
      const ev = await E().AgendaEvent.create({ clinic_id: lead.clinic_id, lead_id: lead.id, ...ef.evento });
      volta.push(() => E().AgendaEvent.delete(ev.id));
    }
  } catch (e) { await desfazer().catch(() => {}); throw e; }
  return { lead, desfazer, resumo: ef.resumo };
}

// ---------- faxina (vários de uma vez) ----------
const PEDACO = 200; // fichas por registro de "como estava"
/** 30 fichas por chamada: cabe no limite de consultas por requisição do D1 em qualquer plano. */
async function gravaEmPedacos(l, passo) {
  for (let i = 0; i < l.length; i += 30) { const p = l.slice(i, i + 30); await E().ProspectLead.bulkUpdate(p); passo?.(p.length); }
}

/** Guarda como cada ficha estava ANTES de gravar; é o que permite desfazer por 7 dias, mesmo se a tela fechar no meio. */
export async function aplicarLote({ clinicId, grava, volta, titulo, onProgress, user }) {
  const chave = new Date().toISOString();
  const partes = []; for (let i = 0; i < grava.length; i += PEDACO) partes.push(i);
  const notas = [];
  for (const i of partes) notas.push(await E().OpsNote.create({ clinic_id: clinicId, collection: 'faxina', doc_id: `${chave}|${String(i / PEDACO).padStart(3, '0')}`, data: { titulo, total: grava.length, por: whoOf(user).label, volta: volta.slice(i, i + PEDACO), feito: false } }));
  let ok = 0;
  for (const [k, i] of partes.entries()) {
    await gravaEmPedacos(grava.slice(i, i + PEDACO), (n) => onProgress?.(ok += n));
    await E().OpsNote.update(notas[k].id, { data: { ...notas[k].data, feito: true } });
  }
  return chave;
}

/** Lotes dos últimos 7 dias que ainda podem ser desfeitos, do mais novo ao mais antigo. */
export async function lotesFeitos(clinicIds) {
  const desde = new Date(Date.now() - 7 * 864e5).toISOString();
  const notas = await E().OpsNote.filter({ clinic_id: { $in: clinicIds }, collection: 'faxina', doc_id: { $gte: desde } }, '-doc_id', 200, 0, ['id', 'doc_id', 'data', 'updated_date']);
  const por = new Map();
  for (const n of notas) {
    if (!n.data?.volta || n.data.desfeito) continue;
    const quando = n.doc_id.split('|')[0];
    const l = por.get(quando) || { quando, titulo: n.data.titulo, total: n.data.total, por: n.data.por, inteiro: true, partes: [] };
    l.partes.push(n); l.inteiro = l.inteiro && !!n.data.feito;
    por.set(quando, l);
  }
  return [...por.values()];
}

/** Quem foi mexido depois do lote fica como está: devolve quantas fichas foram puladas por isso. */
export async function desfazerLote(l) {
  let pulou = 0;
  for (const p of l.partes) {
    const ids = p.data.volta.map((v) => v.id);
    const agora = new Map((await E().ProspectLead.filter({ id: { $in: ids } }, undefined, ids.length, 0, ['id', 'updated_date'])).map((x) => [x.id, x.updated_date]));
    const volta = p.data.volta.filter((v) => agora.has(v.id) && (!p.data.feito || agora.get(v.id) <= p.updated_date)); // lote que parou no meio volta inteiro
    pulou += ids.length - volta.length;
    await gravaEmPedacos(volta);
    await E().OpsNote.update(p.id, { data: { ...p.data, desfeito: true } });
  }
  return pulou;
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
