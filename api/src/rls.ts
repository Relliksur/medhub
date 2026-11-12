// Avaliador das regras de acesso (RLS) herdadas das entidades da Base44.
//
// Cada regra pode ser avaliada de dois jeitos que PRECISAM dar o mesmo resultado
// (há um teste de paridade em test/rls.test.ts):
//   - evalRule  : sobre um registro em memória (create / update / delete)
//   - ruleToSql : vira um trecho de WHERE (read / listagens / deleteMany)
//
// Princípio: falhar fechado. Qualquer coisa que não entendemos (operador novo, campo
// inexistente, template estranho) lança RuleError e a operação é negada.
import { isColumn } from "./meta.ts";

export type Op = "read" | "create" | "update" | "delete";
export type Rule = boolean | Record<string, unknown>;

export interface RlsUser {
  id: string;
  email: string;
  role: string; // master | admin | user
  data: { clinic_ids?: string[]; holding_id?: string | null; [k: string]: unknown };
}

export class RuleError extends Error {}

type Rec = Record<string, unknown>;

// ---------- utilidades ----------
function getPath(obj: unknown, path: string[]): unknown {
  let cur: unknown = obj;
  for (const p of path) {
    if (cur === null || typeof cur !== "object") return undefined;
    cur = (cur as Rec)[p];
  }
  return cur;
}

// "{{user.data.clinic_ids}}" -> valor; qualquer outra coisa é literal.
function resolve(v: unknown, user: RlsUser): unknown {
  if (typeof v === "string") {
    const m = /^\{\{\s*([\w.]+)\s*\}\}$/.exec(v);
    if (m) {
      const parts = m[1].split(".");
      if (parts[0] !== "user") throw new RuleError(`template inválido: ${v}`);
      return getPath(user, parts.slice(1));
    }
  }
  return v;
}

function fieldOf(key: string): string {
  if (key.startsWith("data.")) return key.slice(5);
  if (key === "id" || key === "created_by" || key === "created_date" || key === "updated_date") return key;
  throw new RuleError(`chave de regra não suportada: ${key}`);
}

function asArray(v: unknown, what: string): unknown[] {
  if (!Array.isArray(v) || v.length === 0) throw new RuleError(`${what} precisa ser lista não vazia`);
  return v;
}

function isPlainObject(v: unknown): v is Rec {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function userCondition(spec: unknown, user: RlsUser): boolean {
  if (!isPlainObject(spec) || Object.keys(spec).length === 0) throw new RuleError("user_condition inválido");
  for (const [k, want] of Object.entries(spec)) {
    const have = getPath(user, k.split("."));
    if (Array.isArray(want)) {
      if (!want.includes(have)) return false;
    } else if (have === undefined || have === null || have !== want) {
      return false;
    }
  }
  return true;
}

// Só aceitamos igualdade e $in nas regras (o que as entidades usam hoje).
function fieldSpec(spec: unknown, user: RlsUser): { eq?: unknown; in?: unknown[] | null } {
  if (isPlainObject(spec)) {
    const keys = Object.keys(spec);
    if (keys.length !== 1 || keys[0] !== "$in") throw new RuleError(`operador não suportado: ${keys.join(",")}`);
    const arr = resolve(spec.$in, user);
    return { in: Array.isArray(arr) ? arr : null };
  }
  return { eq: resolve(spec, user) };
}

// ---------- avaliação em memória ----------
export function evalRule(rule: Rule, user: RlsUser, rec: Rec): boolean {
  if (typeof rule === "boolean") return rule;
  if (!isPlainObject(rule)) throw new RuleError("regra inválida");
  const keys = Object.keys(rule);
  if (keys.length === 0) throw new RuleError("regra vazia");
  for (const k of keys) {
    const v = rule[k];
    let ok: boolean;
    if (k === "$or") ok = asArray(v, "$or").some((r) => evalRule(r as Rule, user, rec));
    else if (k === "$and") ok = asArray(v, "$and").every((r) => evalRule(r as Rule, user, rec));
    else if (k === "user_condition") ok = userCondition(v, user);
    else {
      const have = rec[fieldOf(k)];
      const s = fieldSpec(v, user);
      if (have === undefined || have === null) ok = false;
      else if (s.in !== undefined) ok = s.in !== null && s.in.includes(have);
      else ok = s.eq !== undefined && s.eq !== null && have === s.eq;
    }
    if (!ok) return false;
  }
  return true;
}

// ---------- tradução para SQL ----------
export type Sql =
  | { kind: "true" }
  | { kind: "false" }
  | { kind: "expr"; sql: string; params: unknown[] };

export const SQL_TRUE: Sql = { kind: "true" };
export const SQL_FALSE: Sql = { kind: "false" };

export function sqlAnd(parts: Sql[]): Sql {
  const exprs: Extract<Sql, { kind: "expr" }>[] = [];
  for (const p of parts) {
    if (p.kind === "false") return SQL_FALSE;
    if (p.kind === "expr") exprs.push(p);
  }
  if (exprs.length === 0) return SQL_TRUE;
  if (exprs.length === 1) return exprs[0];
  return { kind: "expr", sql: exprs.map((e) => `(${e.sql})`).join(" AND "), params: exprs.flatMap((e) => e.params) };
}

export function sqlOr(parts: Sql[]): Sql {
  const exprs: Extract<Sql, { kind: "expr" }>[] = [];
  for (const p of parts) {
    if (p.kind === "true") return SQL_TRUE;
    if (p.kind === "expr") exprs.push(p);
  }
  if (exprs.length === 0) return SQL_FALSE;
  if (exprs.length === 1) return exprs[0];
  return { kind: "expr", sql: exprs.map((e) => `(${e.sql})`).join(" OR "), params: exprs.flatMap((e) => e.params) };
}

export const quoteId = (id: string) => `"${id.replace(/"/g, '""')}"`;

export function ruleToSql(rule: Rule, user: RlsUser, entity: string): Sql {
  if (typeof rule === "boolean") return rule ? SQL_TRUE : SQL_FALSE;
  if (!isPlainObject(rule)) throw new RuleError("regra inválida");
  const keys = Object.keys(rule);
  if (keys.length === 0) throw new RuleError("regra vazia");
  const parts: Sql[] = [];
  for (const k of keys) {
    const v = rule[k];
    if (k === "$or") parts.push(sqlOr(asArray(v, "$or").map((r) => ruleToSql(r as Rule, user, entity))));
    else if (k === "$and") parts.push(sqlAnd(asArray(v, "$and").map((r) => ruleToSql(r as Rule, user, entity))));
    else if (k === "user_condition") parts.push(userCondition(v, user) ? SQL_TRUE : SQL_FALSE);
    else {
      const col = fieldOf(k);
      if (!isColumn(entity, col)) throw new RuleError(`campo inexistente em ${entity}: ${col}`);
      const s = fieldSpec(v, user);
      if (s.in !== undefined) {
        if (s.in === null || s.in.length === 0) parts.push(SQL_FALSE);
        else parts.push({ kind: "expr", sql: `${quoteId(col)} IN (SELECT value FROM json_each(?))`, params: [JSON.stringify(s.in)] });
      } else if (s.eq === undefined || s.eq === null) parts.push(SQL_FALSE);
      else parts.push({ kind: "expr", sql: `${quoteId(col)} = ?`, params: [s.eq] });
    }
  }
  return sqlAnd(parts);
}
