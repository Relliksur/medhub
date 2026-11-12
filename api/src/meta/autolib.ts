// Funções puras das automações de mensagens (sem banco nem rede): variáveis, validação dos modelos
// do WhatsApp, janelas de horário, filtros e regras. O que fala com o banco/Graph API fica em engine.ts.

import { DAY, HOUR } from './lib.ts';
import type { ChannelType } from './lib.ts';

// ---------- variáveis ----------

export const VARIABLES: Record<string, { label: string; sample: string; fallback?: string }> = {
  nome: { label: 'Nome completo', sample: 'Maria Souza', fallback: 'cliente' },
  primeiro_nome: { label: 'Primeiro nome', sample: 'Maria', fallback: 'cliente' },
  telefone: { label: 'Telefone', sample: '(11) 98888-7777' },
  instagram: { label: '@ do Instagram', sample: '@maria.souza' },
  clinica: { label: 'Nome da empresa', sample: 'Clínica Exemplo' },
  responsavel: { label: 'Responsável pelo lead', sample: 'Dr. João', fallback: 'nossa equipe' },
  etapa: { label: 'Etapa do funil', sample: 'Qualificação' },
  canal: { label: 'Canal (WhatsApp, Instagram…)', sample: 'WhatsApp' },
  conta: { label: 'Conta que atendeu (@ ou número)', sample: '@clinica_a' },
  data_consulta: { label: 'Data da consulta', sample: '25/10' },
  hora_consulta: { label: 'Hora da consulta', sample: '14:30' },
  profissional: { label: 'Profissional da consulta', sample: 'Dra. Ana' },
};

const VAR_RE = /\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}/g;

export function extractVars(...texts: Array<string | undefined>): string[] {
  const out: string[] = [];
  for (const t of texts) {
    for (const m of String(t || '').matchAll(VAR_RE)) if (!out.includes(m[1])) out.push(m[1]);
  }
  return out;
}

// Troca {{variável}} pelo valor. Variável sem valor usa o fallback; sem fallback entra em `missing`.
export function renderText(text: string, values: Record<string, string | undefined>) {
  const missing: string[] = [];
  const out = String(text || '').replace(VAR_RE, (_m, key: string) => {
    const v = (values[key] ?? '').toString().trim();
    if (v) return v;
    const fb = VARIABLES[key]?.fallback;
    if (fb) return fb;
    if (!missing.includes(key)) missing.push(key);
    return '';
  });
  return { text: out, missing };
}

export interface VarContext {
  contact?: any; clinicName?: string; ownerName?: string; stageName?: string;
  channel?: any; appointment?: any;
}

export function buildValues(c: VarContext): Record<string, string> {
  const name = String(c.contact?.name || '').trim();
  const first = name.split(/\s+/)[0] || '';
  const ch = c.channel;
  const v: Record<string, string> = {
    nome: name, primeiro_nome: first, telefone: String(c.contact?.phone || ''),
    instagram: c.contact?.instagram ? `@${String(c.contact.instagram).replace(/^@/, '')}` : '',
    clinica: c.clinicName || '', responsavel: c.ownerName || '', etapa: c.stageName || '',
    canal: ch ? { whatsapp: 'WhatsApp', messenger: 'Messenger', instagram: 'Instagram' }[ch.type as ChannelType] || '' : '',
    conta: ch ? (ch.label || ch.display_phone || (ch.username ? `@${ch.username}` : ch.name) || '') : '',
  };
  const a = c.appointment;
  if (a) {
    const [y, m, d] = String(a.date || '').split('-');
    v.data_consulta = y ? `${d}/${m}` : '';
    v.hora_consulta = String(a.start_time || '');
    v.profissional = String(a.doctor_name || '');
  }
  return v;
}

// ---------- texto livre: normalização, palavras-chave e opt-out ----------

