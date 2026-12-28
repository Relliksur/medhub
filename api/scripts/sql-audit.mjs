// Auditoria de custo do D1: roda os testes registrando as consultas e mostra as que fazem
// varredura completa de tabela (lêem todas as linhas = custo cresce com os dados).
// Uso: node scripts/sql-audit.mjs
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const file = path.join(os.tmpdir(), `medhub-sql-audit-${Date.now()}.jsonl`);
const env = { ...process.env, SQL_AUDIT_FILE: file };
const suites = [
  ["test/data.test.ts", "test/auth.test.ts", "test/auth-http.test.ts", "test/functions-http.test.ts", "test/scheduled.test.ts", "test/continuum.test.ts"],
  ["test/meta/meta.test.ts", "test/meta/automation.test.ts"],
];
for (const s of suites) {
  spawnSync(process.execPath, ["--test", "--test-concurrency=1", ...s], { stdio: "ignore", env: { ...env, META_TEST_DB: "real" } });
}
if (!fs.existsSync(file)) { console.error("nenhuma consulta registrada"); process.exit(1); }

// banco com o esquema real para pedir o plano de execução
const db = new DatabaseSync(":memory:");
const dir = path.resolve("migrations");
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) db.exec(fs.readFileSync(path.join(dir, f), "utf8"));

const seen = new Map();
for (const line of fs.readFileSync(file, "utf8").split("\n").filter(Boolean)) {
  const { sql, params } = JSON.parse(line);
  const key = sql.replace(/\s+/g, " ").trim();
  const cur = seen.get(key) ?? { n: 0, params };
  cur.n++;
  seen.set(key, cur);
}
const scans = new Map();
const sorts = new Map();
let total = 0;
for (const [sql, { n, params }] of seen) {
  if (/^\s*INSERT/i.test(sql)) continue;
  total++;
  let plan;
  try { plan = db.prepare("EXPLAIN QUERY PLAN " + sql).all(...params.map((p) => (typeof p === "boolean" ? +p : p))); } catch (e) { continue; }
  for (const row of plan) {
    if (/USE TEMP B-TREE FOR (RIGHT PART OF )?ORDER BY/.test(row.detail)) {
      const t = /FROM "?(\w+)"?/.exec(sql)?.[1] ?? "?";
      sorts.set(t, (sorts.get(t) ?? 0) + n);
    }
    const m = /^SCAN (\S+)/.exec(row.detail);
    if (m && !/USING (COVERING )?INDEX/.test(row.detail) && !/^sqlite_/.test(m[1]) && m[1] !== "json_each") {
      const k = `${m[1]} :: ${sql.slice(0, 150)}`;
      scans.set(k, (scans.get(k) ?? 0) + n);
    }
  }
}
fs.rmSync(file, { force: true });
console.log(`Consultas distintas analisadas: ${total}`);
if (scans.size === 0) console.log("Nenhuma varredura completa de tabela. ✔");
else {
  console.log(`\nVarreduras completas de tabela (${scans.size}):`);
  for (const [k, n] of [...scans].sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(4)}x  ${k}`);
}

if (sorts.size) {
  const lista = [...sorts].sort((a, b) => b[1] - a[1]).map(([t, n]) => `${t} (${n}x)`).join(", ");
  console.log(`\nOrdenação em memória (lê todas as linhas do filtro antes de cortar o LIMIT) - informativo:\n  ${lista}`);
}
