import { MessageCircle, Instagram, Facebook } from "lucide-react";
import { base44 } from "@/api/base44Client";

// Metadados dos três canais da Meta, usados no Atendimento e nas Integrações.
export const CHANNELS = {
  whatsapp: { label: "WhatsApp", icon: MessageCircle, color: "text-emerald-600", bg: "bg-emerald-50", dot: "bg-emerald-500" },
  messenger: { label: "Messenger", icon: Facebook, color: "text-blue-600", bg: "bg-blue-50", dot: "bg-blue-500" },
  instagram: { label: "Instagram", icon: Instagram, color: "text-rose-600", bg: "bg-rose-50", dot: "bg-rose-500" },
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

// Espelha a regra do backend (lib.ts → serviceWindow). Só orienta a tela; quem decide é o servidor.
export function serviceWindow(channelType, lastInboundAt, now = Date.now()) {
  const last = lastInboundAt ? new Date(lastInboundAt).getTime() : NaN;
  if (Number.isNaN(last)) return { mode: channelType === "whatsapp" ? "template_only" : "closed", open: false, expiresAt: null };
  if (now < last + DAY_MS) return { mode: "free", open: true, expiresAt: last + DAY_MS };
  if (channelType === "whatsapp") return { mode: "template_only", open: false, expiresAt: null };
  if (now < last + 7 * DAY_MS) return { mode: "human_agent", open: true, expiresAt: last + 7 * DAY_MS };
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

// Preenche as variáveis {{1}}, {{2}}… do corpo de um modelo para mostrar uma prévia ao atendente.
export function templateBodyText(template) {
  const body = (template?.components || []).find((c) => c.type === "BODY");
  return body?.text || "";
}

export function templateVariableCount(template) {
  const m = templateBodyText(template).match(/\{\{\d+\}\}/g);
  return m ? new Set(m).size : 0;
}

export function renderTemplate(template, values) {
  return templateBodyText(template).replace(/\{\{(\d+)\}\}/g, (_, n) => values[Number(n) - 1] || `{{${n}}}`);
}

export function templateComponents(values) {
  if (!values.length) return [];
  return [{ type: "body", parameters: values.map((v) => ({ type: "text", text: v })) }];
}