export function normText(s: unknown): string {
  return String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function keywordMatch(text: string, keywords: string[]): boolean {
  const t = normText(text);
  if (!t) return false;
  return (keywords || []).map(normText).filter(Boolean).some((k) => t.includes(k));
}

const OPT_OUT_RE = /^(parar|sair|stop|descadastrar|cancelar (inscricao|mensagens?|envios?)|nao quero (mais )?receber|remover (meu )?(numero|contato))( .*)?$/;
// Pedido de saída: só vale para mensagens curtas que COMEÇAM com a expressão (evita pegar "quero sair às 10h").
export function isOptOut(text: unknown): boolean {
  const t = normText(text).replace(/[.!?,;:]+$/g, '');
  return t.length > 0 && t.length <= 40 && OPT_OUT_RE.test(t);
}

// ---------- horário (America/Sao_Paulo, sem horário de verão) ----------

const SP = 3 * HOUR;

export function localParts(ms: number) {
  const d = new Date(ms - SP);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), dow: d.getUTCDay(), min: d.getUTCHours() * 60 + d.getUTCMinutes() };
}

export function hhmm(s: string | undefined, dflt: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || dflt));
  const [h, mi] = m ? [Number(m[1]), Number(m[2])] : hhmm2(dflt);
  return Math.min(23, h) * 60 + Math.min(59, mi);
}
function hhmm2(s: string): [number, number] { const [h, m] = s.split(':').map(Number); return [h, m]; }

export interface TimeWindow { start?: string; end?: string; days?: number[] }

export function inWindow(now: number, w: TimeWindow | undefined): boolean {
  if (!w) return true;
  const p = localParts(now);
  const days = w.days && w.days.length ? w.days : [0, 1, 2, 3, 4, 5, 6];
  const s = hhmm(w.start, '08:00'); const e = hhmm(w.end, '20:00');
  if (s <= e) return days.includes(p.dow) && p.min >= s && p.min < e;
  // janela que vira a noite (ex.: 18:00–08:00): vale pelo dia em que começou
  if (p.min >= s) return days.includes(p.dow);
  return days.includes((p.dow + 6) % 7) && p.min < e;
}

// Próximo instante em que a janela abre (agora, se já estiver aberta).
export function nextWindowOpen(now: number, w: TimeWindow | undefined): number {
  if (!w || inWindow(now, w)) return now;
  const days = w.days && w.days.length ? w.days : [0, 1, 2, 3, 4, 5, 6];
  const s = hhmm(w.start, '08:00');
  const p = localParts(now);
  for (let i = 0; i <= 8; i++) {
    const cand = Date.UTC(p.y, p.m, p.d + i, 0, s) + SP;
    const dow = (p.dow + i) % 7;
    if (cand > now && days.includes(dow)) return cand;
  }
  return now + DAY;
}

export function delayMs(amount: number, unit: string): number {
  const n = Math.max(0, Number(amount) || 0);
  return n * (unit === 'days' ? DAY : unit === 'hours' ? HOUR : 60_000);
}

export function apptStartMs(a: { date?: string; start_time?: string }): number {
  const [y, m, d] = String(a.date || '').split('-').map(Number);
  const [h, mi] = String(a.start_time || '09:00').split(':').map(Number);
  if (!y || !m || !d) return NaN;
  return Date.UTC(y, m - 1, d, (h || 0), (mi || 0)) + SP;
}

// Quando o lembrete de um agendamento deve disparar.
export function appointmentFireAt(cfg: any, a: { date?: string; start_time?: string }): number {
  const start = apptStartMs(a);
  if (isNaN(start)) return NaN;
  if (cfg?.timing === 'hours') return start - Math.max(0, Number(cfg.hours_before) || 0) * HOUR;
  const days = Math.max(0, Number(cfg?.days_before ?? 1));
  const p = localParts(start);
  return Date.UTC(p.y, p.m, p.d - days, 0, hhmm(cfg?.at_time, '09:00')) + SP;
}

// ---------- filtros e gatilhos ----------

export interface EventCtx {
  type: string;
  contact?: any; channel?: any; conversation?: any;
  data?: Record<string, any>;
}

export function matchesFilters(filters: any, ctx: EventCtx, now = Date.now()): boolean {
  const f = filters || {};
  if (f.channel_ids?.length) {
    const id = ctx.channel?.id || ctx.contact?.source_channel_id;
    if (!id || !f.channel_ids.includes(id)) return false;
  }
  if (f.channel_types?.length && ctx.channel && !f.channel_types.includes(ctx.channel.type)) return false;
  if (f.sources?.length) {
    const src = normText(ctx.contact?.source);
    if (!f.sources.map(normText).includes(src)) return false;
  }
  if (f.pipeline_id && ctx.contact?.pipeline_id !== f.pipeline_id) return false;
  if (f.stage_ids?.length && !f.stage_ids.includes(ctx.contact?.stage_id)) return false;
  if (f.tags?.length) {
    const have = (ctx.contact?.tags || []).map(normText);
    if (!f.tags.map(normText).some((t: string) => have.includes(t))) return false;
  }
  const bh = f.business_hours;
  if (bh && bh.mode && bh.mode !== 'any') {
    const inside = inWindow(now, bh);
    if (bh.mode === 'inside' && !inside) return false;
    if (bh.mode === 'outside' && inside) return false;
  }
  return true;
}

