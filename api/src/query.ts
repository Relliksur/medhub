// Linguagem de consulta estilo MongoDB (a mesma do SDK da Base44) -> SQL parametrizado.
// Identificadores só saem da lista de colunas da entidade; valores sempre vão como parâmetros.
import { META, SYSTEM_FIELDS, isColumn, type FieldKind } from "./meta.ts";
import { SQL_FALSE, SQL_TRUE, quoteId, sqlAnd, sqlOr, type Sql } from "./rls.ts";
import { HttpError } from "./errors.ts";

const qErr = (code: string, msg: string) => new HttpError(400, code, msg);

function kindOf(entity: string, col: string): FieldKind {
  if ((SYSTEM_FIELDS as readonly string[]).includes(col)) return "text";
  return META[entity].fields[col].kind;
}

function bindValue(kind: FieldKind, col: string, v: unknown): unknown {
  if (kind === "json") throw qErr("query_json_field", `Não é possível filtrar pelo campo estruturado "${col}"`);
  if (kind === "bool") return v === true || v === 1 ? 1 : 0;
  if (kind === "number") {
    const n = typeof v === "number" ? v : Number(v);
    if (!Number.isFinite(n)) throw qErr("query_value", `Valor numérico inválido em "${col}"`);
    return n;
  }
  if (typeof v === "string") return v;
  if (typeof v === "number") return String(v);
  throw qErr("query_value", `Valor inválido em "${col}"`);
}

function expr(sql: string, ...params: unknown[]): Sql {
  return { kind: "expr", sql, params };
}

