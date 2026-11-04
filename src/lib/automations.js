import { GitBranch, Calendar, CheckCircle2, UserPlus, MessageCircle, Hourglass, Send, Timer, ListTodo, UserCog, Tag } from "lucide-react";
import { metaCall } from "@/lib/meta";

// ---------- chamada ao servidor (função `meta`) ----------
export const autoCall = (action, clinicId, payload = {}) => metaCall(action, { clinic_id: clinicId, ...payload });

// Avisa o servidor que algo aconteceu no CRM (mudou de etapa, concluiu tarefa): as automações são executadas lá.
export async function fireCrmEvent(clinicId, type, data) {
  if (!clinicId) return null;
  const res = await autoCall("automation_event", clinicId, { type, event_id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, ...data });
  return res?.ok ? res : null;
}

// ---------- variáveis (espelho de autolib.ts) ----------
export const VARIABLES = {
  nome: { label: "Nome completo", sample: "Maria Souza" },
  primeiro_nome: { label: "Primeiro nome", sample: "Maria" },
  telefone: { label: "Telefone", sample: "(11) 98888-7777" },
  instagram: { label: "@ do Instagram", sample: "@maria.souza" },
  clinica: { label: "Nome da empresa", sample: "Clínica Exemplo" },
  responsavel: { label: "Responsável pelo lead", sample: "Dr. João" },
  etapa: { label: "Etapa do funil", sample: "Qualificação" },
  canal: { label: "Canal (WhatsApp, Instagram…)", sample: "WhatsApp" },
  conta: { label: "Conta que atendeu (@ ou número)", sample: "@clinica_a" },
  data_consulta: { label: "Data da consulta", sample: "25/10" },
  hora_consulta: { label: "Hora da consulta", sample: "14:30" },
  profissional: { label: "Profissional da consulta", sample: "Dra. Ana" },
};
const VAR_RE = /\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}/g;
export const extractVars = (...texts) => {
  const out = [];
  texts.forEach((t) => { for (const m of String(t || "").matchAll(VAR_RE)) if (!out.includes(m[1])) out.push(m[1]); });
  return out;
};
export const renderSample = (text, samples = {}) =>
  String(text || "").replace(VAR_RE, (_m, k) => samples[k] || VARIABLES[k]?.sample || `{{${k}}}`);

