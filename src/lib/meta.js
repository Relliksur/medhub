import { MessageCircle, Instagram, Facebook } from "lucide-react";
import { base44 } from "@/api/base44Client";

// Metadados dos três canais da Meta, usados no Atendimento e nas Integrações.
export const CHANNELS = {
  whatsapp: { label: "WhatsApp", icon: MessageCircle, color: "text-success", bg: "bg-success/10", dot: "bg-success" },
  messenger: { label: "Messenger", icon: Facebook, color: "text-info", bg: "bg-info/10", dot: "bg-info" },
  instagram: { label: "Instagram", icon: Instagram, color: "text-primary", bg: "bg-primary/10", dot: "bg-primary" },
};

export const DAY_MS = 24 * 3600 * 1000;

// Chamada à função de backend `meta`. Erros esperados chegam como { ok:false, message }; erros HTTP
// (permissão, sessão) também são convertidos nesse formato para a tela mostrar a mensagem certa.
export async function metaCall(action, payload = {}) {
  try {
    const res = await base44.functions.invoke("meta", { action, origin: window.location.origin, ...payload });
    return res?.data ?? res;
  } catch (e) {
    const d = e?.response?.data;
    if (d && typeof d === "object") return { ok: false, message: d.message || d.error || "Erro ao falar com o servidor.", ...d };
    return { ok: false, message: e?.message || "Erro ao falar com o servidor." };
  }
}

// Opções da conexão que mudam a tela de Atendimento: { human_agent, media_storage }.
export async function inboxConfig(clinicId) {
  const res = await metaCall("inbox_config", { clinic_id: clinicId });
  return { human_agent: res?.human_agent === true, media_storage: res?.media_storage !== false };
}

// Próxima etapa do registro de um número: já verificado na Meta (ex.: no WhatsApp Manager) pula direto para o PIN.
export function registrationStage(phone, stage) {
  if (stage) return stage;
  return phone?.code_verification_status === "VERIFIED" ? "pin" : "start";
}

// Espelha a regra do backend (lib.ts → serviceWindow). Só orienta a tela; quem decide é o servidor.
// A extensão de 7 dias só vale quando o administrador a ligou (humanAgent, vindo de inboxConfig).
export function serviceWindow(channelType, lastInboundAt, now = Date.now(), humanAgent = false) {
  const last = lastInboundAt ? new Date(lastInboundAt).getTime() : NaN;
  if (Number.isNaN(last)) return { mode: channelType === "whatsapp" ? "template_only" : "closed", open: false, expiresAt: null };
  if (now < last + DAY_MS) return { mode: "free", open: true, expiresAt: last + DAY_MS };
  if (channelType === "whatsapp") return { mode: "template_only", open: false, expiresAt: null };
  if (humanAgent && now < last + 7 * DAY_MS) return { mode: "human_agent", open: true, expiresAt: last + 7 * DAY_MS };
  return { mode: "closed", open: false, expiresAt: null };
}

export function timeLeft(expiresAt, now = Date.now()) {
  const ms = expiresAt - now;
  if (ms <= 0) return "";
  const h = Math.floor(ms / 3600000);
  if (h >= 48) return `${Math.floor(h / 24)} dias`;
  if (h >= 1) return `${h}h`;
  return `${Math.max(1, Math.floor(ms / 60000))} min`;
}

export function formatListTime(ts, now = new Date()) {
  if (!ts) return "";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "";
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return "Ontem";
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

export function dayLabel(ts, now = new Date()) {
  const d = new Date(ts);
  if (d.toDateString() === now.toDateString()) return "Hoje";
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return "Ontem";
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
}

// Variáveis dos modelos: numeradas ({{1}}, feitas no WhatsApp Manager) ou com nome ({{primeiro_nome}}, feitas aqui).
const VAR = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;
const varsOf = (text) => [...new Set([...String(text || "").matchAll(VAR)].map((m) => m[1]))];
const isNumbered = (name) => /^\d+$/.test(name);
const textOf = (template, type) => {
  const c = (template?.components || []).find((x) => x.type === type);
  return c && (type !== "HEADER" || !c.format || c.format === "TEXT") ? c.text || "" : "";
};

export function templateBodyText(template) {
  return textOf(template, "BODY");
}

// Nomes na ordem em que os valores são pedidos. Variável com nome no cabeçalho entra na mesma lista.
export function templateVariables(template) {
  const body = varsOf(templateBodyText(template));
  if (body.some(isNumbered)) return body.filter(isNumbered).sort((a, b) => a - b);
  return [...new Set([...varsOf(textOf(template, "HEADER")).filter((n) => !isNumbered(n)), ...body])];
}

export function templateVariableCount(template) {
  return templateVariables(template).length;
}

export function renderTemplate(template, values) {
  const names = templateVariables(template);
  return templateBodyText(template).replace(VAR, (m, name) => values[names.indexOf(name)] || `{{${name}}}`);
}

// Sem o modelo, assume variáveis numeradas do corpo; com nome, a Meta exige parameter_name em cada valor.
export function templateComponents(values, template) {
  if (!values.length) return [];
  const names = template ? templateVariables(template) : [];
  if (!names.length || isNumbered(names[0])) return [{ type: "body", parameters: values.map((v) => ({ type: "text", text: v })) }];
  const params = (text) => varsOf(text).filter((n) => names.includes(n)).map((n) => ({ type: "text", parameter_name: n, text: values[names.indexOf(n)] || "" }));
  return [["header", "HEADER"], ["body", "BODY"]]
    .map(([type, src]) => ({ type, parameters: params(textOf(template, src)) }))
    .filter((c) => c.parameters.length);
}
