// Área SDR · WhatsApp: estágios, próximo passo, JP (taxas por faixa) e verificação da equipe.
// Funções puras, testadas em api/test/sdr-engine.test.ts.

import { addDays, bandOf, today } from './prospect.js';
import { adiado } from './acoes.js';
import { isBusinessDay } from './calls.js';
import { lintMessage } from './prospect-templates.js';

export const SDR_STAGES = [
  { id: 'novo', nome: 'Novo' },
  { id: 'cadencia', nome: 'Cadência' },
  { id: 'conversando', nome: 'Conversando' },
  { id: 'ligacao-marcada', nome: 'Ligação marcada' },
  { id: 'agendado', nome: 'Reunião agendada' },
  { id: 'compareceu', nome: 'Compareceu' },
  { id: 'negociacao', nome: 'Negociação' },
  { id: 'contrato', nome: 'Contrato' },
  { id: 'venda', nome: 'Venda' },
  { id: 'no-show', nome: 'No-show' },
  { id: 'follow-infinito', nome: 'Follow infinito' },
  { id: 'perdido', nome: 'Perdido' },
  { id: 'desqualificado', nome: 'Desqualificado' },
];
export const SDR_STAGE = Object.fromEntries(SDR_STAGES.map((s) => [s.id, s]));
export const SDR_DONE = ['venda', 'perdido', 'desqualificado'];
const MET = ['compareceu', 'negociacao', 'contrato', 'venda'];

/** Primeiro número do texto da faixa de faturamento, em R$ mil ("50–70" → 50; "R$ 70 mil+" → 70; "120000" → 120). */
export function parseRevenueK(text) {
  const m = String(text ?? '').replace(/\./g, '').replace(',', '.').match(/\d+(\.\d+)?/);
  if (!m) return null;
  const n = Number(m[0]);
  const k = n >= 1000 ? n / 1000 : n;
  return /^\s*(r\$\s*)?(at[eé]|abaixo|menos)/i.test(String(text)) ? k - 0.01 : k; // "até 30" é a faixa de baixo
}

/**
 * Próximo passo de um lead no SDR (WhatsApp). kind: resp · reuniao · fi · cad · novo.
 * Devolve só o que já venceu em `hoje` (ou null).
 */
export function sdrNext(l, hoje = today()) {
  if (!l?.sdr_stage || SDR_DONE.includes(l.sdr_stage)) return null;
  const a = adiado(l); // dia combinado de voltar
  if (!a) return passoSdr(l, hoje);
  if (a.ate > hoje) return null;
  const s = passoSdr(l, hoje);
  return { kind: !s || s.kind === 'fi' ? 'cad' : s.kind, action: a.acao || s?.action || 'Voltar a falar', due: s?.kind === 'reuniao' ? s.due : a.ate };
}

function passoSdr(l, hoje) {
  if (l.sdr_stage === 'agendado' && l.sdr_meeting_date && l.sdr_meeting_date < hoje) return { kind: 'reuniao', action: 'Reunião passou: compareceu ou no-show?', due: l.sdr_meeting_date };
  if (l.sdr_last_speaker === 'lead') return { kind: 'resp', action: 'Responder (ele falou por último)', due: l.sdr_last_speech_date || hoje };
  if (l.sdr_stage === 'agendado' && l.sdr_meeting_date) {
    return l.sdr_meeting_date === hoje ? { kind: 'reuniao', action: 'Reunião hoje: confirmar e lembrar', due: hoje } : null;
  }
  if (l.sdr_stage === 'novo') return { kind: 'novo', action: l.sdr_next_action || 'Primeiro contato (ligar)', due: l.sdr_next_date || l.sdr_entry_date || String(l.created_date || '').slice(0, 10) || hoje };
  const due = l.sdr_next_date || (l.sdr_stage === 'follow-infinito' && l.sdr_last_speech_date ? addDays(l.sdr_last_speech_date, 30) : null);
  if (!due || due > hoje) return null;
  return { kind: l.sdr_stage === 'follow-infinito' ? 'fi' : 'cad', action: l.sdr_next_action || (l.sdr_stage === 'follow-infinito' ? 'Toque leve (follow infinito)' : 'Próximo toque da cadência'), due };
}

/** Quantos leads em cada estágio. */
export function stageCounts(leads) {
  const out = Object.fromEntries(SDR_STAGES.map((s) => [s.id, 0]));
  for (const l of leads) if (l.sdr_stage && out[l.sdr_stage] !== undefined) out[l.sdr_stage]++;
  return out;
}