export function matchesTrigger(rule: any, ctx: EventCtx): boolean {
  const cfg = rule.trigger_config || {};
  switch (rule.trigger_type) {
    case 'stage_change': return !!cfg.stage_id && ctx.data?.stage_id === cfg.stage_id;
    case 'task_completed': return !!cfg.task_template_id && ctx.data?.template_id === cfg.task_template_id;
    case 'message_received': {
      const scope = cfg.scope || 'first';
      if (scope === 'first') return !!ctx.data?.is_first;
      if (scope === 'keyword') return keywordMatch(String(ctx.data?.text || ''), cfg.keywords || []);
      return true;
    }
    default: return true; // new_lead, conversation_idle e agendamentos já chegam filtrados pelo varredor
  }
}

// ---------- passos ----------

export type StepType = 'send_message' | 'wait' | 'create_task' | 'move_stage' | 'assign_owner' | 'add_tag';
export const STEP_TYPES: StepType[] = ['send_message', 'wait', 'create_task', 'move_stage', 'assign_owner', 'add_tag'];

// Regras antigas (create_task / move_stage) viram o novo formato sem perder o comportamento.
export function legacyToSteps(rule: any): any[] {
  const a = rule.action_config || {};
  if (rule.action_type === 'move_stage') return [{ id: 's1', type: 'move_stage', stage_id: a.stage_id }];
  return [{
    id: 's1', type: 'create_task', title: a.task_title || (rule.trigger_type === 'appointment_approaching' ? 'Lembrete de agendamento' : 'Tarefa de automação'),
    description: a.task_description || '', assignee_id: a.assignee_id || '', due_in_days: 1, priority: rule.trigger_type === 'appointment_approaching' ? 'high' : 'medium',
  }];
}

export interface RuleLookups {
  templates: Record<string, any>;
  channels: Record<string, any>;
  stageIds: Set<string>;
  userIds?: Set<string>;
}

