#!/usr/bin/env node
// Gera, a partir de base44/entities/*.jsonc:
//   - api/migrations/0001_init.sql        (esquema do D1)
//   - api/src/generated/entities.json     (metadados de campos + regras RLS originais)
//
// Uso: node api/scripts/gen-schema.mjs [--write-sql]
// Não acessa rede nem a conta Cloudflare: só lê e escreve arquivos locais.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const entitiesDir = path.join(root, "base44", "entities");
const outSql = path.join(root, "api", "migrations", "0001_init.sql");
const outMeta = path.join(root, "api", "src", "generated", "entities.json");

// Remove comentários // e /* */ e vírgulas finais (JSONC -> JSON), respeitando strings.
function stripJsonc(s) {
  let o = "";
  let i = 0;
  let str = false;
  while (i < s.length) {
    const c = s[i];
    const n = s[i + 1];
    if (str) {
      o += c;
      if (c === "\\") { o += n; i += 2; continue; }
      if (c === '"') str = false;
      i++;
      continue;
    }
    if (c === '"') { str = true; o += c; i++; continue; }
    if (c === "/" && n === "/") { while (i < s.length && s[i] !== "\n") i++; continue; }
    if (c === "/" && n === "*") {
      i += 2;
      while (i < s.length && !(s[i] === "*" && s[i + 1] === "/")) i++;
      i += 2;
      continue;
    }
    o += c;
    i++;
  }
  return o.replace(/,(\s*[}\]])/g, "$1");
}

const q = (id) => `"${String(id).replace(/"/g, '""')}"`;

// Colunas que a Base44 adiciona automaticamente a toda entidade.
const BASE_COLUMNS = [
  ["id", "TEXT PRIMARY KEY"],
  ["created_date", "TEXT NOT NULL"],
  ["updated_date", "TEXT NOT NULL"],
  ["created_by", "TEXT"],
];
const BASE_NAMES = new Set(BASE_COLUMNS.map(([n]) => n));

// A entidade User da Base44 é embutida: já traz estes campos além dos declarados.
const USER_BUILTIN = {
  email: { type: "string", title: "E-mail" },
  full_name: { type: "string", title: "Nome completo" },
  disabled: { type: "boolean", title: "Desativado" },
  // Campos de perfil que a Base44 guardava em user.data (updateMe).
  display_name: { type: "string", title: "Nome de exibição" },
  phone: { type: "string", title: "Telefone" },
};

function sqlType(p) {
  switch (p.type) {
    case "number": return "REAL";
    case "integer": return "INTEGER";
    case "boolean": return "INTEGER"; // 0/1
    case "array":
    case "object": return "TEXT"; // JSON serializado
    default: return "TEXT"; // string, date, date-time
  }
}

function kindOf(p) {
  if (p.type === "array" || p.type === "object") return "json";
  if (p.type === "boolean") return "bool";
  if (p.type === "number" || p.type === "integer") return "number";
  return "text";
}

const files = fs.readdirSync(entitiesDir).filter((f) => f.endsWith(".jsonc")).sort();
const meta = {};
const perEntity = {};
const sql = [
  "-- GERADO por api/scripts/gen-schema.mjs a partir de base44/entities/*.jsonc",
  "-- Não edite à mão: altere a entidade e gere de novo (ou crie uma migração nova).",
  "-- Convenções: id TEXT; datas em ISO-8601 (TEXT); boolean 0/1; array/object em JSON (TEXT).",
  "",
];

for (const f of files) {
  const def = JSON.parse(stripJsonc(fs.readFileSync(path.join(entitiesDir, f), "utf8")));
  const name = def.name;
  const props = { ...(name === "User" ? USER_BUILTIN : {}), ...(def.properties || {}) };
  const required = new Set(def.required || []);

  const cols = [...BASE_COLUMNS.map(([n, t]) => `  ${q(n)} ${t}`)];
  const fields = {};
  for (const [field, p] of Object.entries(props)) {
    if (BASE_NAMES.has(field)) continue;
    const t = sqlType(p);
    let line = `  ${q(field)} ${t}`;
    if (p.default !== undefined && p.default !== null && typeof p.default !== "object") {
      const d = typeof p.default === "boolean" ? (p.default ? 1 : 0) : p.default;
      line += ` DEFAULT ${typeof d === "number" ? d : `'${String(d).replace(/'/g, "''")}'`}`;
    }
    cols.push(line);
    fields[field] = {
      kind: kindOf(p),
      ...(p.enum ? { enum: p.enum } : {}),
      ...(required.has(field) ? { required: true } : {}),
      ...(p.default !== undefined ? { default: p.default } : {}),
    };
  }

  const chunk = [];
  chunk.push(`CREATE TABLE IF NOT EXISTS ${q(name)} (`);
  chunk.push(cols.join(",\n"));
  chunk.push(");");

  // Índices: created_date (ordenação padrão) e toda coluna terminada em _id / email.
  chunk.push(`CREATE INDEX IF NOT EXISTS ${q(`idx_${name}_created`)} ON ${q(name)} ("created_date");`);
  for (const field of Object.keys(fields)) {
    if (/_id$/.test(field) || field === "email") {
      chunk.push(`CREATE INDEX IF NOT EXISTS ${q(`idx_${name}_${field}`)} ON ${q(name)} (${q(field)});`);
    }
  }
  chunk.push("");
  sql.push(...chunk);
  perEntity[name] = chunk;

  meta[name] = { fields, required: [...required], rls: def.rls || null };
}

fs.mkdirSync(path.dirname(outSql), { recursive: true });
fs.mkdirSync(path.dirname(outMeta), { recursive: true });
// A migração 0001 já foi aplicada no D1 real e NUNCA deve ser reescrita por engano:
// só gravamos o SQL com --write-sql. Mudanças de esquema depois dela entram como
// migrações novas (0002, 0003...), escritas à mão.
const writeSql = process.argv.includes("--write-sql");
if (writeSql) fs.writeFileSync(outSql, sql.join("\n"));
// Migração só das entidades novas:  --migration migrations/0006_x.sql --only A,B,C
// (CREATE TABLE IF NOT EXISTS: aplicar duas vezes não quebra; a 0001 não é tocada)
const mi = process.argv.indexOf("--migration");
if (mi >= 0) {
  const only = (process.argv[process.argv.indexOf("--only") + 1] || "").split(",").filter(Boolean);
  if (!only.length || only.some((n) => !perEntity[n])) { console.error("--only precisa listar entidades existentes"); process.exit(1); }
  const out = path.resolve(process.argv[mi + 1]);
  const head = ["-- Entidades do módulo Prospecção. GERADO por scripts/gen-schema.mjs (--migration/--only); depois de aplicada, não edite.", ""];
  fs.writeFileSync(out, [...head, ...only.flatMap((n) => perEntity[n])].join("\n"));
  console.log(`Migração: ${path.relative(root, out)} (${only.length} entidades)`);
}
fs.writeFileSync(outMeta, JSON.stringify(meta, null, 2) + "\n");

const nFields = Object.values(meta).reduce((a, m) => a + Object.keys(m.fields).length, 0);
console.log(`Entidades: ${files.length} | campos: ${nFields}`);
console.log(writeSql ? `SQL:  ${path.relative(root, outSql)}` : "SQL:  (não gravado; use --write-sql)");
console.log(`Meta: ${path.relative(root, outMeta)}`);
