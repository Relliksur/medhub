// Fluxo comercial: Social → Atendimento → Vendas → Pós-vendas.
// Funções puras (sem React, sem rede), testadas em api/test/flow-engine.test.ts.
//
// Nesta primeira versão os quatro módulos leem as entidades que já existem (nenhuma migração):
//   Social       = ProspectLead com phase do Instagram (encontrado … whatsapp)
//   Atendimento  = ProspectLead com phase 'sdr' e sdr_stage de contato (novo … agendado, no-show)
//   Vendas       = ProspectLead com phase 'sdr' e sdr_stage compareceu / negociacao / contrato / venda
//   Pós-vendas   = a MESMA ficha com sdr_stage 'venda' (etapa do pós-venda em sdr_extra.pos_col)
//                  + clientes antigos importados (ProspectMentee, campo status = etapa)
// Uma pessoa = uma ficha: o módulo é DERIVADO da etapa e "passar para a próxima fase" é só gravar a etapa seguinte;
// cada módulo acrescenta informações na mesma ficha (abas), nunca cria uma cópia.

import { accountsMap, nextStep, today } from './prospect.js';
import { sdrNext } from './sdr.js';

export const MODULE_ORDER = ['social', 'atendimento', 'vendas', 'pos'];

const col = (id, nome, kind = 'open') => ({ id, nome, kind });

export const MODULES = {
  social: {
    key: 'social', path: '/social', name: 'Social', short: 'Social', icon: 'AtSign', color: '#3C66DB', license: 'Fluxo Social', permKey: 'Prospecção',
    tag: 'Prospecção e relacionamento nas redes', desc: 'Perfis nas redes, da primeira ativação até a pessoa passar o WhatsApp.',
    srcLabel: 'Conta', newLabel: 'perfil', next: 'atendimento', gate: 'Passou o WhatsApp',
    columns: [col('mapeados', 'Mapeados'), col('icp', 'ICP validado'), col('ativacao', 'Ativação'), col('mapeamento', 'Mapeamento'), col('direcionamento', 'Direcionamento'),
      col('ganho', 'Passou o WhatsApp', 'win'), col('follow', 'Follow infinito', 'side'), col('descartado', 'Descartado', 'side')],
  },
  atendimento: {
    key: 'atendimento', path: '/atendimento', name: 'Atendimento', short: 'Atend.', icon: 'Headset', color: '#0E8C82', license: 'Fluxo Atendimento', permKey: 'Prospecção',
    tag: 'Ligação, cadência e reunião agendada', desc: 'Leads com telefone: cadência, ligação, agendamento e comparecimento.',
    srcLabel: 'Origem', newLabel: 'lead', next: 'vendas', gate: 'Compareceu à reunião',
    columns: [col('novo', 'Novo contato'), col('cadencia', 'Cadência'), col('conversando', 'Conversando'), col('ligacao', 'Ligação marcada'), col('agendado', 'Reunião agendada'),
      col('ganho', 'Compareceu', 'win'), col('noshow', 'No-show', 'side'), col('follow', 'Follow infinito', 'side'), col('perdido', 'Perdido', 'side')],
  },
  vendas: {
    key: 'vendas', path: '/vendas', name: 'Vendas', short: 'Vendas', icon: 'CircleDollarSign', color: '#C27E0A', license: 'Fluxo Vendas', permKey: 'Prospecção',
    tag: 'Proposta, negociação e contrato', desc: 'Quem compareceu à reunião, até a compra ou a perda.',
    srcLabel: 'Origem', newLabel: 'oportunidade', art: 'Nova', next: 'pos', gate: 'Comprou',
    columns: [col('posreuniao', 'Pós-reunião'), col('negociacao', 'Negociação'), col('contrato', 'Contrato'), col('ganho', 'Ganho', 'win'),
      col('follow', 'Follow infinito', 'side'), col('perdido', 'Perdido', 'side')],
  },
  pos: {
    key: 'pos', path: '/pos-vendas', name: 'Pós-vendas', short: 'Pós', icon: 'HeartHandshake', color: '#B93E75', license: 'Fluxo Pós-vendas', permKey: 'Pacientes',
    tag: 'Acompanhamento e sucesso do cliente', desc: 'Cliente comprou: onboarding, acompanhamento, risco e renovação.',
    srcLabel: 'Produto', newLabel: 'cliente', next: null, gate: null,
    columns: [col('onboarding', 'Onboarding'), col('implementacao', 'Implementação'), col('acompanhamento', 'Acompanhamento'), col('risco', 'Em risco'),
      col('renovacao', 'Renovação'), col('encerrado', 'Encerrado', 'side')],
  },
};
/** O que é cada etapa e quando a pessoa sai dela, em uma linha. */
export const PASSO = {
  social: {
    mapeados: 'Perfis encontrados. Confira se é o médico certo; se for, vai para ICP validado.', icp: 'Já é o perfil certo. Envie a primeira mensagem para começar.', ativacao: 'Recebeu a primeira mensagem. Quando responder, comece a entender o momento dele.',
    mapeamento: 'Está conversando. Entenda a rotina e o problema; depois, mostre o caminho.', direcionamento: 'Já viu o caminho. Falta pedir o WhatsApp.',
  },
  atendimento: {
    novo: 'Tem telefone e ninguém falou ainda. O primeiro passo é ligar.', cadencia: 'Já recebeu contato e não respondeu. Siga tentando, em dias e horários diferentes.', conversando: 'Está respondendo. O objetivo é marcar a ligação ou a reunião.',
    ligacao: 'Tem hora combinada para ligar. Ligue e saia com a reunião marcada.', agendado: 'Tem reunião marcada. Confirme antes e, depois, diga como foi.',
  },
  vendas: { posreuniao: 'Fez a reunião. Falta dizer o que decidiu e quando retomar.', negociacao: 'Está pensando. Retome no dia combinado e tire a dúvida que falta.', contrato: 'Recebeu o contrato. Acompanhe até assinar.' },
  pos: { onboarding: 'Acabou de comprar. Dê as boas-vindas e combine os primeiros passos.', implementacao: 'Está colocando em prática. Acompanhe o que travou.', acompanhamento: 'Segue bem. Mantenha contato e registre a evolução.', risco: 'Sumiu ou reclamou. Fale com essa pessoa primeiro.', renovacao: 'O prazo está acabando. Proponha o próximo passo.' },
};
export const COLUMN = Object.fromEntries(MODULE_ORDER.map((m) => [m, Object.fromEntries(MODULES[m].columns.map((c) => [c.id, c]))]));