export function validateRule(rule: any, lk: RuleLookups): { errors: string[]; warnings: string[] } {
  const errors: string[] = []; const warnings: string[] = [];
  const cfg = rule.trigger_config || {};
  if (!String(rule.name || '').trim()) errors.push('Dê um nome à automação.');

  switch (rule.trigger_type) {
    case 'stage_change': if (!cfg.stage_id) errors.push('Escolha a etapa do funil que dispara a automação.'); break;
    case 'task_completed': if (!cfg.task_template_id) errors.push('Escolha a tarefa padrão que dispara a automação.'); break;
    case 'message_received':
      if ((cfg.scope || 'first') === 'keyword' && !(cfg.keywords || []).filter((k: string) => String(k).trim()).length) errors.push('Informe ao menos uma palavra-chave.');
      break;
    case 'conversation_idle':
      if (!(Number(cfg.idle_minutes) > 0)) errors.push('Informe depois de quanto tempo sem resposta a automação dispara.');
      break;
    case 'appointment_approaching':
      if (cfg.timing === 'hours' ? !(Number(cfg.hours_before) > 0) : !(Number(cfg.days_before ?? 1) >= 0)) errors.push('Informe quanto tempo antes do agendamento a automação dispara.');
      break;
    case 'new_lead': break;
    default: errors.push('Escolha um gatilho.');
  }
  for (const id of rule.filters?.channel_ids || []) {
    if (!lk.channels[id]) warnings.push('Um dos canais escolhidos não existe mais ou foi desconectado.');
  }

  const steps: any[] = rule.steps || [];
  if (!steps.length) errors.push('Adicione ao menos um passo (por exemplo, enviar uma mensagem).');
  if (steps.length > 20) errors.push('Use no máximo 20 passos por automação.');
  let waited = 0; let hasSend = false;
  steps.forEach((s, i) => {
    const n = i + 1;
    if (!STEP_TYPES.includes(s.type)) { errors.push(`Passo ${n}: tipo inválido.`); return; }
    if (s.type === 'wait') {
      const ms = delayMs(s.amount, s.unit);
      if (!(ms > 0)) errors.push(`Passo ${n}: informe quanto tempo esperar.`);
      if (ms > 60 * DAY) errors.push(`Passo ${n}: a espera máxima é de 60 dias.`);
      waited += ms;
    } else if (s.type === 'send_message') {
      hasSend = true;
      const t = lk.templates[s.template_id];
      if (!t) { errors.push(`Passo ${n}: escolha a mensagem a enviar.`); return; }
      if (t.kind === 'whatsapp' && t.status !== 'approved') warnings.push(`Passo ${n}: o modelo “${t.name}” ainda não foi aprovado pela Meta (${statusLabel(t.status)}). Enquanto isso o passo não envia.`);
      if (s.fallback_template_id) {
        const f = lk.templates[s.fallback_template_id];
        if (!f || f.kind !== 'whatsapp') errors.push(`Passo ${n}: o modelo alternativo precisa ser um modelo oficial do WhatsApp.`);
        else if (f.status !== 'approved') warnings.push(`Passo ${n}: o modelo alternativo “${f.name}” ainda não foi aprovado.`);
      }
      if (s.channel_mode === 'specific') {
        const c = lk.channels[s.channel_id];
        if (!c) errors.push(`Passo ${n}: escolha a conta que envia a mensagem.`);
        else if (t.kind === 'whatsapp' && c.type !== 'whatsapp') errors.push(`Passo ${n}: modelo do WhatsApp só pode sair por um número de WhatsApp.`);
      }
      if (t.kind === 'text' && waited > DAY && !s.fallback_template_id) {
        warnings.push(`Passo ${n}: após mais de 24h sem o cliente escrever, só um modelo aprovado do WhatsApp pode ser enviado (no Messenger/Instagram a janela estendida de 7 dias é exclusiva de atendimento humano, não vale para automações). Sem um modelo alternativo, este passo será ignorado nessas situações.`);
      }
      if (t.kind === 'text') {
        const bad = extractVars(t.body).filter((v) => !VARIABLES[v]);
        if (bad.length) errors.push(`Passo ${n}: a mensagem “${t.name}” usa variáveis desconhecidas: ${bad.join(', ')}.`);
      }
    } else if (s.type === 'create_task') {
      if (!String(s.title || '').trim()) errors.push(`Passo ${n}: informe o título da tarefa.`);
    } else if (s.type === 'move_stage') {
      if (!s.stage_id || !lk.stageIds.has(s.stage_id)) errors.push(`Passo ${n}: escolha a etapa de destino.`);
    } else if (s.type === 'assign_owner') {
      if (!s.user_id) errors.push(`Passo ${n}: escolha o responsável.`);
    } else if (s.type === 'add_tag') {
      if (!String(s.tag || '').trim()) errors.push(`Passo ${n}: informe a tag.`);
    }
  });
  if (hasSend && rule.trigger_type === 'conversation_idle' && cfg.idle_mode === 'awaiting_team') {
    warnings.push('Esta automação dispara quando a EQUIPE não respondeu o cliente; enviar mensagem ao cliente aqui costuma ser uma resposta automática de atraso. Confira se é isso mesmo.');
  }
  return { errors, warnings };
}

// ---------- modelos oficiais do WhatsApp ----------

export function statusLabel(s: string): string {
  return ({ draft: 'rascunho', pending: 'em análise', approved: 'aprovado', rejected: 'reprovado', paused: 'pausado', disabled: 'desativado', archived: 'arquivado' } as Record<string, string>)[s] || s;
}

export function waStatusFrom(meta: string | undefined): string {
  switch (String(meta || '').toUpperCase()) {
    case 'APPROVED': case 'REINSTATED': case 'UNARCHIVED': return 'approved';
    case 'REJECTED': return 'rejected';
    case 'PAUSED': case 'FLAGGED': return 'paused';
    case 'DISABLED': case 'LIMIT_EXCEEDED': return 'disabled';
    case 'ARCHIVED': case 'DELETED': case 'PENDING_DELETION': return 'archived';
    default: return 'pending'; // PENDING, IN_APPEAL, desconhecido
  }
}

