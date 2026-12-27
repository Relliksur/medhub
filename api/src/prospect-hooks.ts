// Regras de integridade da prospecção aplicadas NO SERVIDOR, para valerem igual na tela, nos scripts e nas
// automações: holding sempre derivada da clínica, vocabulário único e resumo do lead calculado a partir dos toques.
import type { Db } from "./db.ts";
import { HttpError } from "./errors.ts";

type Rec = Record<string, unknown>;

/** Entidades cujo holding_id é carimbado a partir da clínica (o valor enviado pelo cliente é ignorado). */
const STAMPED = new Set(["ProspectLead", "ProspectTouch", "ProspectAnchor", "ProspectMentee", "CallQueueItem", "CallLog", "OpsNote"]);

export type HoldingCache = Map<string, string | null>;

async function holdingOf(db: Db, clinicId: string, cache: HoldingCache): Promise<string | null> {
  if (!cache.has(clinicId)) {
    const o = await db.prepare(`SELECT holding_id FROM "Organization" WHERE id = ?`).bind(clinicId).first<{ holding_id: string | null }>();
    cache.set(clinicId, o?.holding_id ?? null);
  }
  return cache.get(clinicId) ?? null;
}

const US = /^(n[oó]s|us|nosso|nossa|equipe|rubens|claude|sdr)(?=$|[\s(:,])/i;

/** Quem falou por último: só "us" ou "lead". Texto solto (a própria fala da pessoa) conta como "lead". */
export function speakerOf(v: unknown): unknown {
  if (typeof v !== "string") return v;
  const s = v.trim();
  if (!s) return null;
  return US.test(s) ? "us" : "lead";
}

export const cleanHandle = (v: string) =>
  v.trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/^@/, "").split(/[/?#]/)[0].toLowerCase();

function normalizeLead(data: Rec, existing: Rec | null): Rec {
  const d: Rec = { ...data };
  if (typeof d.handle === "string") d.handle = cleanHandle(d.handle) || null;
  if (typeof d.sdr_phone === "string") d.sdr_phone = d.sdr_phone.replace(/\D/g, "") || null;
  if ("last_speaker" in d) d.last_speaker = speakerOf(d.last_speaker);
  if ("sdr_last_speaker" in d) d.sdr_last_speaker = speakerOf(d.sdr_last_speaker);
  // sem fase a ficha some do quadro: quem tem etapa de SDR está no SDR; o resto entra como perfil mapeado
  if (!d.phase) {
    if (d.sdr_stage && (!existing?.phase || existing.phase === "whatsapp")) d.phase = "sdr";
    else if (!existing) d.phase = "encontrado";
  }
  return d;
}

async function resolveLead(db: Db, d: Rec): Promise<Rec> {
  const ref = typeof d.lead_id === "string" ? d.lead_id.trim() : "";
  if (!ref) return d;
  const hit = await db.prepare(`SELECT id FROM "ProspectLead" WHERE id = ?`).bind(ref).first<{ id: string }>();
  if (hit) return { ...d, lead_id: hit.id };
  const rows = await db
    .prepare(`SELECT id FROM "ProspectLead" WHERE handle = ? AND (clinic_id = ? OR holding_id = (SELECT holding_id FROM "Organization" WHERE id = ?)) ORDER BY clinic_id = ? DESC LIMIT 1`)
    .bind(cleanHandle(ref), d.clinic_id ?? "", d.clinic_id ?? "", d.clinic_id ?? "")
    .all<{ id: string }>();
  if (rows.results.length) return { ...d, lead_id: rows.results[0].id };
  throw new HttpError(422, "lead_not_found", `lead_id "${ref}" não existe. Crie o lead antes e use o id devolvido.`);
}

/** Ajusta o que será gravado. `existing` = registro atual (alteração) ou null (criação). */
export async function beforeWrite(db: Db, entity: string, data: Rec, existing: Rec | null, cache: HoldingCache): Promise<Rec> {
  if (!STAMPED.has(entity)) return data;
  let d: Rec = { ...data };
  delete d.holding_id;
  if (entity === "ProspectLead") d = normalizeLead(d, existing);
  if (entity === "ProspectTouch" && !existing) d = await resolveLead(db, d);
  const clinic = d.clinic_id;
  if (typeof clinic === "string" && clinic && clinic !== existing?.clinic_id) d.holding_id = await holdingOf(db, clinic, cache);
  return d;
}

const NOT_SENT = new Set(["msg-ativacao-bloqueada"]);
const isOut = (t: Rec) => String(t.type).startsWith("msg-") && !NOT_SENT.has(String(t.type));
const isIn = (t: Rec) => t.type === "resposta-lead" || t.type === "lead-respondeu";
const isWa = (t: Rec) => t.channel === "whatsapp" || String(t.type).startsWith("wa-");
const maxStr = (...v: unknown[]) => v.filter((x): x is string => typeof x === "string" && x !== "").sort().pop() ?? null;

/**
 * Resumo do lead a partir dos toques: última mensagem nossa, última resposta e quem falou por último (é o que decide
 * "responder agora" e os follow-ups). Só avança: datas mais novas já gravadas na ficha não voltam atrás.
 */
export function summarize(lead: Rec, touches: Rec[]): Rec {
  const dated = touches.filter((t) => typeof t.date === "string" && t.date);
  const key = (t: Rec) => `${t.date} ${t.time || ""} ${t.created_date || ""}`;
  const last = (list: Rec[]) => list.reduce<Rec | null>((a, b) => (!a || key(b) > key(a) ? b : a), null);
  const patch: Rec = { touch_count: touches.length, last_interaction: maxStr(lead.last_interaction, ...dated.map((t) => t.date)) };
  const ig = dated.filter((t) => !isWa(t));
  const out = last(ig.filter(isOut)), inn = last(ig.filter(isIn));
  patch.last_out_date = maxStr(lead.last_out_date, out?.date);
  patch.last_in_date = maxStr(lead.last_in_date, inn?.date);
  const newest = last([out, inn].filter((x): x is Rec => !!x));
  if (newest && String(newest.date) >= String(maxStr(lead.last_out_date, lead.last_in_date) ?? "")) patch.last_speaker = isIn(newest) ? "lead" : "us";
  const wa = last(dated.filter((t) => isWa(t) && (isIn(t) || t.type === "wa-resposta" || t.type === "wa-followup" || isOut(t))));
  if (wa && String(wa.date) >= String(lead.sdr_last_speech_date ?? "")) {
    patch.sdr_last_speech_date = wa.date;
    patch.sdr_last_speaker = isIn(wa) || wa.type === "wa-resposta" ? "lead" : "us";
  }
  return patch;
}

/** Recalcula o resumo dos leads que receberam (ou perderam) toques. */
export async function afterTouches(db: Db, leadIds: Iterable<unknown>): Promise<void> {
  const ids = [...new Set([...leadIds].filter((x): x is string => typeof x === "string" && x !== ""))];
  for (const id of ids) {
    const lead = await db.prepare(`SELECT * FROM "ProspectLead" WHERE id = ?`).bind(id).first<Rec>();
    if (!lead) continue;
    const { results } = await db.prepare(`SELECT type, date, time, channel, created_date FROM "ProspectTouch" WHERE lead_id = ?`).bind(id).all<Rec>();
    const s = summarize(lead, results);
    const changed = Object.keys(s).filter((k) => (s[k] ?? null) !== (lead[k] ?? null));
    if (!changed.length) continue;
    await db
      .prepare(`UPDATE "ProspectLead" SET ${changed.map((k) => `"${k}" = ?`).join(", ")}, "updated_date" = ? WHERE id = ?`)
      .bind(...changed.map((k) => s[k] ?? null), new Date().toISOString(), id)
      .run();
  }
}