const SOCIAL_COL = {
  encontrado: 'mapeados', validado: 'icp',
  ativacao: 'ativacao', 'fu-ativacao-1': 'ativacao', 'fu-ativacao-2': 'ativacao',
  mapeamento: 'mapeamento', 'fu-mapeamento-1': 'mapeamento', 'fu-mapeamento-2': 'mapeamento',
  direcionamento: 'direcionamento', 'fu-direcionamento-1': 'direcionamento',
  reativacao: 'ativacao', whatsapp: 'ganho', 'follow-infinito': 'follow', descartado: 'descartado', bloqueado: 'descartado', recusou: 'descartado',
};
const SDR_COL = {
  novo: 'novo', cadencia: 'cadencia', conversando: 'conversando', 'ligacao-marcada': 'ligacao', agendado: 'agendado', 'no-show': 'noshow',
  compareceu: 'posreuniao', negociacao: 'negociacao', contrato: 'contrato', venda: 'ganho',
  'follow-infinito': 'follow', perdido: 'perdido', desqualificado: 'perdido',
};
const VENDAS_STAGES = ['compareceu', 'negociacao', 'contrato', 'venda'];
const LOST_OR_WAITING = ['follow-infinito', 'perdido', 'desqualificado'];

/** Módulos contratados (clinic.settings.modules[license] !== false). */
export function licenseOf(clinic) {
  const mods = clinic?.settings?.modules || {};
  return Object.fromEntries(MODULE_ORDER.map((m) => [m, mods[MODULES[m].license] !== false]));
}

