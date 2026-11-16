// Regras da fila de ligações, do diário de envios e da agenda (portadas da skill do SDR).
// Funções puras, usadas pela tela e pelo servidor (webhook do VOIP), e testadas em api/test/calls-engine.test.ts.

import { addDays, today } from './prospect.js';

export const digits = (v) => String(v || '').replace(/\D/g, '');
/** Telefones brasileiros aparecem com e sem o 9 e com/sem 55: compara pelos 8 últimos dígitos. */
export const last8 = (v) => { const d = digits(v); return d.length >= 8 ? d.slice(-8) : ''; };
export const samePhone = (a, b) => { const x = last8(a), y = last8(b); return !!x && x === y; };

// ---------- dias úteis ----------
const dow = (d) => new Date(`${d}T12:00:00`).getDay(); // 0 = domingo
export const isBusinessDay = (d, days = [1, 2, 3, 4, 5]) => days.includes(dow(d));
export function nextBusinessDay(d, days = [1, 2, 3, 4, 5]) {
  let x = d;
  for (let i = 0; i < 14 && !isBusinessDay(x, days); i++) x = addDays(x, 1);
  return x;
}

// ---------- fila de ligações ----------
export const CALL_OUTCOMES = [
  { id: 'agendou', nome: 'Agendou reunião', leaves: true },
  { id: 'retorno', nome: 'Pediu retorno (com data e bloco)', needsDate: true },
  { id: 'conversou', nome: 'Conversou, seguir', needsDate: true },
  { id: 'sem-interesse', nome: 'Sem interesse', leaves: true },
  { id: 'desqualificado', nome: 'Desqualificado', leaves: true },
];

const blockIds = (calls) => (calls?.blocks || []).map((b) => b.id);

/** Quantos itens ativos já estão em cada (dia, bloco). */
export function loadOf(queue) {
  const m = new Map();
  for (const q of queue) {
    if (q.status && q.status !== 'ativo') continue;
    if (!q.next_date || !q.next_block) continue;
    const k = `${q.next_date}|${q.next_block}`;
    m.set(k, (m.get(k) || 0) + 1);
  }
  return m;
}

/**
 * Primeiro (dia, bloco) livre a partir de `fromDate`, começando no bloco preferido e respeitando o limite por bloco.
 * `load` = loadOf(queue); a função reserva a vaga no mapa para encaixar vários itens em sequência.
 */
export function pickSlot(load, fromDate, preferredBlock, calls) {
  const blocks = blockIds(calls);
  const limit = Number(calls?.limit_per_block) || 6;
  let date = nextBusinessDay(fromDate, calls?.business_days);
  let start = Math.max(0, blocks.indexOf(preferredBlock));
  for (let guard = 0; guard < 60; guard++) {
    for (let i = start; i < blocks.length; i++) {
      const k = `${date}|${blocks[i]}`;
      if ((load.get(k) || 0) < limit) { load.set(k, (load.get(k) || 0) + 1); return { date, block: blocks[i] }; }
    }
    date = nextBusinessDay(addDays(date, 1), calls?.business_days);
    start = 0;
  }
  return { date, block: blocks[0] };
}

/** Respiro (dias) depois da n-ésima tentativa sem atender: 1·1·1·2·3·5. */
export const restAfter = (attempts, calls) => {
  const r = calls?.rest_days?.length ? calls.rest_days : [1, 1, 1, 2, 3, 5];
  return r[Math.min(Math.max(attempts, 1), r.length) - 1];
};

const histOf = (item) => (Array.isArray(item.blocks) ? item.blocks : []);

/**
 * Não atendeu: sobe a tentativa, marca o follow pendente e reagenda com respiro, em OUTRO bloco quando der.
 * A 6ª (max_attempts) sem atender pausa o lead (vai para o follow infinito).
 * Devolve { patch, paused }. `load` é o mapa de vagas (loadOf).
 */
export function afterNoAnswer(item, { date, block }, calls, load = new Map()) {
  const attempts = (Number(item.attempts) || 0) + 1;
  const blocks = [...histOf(item), { date, block, result: 'nao-atendeu' }];
  const last = { date, block, result: 'nao-atendeu' };
  if (attempts >= (Number(calls?.max_attempts) || 6)) {
    return { paused: true, patch: { attempts, blocks, last, status: 'pausado', reason: `Não atendeu em ${attempts} tentativas: follow infinito`, next_date: null, next_block: null } };
  }
  const ids = blockIds(calls);
  const other = ids.length > 1 ? ids[(Math.max(0, ids.indexOf(block)) + 1) % ids.length] : block;
  const slot = pickSlot(load, addDays(date, restAfter(attempts, calls)), other, calls);
  return { paused: false, patch: { attempts, blocks, last, status: 'ativo', next_date: slot.date, next_block: slot.block } };
}

/** Atendeu: o desfecho decide se o lead sai da fila ou volta em outra data/bloco. */
export function afterAnswer(item, { date, block, outcome, nextDate, nextBlock }, calls) {
  const o = CALL_OUTCOMES.find((x) => x.id === outcome);
  const blocks = [...histOf(item), { date, block, result: 'atendeu', outcome }];
  const last = { date, block, result: 'atendeu', outcome };
  if (!o) throw new Error('Desfecho inválido');
  if (o.leaves) return { patch: { blocks, last, status: 'saiu', reason: o.nome, next_date: null, next_block: null } };
  if (!nextDate) throw new Error('Informe o dia do próximo contato.');
  return { patch: { blocks, last, status: 'ativo', attempts: 0, next_date: nextDate, next_block: nextBlock || blockIds(calls)[0] } };
}

