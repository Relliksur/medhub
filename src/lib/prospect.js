// Módulo Prospecção: regras da sequência, metas e rótulos (portado do Funil de Prospecção Médica).
// Funções puras: não guardam estado e não falam com o servidor.
import { DEFAULT_CONFIG } from './prospect-defaults.js';
import { adiado } from './acoes.js';

export const PHASES = [
  { id: 'encontrado', nome: 'Perfis mapeados', tone: 'cold' },
  { id: 'validado', nome: 'Perfis ICP (validados)', tone: 'cold' },
  { id: 'ativacao', nome: 'Ativação', tone: 'act' },
  { id: 'fu-ativacao-1', nome: 'Follow-up ativação 1', tone: 'act' },
  { id: 'fu-ativacao-2', nome: 'Follow-up ativação 2', tone: 'act' },
  { id: 'reativacao', nome: 'Reativação', tone: 'act' },
  { id: 'mapeamento', nome: 'Mapeamento', tone: 'warm' },
  { id: 'fu-mapeamento-1', nome: 'Follow-up mapeamento 1', tone: 'warm' },
  { id: 'fu-mapeamento-2', nome: 'Follow-up mapeamento 2', tone: 'warm' },
  { id: 'direcionamento', nome: 'Direcionamento', tone: 'warm' },
  { id: 'fu-direcionamento-1', nome: 'Follow-up direcionamento 1', tone: 'warm' },
  { id: 'follow-infinito', nome: 'Saída · Follow-up infinito', tone: 'cold' },
  { id: 'whatsapp', nome: 'Saída · Passou o WhatsApp', tone: 'ok' },
  { id: 'sdr', nome: 'Saída · No SDR (WhatsApp)', tone: 'ok' },
  { id: 'descartado', nome: 'Saída · Desqualificado', tone: 'bad' },
  { id: 'bloqueado', nome: 'Saída · Bloqueado', tone: 'bad' },
  { id: 'nao-lead', nome: 'Não lead', tone: 'cold' },
  { id: 'duplicado', nome: 'Duplicado', tone: 'cold' },
];
export const PHASE = Object.fromEntries(PHASES.map((p) => [p.id, p]));
export const FINAL_PHASES = ['descartado', 'bloqueado', 'nao-lead', 'duplicado', 'recusou', 'mentorado'];

// Sequência oficial: fase atual → próxima etapa e dias após a ÚLTIMA mensagem nossa.
export const SEQ = {
  'ativacao': { dias: 1, acao: 'Follow-up ativação 1' },
  'fu-ativacao-1': { dias: 2, acao: 'Follow-up ativação 2' },
  'fu-ativacao-2': { dias: 1, acao: 'Mapeamento (sem resposta: seguir a sequência)' },
  'mapeamento': { dias: 1, acao: 'Follow-up mapeamento 1' },
  'fu-mapeamento-1': { dias: 2, acao: 'Follow-up mapeamento 2' },
  'fu-mapeamento-2': { dias: 1, acao: 'Direcionamento (sem resposta: seguir a sequência)' },
  'direcionamento': { dias: 1, acao: 'Follow-up direcionamento 1' },
  'fu-direcionamento-1': { dias: 2, acao: 'Mover para follow-up infinito' },
};
export const FI_DIAS = 30;