/** A ficha já passou por uma reunião? (marca gravada pelo fluxo; senão a data da reunião já passou) */
function attended(l, hoje) {
  const mark = l.sdr_extra?.flow_module;
  if (mark) return mark === 'vendas';
  return !!(l.sdr_meeting_date && l.sdr_meeting_date <= hoje);
}

/** Onde a ficha (ProspectLead) aparece: { module, col } ou null (não lead, duplicado, sem fase). */
export function placement(l, lic = {}, hoje = today(), mods = null) {
  const p = basePlacement(l, lic, hoje, mods);
  if (!p || !mods || p.module === 'pos') return p;
  // etapa personalizada: a ficha continua na etapa-âncora do motor e só o quadro a mostra na coluna extra
  const c = mods[p.module]?.byCol?.[l.sdr_extra?.flow_col];
  return c?.custom && c.anchor === p.col ? { module: p.module, col: c.id } : p;
}

function basePlacement(l, lic, hoje, mods) {
  const on = (m) => lic[m] !== false;
  // quem já tem etapa de SDR está no Atendimento, mesmo que a fase do Instagram tenha ficado vazia ou parada em "passou o WhatsApp"
  const inSdr = l.phase === 'sdr' || (!!l.sdr_stage && (!l.phase || (l.phase === 'whatsapp' && on('atendimento'))));
  if (inSdr) {
    const st = l.sdr_stage || 'novo';
    const c = SDR_COL[st];
    if (!c) return null;
    if (st === 'venda' && on('pos')) { const pc = l.sdr_extra?.pos_col; return { module: 'pos', col: COLUMN.pos[pc] || mods?.pos?.byCol?.[pc]?.custom ? pc : 'onboarding' }; }
    let mod = 'atendimento';
    if (VENDAS_STAGES.includes(st) || (LOST_OR_WAITING.includes(st) && attended(l, hoje))) mod = 'vendas';
    // Vendas não contratado: tudo o que seria dele vira "ganho" do Atendimento (compareceu ou mais).
    if (mod === 'vendas' && !on('vendas')) {
      return VENDAS_STAGES.includes(st) ? { module: 'atendimento', col: 'ganho' } : { module: 'atendimento', col: c };
    }
    return { module: mod, col: c };
  }
  const c = l.phase ? SOCIAL_COL[l.phase] : 'mapeados';
  return c ? { module: 'social', col: c } : null;
}

/** Etapa de uma mentorada/cliente (ProspectMentee). Situação antiga ou vazia cai em Acompanhamento. */
export function menteeCol(m, mods = null) {
  return COLUMN.pos[m.status] || mods?.pos?.byCol?.[m.status]?.custom ? m.status : 'acompanhamento';
}

const dayDiff = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 864e5);
const labelOf = (l) => l.full_name || l.name || (l.handle ? `@${l.handle}` : l.dm_title || l.id);

function nextOf(l, module, colId, kind, cfg, hoje) {
  if (kind === 'win' || colId === 'descartado' || colId === 'perdido' || colId === 'ganho') return null;
  const s = module === 'social' ? nextStep(l, hoje, cfg)
    : module === 'pos' ? (l.sdr_next_date ? { action: l.sdr_next_action || 'Próximo contato', due: l.sdr_next_date } : null)
    : (sdrNext(l, hoje) || (l.sdr_next_date ? { action: l.sdr_next_action || 'Próximo contato', due: l.sdr_next_date } : null));
  return s ? { action: s.action, due: s.due, days: dayDiff(hoje, s.due) } : null;
}

