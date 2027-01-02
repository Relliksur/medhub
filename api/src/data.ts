// Serviço de dados genérico: o equivalente a base44.entities.<Entidade>.* sobre o D1,
// sempre passando pelo RLS (read/create/update/delete) e pelas travas de guards.ts.
import type { Db, Stmt } from "./db.ts";
import type { Actor } from "./actor.ts";
import { META, SYSTEM_FIELDS, hasEntity, type FieldMeta } from "./meta.ts";
import { evalRule, ruleToSql, quoteId, sqlAnd, SQL_FALSE, SQL_TRUE, RuleError, type Op, type Sql } from "./rls.ts";
import { ruleFor } from "./policies.ts";
import { buildOrder, buildWhere } from "./query.ts";
import { runGuard } from "./guards.ts";
import { afterTouches, beforeWrite, type HoldingCache } from "./prospect-hooks.ts";
import { HttpError, badRequest, forbidden, notFound } from "./errors.ts";

type Rec = Record<string, unknown>;

export const DEFAULT_LIMIT = 50;
export const MAX_LIMIT = 5000;
const CHUNK = 400; // instruções por batch no D1

export function newId(): string {
  const b = new Uint8Array(12);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

// ---------- codec linha do banco <-> objeto do app ----------
export function decodeRow(entity: string, row: Rec): Rec {
  const out: Rec = {};
  const fields = META[entity].fields;
  for (const [k, v] of Object.entries(row)) {
    if (v === null || v === undefined) continue; // a Base44 omite campos vazios
    const f = fields[k];
    if (!f) { out[k] = v; continue; }
    if (f.kind === "bool") out[k] = v === 1 || v === true || v === "1";
    else if (f.kind === "json") {
      try { out[k] = JSON.parse(v as string); } catch { out[k] = v; }
    } else out[k] = v;
  }
  return out;
}

const invalid = (field: string, why: string) => new HttpError(422, "invalid_value", `Campo "${field}": ${why}`);

function encodeField(name: string, f: FieldMeta, v: unknown): unknown {
  if (v === null) return null;
  if (f.enum && !f.enum.includes(v as string)) throw invalid(name, `valor fora da lista (${f.enum.join(", ")})`);
  switch (f.kind) {
    case "json":
      if (typeof v === "function" || typeof v === "symbol") throw invalid(name, "valor inválido");
      return JSON.stringify(v);
    case "bool":
      if (typeof v !== "boolean") throw invalid(name, "precisa ser verdadeiro ou falso");
      return v ? 1 : 0;
    case "number": {
      const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
      if (!Number.isFinite(n)) throw invalid(name, "precisa ser número");
      return n;
    }
    default:
      if (typeof v === "string") return v;
      if (typeof v === "number" || typeof v === "boolean") return String(v);
      throw invalid(name, "precisa ser texto");
  }
}

// Normalização de campos usados em comparações exatas pelo RLS. O e-mail do vínculo é
// comparado com o e-mail do login, então ambos ficam sem espaços e em minúsculas
// (na Base44 um convite digitado "Joao@Clinica.com" nunca casava com "joao@clinica.com").
const NORMALIZE: Record<string, Record<string, (v: string) => string>> = {
  ClinicMember: { email: (v) => v.trim().toLowerCase() },
};

// Campos desconhecidos e de sistema (id, created_*) são ignorados.
function encodeWrite(entity: string, data: Rec, mode: "create" | "update"): Rec {
  const m = META[entity];
  const cols: Rec = {};
  for (const [k, v] of Object.entries(data ?? {})) {
    if (v === undefined) continue;
    if ((SYSTEM_FIELDS as readonly string[]).includes(k)) continue;
    const f = m.fields[k];
    if (!f) continue;
    cols[k] = encodeField(k, f, v);
    const norm = NORMALIZE[entity]?.[k];
    if (norm && typeof cols[k] === "string") cols[k] = norm(cols[k] as string);
  }
  if (mode === "create") {
    for (const [k, f] of Object.entries(m.fields)) {
      if (!(k in cols) && f.default !== undefined && f.default !== null) cols[k] = encodeField(k, f, f.default);
    }
    for (const k of m.required) {
      const v = cols[k];
      if (v === undefined || v === null || v === "") throw new HttpError(422, "required", `Campo obrigatório: "${k}"`);
    }
  }
  return cols;
}

// ---------- serviço ----------
export class DataService {
  readonly db: Db;
  constructor(db: Db) {
    this.db = db;
  }

  private entity(name: string): string {
    if (!hasEntity(name)) throw new HttpError(404, "unknown_entity", `Entidade desconhecida: ${name}`);
    return name;
  }

  private who(actor: Actor): void {
    if (!actor.service && !actor.user) throw new HttpError(401, "unauthenticated", "Faça login para continuar");
  }

  private rlsSql(actor: Actor, entity: string, op: Op): Sql {
    if (actor.service) return SQL_TRUE;
    if (!actor.user) return SQL_FALSE;
    try {
      return ruleToSql(ruleFor(entity, op), actor.user, entity);
    } catch (e) {
      if (e instanceof RuleError) { console.error(`RLS ${entity}.${op}: ${e.message}`); return SQL_FALSE; }
      throw e;
    }
  }

  private can(actor: Actor, entity: string, op: Op, rec: Rec): boolean {
    if (actor.service) return true;
    if (!actor.user) return false;
    try {
      return evalRule(ruleFor(entity, op), actor.user, rec);
    } catch (e) {
      if (e instanceof RuleError) { console.error(`RLS ${entity}.${op}: ${e.message}`); return false; }
      throw e;
    }
  }

  private async select(entity: string, where: Sql, order: string, limit: number, skip: number): Promise<Rec[]> {
    if (where.kind === "false") return [];
    const w = where.kind === "expr" ? ` WHERE ${where.sql}` : "";
    const params = where.kind === "expr" ? where.params : [];
    const { results } = await this.db
      .prepare(`SELECT * FROM ${quoteId(entity)}${w} ORDER BY ${order} LIMIT ? OFFSET ?`)
      .bind(...params, limit, skip)
      .all<Rec>();
    return results.map((r) => decodeRow(entity, r));
  }

  private async rawById(entity: string, id: string): Promise<Rec | null> {
    const row = await this.db.prepare(`SELECT * FROM ${quoteId(entity)} WHERE id = ?`).bind(id).first<Rec>();
    return row ? decodeRow(entity, row) : null;
  }

  // ----- leitura -----
  async list(actor: Actor, entityName: string, o: { query?: unknown; sort?: unknown; limit?: unknown; skip?: unknown; fields?: unknown } = {}): Promise<Rec[]> {
    const entity = this.entity(entityName);
    this.who(actor);
    const where = sqlAnd([this.rlsSql(actor, entity, "read"), buildWhere(entity, o.query)]);
    const limit = Math.min(Math.max(Number.isFinite(Number(o.limit)) && o.limit !== undefined && o.limit !== null ? Math.floor(Number(o.limit)) : DEFAULT_LIMIT, 1), MAX_LIMIT);
    const skip = Math.max(Number.isFinite(Number(o.skip)) && o.skip ? Math.floor(Number(o.skip)) : 0, 0);
    const rows = await this.select(entity, where, buildOrder(entity, o.sort), limit, skip);
    if (Array.isArray(o.fields) && o.fields.length > 0) {
      const keep = new Set<string>(["id", ...o.fields.map(String)]);
      return rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => keep.has(k))));
    }
    return rows;
  }

  async get(actor: Actor, entityName: string, id: string): Promise<Rec> {
    const rows = await this.list(actor, entityName, { query: { id }, limit: 1 });
    if (rows.length === 0) throw notFound();
    return rows[0];
  }

  // ----- escrita -----
  private async planCreate(actor: Actor, entity: string, input: Rec, preserve = false, cache: HoldingCache = new Map()): Promise<{ stmt: Stmt; record: Rec }> {
    const keep = preserve && actor.service === true;
    const data = keep ? input : await beforeWrite(this.db, entity, input ?? {}, null, cache);
    const cols = encodeWrite(entity, data, "create");
    const now = new Date().toISOString();
    const id = keep && typeof data.id === "string" && data.id ? data.id : newId();
    const created = keep && typeof data.created_date === "string" ? data.created_date : now;
    const updated = keep && typeof data.updated_date === "string" ? data.updated_date : now;
    const by = keep && typeof data.created_by === "string" ? data.created_by : actor.user?.email ?? null;
    const record = { ...decodeRow(entity, cols), id, created_date: created, updated_date: updated, ...(by ? { created_by: by } : {}) };
    if (!this.can(actor, entity, "create", record)) throw forbidden();
    await runGuard({ db: this.db, actor, entity, op: "create", next: record });
    const names = ["id", "created_date", "updated_date", "created_by", ...Object.keys(cols)];
    const stmt = this.db
      .prepare(`INSERT INTO ${quoteId(entity)} (${names.map(quoteId).join(",")}) VALUES (${names.map(() => "?").join(",")})`)
      .bind(id, created, updated, by, ...Object.values(cols));
    return { stmt, record };
  }

  async create(actor: Actor, entityName: string, data: Rec, opts: { preserve?: boolean } = {}): Promise<Rec> {
    const entity = this.entity(entityName);
    this.who(actor);
    const { stmt, record } = await this.planCreate(actor, entity, data, opts.preserve);
    await stmt.run();
    if (entity === "ProspectTouch" && !opts.preserve) await afterTouches(this.db, [record.lead_id]);
    return record;
  }

  async bulkCreate(actor: Actor, entityName: string, items: Rec[], opts: { preserve?: boolean } = {}): Promise<Rec[]> {
    const entity = this.entity(entityName);
    this.who(actor);
    if (!Array.isArray(items) || items.length === 0) throw badRequest("items_required", "Envie uma lista de registros");
    if (items.length > 5000) throw badRequest("too_many", "No máximo 5000 registros por chamada");
    const plans = [];
    const cache: HoldingCache = new Map();
    for (const it of items) plans.push(await this.planCreate(actor, entity, it, opts.preserve, cache));
    for (let i = 0; i < plans.length; i += CHUNK) await this.db.batch(plans.slice(i, i + CHUNK).map((p) => p.stmt));
    if (entity === "ProspectTouch" && !opts.preserve) await afterTouches(this.db, plans.map((p) => p.record.lead_id));
    return plans.map((p) => p.record);
  }

  // Valida uma alteração sobre um registro existente e devolve o comando SQL.
  private async planUpdate(actor: Actor, entity: string, existing: Rec, input: Rec, cache: HoldingCache = new Map()): Promise<{ stmt: Stmt; record: Rec }> {
    const patch = await beforeWrite(this.db, entity, input ?? {}, existing, cache);
    const cols = encodeWrite(entity, patch, "update");
    const merged: Rec = { ...existing };
    for (const [k, v] of Object.entries(decodeRow(entity, cols))) merged[k] = v;
    for (const [k, v] of Object.entries(cols)) if (v === null) delete merged[k];
    if (!this.can(actor, entity, "update", existing) || !this.can(actor, entity, "update", merged)) throw forbidden();
    await runGuard({ db: this.db, actor, entity, op: "update", existing, next: merged });
    const now = new Date().toISOString();
    merged.updated_date = now;
    const sets = [...Object.keys(cols), "updated_date"];
    const stmt = this.db
      .prepare(`UPDATE ${quoteId(entity)} SET ${sets.map((c) => `${quoteId(c)} = ?`).join(", ")} WHERE id = ?`)
      .bind(...Object.values(cols), now, existing.id);
    return { stmt, record: merged };
  }

  private async visible(actor: Actor, entity: string, id: string): Promise<Rec> {
    const existing = await this.rawById(entity, id);
    // sem permissão de leitura, nem revelamos que o registro existe
    if (!existing || !this.can(actor, entity, "read", existing)) throw notFound();
    return existing;
  }

  async update(actor: Actor, entityName: string, id: string, patch: Rec): Promise<Rec> {
    const entity = this.entity(entityName);
    this.who(actor);
    const existing = await this.visible(actor, entity, id);
    const { stmt, record } = await this.planUpdate(actor, entity, existing, patch);
    await stmt.run();
    return record;
  }

  async bulkUpdate(actor: Actor, entityName: string, items: Rec[]): Promise<Rec[]> {
    const entity = this.entity(entityName);
    this.who(actor);
    if (!Array.isArray(items) || items.length === 0) throw badRequest("items_required", "Envie uma lista de registros");
    if (items.length > 5000) throw badRequest("too_many", "No máximo 5000 registros por chamada");
    for (const it of items) if (!it || typeof it.id !== "string") throw badRequest("id_required", "Cada item precisa de id");
    // uma leitura só para o lote inteiro: o D1 limita as consultas por requisição
    const rows = await this.select(entity, buildWhere(entity, { id: { $in: items.map((it) => it.id) } }), `"id" ASC`, MAX_LIMIT, 0);
    const byId = new Map(rows.map((r) => [r.id, r]));
    const plans = [];
    const cache: HoldingCache = new Map();
    for (const it of items) {
      const existing = byId.get(it.id);
      if (!existing || !this.can(actor, entity, "read", existing)) throw notFound();
      const plan = await this.planUpdate(actor, entity, existing, it, cache);
      byId.set(it.id, plan.record); // o mesmo id duas vezes no lote: o segundo parte do primeiro
      plans.push(plan);
    }
    for (let i = 0; i < plans.length; i += CHUNK) await this.db.batch(plans.slice(i, i + CHUNK).map((p) => p.stmt));
    return plans.map((p) => p.record);
  }

  async updateMany(actor: Actor, entityName: string, query: unknown, patch: Rec): Promise<{ updated: number }> {
    const entity = this.entity(entityName);
    this.who(actor);
    const q = buildWhere(entity, query);
    const where = sqlAnd([this.rlsSql(actor, entity, "read"), this.rlsSql(actor, entity, "update"), q]);
    const rows = await this.select(entity, where, `"id" ASC`, MAX_LIMIT + 1, 0);
    if (rows.length > MAX_LIMIT) throw badRequest("too_many", `A consulta alcança mais de ${MAX_LIMIT} registros`);
    const plans = [];
    for (const r of rows) plans.push(await this.planUpdate(actor, entity, r, patch));
    for (let i = 0; i < plans.length; i += CHUNK) await this.db.batch(plans.slice(i, i + CHUNK).map((p) => p.stmt));
    return { updated: plans.length };
  }

  // "Tempo real" por consulta leve: o que mudou desde `since` (e que o usuário pode ler).
  // Troca o WebSocket da Base44 (subscribe) sem Durable Objects: o navegador pergunta de tempos
  // em tempos, com intervalo crescente quando nada muda (ver src/api/client.js).
  // A 1ª chamada (sem since) só devolve o relógio do servidor. Exclusões não aparecem aqui:
  // as telas já recarregam a lista periodicamente.
  async changes(actor: Actor, entityName: string, o: { since?: unknown; limit?: unknown; query?: unknown } = {}): Promise<{ events: Rec[]; next: string }> {
    const entity = this.entity(entityName);
    this.who(actor);
    const nowIso = new Date().toISOString();
    const overlap = new Date(Date.now() - 2000).toISOString(); // cobre gravações simultâneas; o cliente deduplica
    const since = typeof o.since === "string" && /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(o.since) ? o.since : null;
    if (!since) return { events: [], next: overlap };
    const limit = Math.min(Math.max(Math.floor(Number(o.limit)) || 100, 1), 200);
    const base = o.query && typeof o.query === "object" && !Array.isArray(o.query) ? (o.query as Rec) : {};
    const rows = await this.list(actor, entity, { query: { ...base, updated_date: { $gt: since } }, sort: "updated_date", limit });
    const truncated = rows.length >= limit;
    const events = rows.map((r) => ({ type: String(r.created_date) > since ? "create" : "update", id: r.id, data: r }));
    return { events, next: truncated ? String(rows[rows.length - 1].updated_date) : overlap < nowIso ? overlap : nowIso };
  }

  async remove(actor: Actor, entityName: string, id: string): Promise<{ deleted: number }> {
    const entity = this.entity(entityName);
    this.who(actor);
    const existing = await this.visible(actor, entity, id);
    if (!this.can(actor, entity, "delete", existing)) throw forbidden();
    await runGuard({ db: this.db, actor, entity, op: "delete", existing });
    await this.db.prepare(`DELETE FROM ${quoteId(entity)} WHERE id = ?`).bind(id).run();
    if (entity === "ProspectTouch") await afterTouches(this.db, [existing.lead_id]);
    return { deleted: 1 };
  }

  async deleteMany(actor: Actor, entityName: string, query: unknown): Promise<{ deleted: number }> {
    const entity = this.entity(entityName);
    this.who(actor);
    if (!query || typeof query !== "object" || Array.isArray(query) || Object.keys(query).length === 0) {
      throw badRequest("query_required", "deleteMany exige uma consulta (não apaga tudo)");
    }
    const where = sqlAnd([this.rlsSql(actor, entity, "read"), this.rlsSql(actor, entity, "delete"), buildWhere(entity, query)]);
    const rows = await this.select(entity, where, `"id" ASC`, MAX_LIMIT + 1, 0);
    if (rows.length > MAX_LIMIT) throw badRequest("too_many", `A consulta alcança mais de ${MAX_LIMIT} registros`);
    for (const r of rows) await runGuard({ db: this.db, actor, entity, op: "delete", existing: r });
    const stmts: Stmt[] = [];
    for (let i = 0; i < rows.length; i += 1000) {
      const ids = rows.slice(i, i + 1000).map((r) => r.id);
      stmts.push(this.db.prepare(`DELETE FROM ${quoteId(entity)} WHERE id IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(ids)));
    }
    for (let i = 0; i < stmts.length; i += CHUNK) await this.db.batch(stmts.slice(i, i + CHUNK));
    return { deleted: rows.length };
  }
}
