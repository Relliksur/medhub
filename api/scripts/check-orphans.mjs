// Detalha os órfãos sem mostrar dado pessoal: só ids técnicos (clinic_id/lead_id) e contagens.
import fs from "node:fs";
import path from "node:path";
import { NodeDb } from "../test/d1-node.ts";
import { parseCsv } from "../src/importer.ts";
const [exp, out] = process.argv.slice(2);
const db = new NodeDb();
for (const f of fs.readdirSync(out).filter((x) => x.endsWith(".sql")).sort()) db.raw.exec(fs.readFileSync(path.join(out, f), "utf8"));
const q = (s) => db.raw.prepare(s).all();
for (const t of ["Pipeline", "PipelineStage", "Template"]) {
  console.log(t, "clinic_id órfão:", JSON.stringify(q(`SELECT clinic_id v, count(*) c FROM "${t}" WHERE clinic_id IS NOT NULL AND clinic_id NOT IN (SELECT id FROM "Organization") GROUP BY clinic_id`)));
}
console.log("Task.lead_id órfão distinto:", q(`SELECT count(DISTINCT lead_id) c FROM "Task" WHERE lead_id IS NOT NULL AND lead_id NOT IN (SELECT id FROM "Contact")`)[0].c);
const rep = JSON.parse(fs.readFileSync(path.join(out, "import-report.json"), "utf8"));
const rej = rep.rejected.find((r) => r.entity === "Contact");
if (rej) {
  console.log("Contato rejeitado: tarefas que apontam para ele:", q(`SELECT count(*) c FROM "Task" WHERE lead_id = '${rej.id}'`)[0].c);
  const [h, ...rows] = parseCsv(fs.readFileSync(path.join(exp, "Contact_export.csv"), "utf8"));
  const row = rows.find((r) => r[h.indexOf("id")] === rej.id);
  console.log("Colunas preenchidas nele:", h.filter((c, i) => row[i] !== "").join(", "));
}
console.log("Task: status", JSON.stringify(q(`SELECT status, count(*) c FROM "Task" GROUP BY status`)));
console.log("Contact: deleted_at preenchido (lixeira):", q(`SELECT count(*) c FROM "Contact" WHERE deleted_at IS NOT NULL`)[0].c);
console.log("Holding.master_user_id distintos:", q(`SELECT count(DISTINCT master_user_id) c FROM "Holding"`)[0].c, "| ClinicMember user_id distintos:", q(`SELECT count(DISTINCT user_id) c FROM "ClinicMember"`)[0].c);