// Converte regex simples (^literal$, literal, ^prefixo, sufixo$) em LIKE/GLOB.
// D1 não tem REGEXP; padrões complexos são recusados em vez de interpretados errado.
function regexToPattern(pattern: string, ci: boolean): { op: "LIKE" | "GLOB"; value: string; escape: boolean } {
  let p = pattern;
  const start = p.startsWith("^");
  if (start) p = p.slice(1);
  const end = p.endsWith("$") && !p.endsWith("\\$");
  if (end) p = p.slice(0, -1);
  let body = "";
  for (let i = 0; i < p.length; i++) {
    const c = p[i];
    if (c === "\\") {
      if (i + 1 >= p.length) throw qErr("regex_not_supported", "Expressão regular não suportada");
      body += p[++i];
    } else if (".*+?()[]{}|^$".includes(c)) {
      throw qErr("regex_not_supported", "Expressão regular não suportada (use texto simples, ^início ou fim$)");
    } else body += c;
  }
  if (ci) {
    const esc = body.replace(/[\\%_]/g, (m) => "\\" + m);
    return { op: "LIKE", value: (start ? "" : "%") + esc + (end ? "" : "%"), escape: true };
  }
  const g = body.replace(/[*?[]/g, (m) => `[${m}]`);
  return { op: "GLOB", value: (start ? "" : "*") + g + (end ? "" : "*"), escape: false };
}

function fieldCond(entity: string, col: string, spec: unknown): Sql {
  if (!isColumn(entity, col)) throw qErr("query_unknown_field", `Campo desconhecido: ${col}`);
  const kind = kindOf(entity, col);
  const c = quoteId(col);
  const isOps = spec !== null && typeof spec === "object" && !Array.isArray(spec);
  if (!isOps) {
    if (spec === null) return expr(`${c} IS NULL`);
    if (Array.isArray(spec)) throw qErr("query_value", `Valor inválido em "${col}"`);
    return expr(`${c} = ?`, bindValue(kind, col, spec));
  }
  const parts: Sql[] = [];
  const ops = spec as Record<string, unknown>;
  let regex: string | null = null;
  let options = "";
  for (const [op, arg] of Object.entries(ops)) {
    switch (op) {
      case "$eq":
        parts.push(arg === null ? expr(`${c} IS NULL`) : expr(`${c} = ?`, bindValue(kind, col, arg)));
        break;
      case "$ne":
        parts.push(arg === null ? expr(`${c} IS NOT NULL`) : expr(`(${c} IS NULL OR ${c} <> ?)`, bindValue(kind, col, arg)));
        break;
      case "$gt": case "$gte": case "$lt": case "$lte": {
        const sym = { $gt: ">", $gte: ">=", $lt: "<", $lte: "<=" }[op]!;
        parts.push(expr(`${c} ${sym} ?`, bindValue(kind, col, arg)));
        break;
      }
      case "$in": case "$nin": {
        if (!Array.isArray(arg)) throw qErr("query_value", `${op} precisa de uma lista`);
        const vals = arg.map((x) => bindValue(kind, col, x));
        if (op === "$in") parts.push(vals.length === 0 ? SQL_FALSE : expr(`${c} IN (SELECT value FROM json_each(?))`, JSON.stringify(vals)));
        else parts.push(vals.length === 0 ? SQL_TRUE : expr(`(${c} IS NULL OR ${c} NOT IN (SELECT value FROM json_each(?)))`, JSON.stringify(vals)));
        break;
      }
      case "$exists":
        parts.push(expr(arg ? `${c} IS NOT NULL` : `${c} IS NULL`));
        break;
      case "$regex": regex = String(arg); break;
      case "$options": options = String(arg); break;
      default:
        throw qErr("query_operator", `Operador não suportado: ${op}`);
    }
  }
  if (regex !== null) {
    if (kind !== "text") throw qErr("regex_not_supported", `Regex só vale para campos de texto ("${col}")`);
    const r = regexToPattern(regex, options.includes("i"));
    parts.push(expr(`${c} ${r.op} ?${r.escape ? " ESCAPE '\\'" : ""}`, r.value));
  }
  if (parts.length === 0) throw qErr("query_operator", `Condição vazia em "${col}"`);
  return sqlAnd(parts);
}

export function buildWhere(entity: string, query: unknown, depth = 0): Sql {
  if (query === undefined || query === null) return SQL_TRUE;
  if (typeof query !== "object" || Array.isArray(query)) throw qErr("query_invalid", "Consulta inválida");
  if (depth > 6) throw qErr("query_deep", "Consulta aninhada demais");
  const parts: Sql[] = [];
  for (const [k, v] of Object.entries(query as Record<string, unknown>)) {
    if (k === "$or" || k === "$and" || k === "$nor") {
      if (!Array.isArray(v) || v.length === 0 || v.length > 50) throw qErr("query_invalid", `${k} precisa de lista (1 a 50)`);
      const subs = v.map((q) => buildWhere(entity, q, depth + 1));
      if (k === "$or") parts.push(sqlOr(subs));
      else if (k === "$and") parts.push(sqlAnd(subs));
      else {
        const o = sqlOr(subs);
        parts.push(o.kind === "true" ? SQL_FALSE : o.kind === "false" ? SQL_TRUE : expr(`NOT (${o.sql})`, ...o.params));
      }
    } else if (k.startsWith("$")) {
      throw qErr("query_operator", `Operador não suportado: ${k}`);
    } else parts.push(fieldCond(entity, k, v));
  }
  return sqlAnd(parts);
}

export function buildOrder(entity: string, sort: unknown): string {
  const raw = typeof sort === "string" && sort.trim() ? sort : "-created_date";
  const items = raw.split(",").map((s) => s.trim()).filter(Boolean);
  if (items.length === 0 || items.length > 4) throw qErr("sort_invalid", "Ordenação inválida");
  const out = items.map((it) => {
    const desc = it.startsWith("-");
    const col = it.replace(/^[-+]/, "");
    if (!isColumn(entity, col)) throw qErr("sort_unknown_field", `Campo de ordenação desconhecido: ${col}`);
    if (kindOf(entity, col) === "json") throw qErr("sort_json_field", `Não é possível ordenar por "${col}"`);
    return `${quoteId(col)} ${desc ? "DESC" : "ASC"}`;
  });
  // desempate estável pela ordem de inserção (rowid), na mesma direção da 1ª chave
  return [...out, `rowid ${items[0].startsWith("-") ? "DESC" : "ASC"}`].join(", ");
}