/** Taxas do JP (formulário → contato → resposta → reunião → comparecimento) e faixas de faturamento. */
export function jpMetrics(leads, cfg, hoje = today()) {
  const jp = leads.filter((l) => String(l.sdr_origin || '').startsWith('jp'));
  const m = { total: jp.length, agendados: 0, parciais: 0, bands: {}, semFaixa: 0, contatados: 0, responderam: 0, reunioes: 0, vencidas: 0, compareceram: 0, noShow: 0 };
  for (const b of cfg?.sdr?.bands || []) m.bands[b.id] = 0;
  for (const l of jp) {
    if (/^jp-completo/.test(l.sdr_origin)) m.agendados++; else m.parciais++;
    const k = parseRevenueK(l.sdr_form?.fatura ?? l.sdr_form?.faturamento);
    const band = k == null ? null : bandOf(cfg, k);
    if (band) m.bands[band.id]++; else m.semFaixa++;
    if (l.sdr_stage && l.sdr_stage !== 'novo') m.contatados++;
    if (l.sdr_last_speaker === 'lead' || ['conversando', 'ligacao-marcada', 'agendado', ...MET, 'no-show'].includes(l.sdr_stage)) m.responderam++;
    if (l.sdr_meeting_date) {
      m.reunioes++;
      if (l.sdr_meeting_date < hoje) {
        m.vencidas++;
        if (MET.includes(l.sdr_stage)) m.compareceram++; else if (l.sdr_stage === 'no-show') m.noShow++;
      }
    }
  }
  const bandList = cfg?.sdr?.bands || [];
  m.mql = bandList.filter((b) => b.mql).reduce((s, b) => s + (m.bands[b.id] || 0), 0);
  m.aproveitaveis = bandList.filter((b) => !b.mql && b.usable).reduce((s, b) => s + (m.bands[b.id] || 0), 0);
  m.comparecimento = m.vencidas ? m.compareceram / m.vencidas : null;
  return m;
}

// ---------- verificação da equipe ----------
/**
 * Confere o que a equipe fez nas contas dela. `touches` = toques do período; `leads` = leads (resumo).
 * Devolve contagens por dia e conta, respostas sem retorno, duplicidade entre contas e desvios de cópia.
 */
export function verifyTeam({ touches, leads, from, to = today(), account = '', defaultAccount, now = today() }) {
  const inWin = (d) => d && d >= from && d <= to;
  const acc = (t) => t.account || defaultAccount;
  const team = touches.filter((t) => inWin(t.date) && (!account || acc(t) === account));
  const isTeam = (t) => ['equipe', 'rubens', 'claude'].includes(t.by_who) || /equipe/i.test(t.by_label || '');
  const perDay = {};
  const bump = (d, k) => { perDay[d] = perDay[d] || { ativ: 0, resp: 0, wpp: 0, follow: 0 }; perDay[d][k]++; };
  const deviations = [];
  for (const t of team) {
    if (t.type === 'msg-ativacao' && isTeam(t)) bump(t.date, 'ativ');
    else if (t.type === 'resposta-lead') bump(t.date, 'resp');
    else if (t.type === 'whatsapp-recebido') bump(t.date, 'wpp');
    else if (['msg-followup', 'msg-mapeamento', 'msg-direcionamento', 'msg-reativacao'].includes(t.type) && isTeam(t)) bump(t.date, 'follow');
    if (t.type.startsWith('msg-') && isTeam(t) && t.text) {
      const group = { 'msg-ativacao': 'ativacao', 'msg-mapeamento': 'mapeamento', 'msg-followup': 'followup', 'msg-direcionamento': 'direcionamento' }[t.type] || '';
      const issues = lintMessage(t.text, { group, channel: 'instagram' }).filter((i) => i.level !== 'info');
      if (issues.length) deviations.push({ lead_id: t.lead_id, date: t.date, type: t.type, issues: issues.map((i) => i.msg) });
    }
  }
  // respostas dele que ficaram sem retorno por mais de 1 dia útil
  const unanswered = leads.filter((l) => {
    if (l.last_speaker !== 'lead' || !l.last_in_date || l.last_in_date < from) return false; // só o que veio na janela lida
    if (account && !(l.accounts?.length ? l.accounts : [defaultAccount]).includes(account)) return false;
    let d = l.last_in_date; let n = 0;
    while (d < now) { d = addDays(d, 1); if (isBusinessDay(d)) n++; }
    return n > 1;
  }).map((l) => ({ lead_id: l.id, since: l.last_in_date }));
  const duplicates = leads.filter((l) => Array.isArray(l.accounts) && new Set(l.accounts).size > 1).map((l) => l.id);
  const totals = Object.values(perDay).reduce((s, x) => ({ ativ: s.ativ + x.ativ, resp: s.resp + x.resp, wpp: s.wpp + x.wpp, follow: s.follow + x.follow }), { ativ: 0, resp: 0, wpp: 0, follow: 0 });
  return { perDay, totals, unanswered, duplicates, deviations };
}
