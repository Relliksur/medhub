// Confere o SQL gerado pela importação contra o export, SEM imprimir dados pessoais:
//   node scripts/check-import.mjs <pasta-do-export> <pasta-import-out>
// Aplica o SQL num banco em memória e mostra contagens, tipos e vínculos órfãos.
import fs from "node:fs";
import path from "node:path";
import { NodeDb } from "../test/d1-node.ts";
import { parseCsv } from "../src/importer.ts";
import { META } from "../src/meta.ts";

const [exp, out] = process.argv.slice(2);
if (!exp || !out) { console.error("Uso: node scripts/check-import.mjs <export> <import-out>"); process.exit(2); }
const db = new NodeDb();
for (const f of fs.readdirSync(out).filter((x) => x.endsWith(".sql")).sort()) db.raw.exec(fs.readFileSync(path.join(out, f), "utf8"));
const q = (sql) => db.raw.prepare(sql).all();
const report = JSON.parse(fs.readFileSync(path.join(out, "import-report.json"), "utf8"));

console.log("== Contagem: linhas no CSV x gravadas x rejeitadas");
for (const f of fs.readdirSync(exp).filter((x) => /\.csv$/i.test(x)).sort()) {
  const ent = f.replace(/(_export)?\.csv$/i, "");
  const rows = Math.max(parseCsv(fs.readFileSync(path.join(exp, f), "utf8")).length - 1, 0);
  if (!rows) continue;
  const inDb = META[ent] ? q(`SELECT count(*) c FROM "${ent}"`)[0].c : "?";
  const rej = report.rejected.filter((r) => r.entity === ent).length;
  const lock = ent === "ChannelSecret" ? report.droppedLocks : 0;
  const ok = rows === inDb + rej + lock;
  console.log(`${ok ? "✔" : "✖"} ${ent}: csv=${rows} banco=${inDb} rejeitadas=${rej}${lock ? " locks=" + lock : ""}`);
}

console.log("\n== Formato dos campos (só o formato, nunca o conteúdo)");
const shape = (v) => (v == null ? "nulo" : /^\d{4}-\d\d-\d\dT/.test(v) ? "data-ISO" : /^[\[{]/.test(v) ? "json" : typeof v === "number" ? "número" : "texto");
for (const [ent, cols] of [["Contact", ["created_date", "tags", "custom_fields", "history", "birth_date", "last_contact", "entered_date", "deleted_at"]], ["Task", ["due_date", "created_date"]], ["Organization", ["settings", "onboarding_data"]], ["Role", ["permissions"]], ["PipelineStage", ["required_fields", "order"]], ["Pipeline", ["is_default", "is_triage"]]]) {
  const parts = cols.map((c) => {
    const kinds = {};
    for (const r of q(`SELECT "${c}" v FROM "${ent}"`)) { const k = shape(r.v); kinds[k] = (kinds[k] ?? 0) + 1; }
    return `${c}=${JSON.stringify(kinds)}`;
  });
  console.log(`${ent}: ${parts.join("  ")}`);
}
let badJson = 0;
for (const [ent, m] of Object.entries(META)) for (const [c, f] of Object.entries(m.fields)) if (f.kind === "json") {
  for (const r of q(`SELECT "${c}" v FROM "${ent}" WHERE "${c}" IS NOT NULL`)) { try { JSON.parse(r.v); } catch { badJson++; } }
}
console.log(`Campos JSON inválidos no banco: ${badJson}`);

console.log("\n== Vínculos órfãos (referência a registro que não existe)");
const orphan = (label, sql) => { const n = q(sql)[0].c; console.log(`${n === 0 ? "✔" : "✖"} ${label}: ${n}`); };
orphan("Organization.holding_id → Holding", `SELECT count(*) c FROM "Organization" WHERE holding_id IS NOT NULL AND holding_id NOT IN (SELECT id FROM "Holding")`);
for (const t of ["Contact", "Task", "Pipeline", "PipelineStage", "Role", "SheetIntegration", "SheetRecord", "Template", "TaskTemplate"]) {
  orphan(`${t}.clinic_id → Organization`, `SELECT count(*) c FROM "${t}" WHERE clinic_id IS NOT NULL AND clinic_id NOT IN (SELECT id FROM "Organization")`);
}
orphan("Contact.stage_id → PipelineStage", `SELECT count(*) c FROM "Contact" WHERE stage_id IS NOT NULL AND stage_id NOT IN (SELECT id FROM "PipelineStage")`);
orphan("Contact.pipeline_id → Pipeline", `SELECT count(*) c FROM "Contact" WHERE pipeline_id IS NOT NULL AND pipeline_id NOT IN (SELECT id FROM "Pipeline")`);
orphan("PipelineStage.pipeline_id → Pipeline", `SELECT count(*) c FROM "PipelineStage" WHERE pipeline_id NOT IN (SELECT id FROM "Pipeline")`);
orphan("Task.lead_id → Contact", `SELECT count(*) c FROM "Task" WHERE lead_id IS NOT NULL AND lead_id NOT IN (SELECT id FROM "Contact")`);
orphan("ClinicMember.organization_id → Organization", `SELECT count(*) c FROM "ClinicMember" WHERE organization_id NOT IN (SELECT id FROM "Organization")`);
orphan("ClinicMember.holding_id → Holding", `SELECT count(*) c FROM "ClinicMember" WHERE holding_id IS NOT NULL AND holding_id NOT IN (SELECT id FROM "Holding")`);

console.log("\n== Quem aparece como usuário nas referências (precisa existir em User)");
const refs = new Set();
for (const r of q(`SELECT user_id v FROM "ClinicMember" WHERE user_id IS NOT NULL UNION SELECT master_user_id FROM "Holding" WHERE master_user_id IS NOT NULL UNION SELECT owner_id FROM "Contact" WHERE owner_id IS NOT NULL UNION SELECT assignee_id FROM "Task" WHERE assignee_id IS NOT NULL`)) refs.add(r.v);
console.log(`ids de usuário referenciados: ${refs.size}; User importados: ${q(`SELECT count(*) c FROM "User"`)[0].c}`);
console.log("\n== ClinicMember por papel/status");
for (const r of q(`SELECT role, status, count(*) c FROM "ClinicMember" GROUP BY role, status`)) console.log(`  ${r.role}/${r.status}: ${r.c}`);