/** Ficha → cartão do quadro (formato único para os quatro módulos). */
export function toItem(raw, { kind = 'lead', lic = {}, cfg = null, hoje = today(), mods = null } = {}) {
  const ckOf = (module, col) => mods?.[module]?.byCol?.[col]?.kind || COLUMN[module]?.[col]?.kind || 'open';
  if (kind === 'mentee') {
    const col = menteeCol(raw, mods);
    return { id: raw.id, kind, raw, module: 'pos', col, ck: ckOf('pos', col), title: raw.name || raw.instagram || raw.id, sub: raw.specialty || '', src: raw.product || '—',
      score: '', owner: '', next: null, last: raw.updated_date?.slice(0, 10) || '' };
  }
  const p = placement(raw, lic, hoje, mods);
  if (!p) return null;
  const ck = ckOf(p.module, p.col);
  const social = p.module === 'social';
  const own = Array.isArray(raw.accounts) ? raw.accounts[0] : null; // sem conta registrada não se inventa uma
  const acc = social ? (own ? accountsMap(cfg)[own] || `@${own}` : 'Conta não informada') : null;
  return {
    id: raw.id, kind, raw, module: p.module, col: p.col, ck, title: labelOf(raw), sub: [raw.specialty, raw.city].filter(Boolean).join(' · '),
    src: social ? acc : (raw.sdr_origin || 'Social'), score: raw.sdr_score || '', owner: raw.sdr_closer || '',
    next: nextOf(raw, p.module, p.col, ck, cfg, hoje), last: raw.last_interaction || raw.last_out_date || raw.sdr_last_speech_date || '',
  };
}

/** Itens de um módulo, prontos para o quadro. */
export function moduleItems(moduleKey, { leads = [], mentees = [], lic = {}, cfg = null, hoje = today(), mods = null } = {}) {
  const out = [];
  for (const l of leads) {
    const it = toItem(l, { lic, cfg, hoje, mods });
    if (it && it.module === moduleKey) out.push(it);
  }
  if (moduleKey === 'pos') for (const m of mentees) out.push(toItem(m, { kind: 'mentee', mods }));
  return out;
}

export const isOpen = (it) => (it.ck || COLUMN[it.module]?.[it.col]?.kind) === 'open';
export const isLate = (it) => isOpen(it) && !!it.next && it.next.days < 0;

export function dueText(next) {
  if (!next) return 'Sem próxima ação';
  const d = next.days;
  if (d < 0) return `Atrasada ${-d} d`;
  if (d === 0) return 'Hoje';
  if (d === 1) return 'Amanhã';
  return `em ${d} d`;
}

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

export const EMPTY_FILTERS = { q: '', src: '', spec: '', owner: '', score: '', late: false, none: false, side: false };

/** Quantos filtros escondidos (os do botão Filtros) estão ligados. */
export const hiddenFilterCount = (f) => ['src', 'spec', 'owner', 'score'].filter((k) => f[k]).length;

export function applyFilters(items, f) {
  const q = norm(f.q);
  return items.filter((it) => (!q || norm(`${it.title} ${it.sub} ${it.raw.handle || ''} ${it.raw.dm_title || ''}`).includes(q))
    && (!f.src || it.src === f.src)
    && (!f.spec || (it.raw.specialty || '') === f.spec)
    && (!f.owner || it.owner === f.owner)
    && (!f.score || it.score === f.score)
    && (!f.late || isLate(it))
    && (!f.none || (isOpen(it) && !it.next)));
}

export const sortByNext = (items) => [...items].sort((a, b) => (a.next ? a.next.days : 9999) - (b.next ? b.next.days : 9999) || a.title.localeCompare(b.title));

const withFlow = (l, module) => ({ ...(l.sdr_extra || {}), flow_module: module });

/**
 * O que gravar ao soltar a ficha numa coluna. Devolve null se nada muda, ou
 * { patch, handoff } — handoff = módulo que passa a receber a ficha (quando a coluna é a de ganho e o próximo módulo está contratado).
 * Etapa personalizada: grava a etapa-âncora do motor (se ainda não estiver nela) e marca a coluna extra em sdr_extra.flow_col.
 */