export const today = () => new Date().toLocaleDateString('sv-SE');
export function addDays(d, n) {
  const x = new Date((d || today()) + 'T12:00:00');
  x.setDate(x.getDate() + n);
  return x.toLocaleDateString('sv-SE');
}
export const fmtDate = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}${d.slice(0, 4) !== today().slice(0, 4) ? '/' + d.slice(2, 4) : ''}` : '—');

/**
 * Próximo passo de um lead do Instagram, a partir do resumo guardado nele
 * (last_out_date, last_in_date, last_speaker). Devolve { kind, action, due } ou null.
 * kind: resp (ele falou por último) · fu (follow vencendo) · fila (ativar) · wpp (passar ao SDR) · inf (follow infinito)
 */
export function nextStep(l, hoje = today(), cfg = null) {
  const s = passoIg(l, hoje, cfg);
  if (!l || FINAL_PHASES.includes(l.phase) || l.phase === 'sdr') return s;
  const a = adiado(l); // dia combinado de voltar manda na sequência
  return a ? { kind: !s || ['inf', 'fila'].includes(s.kind) ? 'fu' : s.kind, action: a.acao || s?.action || 'Voltar a falar', due: a.ate } : s;
}

function passoIg(l, hoje, cfg) {
  if (!l || FINAL_PHASES.includes(l.phase) || l.phase === 'sdr') return null;
  if (l.phase === 'whatsapp') return { kind: 'wpp', action: 'Passar para o SDR (ligar e agendar)', due: l.next_date || hoje };
  if (l.phase === 'encontrado' || l.phase === 'validado') return { kind: 'fila', action: 'Enviar ativação', due: hoje };
  if (!l.last_out_date) return null;
  if (l.last_speaker === 'lead' && l.last_in_date) return { kind: 'resp', action: 'Responder (ele falou por último)', due: l.last_in_date };
  const days = cfg?.sequence?.days;
  if (l.phase === 'follow-infinito') return { kind: 'inf', action: 'Conteúdo, convite ou follow social', due: addDays(l.last_out_date, cfg?.sequence?.follow_infinito_days || FI_DIAS) };
  if (l.phase === 'reativacao') return { kind: 'fu', action: l.next_action || 'Follow-up da reativação', due: l.next_date || addDays(l.last_out_date, 3) };
  const s = SEQ[l.phase];
  return s ? { kind: 'fu', action: s.acao, due: addDays(l.last_out_date, Number(days?.[l.phase]) || s.dias) } : null;
}

/** Fase em que o lead fica depois de registrar um toque (a fase é a última etapa enviada). */
export function phaseAfter(phase, type) {
  switch (type) {
    case 'msg-ativacao': return phase === 'encontrado' || phase === 'validado' ? 'ativacao' : phase;
    case 'msg-mapeamento': return 'mapeamento';
    case 'msg-direcionamento': return 'direcionamento';
    case 'whatsapp-recebido': return 'whatsapp';
    case 'msg-followup': {
      const order = { 'ativacao': 'fu-ativacao-1', 'fu-ativacao-1': 'fu-ativacao-2', 'mapeamento': 'fu-mapeamento-1', 'fu-mapeamento-1': 'fu-mapeamento-2', 'direcionamento': 'fu-direcionamento-1', 'fu-direcionamento-1': 'follow-infinito' };
      return order[phase] || phase;
    }
    default: return phase;
  }
}

/** Tipos de toque que o operador pode registrar na tela (catálogo do Funil). */
export const TOUCH_TYPES = [
  { id: 'seguiu', nome: 'Seguiu o perfil', group: 'Aquecimento' },
  { id: 'curtiu-fixado', nome: 'Curtiu o post fixado', group: 'Aquecimento' },
  { id: 'curtiu-post', nome: 'Curtiu um post', group: 'Aquecimento' },
  { id: 'reagiu-stories', nome: 'Reagiu a stories', group: 'Aquecimento' },
  { id: 'comentou', nome: 'Comentou', group: 'Aquecimento' },
  { id: 'msg-ativacao', nome: 'Mensagem de ativação', group: 'Mensagem', out: true },
  { id: 'msg-followup', nome: 'Follow-up', group: 'Mensagem', out: true },
  { id: 'msg-mapeamento', nome: 'Mapeamento', group: 'Mensagem', out: true },
  { id: 'msg-direcionamento', nome: 'Direcionamento', group: 'Mensagem', out: true },
  { id: 'msg-reativacao', nome: 'Reativação', group: 'Mensagem', out: true },
  { id: 'msg-conteudo', nome: 'Conteúdo / convite (follow infinito)', group: 'Mensagem', out: true },
  { id: 'resposta-lead', nome: 'Ele respondeu', group: 'Resposta', in: true },
  { id: 'lead-respondeu', nome: 'Respondeu no WhatsApp', group: 'Resposta', in: true },
  { id: 'whatsapp-recebido', nome: 'Passou o WhatsApp', group: 'Resposta' },
  { id: 'wa-followup', nome: 'Mensagem no WhatsApp', group: 'SDR' },
  { id: 'lig-tentativa', nome: 'Ligação sem atender', group: 'SDR' },
  { id: 'sdr-atendeu', nome: 'Atendeu a ligação', group: 'SDR' },
  { id: 'sql', nome: 'SQL qualificado', group: 'SDR' },
  { id: 'call-closer', nome: 'Compareceu na call com o closer', group: 'SDR' },
  { id: 'nota', nome: 'Nota', group: 'Outros' },
];
export const TOUCH_NAME = Object.fromEntries(TOUCH_TYPES.map((t) => [t.id, t.nome]));

export const ACCOUNTS = {
  dr_adrianoscaff: '@dr_adrianoscaff',
  medmentory_mls: '@medmentory_mls',
  'bonevie.academy': '@bonevie.academy',
};
export const accountsOf = (l, fallback = 'dr_adrianoscaff') => (Array.isArray(l?.accounts) && l.accounts.length ? l.accounts : [fallback]);

/** Meta diária POR CONTA e taxa ideal sobre a etapa anterior. */
export const KPIS = [
  { key: 'ativ', nome: 'Ativações (50 inbound + 30 outbound)', meta: 80, types: ['msg-ativacao'] },
  { key: 'resp', nome: 'Respostas', meta: 20, ideal: 0.25, types: ['resposta-lead'] },
  { key: 'pre', nome: 'Pré-agendamentos (passaram o WhatsApp)', meta: 8, ideal: 0.4, types: ['whatsapp-recebido'] },
  { key: 'sdr', nome: 'Atenderam a ligação do SDR', meta: 6, ideal: 0.75, types: ['sdr-atendeu'] },
  { key: 'sql', nome: 'SQLs qualificados', meta: 2, ideal: 0.45, types: ['sql'] },
  { key: 'closer', nome: 'Compareceram na call com o closer', meta: 1, ideal: 0.5, types: ['call-closer'] },
];
export const KPI_TYPES = KPIS.flatMap((k) => k.types);

/** Conta os toques por KPI. `touches` já filtrados por período; `account` vazio = todas. */
export function kpiCounts(touches, account, kpis = KPIS, defaultAccount = 'dr_adrianoscaff') {
  const out = Object.fromEntries(kpis.map((k) => [k.key, 0]));
  for (const t of touches) {
    const acc = t.account || defaultAccount;
    if (account && acc !== account) continue;
    const k = kpis.find((x) => x.types.includes(t.type));
    if (k) out[k.key]++;
  }
  return out;
}

/** Perfis que nunca devem ser abordados (regra do processo): ex-aluno ou mentorado. */
export function isBlockedLead(l, menteeHandles) {
  if (!l) return false;
  if (l.ex_student || l.mentee_note) return true;
  return !!(l.handle && menteeHandles?.has(String(l.handle).toLowerCase()));
}

/** "5541980015732" → "(41) 98001-5732"; número de fora do padrão brasileiro fica como está. */
export function fmtPhone(v) {
  const d = String(v || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  return d.length === 10 || d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, -4)}-${d.slice(-4)}` : String(v || '');
}

