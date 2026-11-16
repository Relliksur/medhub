// Confere o SQL de importação (Funil + Base44) contra o export, SEM imprimir dados pessoais.
//   node scripts/check-prospeccao.mjs --funil <pasta-funil> --out <import-out> --owner <email>
import fs from "node:fs";
import path from "node:path";
import { NodeDb } from "../test/d1-node.ts";
import { ownerBootstrap } from "../src/bootstrap.ts";

const a = process.argv.slice(2);
const opt = (n) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : undefined; };
const funilDir = opt("--funil"), out = opt("--out") || "import-out", owner = opt("--owner");
const db = new NodeDb();
for (const s of (await ownerBootstrap(owner)).sql) db.raw.exec(s);
for (const f of fs.readdirSync(out).filter((x) => /^import-\d+\.sql$/.test(x)).sort()) db.raw.exec(fs.readFileSync(path.join(out, f), "utf8"));
const q = (s) => db.raw.prepare(s).all();
const one = (s) => Object.values(q(s)[0])[0];
let bad = 0;
const ok = (c, msg) => { console.log(`${c ? "✔" : "✖"} ${msg}`); if (!c) bad++; };

const docs = (col) => { const d = path.join(funilDir, col); return fs.existsSync(d) ? fs.readdirSync(d).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(fs.readFileSync(path.join(d, f), "utf8"))) : []; };
const leads = docs("leads");
const touches = leads.flatMap((l) => (Array.isArray(l.toques) ? l.toques : []).filter((t) => t && t.tipo));

console.log("== Contagens (artefato × banco)");
ok(one(`SELECT count(*) FROM "ProspectLead"`) === leads.length, `ProspectLead ${one(`SELECT count(*) FROM "ProspectLead"`)} = ${leads.length}`);
ok(one(`SELECT count(*) FROM "ProspectTouch"`) === touches.length, `ProspectTouch ${one(`SELECT count(*) FROM "ProspectTouch"`)} = ${touches.length}`);
for (const [col, ent] of [["ancoras", "ProspectAnchor"], ["mentorados", "ProspectMentee"], ["fila", "CallQueueItem"], ["ligacoes", "CallLog"], ["agenda", "AgendaEvent"]]) {
  ok(one(`SELECT count(*) FROM "${ent}"`) === docs(col).length, `${ent} ${one(`SELECT count(*) FROM "${ent}"`)} = ${docs(col).length}`);
}
ok(one(`SELECT count(*) FROM "DayLog"`) === docs("diario").length + docs("diarioSocial").length, `DayLog ${one(`SELECT count(*) FROM "DayLog"`)}`);

console.log("\n== Distribuições idênticas às do artefato");
const dist = (arr) => arr.reduce((m, v) => ((m[v ?? "(vazio)"] = (m[v ?? "(vazio)"] || 0) + 1), m), {});
const same = (x, y) => JSON.stringify(Object.entries(x).sort()) === JSON.stringify(Object.entries(y).sort());
const dbDist = (sql) => Object.fromEntries(q(sql).map((r) => [r.k ?? "(vazio)", r.n]));
ok(same(dist(leads.map((l) => l.fase)), dbDist(`SELECT phase k, count(*) n FROM "ProspectLead" GROUP BY phase`)), "fases dos leads");
ok(same(dist(touches.map((t) => t.tipo)), dbDist(`SELECT type k, count(*) n FROM "ProspectTouch" GROUP BY type`)), "tipos de toque");
const sdrs = leads.filter((l) => l.sdr);
ok(same(dist(sdrs.map((l) => l.sdr.etapa)), dbDist(`SELECT sdr_stage k, count(*) n FROM "ProspectLead" WHERE sdr_stage IS NOT NULL OR sdr_origin IS NOT NULL GROUP BY sdr_stage`)), "etapas do SDR");
console.log("   autores normalizados:", JSON.stringify(dbDist(`SELECT by_who k, count(*) n FROM "ProspectTouch" GROUP BY by_who`)));
console.log("   por unidade:", JSON.stringify(q(`SELECT o.name k, count(*) n FROM "ProspectLead" l JOIN "Organization" o ON o.id = l.clinic_id GROUP BY o.name`).reduce((m, r) => ((m[r.k] = r.n), m), {})));