export function movePatch(raw, moduleKey, colId, lic = {}, hoje = today(), kind = 'lead', mods = null) {
  const target = mods?.[moduleKey]?.byCol?.[colId] || COLUMN[moduleKey]?.[colId];
  if (!target) return null;
  if (kind === 'mentee') {
    return menteeCol(raw, mods) === colId && raw.status === colId ? null : { patch: { status: colId }, handoff: null };
  }
  const here = placement(raw, lic, hoje, mods);
  if (here && here.module === moduleKey && here.col === colId) return null;
  if (moduleKey === 'pos') {
    return { patch: { phase: 'sdr', sdr_stage: 'venda', sdr_extra: { ...withFlow(raw, 'pos'), pos_col: colId } }, handoff: null };
  }
  const baseHere = placement(raw, lic, hoje, null);
  const anchor = target.custom ? target.anchor : colId;
  const same = baseHere && baseHere.module === moduleKey && baseHere.col === anchor;
  const r = same ? { patch: {}, handoff: null } : basePatch(raw, moduleKey, anchor, lic, hoje);
  if (target.custom || raw.sdr_extra?.flow_col) {
    const extra = { ...(r.patch.sdr_extra || raw.sdr_extra || {}) };
    if (target.custom) extra.flow_col = colId; else delete extra.flow_col;
    r.patch = { ...r.patch, sdr_extra: extra };
  }
  return r;
}

function basePatch(raw, moduleKey, colId, lic, hoje) {
  const on = (m) => lic[m] !== false;
  const M = MODULES[moduleKey];
  const to = M.next && on(M.next) ? M.next : null;

  if (moduleKey === 'social') {
    const phase = { mapeados: 'encontrado', icp: 'validado', ativacao: 'ativacao', mapeamento: 'mapeamento', direcionamento: 'direcionamento', follow: 'follow-infinito', descartado: 'descartado' }[colId];
    if (colId === 'ganho') {
      if (!to) return { patch: { phase: 'whatsapp' }, handoff: null };
      return { patch: { phase: 'sdr', sdr_stage: raw.sdr_stage || 'novo', sdr_origin: raw.sdr_origin || 'social-selling', sdr_entry_date: raw.sdr_entry_date || hoje }, handoff: to };
    }
    const patch = { phase };
    if (colId === 'icp' && !raw.validated_at) patch.validated_at = hoje;
    return { patch, handoff: null };
  }
  if (moduleKey === 'atendimento') {
    const stage = { novo: 'novo', cadencia: 'cadencia', conversando: 'conversando', ligacao: 'ligacao-marcada', agendado: 'agendado', noshow: 'no-show', follow: 'follow-infinito', perdido: 'perdido', ganho: 'compareceu' }[colId];
    const patch = { phase: 'sdr', sdr_stage: stage };
    if (colId === 'ganho') { patch.sdr_meeting_date = raw.sdr_meeting_date || hoje; patch.sdr_extra = withFlow(raw, to ? 'vendas' : 'atendimento'); return { patch, handoff: to }; }
    if (colId === 'follow' || colId === 'perdido') patch.sdr_extra = withFlow(raw, 'atendimento');
    return { patch, handoff: null };
  }
  // vendas
  const stage = { posreuniao: 'compareceu', negociacao: 'negociacao', contrato: 'contrato', ganho: 'venda', follow: 'follow-infinito', perdido: 'perdido' }[colId];
  const patch = { phase: 'sdr', sdr_stage: stage, sdr_extra: withFlow(raw, colId === 'ganho' && to ? 'pos' : 'vendas') };
  if (colId === 'ganho' && to) patch.sdr_extra.pos_col = 'onboarding';
  return { patch, handoff: colId === 'ganho' ? to : null };
}

/** Campos de uma ficha NOVA criada direto numa coluna (o mesmo que soltar uma ficha vazia nela). Colunas de ganho e laterais não aceitam criação. */
export function createPatch(moduleKey, colId, lic = {}, hoje = today(), mods = null) {
  const c = mods?.[moduleKey]?.byCol?.[colId] || COLUMN[moduleKey]?.[colId];
  if (!c || c.kind !== 'open') return null;
  const r = movePatch({ phase: 'nova' }, moduleKey, // fase que não existe: a ficha ainda não está em coluna nenhuma
    colId, lic, hoje, 'lead', mods);
  if (!r) return null;
  return { ...r.patch, ...(moduleKey !== 'social' ? { sdr_entry_date: hoje } : {}) };
}

export const STAGE_COLORS = ['#6366f1', '#3b82f6', '#0ea5e9', '#14b8a6', '#f59e0b', '#f97316', '#ec4899', '#8b5cf6', '#10b981', '#6b7280'];
const COLOR_WIN = '#10b981';
const COLOR_SIDE = '#94a3b8';