export const igUrl = (h) => (h ? `https://instagram.com/${String(h).replace(/^@/, '')}` : null);
export const waUrl = (w) => {
  const d = String(w || '').replace(/\D/g, '');
  if (d.length < 10) return null;
  return `https://wa.me/${d.length <= 11 ? `55${d}` : d}`; // DDD + número sem o 55 é telefone do Brasil
};

// ---------- Configuração por empresa ----------
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const merge = (base, over) => {
  if (!isObj(base) || !isObj(over)) return over === undefined || over === null ? base : over;
  const out = { ...base };
  for (const k of Object.keys(over)) out[k] = isObj(base[k]) ? merge(base[k], over[k]) : (over[k] === undefined || over[k] === null ? base[k] : over[k]);
  return out;
};

/** Junta o que a empresa salvou com os padrões (campo que faltar usa o padrão). */
export function resolveConfig(raw) {
  const cfg = merge(DEFAULT_CONFIG, raw || {});
  if (!Array.isArray(cfg.accounts) || !cfg.accounts.length) cfg.accounts = DEFAULT_CONFIG.accounts;
  return cfg;
}

export const accountsMap = (cfg) => Object.fromEntries((cfg?.accounts || DEFAULT_CONFIG.accounts).map((a) => [a.key, a.label || `@${a.handle || a.key}`]));
export const defaultAccountKey = (cfg) => (cfg?.accounts?.[0]?.key) || 'dr_adrianoscaff';

/** Metas e taxas da empresa sobre a lista oficial de etapas. */
export function kpisOf(cfg) {
  return KPIS.map((k) => {
    const g = cfg?.goals?.[k.key] || {};
    return { ...k, meta: Number(g.meta) >= 0 && g.meta !== undefined ? Number(g.meta) : k.meta, ideal: g.ideal !== undefined && g.ideal !== null ? Number(g.ideal) : k.ideal };
  });
}

/** Faixa de faturamento (R$ mil) → { band, closer, mql, usable }. */
export function bandOf(cfg, revenueK) {
  const bands = cfg?.sdr?.bands || DEFAULT_CONFIG.sdr.bands;
  const v = Number(revenueK);
  if (!Number.isFinite(v)) return null;
  return bands.find((b) => v >= b.min && (b.max === null || b.max === undefined || v < b.max)) || null;
}