export function waSlug(name: string): string {
  const s = normText(name).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return (s || 'mensagem').slice(0, 40);
}

export const WA_LIMITS = { body: 1024, header: 60, footer: 60, button: 25, quick: 3, url: 2, phone: 1 };

export function validateWaTemplate(t: any): { errors: string[]; warnings: string[] } {
  const errors: string[] = []; const warnings: string[] = [];
  const body = String(t.body || '');
  const header = String(t.header_text || '');
  if (!String(t.name || '').trim()) errors.push('Dê um nome ao modelo.');
  if (!body.trim()) errors.push('Escreva o texto da mensagem.');
  if (body.length > WA_LIMITS.body) errors.push(`O texto passa de ${WA_LIMITS.body} caracteres (${body.length}).`);
  if (header.length > WA_LIMITS.header) errors.push(`O cabeçalho passa de ${WA_LIMITS.header} caracteres.`);
  if (String(t.footer || '').length > WA_LIMITS.footer) errors.push(`O rodapé passa de ${WA_LIMITS.footer} caracteres.`);
  if (/[*_~`]/.test(header)) errors.push('O cabeçalho não aceita formatação (* _ ~ `).');
  if (/\n/.test(header)) errors.push('O cabeçalho deve ter uma linha só.');
  if (/\n{3,}|\t|\s{5,}/.test(body)) errors.push('O texto não pode ter mais de duas quebras de linha seguidas, tabulações ou 4+ espaços seguidos.');

  const open = (body.match(/\{\{/g) || []).length; const close = (body.match(/\}\}/g) || []).length;
  if (open !== close) errors.push('Há chaves {{ }} sem fechar no texto.');
  const bodyVars = extractVars(body); const headVars = extractVars(header);
  for (const v of [...bodyVars, ...headVars]) if (!VARIABLES[v]) errors.push(`Variável desconhecida: {{${v}}}.`);
  if (headVars.length > 1) errors.push('O cabeçalho aceita no máximo uma variável.');
  if (/^\s*\{\{[^}]+\}\}/.test(body)) errors.push('A Meta não aceita o texto começando com uma variável. Comece com uma palavra (ex.: “Olá {{primeiro_nome}}”).');
  if (/\{\{[^}]+\}\}\s*[.!?…]*\s*$/.test(body)) errors.push('A Meta não aceita o texto terminando em uma variável. Termine com uma frase (ex.: “…, até breve!”).');
  if (/\{\{[^}]+\}\}\s*\{\{[^}]+\}\}/.test(body)) errors.push('Não coloque duas variáveis coladas. Separe com texto.');
  const plain = body.replace(VAR_RE, '').replace(/\s+/g, ' ').trim();
  if (bodyVars.length && plain.length < 20 * bodyVars.length) warnings.push('Poucas palavras para tantas variáveis: a Meta costuma reprovar modelos com muitas variáveis e pouco texto.');
  if (!t.language) errors.push('Escolha o idioma.');
  if (!['utility', 'marketing'].includes(t.category)) errors.push('Escolha a categoria (Utilidade ou Marketing).');

  const btns: any[] = t.buttons || [];
  const q = btns.filter((b) => b.type === 'quick_reply'); const u = btns.filter((b) => b.type === 'url'); const p = btns.filter((b) => b.type === 'phone');
  if (q.length > WA_LIMITS.quick) errors.push(`No máximo ${WA_LIMITS.quick} botões de resposta rápida.`);
  if (u.length > WA_LIMITS.url) errors.push(`No máximo ${WA_LIMITS.url} botões de link.`);
  if (p.length > WA_LIMITS.phone) errors.push('No máximo 1 botão de ligação.');
  btns.forEach((b, i) => {
    if (!String(b.text || '').trim()) errors.push(`Botão ${i + 1}: escreva o texto.`);
    if (String(b.text || '').length > WA_LIMITS.button) errors.push(`Botão ${i + 1}: o texto passa de ${WA_LIMITS.button} caracteres.`);
    if (b.type === 'url' && !/^https:\/\/[^\s{}]+$/i.test(String(b.url || ''))) errors.push(`Botão ${i + 1}: informe um link começando com https:// (sem variáveis).`);
    if (b.type === 'phone' && String(b.phone || '').replace(/\D/g, '').length < 10) errors.push(`Botão ${i + 1}: informe o telefone com DDD.`);
  });
  if (t.category === 'marketing' && !q.length) {
    warnings.push('Modelos de marketing devem permitir que o cliente peça para sair. Adicione um botão “Parar de receber” (resposta rápida): o sistema respeita o pedido automaticamente.');
  }
  if (t.category === 'marketing') warnings.push('Marketing não é entregue a números dos EUA (+1) e cada pessoa recebe um número limitado de mensagens de marketing por período (erro 131049).');
  return { errors, warnings };
}