export const newStageId = () => `x${Math.random().toString(36).slice(2, 8)}`;

/**
 * Módulos como a empresa os configurou: nomes das etapas (settings.flow.stage_names[módulo][coluna]) e etapas
 * personalizadas (settings.flow.custom_stages[módulo] = [{ id, nome, anchor, color }]).
 * Cada etapa personalizada aparece logo depois da etapa em `anchor` (que pode ser outra personalizada); a etapa do
 * motor a que ela pertence (c.anchor depois de resolvido) é sempre uma etapa base aberta.
 */
export function resolveModules(clinic) {
  const names = clinic?.settings?.flow?.stage_names || {};
  const customs = clinic?.settings?.flow?.custom_stages || {};
  const out = {};
  for (const k of MODULE_ORDER) {
    const M = MODULES[k];
    const openIds = M.columns.filter((c) => c.kind === 'open').map((c) => c.id);
    let i = 0;
    const base = M.columns.map((c) => ({ ...c, base: c.nome, nome: String(names[k]?.[c.id] || '').trim() || c.nome, color: c.kind === 'win' ? COLOR_WIN : c.kind === 'side' ? COLOR_SIDE : STAGE_COLORS[i++ % STAGE_COLORS.length] }));
    const list = (Array.isArray(customs[k]) ? customs[k] : []).filter((c) => c?.id && String(c.nome || '').trim());
    const ids = new Set(list.map((c) => c.id));
    const custom = list.map((c, n) => ({
      id: c.id, nome: String(c.nome).trim(), base: String(c.nome).trim(), kind: 'open', custom: true, color: c.color || STAGE_COLORS[(n + 4) % STAGE_COLORS.length],
      after: openIds.includes(c.anchor) || ids.has(c.anchor) ? c.anchor : openIds[openIds.length - 1], anchor: '',
    }));
    const byId = Object.fromEntries(custom.map((c) => [c.id, c]));
    for (const c of custom) { let a = c.after; let g = 0; while (byId[a] && g++ < 20) a = byId[a].after; c.anchor = openIds.includes(a) ? a : openIds[openIds.length - 1]; }
    const columns = [...base];
    for (const c of custom) {
      let at = columns.findIndex((x) => x.id === c.after);
      if (at < 0) { c.after = c.anchor; at = columns.findIndex((x) => x.id === c.anchor); }
      while (columns[at + 1]?.custom && columns[at + 1].after === c.after) at++;
      columns.splice(at + 1, 0, c);
    }
    out[k] = { ...M, columns, custom, byCol: Object.fromEntries(columns.map((c) => [c.id, c])) };
  }
  return out;
}

/** Contagem por coluna e conversão sobre a coluna anterior (colunas de fluxo, sem as laterais). */
export function funnel(items, moduleKey, mods = MODULES) {
  const main = mods[moduleKey].columns.filter((c) => c.kind !== 'side');
  const counts = main.map((c) => ({ col: c, n: items.filter((i) => i.col === c.id).length }));
  return counts.map((x, i) => ({ ...x, conv: i > 0 && counts[i - 1].n ? Math.round((x.n / counts[i - 1].n) * 100) : null }));
}

export function countBy(items, fn) {
  const m = {};
  for (const it of items) { const k = fn(it) || '—'; m[k] = (m[k] || 0) + 1; }
  return Object.entries(m).sort((a, b) => b[1] - a[1]);
}

export function toCsv(items, mods = MODULES) {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = ['Nome', 'Especialidade e cidade', 'Origem', 'Etapa', 'Telefone', 'Instagram'];
  const rows = items.map((it) => [it.title, it.sub, it.src, (mods[it.module].byCol?.[it.col] || COLUMN[it.module][it.col]).nome, it.raw.sdr_phone || it.raw.whatsapp || '', it.raw.handle ? `@${it.raw.handle}` : it.raw.instagram || '']);
  return [head, ...rows].map((r) => r.map(q).join(';')).join('\n');
}