console.log("\n== Integridade");
const orph = (label, sql) => ok(one(sql) === 0, `${label}: ${one(sql)} órfãos`);
orph("toque → lead", `SELECT count(*) FROM "ProspectTouch" t WHERE t.lead_id NOT IN (SELECT id FROM "ProspectLead")`);
orph("lead → clínica", `SELECT count(*) FROM "ProspectLead" WHERE clinic_id NOT IN (SELECT id FROM "Organization")`);
orph("lead → contato do CRM", `SELECT count(*) FROM "ProspectLead" WHERE contact_id IS NOT NULL AND contact_id NOT IN (SELECT id FROM "Contact")`);
orph("contato → clínica", `SELECT count(*) FROM "Contact" WHERE clinic_id NOT IN (SELECT id FROM "Organization")`);
orph("contato → etapa", `SELECT count(*) FROM "Contact" WHERE stage_id IS NOT NULL AND stage_id NOT IN (SELECT id FROM "PipelineStage")`);
orph("etapa → funil", `SELECT count(*) FROM "PipelineStage" WHERE pipeline_id NOT IN (SELECT id FROM "Pipeline")`);
orph("fila → lead", `SELECT count(*) FROM "CallQueueItem" WHERE lead_id IS NOT NULL AND lead_id NOT IN (SELECT id FROM "ProspectLead")`);
orph("agenda → lead", `SELECT count(*) FROM "AgendaEvent" WHERE lead_id IS NOT NULL AND lead_id NOT IN (SELECT id FROM "ProspectLead")`);
let badJson = 0;
for (const [t, cols] of [["ProspectLead", ["accounts", "sdr_meeting", "sdr_form", "sdr_qualification", "sdr_labels", "sdr_extra"]], ["CallQueueItem", ["blocks", "last", "script"]], ["AgendaEvent", ["proposal"]], ["DayLog", ["payload"]]])
  for (const c of cols) for (const r of q(`SELECT "${c}" v FROM "${t}" WHERE "${c}" IS NOT NULL`)) { try { JSON.parse(r.v); } catch { badJson++; } }
ok(badJson === 0, `campos JSON válidos (${badJson} inválidos)`);
ok(one(`SELECT count(*) FROM "ProspectLead" WHERE whatsapp IS NOT NULL`) === leads.filter((l) => l.whatsapp).length, "whatsapp preservado");
ok(one(`SELECT master_user_id IS NOT NULL FROM "Holding"`) === 1, "holding ligada ao dono");
ok(one(`SELECT count(*) FROM "User"`) === 1, "só 1 usuário (o dono); nenhuma tarefa importada: " + one(`SELECT count(*) FROM "Task"`) + " tarefas");

console.log("\n== Sensibilidade (formato, nunca o conteúdo)");
console.log("   leads com @:", one(`SELECT count(*) FROM "ProspectLead" WHERE handle IS NOT NULL`), "| só WhatsApp (wa-):", one(`SELECT count(*) FROM "ProspectLead" WHERE id LIKE 'wa-%'`), "| via direct sem @ (dm-):", one(`SELECT count(*) FROM "ProspectLead" WHERE id LIKE 'dm-%'`));
console.log("   toques com texto:", one(`SELECT count(*) FROM "ProspectTouch" WHERE text IS NOT NULL`), "| datas fora do formato:", one(`SELECT count(*) FROM "ProspectTouch" WHERE date IS NULL OR date NOT GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'`));
console.log(bad ? `\n${bad} verificação(ões) falharam` : "\nTudo conferido.");
process.exit(bad ? 1 : 0);
