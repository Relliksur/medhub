// Gera o SQL de importação a partir dos arquivos exportados da Base44 (um por entidade).
//   node scripts/import-base44.mjs <pasta-com-os-arquivos> [--out <pasta-de-saida>]
// Nomes aceitos: <Entidade>.json ou <Entidade>.csv (ex.: Contact.json, Message.csv).
// SECRETS_KEY (mesma do Worker) é necessária se houver ChannelSecret em texto simples:
//   SECRETS_KEY=... node scripts/import-base44.mjs ./export
// NÃO executa nada no banco: grava import-0001.sql... e import-report.json; o comando para aplicar é impresso.
import fs from "node:fs";
import path from "node:path";
import { runImport, parseRecords } from "../src/importer.ts";

const args = process.argv.slice(2);
const outIdx = args.indexOf("--out");
const out = path.resolve(outIdx >= 0 ? args[outIdx + 1] : "import-out");
const dir = args.find((a, i) => !a.startsWith("--") && i !== outIdx + 1);
if (!dir || !fs.existsSync(dir)) { console.error("Uso: node scripts/import-base44.mjs <pasta-com-os-arquivos> [--out <pasta>]"); process.exit(2); }

const inputs = [];
for (const f of fs.readdirSync(dir).sort()) {
  const m = /^(.+?)(?:_export)?\.(json|csv)$/i.exec(f); // aceita Contact.csv e Contact_export.csv (nome do painel)
  if (!m) continue;
  inputs.push({ entity: m[1], records: parseRecords(m[1], fs.readFileSync(path.join(dir, f), "utf8"), m[2].toLowerCase()) });
}
if (!inputs.length) { console.error("Nenhum arquivo .json/.csv encontrado em " + dir); process.exit(2); }

const report = await runImport(inputs, { secretsKey: process.env.SECRETS_KEY });
fs.mkdirSync(out, { recursive: true });
const lines = report.sql.split("\n").filter(Boolean);
const PER_FILE = 4000;
const files = [];
for (let i = 0; i < lines.length; i += PER_FILE) {
  const name = `import-${String(files.length + 1).padStart(4, "0")}.sql`;
  fs.writeFileSync(path.join(out, name), lines.slice(i, i + PER_FILE).join("\n") + "\n");
  files.push(name);
}
const { sql, ...summary } = report;
fs.writeFileSync(path.join(out, "import-report.json"), JSON.stringify({ ...summary, files }, null, 2));

console.log("Importados:", JSON.stringify(report.imported));
console.log(`Rejeitados: ${report.rejected.length} | usuários fundidos: ${report.mergedUsers.length} | segredos cifrados: ${report.sealedSecrets} | locks descartados: ${report.droppedLocks}`);
if (report.repaired.length) console.log(`Reparados: ${report.repaired.length} (${[...new Set(report.repaired.map((r) => r.entity))].join(", ")}) — ver import-report.json`);
if (report.rejected.length) { console.log("Primeiras rejeitadas:"); for (const r of report.rejected.slice(0, 10)) console.log(`  ${r.entity} ${r.id ?? "-"}: ${r.reason}`); }
if (Object.keys(report.unknownFields).length) console.log("Campos do export que não existem no esquema (ignorados):", JSON.stringify(report.unknownFields));
if (Object.keys(report.externalFiles).length) console.log("Campos com URL de arquivo na Base44 (ainda não copiados):", JSON.stringify(report.externalFiles));
console.log(`\nArquivos em ${out}. Para aplicar (cada um, em ordem):`);
for (const f of files) console.log(`  npx wrangler d1 execute medhub-db --remote --file ${path.join(out, f)}`);
console.log("Teste primeiro no banco local: troque --remote por --local.");
console.log("ANTES de usar --remote: aplique as migrações (npx wrangler d1 migrations apply medhub-db --remote) e confira o relatório.");
