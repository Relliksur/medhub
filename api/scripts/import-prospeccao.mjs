// Importa para o MedHub: (1) os leads/toques/filas do artefato "Funil de Prospecção Médica" e
// (2) os LEADS (contatos) da Base44 com a estrutura mínima que eles referenciam.
// NÃO importa: tarefas, usuários, clínicas de teste, templates, formulários, papéis.
//   node scripts/import-prospeccao.mjs --funil <pasta-funil> --base44 <pasta-export> --owner rubens@x.com [--out import-out]
// Nada é gravado no banco: gera import-NNNN.sql + import-report.json. Aplicar: ver a saída.
import fs from "node:fs";
import path from "node:path";
import { parseRecords, runImport } from "../src/importer.ts";
import { convertFunil } from "../src/funil-import.ts";

const a = process.argv.slice(2);
const opt = (n) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : undefined; };
const funilDir = opt("--funil"), baseDir = opt("--base44"), owner = (opt("--owner") || "").trim().toLowerCase();
const out = path.resolve(opt("--out") || "import-out");
if (!funilDir || !baseDir || !/^[^\s@']+@[^\s@']+\.[^\s@']+$/.test(owner)) {
  console.error("Uso: node scripts/import-prospeccao.mjs --funil <pasta> --base44 <pasta> --owner <email> [--out <pasta>]");
  process.exit(2);
}

// ---------- Funil (um arquivo .json por documento; ignora os marcadores *.json,by-others) ----------
const load = (col) => {
  const d = path.join(funilDir, col);
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d).filter((f) => f.endsWith(".json")).map((f) => ({ id: f.slice(0, -5), ...JSON.parse(fs.readFileSync(path.join(d, f), "utf8")) }));
};
const funil = { leads: load("leads"), ancoras: load("ancoras"), mentorados: load("mentorados"), fila: load("fila"), ligacoes: load("ligacoes"), agenda: load("agenda"), diario: load("diario"), diarioSocial: load("diarioSocial") };

// ---------- Base44 (CSV exportado pelo painel: X_export.csv) ----------
const csv = (name) => {
  const f = path.join(baseDir, `${name}_export.csv`);
  return fs.existsSync(f) ? parseRecords(name, fs.readFileSync(f, "utf8"), "csv").map((r) => ({ ...r })) : [];
};
const orgs = csv("Organization");
const isTest = (n) => /^\s*teste?\b/i.test(String(n || ""));
const realOrgs = orgs.filter((o) => !isTest(o.name));
const realOrgIds = new Set(realOrgs.map((o) => o.id));
const holdings = csv("Holding").filter((h) => realOrgs.some((o) => o.holding_id === h.id));
const holdingIds = new Set(holdings.map((h) => h.id));
const findOrg = (re) => realOrgs.find((o) => re.test(String(o.name)))?.id;
const clinics = { medmentory: findOrg(/med\s*mentory/i), bonevie: findOrg(/bonevie/i) };
if (!clinics.medmentory || !clinics.bonevie) { console.error("Não achei as clínicas Med Mentory e Bonevie Academy no export:", realOrgs.map((o) => o.name)); process.exit(1); }

const contacts = csv("Contact").filter((c) => realOrgIds.has(c.clinic_id));
const base44 = [
  { entity: "Holding", records: holdings.map(({ master_user_id, ...h }) => h) }, // o dono é ligado ao final (id novo)
  { entity: "Organization", records: realOrgs },
  { entity: "Pipeline", records: csv("Pipeline").filter((p) => realOrgIds.has(p.clinic_id) || holdingIds.has(p.holding_id)) },
  { entity: "PipelineStage", records: csv("PipelineStage").filter((s) => realOrgIds.has(s.clinic_id) || holdingIds.has(s.holding_id)) },
  { entity: "CustomFieldDefinition", records: csv("CustomFieldDefinition").filter((c) => holdingIds.has(c.holding_id)) },
  { entity: "Contact", records: contacts },
];

const index = contacts.map((c) => ({ id: c.id, instagram: c.instagram, phone: c.phone }));
const prospect = convertFunil(funil, { clinics, contacts: index });
const report = await runImport([...base44, ...prospect]);

// o dono vira responsável da holding importada (ele só existe no banco novo)
const tail = `UPDATE "Holding" SET master_user_id = (SELECT id FROM "User" WHERE lower(email) = '${owner}' LIMIT 1) WHERE master_user_id IS NULL;`;
const lines = (report.sql.split("\n").filter(Boolean)).concat(tail);
fs.mkdirSync(out, { recursive: true });
for (const f of fs.readdirSync(out)) if (/^import-\d+\.sql$/.test(f)) fs.rmSync(path.join(out, f));
const PER = 4000, files = [];
for (let i = 0; i < lines.length; i += PER) {
  const n = `import-${String(files.length + 1).padStart(4, "0")}.sql`;
  fs.writeFileSync(path.join(out, n), lines.slice(i, i + PER).join("\n") + "\n");
  files.push(n);
}
const { sql, ...summary } = report;
const linked = prospect.find((p) => p.entity === "ProspectLead")?.records.filter((r) => r.contact_id).length ?? 0;
fs.writeFileSync(path.join(out, "import-report.json"), JSON.stringify({ ...summary, files, clinics, owner, ligadosAoCRM: linked, contatosIgnoradosPorClinicaDeTeste: csv("Contact").length - contacts.length }, null, 2));

console.log("Importados:", JSON.stringify(report.imported));
console.log(`Rejeitados: ${report.rejected.length} | reparados: ${report.repaired.length} | leads ligados a contatos do CRM: ${linked}`);
console.log(`Ignorados de propósito: ${csv("Contact").length - contacts.length} contatos de clínicas de teste; tarefas, usuários e demais tabelas da Base44 não foram lidos.`);
for (const r of report.rejected.slice(0, 10)) console.log(`  rejeitado ${r.entity} ${r.id ?? "-"}: ${r.reason}`);
if (Object.keys(report.unknownFields).length) console.log("Campos desconhecidos (ignorados):", JSON.stringify(report.unknownFields));
console.log(`\nArquivos em ${out}. Ordem para aplicar (migrações 0006 e 0007 antes; o dono já criado com bootstrap-owner):`);
for (const f of files) console.log(`  npx wrangler d1 execute medhub-db --local --file ${path.join(out, f)}   # use --remote só em produção`);