/** Efeito do desfecho no estágio SDR do lead (campo sdr_stage). */
export function stageAfterOutcome(outcome, current) {
  switch (outcome) {
    case 'agendou': return 'agendado';
    case 'retorno': return 'ligacao-marcada';
    case 'conversou': return 'conversando';
    case 'sem-interesse': return 'perdido';
    case 'desqualificado': return 'desqualificado';
    default: return current;
  }
}

/** Itens ativos de um dia/bloco, MQL (prioridade 1) primeiro. */
export function dueItems(queue, date, block) {
  return queue
    .filter((q) => (!q.status || q.status === 'ativo') && q.next_date && q.next_date <= date && (!block || q.next_block === block))
    .sort((a, b) => (a.priority || 9) - (b.priority || 9) || (a.position || 0) - (b.position || 0));
}

// ---------- ligação vinda do VOIP ----------
/** Evento de fim de chamada → resultado. Chamada atendida precisa durar pelo menos `min` segundos. */
export function callResult({ status, duration }, min = 5) {
  const s = String(status || '').toLowerCase();
  const answered = ['answered', 'completed', 'atendida', 'connected'].includes(s) && Number(duration) >= min;
  return answered ? 'atendeu' : 'nao-atendeu';
}

// ---------- diário de envios (aprovação) ----------
export const SEND_STATUS = {
  proposto: { nome: 'Proposto', tone: 'amber' },
  aprovado: { nome: 'Aprovado', tone: 'blue' },
  enviando: { nome: 'Enviando', tone: 'blue' },
  enviado: { nome: 'Enviado', tone: 'green' },
  'enviado-pelo-celular': { nome: 'Enviado pelo celular', tone: 'green' },
  'falhou-celular': { nome: 'Falhou: mandar do celular', tone: 'red' },
  pulado: { nome: 'Pulado', tone: 'slate' },
  cancelado: { nome: 'Cancelado', tone: 'slate' },
};
const NEXT = {
  proposto: ['aprovado', 'cancelado'],
  aprovado: ['enviando', 'enviado', 'enviado-pelo-celular', 'falhou-celular', 'pulado', 'cancelado'],
  enviando: ['enviado', 'falhou-celular', 'pulado'],
  'falhou-celular': ['enviado-pelo-celular', 'cancelado', 'aprovado'],
};
/** Só se pode ir para estados permitidos (nada de "enviado" sem antes aprovar). */
export const canMoveSend = (from, to) => (NEXT[from] || []).includes(to);

/** Texto do envio vira balões (cada " / " é uma mensagem). */
export const sendBubbles = (text) => String(text || '').split(/\s+\/\s+/).map((s) => s.trim()).filter(Boolean);

/** Ordem de exibição: o que precisa de ação primeiro, pelo horário previsto. */
export function sortSends(entries) {
  const rank = { 'falhou-celular': 0, proposto: 1, aprovado: 2, enviando: 3, enviado: 4, 'enviado-pelo-celular': 4, pulado: 5, cancelado: 6 };
  return [...entries].sort(([, a], [, b]) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || String(a.previsto || '').localeCompare(String(b.previsto || '')));
}

export const dayKey = (d = today()) => d;

// ---------- agenda ----------
const toMin = (hm) => { const [h, m] = String(hm || '').split(':').map(Number); return Number.isFinite(h) ? h * 60 + (m || 0) : null; };
export const eventRange = (e) => { const a = toMin(e.time); if (a == null) return null; const b = toMin(e.end_time); return [a, b != null && b > a ? b : a + 30]; };
const ACTIVE_EVENT = (e) => !['cancelado', 'reagendado'].includes(e.status);

/** Eventos do mesmo dia que batem com o intervalo de `cand` (para o mesmo dono ou donos ligados, ex.: ARCO bloqueia o Rubens). */
export function agendaConflicts(events, cand, owners = []) {
  const r = eventRange(cand);
  if (!r) return [];
  const also = owners.find((o) => o.key === cand.owner)?.also || [];
  const keys = new Set([cand.owner, ...also]);
  return events.filter((e) => e.id !== cand.id && e.date === cand.date && keys.has(e.owner) && ACTIVE_EVENT(e) && e.kind !== 'ligacao').filter((e) => {
    const x = eventRange(e);
    return x && x[0] < r[1] && r[0] < x[1];
  });
}

/** Pares de eventos que se sobrepõem no mesmo dia e dono (aviso na tela). */
export function allConflicts(events, owners = []) {
  const out = [];
  const list = events.filter((e) => ACTIVE_EVENT(e) && e.kind !== 'ligacao');
  for (let i = 0; i < list.length; i++) {
    for (const c of agendaConflicts(list.slice(i + 1), list[i], owners)) out.push([list[i], c]);
  }
  return out;
}

/**
 * Horários livres (meia hora) de um dono, olhando a própria agenda e as agendas ligadas (ex.: ARCO bloqueia o Rubens).
 * `from`/`days`: a partir de que dia e quantos dias úteis; janela diária `start`–`end` (HH:MM).
 */
export function freeSlots(events, owner, owners, { from, days = 3, start = '09:00', end = '18:00', step = 30, businessDays = [1, 2, 3, 4, 5] } = {}) {
  const out = [];
  let d = nextBusinessDay(from, businessDays);
  const fmt = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  for (let n = 0; n < days; n++) {
    for (let m = toMin(start); m + step <= toMin(end); m += step) {
      const cand = { id: '_', date: d, time: fmt(m), end_time: fmt(m + step), owner, kind: 'reuniao' };
      if (!agendaConflicts(events, cand, owners).length) out.push({ date: d, time: cand.time });
    }
    d = nextBusinessDay(addDays(d, 1), businessDays);
  }
  return out;
}