// ---------- modelos do WhatsApp: validação (espelho de validateWaTemplate no servidor) ----------
export function validateWaTemplate(t) {
  const errors = []; const warnings = [];
  const body = String(t.body || ""); const header = String(t.header_text || "");
  if (!String(t.name || "").trim()) errors.push("Dê um nome ao modelo.");
  if (!body.trim()) errors.push("Escreva o texto da mensagem.");
  if (body.length > 1024) errors.push(`O texto passa de 1024 caracteres (${body.length}).`);
  if (header.length > 60) errors.push("O cabeçalho passa de 60 caracteres.");
  if (String(t.footer || "").length > 60) errors.push("O rodapé passa de 60 caracteres.");
  if (/[*_~`]/.test(header)) errors.push("O cabeçalho não aceita formatação (* _ ~ `).");
  if (/\n{3,}|\t|\s{5,}/.test(body)) errors.push("O texto não pode ter mais de duas quebras de linha seguidas ou 4+ espaços seguidos.");
  if ((body.match(/\{\{/g) || []).length !== (body.match(/\}\}/g) || []).length) errors.push("Há chaves {{ }} sem fechar.");
  const bv = extractVars(body); const hv = extractVars(header);
  [...bv, ...hv].forEach((v) => { if (!VARIABLES[v]) errors.push(`Variável desconhecida: {{${v}}}.`); });
  if (hv.length > 1) errors.push("O cabeçalho aceita no máximo uma variável.");
  if (/^\s*\{\{[^}]+\}\}/.test(body)) errors.push("A Meta não aceita o texto começando com uma variável. Comece com uma palavra (ex.: “Olá {{primeiro_nome}}”).");
  if (/\{\{[^}]+\}\}\s*[.!?…]*\s*$/.test(body)) errors.push("A Meta não aceita o texto terminando em uma variável. Termine com uma frase.");
  if (/\{\{[^}]+\}\}\s*\{\{[^}]+\}\}/.test(body)) errors.push("Não coloque duas variáveis coladas. Separe com texto.");
  const plain = body.replace(VAR_RE, "").replace(/\s+/g, " ").trim();
  if (bv.length && plain.length < 20 * bv.length) warnings.push("Poucas palavras para tantas variáveis: a Meta costuma reprovar assim.");
  const btns = t.buttons || [];
  const q = btns.filter((b) => b.type === "quick_reply"); const u = btns.filter((b) => b.type === "url"); const p = btns.filter((b) => b.type === "phone");
  if (q.length > 3) errors.push("No máximo 3 botões de resposta rápida.");
  if (u.length > 2) errors.push("No máximo 2 botões de link.");
  if (p.length > 1) errors.push("No máximo 1 botão de ligação.");
  btns.forEach((b, i) => {
    if (!String(b.text || "").trim()) errors.push(`Botão ${i + 1}: escreva o texto.`);
    if (String(b.text || "").length > 25) errors.push(`Botão ${i + 1}: o texto passa de 25 caracteres.`);
    if (b.type === "url" && !/^https:\/\/[^\s{}]+$/i.test(String(b.url || ""))) errors.push(`Botão ${i + 1}: informe um link começando com https://.`);
    if (b.type === "phone" && String(b.phone || "").replace(/\D/g, "").length < 10) errors.push(`Botão ${i + 1}: informe o telefone com DDD.`);
  });
  if (t.category === "marketing" && !q.length) warnings.push("Mensagens de marketing devem permitir que o cliente peça para sair. Adicione um botão “Parar de receber”: o sistema respeita o pedido automaticamente.");
  if (t.category === "marketing") warnings.push("Marketing não é entregue a números dos EUA (+1) e cada pessoa recebe um número limitado de mensagens de marketing por período.");
  return { errors, warnings };
}

// ---------- status ----------
export const TEMPLATE_STATUS = {
  draft: { label: "Rascunho", cls: "bg-slate-100 text-slate-600" },
  pending: { label: "Em análise na Meta", cls: "bg-amber-50 text-amber-700" },
  approved: { label: "Aprovado", cls: "bg-emerald-50 text-emerald-700" },
  rejected: { label: "Reprovado", cls: "bg-rose-50 text-rose-700" },
  paused: { label: "Pausado pela Meta", cls: "bg-orange-50 text-orange-700" },
  disabled: { label: "Desativado pela Meta", cls: "bg-rose-50 text-rose-700" },
  archived: { label: "Arquivado", cls: "bg-slate-100 text-slate-500" },
};
export const RUN_STATUS = {
  running: { label: "Executando", cls: "bg-sky-50 text-sky-700" },
  waiting: { label: "Aguardando", cls: "bg-amber-50 text-amber-700" },
  completed: { label: "Concluída", cls: "bg-emerald-50 text-emerald-700" },
  stopped: { label: "Interrompida", cls: "bg-slate-100 text-slate-600" },
  failed: { label: "Falhou", cls: "bg-rose-50 text-rose-700" },
};
export const REJECTION_HINT = {
  INVALID_FORMAT: "Formato inválido (variáveis mal posicionadas ou texto fora das regras).",
  INCORRECT_CATEGORY: "A categoria escolhida não combina com o conteúdo. Tente “Marketing”.",
  TAG_CONTENT_MISMATCH: "A categoria escolhida não combina com o conteúdo. Tente “Marketing”.",
  PROMOTIONAL: "O conteúdo foi considerado promocional para a categoria escolhida.",
  ABUSIVE_CONTENT: "O conteúdo viola as políticas da Meta.",
  SCAM: "O conteúdo foi considerado suspeito pela Meta.",
};