export function sampleFor(t: any, key: string): string {
  return String(t.samples?.[key] || VARIABLES[key]?.sample || 'exemplo');
}

// Corpo do POST /{waba}/message_templates com parâmetros nomeados.
export function buildWaCreatePayload(t: any, waName: string) {
  const components: any[] = [];
  const hv = extractVars(t.header_text);
  if (String(t.header_text || '').trim()) {
    const c: any = { type: 'HEADER', format: 'TEXT', text: String(t.header_text).trim() };
    if (hv.length) c.example = { header_text_named_params: hv.map((k) => ({ param_name: k, example: sampleFor(t, k) })) };
    components.push(c);
  }
  const bv = extractVars(t.body);
  const body: any = { type: 'BODY', text: String(t.body).trim() };
  if (bv.length) body.example = { body_text_named_params: bv.map((k) => ({ param_name: k, example: sampleFor(t, k) })) };
  components.push(body);
  if (String(t.footer || '').trim()) components.push({ type: 'FOOTER', text: String(t.footer).trim() });
  const btns: any[] = t.buttons || [];
  if (btns.length) {
    const order = { quick_reply: 0, url: 1, phone: 1 } as Record<string, number>;
    const sorted = [...btns].sort((a, b) => order[a.type] - order[b.type]); // respostas rápidas ficam num grupo só
    components.push({
      type: 'BUTTONS',
      buttons: sorted.map((b) => b.type === 'quick_reply' ? { type: 'QUICK_REPLY', text: b.text }
        : b.type === 'url' ? { type: 'URL', text: b.text, url: b.url }
        : { type: 'PHONE_NUMBER', text: b.text, phone_number: String(b.phone).replace(/\D/g, '') }),
    });
  }
  return {
    name: waName, language: t.language || 'pt_BR', category: String(t.category || 'utility').toUpperCase(),
    parameter_format: 'named', components,
  };
}

// Componentes do envio (POST /{phone}/messages, type=template) com os valores reais.
export function buildWaSendComponents(t: any, values: Record<string, string | undefined>) {
  const out: any[] = []; const missing: string[] = [];
  const params = (vars: string[]) => vars.map((k) => {
    const r = renderText(`{{${k}}}`, values);
    r.missing.forEach((m) => { if (!missing.includes(m)) missing.push(m); });
    return { type: 'text', parameter_name: k, text: r.text.replace(/[\n\t]+/g, ' ').replace(/ {5,}/g, '    ') };
  });
  const hv = extractVars(t.header_text); const bv = extractVars(t.body);
  if (hv.length) out.push({ type: 'header', parameters: params(hv) });
  if (bv.length) out.push({ type: 'body', parameters: params(bv) });
  const preview = renderText(t.body, values);
  preview.missing.forEach((m) => { if (!missing.includes(m)) missing.push(m); });
  return { components: out, missing, preview: preview.text };
}

// ---------- erros de envio ----------

export type ErrorClass = 'skip' | 'retry' | 'fail';
export function classifySendError(e: { code?: string | number; message?: string; status?: number }): ErrorClass {
  const c = String(e.code ?? '');
  if (c === 'window_template' || c === 'window_closed') return 'skip';
  if (['131049', '131047'].includes(c)) return 'skip';              // limite por usuário (marketing) / janela de 24h
  if (['0', '1', '2', '4', '17', '32', '613', '80007', '130429', '131056'].includes(c)) return 'retry'; // rede, limite de taxa, instabilidade
  if (e.status && e.status >= 500) return 'retry';
  return 'fail';
}

export const RETRY_DELAYS_MIN = [5, 15, 60];