// ---------- gatilhos e passos ----------
export const TRIGGERS = [
  { id: "message_received", label: "Chegou uma mensagem", icon: MessageCircle, desc: "Quando um cliente escreve no WhatsApp, Messenger ou Instagram (primeira mensagem, qualquer uma ou com palavra-chave)." },
  { id: "new_lead", label: "Lead novo", icon: UserPlus, desc: "Quando um lead entra no CRM: por mensagem, formulário, planilha ou cadastro manual." },
  { id: "conversation_idle", label: "Conversa parada", icon: Hourglass, desc: "Quando o cliente não responde (follow-up) ou a equipe não respondeu o cliente (alerta de atraso)." },
  { id: "appointment_approaching", label: "Agendamento se aproxima", icon: Calendar, desc: "Lembretes de consulta: dias ou horas antes do horário marcado." },
  { id: "stage_change", label: "Lead muda de etapa", icon: GitBranch, desc: "Quando um lead entra em uma etapa do funil." },
  { id: "task_completed", label: "Tarefa padrão concluída", icon: CheckCircle2, desc: "Quando alguém conclui uma tarefa padrão do funil." },
];
export const triggerOf = (id) => TRIGGERS.find((t) => t.id === id) || TRIGGERS[0];

export const STEP_TYPES = [
  { id: "send_message", label: "Enviar mensagem", icon: Send, cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  { id: "wait", label: "Esperar", icon: Timer, cls: "bg-amber-50 text-amber-700 border-amber-200" },
  { id: "create_task", label: "Criar tarefa", icon: ListTodo, cls: "bg-sky-50 text-sky-700 border-sky-200" },
  { id: "move_stage", label: "Mover de etapa", icon: GitBranch, cls: "bg-violet-50 text-violet-700 border-violet-200" },
  { id: "assign_owner", label: "Definir responsável", icon: UserCog, cls: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  { id: "add_tag", label: "Adicionar tag", icon: Tag, cls: "bg-pink-50 text-pink-700 border-pink-200" },
];
export const stepOf = (id) => STEP_TYPES.find((s) => s.id === id) || STEP_TYPES[0];

export const UNIT_LABEL = { minutes: "minuto(s)", hours: "hora(s)", days: "dia(s)" };
export const WEEKDAYS = [["Dom", 0], ["Seg", 1], ["Ter", 2], ["Qua", 3], ["Qui", 4], ["Sex", 5], ["Sáb", 6]];

export const newStep = (type) => {
  const id = `s${Math.random().toString(36).slice(2, 7)}`;
  if (type === "send_message") return { id, type, template_id: "", channel_mode: "same" };
  if (type === "wait") return { id, type, amount: 1, unit: "hours" };
  if (type === "create_task") return { id, type, title: "", description: "", assignee_id: "", due_in_days: 1, priority: "medium" };
  if (type === "move_stage") return { id, type, stage_id: "" };
  if (type === "assign_owner") return { id, type, user_id: "" };
  return { id, type: "add_tag", tag: "" };
};

export const blankRule = () => ({
  name: "", description: "", trigger_type: "message_received", trigger_config: { scope: "first" }, filters: {},
  steps: [], settings: { stop_on_reply: false, stop_on_human: false, once_per_contact: false, cooldown_hours: 0, on_error: "stop", send_window: { enabled: false } },
  enabled: false,
});

// Regras do formato antigo (uma tarefa ou mudança de etapa) abrem no editor novo sem perder nada.
export function normalizeRule(rule) {
  if (Array.isArray(rule.steps) && rule.steps.length) return { ...blankRule(), ...rule };
  const a = rule.action_config || {};
  const steps = rule.action_type === "move_stage"
    ? [{ id: "s1", type: "move_stage", stage_id: a.stage_id || "" }]
    : [{ id: "s1", type: "create_task", title: a.task_title || "", description: a.task_description || "", assignee_id: a.assignee_id || "", due_in_days: 1, priority: rule.trigger_type === "appointment_approaching" ? "high" : "medium" }];
  return { ...blankRule(), ...rule, steps };
}

const waitText = (s) => `${s.amount} ${UNIT_LABEL[s.unit] || ""}`;
export function describeTrigger(rule, ctx = {}) {
  const c = rule.trigger_config || {};
  switch (rule.trigger_type) {
    case "message_received":
      return c.scope === "keyword" ? `Chegar mensagem com: ${(c.keywords || []).join(", ") || "…"}` : c.scope === "any" ? "Chegar qualquer mensagem" : "Chegar a primeira mensagem de um cliente";
    case "new_lead": return "Entrar um lead novo no CRM";
    case "conversation_idle": {
      const m = Number(c.idle_minutes) || 0; const t = m >= 60 && m % 60 === 0 ? `${m / 60} h` : `${m} min`;
      return c.idle_mode === "awaiting_team" ? `Equipe sem responder o cliente há ${t}` : `Cliente sem responder há ${t}`;
    }
    case "appointment_approaching":
      return c.timing === "hours" ? `${c.hours_before} h antes do agendamento` : `${c.days_before ?? 1} dia(s) antes do agendamento, às ${c.at_time || "09:00"}`;
    case "stage_change": return `Lead entrar em “${ctx.stageName?.(c.stage_id) || "—"}”`;
    case "task_completed": return `Tarefa “${ctx.taskTitle?.(c.task_template_id) || "—"}” concluída`;
    default: return "—";
  }
}
export function describeStep(s, ctx = {}) {
  switch (s.type) {
    case "send_message": return `Enviar “${ctx.templateName?.(s.template_id) || "—"}”${s.fallback_template_id ? ` (ou “${ctx.templateName?.(s.fallback_template_id)}” fora da janela)` : ""}`;
    case "wait": return `Esperar ${waitText(s)}`;
    case "create_task": return `Criar tarefa: ${s.title || "—"}`;
    case "move_stage": return `Mover para “${ctx.stageName?.(s.stage_id) || "—"}”`;
    case "assign_owner": return `Definir responsável: ${ctx.memberName?.(s.user_id) || "—"}`;
    case "add_tag": return `Adicionar a tag “${s.tag || "—"}”`;
    default: return s.type;
  }
}

// ---------- receitas prontas (mensagens + automação) ----------
export const TEMPLATE_PRESETS = {
  boas_vindas: { name: "Boas-vindas", kind: "text", body: "Olá {{primeiro_nome}}! Aqui é da {{clinica}}. Recebemos sua mensagem e já vamos te atender. Enquanto isso, conte pra gente: como podemos ajudar?" },
  fora_horario: { name: "Fora do horário", kind: "text", body: "Olá {{primeiro_nome}}, tudo bem? Nosso atendimento funciona de segunda a sexta, das 8h às 18h. Deixe sua mensagem que responderemos assim que possível." },
  followup: { name: "Follow-up: ficou alguma dúvida?", kind: "text", body: "Oi {{primeiro_nome}}, passando para saber se ficou alguma dúvida. Posso te ajudar a agendar o seu horário?" },
  lembrete_consulta: {
    name: "Lembrete de consulta", kind: "whatsapp", category: "utility", language: "pt_BR",
    body: "Olá {{primeiro_nome}}, lembrando da sua consulta com {{profissional}} em {{data_consulta}} às {{hora_consulta}}. Posso confirmar a sua presença?",
    buttons: [{ type: "quick_reply", text: "Confirmar" }, { type: "quick_reply", text: "Preciso remarcar" }],
  },
  retomar_contato: {
    name: "Retomar contato", kind: "whatsapp", category: "marketing", language: "pt_BR",
    body: "Olá {{primeiro_nome}}, aqui é da {{clinica}}. Faz um tempo que conversamos e queremos saber se ainda podemos ajudar. Se tiver interesse, é só responder esta mensagem.",
    buttons: [{ type: "quick_reply", text: "Parar de receber" }],
  },
};

export const RECIPES = [
  {
    id: "welcome", title: "Boas-vindas ao primeiro contato", icon: MessageCircle,
    desc: "Quando um cliente escreve pela primeira vez, responde na hora com uma mensagem de boas-vindas.",
    templates: ["boas_vindas"],
    rule: (t) => ({ name: "Boas-vindas ao primeiro contato", trigger_type: "message_received", trigger_config: { scope: "first" }, steps: [{ type: "send_message", template_id: t.boas_vindas, channel_mode: "same" }], settings: { once_per_contact: true } }),
  },
  {
    id: "after_hours", title: "Mensagem fora do horário", icon: Hourglass,
    desc: "Avisa o cliente que o atendimento está fechado e que a equipe responde no próximo horário (no máximo uma vez a cada 12 h).",
    templates: ["fora_horario"],
    rule: (t) => ({
      name: "Mensagem fora do horário", trigger_type: "message_received", trigger_config: { scope: "any" },
      filters: { business_hours: { mode: "outside", start: "08:00", end: "18:00", days: [1, 2, 3, 4, 5] } },
      steps: [{ type: "send_message", template_id: t.fora_horario, channel_mode: "same" }], settings: { cooldown_hours: 12 },
    }),
  },
  {
    id: "reminder", title: "Lembrete de consulta (1 dia antes)", icon: Calendar,
    desc: "Envia um modelo aprovado do WhatsApp com data e hora da consulta, às 9h do dia anterior.",
    templates: ["lembrete_consulta"],
    rule: (t) => ({
      name: "Lembrete de consulta", trigger_type: "appointment_approaching", trigger_config: { timing: "days", days_before: 1, at_time: "09:00" },
      steps: [{ type: "send_message", template_id: t.lembrete_consulta, channel_mode: "same" }],
      settings: { send_window: { enabled: true, start: "08:00", end: "20:00", days: [1, 2, 3, 4, 5, 6] } },
    }),
  },
  {
    id: "followup", title: "Follow-up quando o cliente não responde", icon: Timer,
    desc: "Se o cliente fica 3 h sem responder, manda um lembrete gentil; fora da janela de 24 h usa um modelo aprovado. Para se o cliente responder.",
    templates: ["followup", "retomar_contato"],
    rule: (t) => ({
      name: "Follow-up sem resposta", trigger_type: "conversation_idle", trigger_config: { idle_mode: "awaiting_customer", idle_minutes: 180, max_idle_hours: 72 },
      steps: [{ type: "send_message", template_id: t.followup, channel_mode: "same", fallback_template_id: t.retomar_contato }],
      settings: { stop_on_reply: true, cooldown_hours: 72, send_window: { enabled: true, start: "08:00", end: "20:00", days: [1, 2, 3, 4, 5, 6] } },
    }),
  },
  {
    id: "sla", title: "Alerta quando a equipe demora a responder", icon: ListTodo,
    desc: "Se um cliente fica 30 min sem resposta da equipe, cria uma tarefa de prioridade alta para o responsável.",
    templates: [],
    rule: () => ({
      name: "Alerta de atraso no atendimento", trigger_type: "conversation_idle", trigger_config: { idle_mode: "awaiting_team", idle_minutes: 30, max_idle_hours: 24 },
      steps: [{ type: "create_task", title: "Responder {{nome}} (sem resposta há 30 min)", description: "Cliente aguardando no {{canal}} ({{conta}}).", due_in_days: 0, priority: "high" }],
      settings: { cooldown_hours: 4 },
    }),
  },
];

// Descrição do canal de uma conversa/contato, para mostrar "por qual conta" a pessoa fala com a gente.
export const channelName = (ch) => {
  if (!ch) return "";
  return ch.label || (ch.type === "whatsapp" ? ch.display_phone : ch.username ? `@${ch.username}` : "") || ch.name || "";
};
