// Ambiente de demonstração LOCAL (não toca a conta Cloudflare): sobe o site + a API no workerd
// com dados fictícios e deixa rodando para você abrir no navegador.
//   node scripts/dev-demo.mjs            (ou: npm run demo)
// Antes, gere o site:  cd .. && npm run build
// Login de teste: admin@demo.test / Senha-Forte-123   (master: master@demo.test)
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { hashPassword, hmacHex } from "../src/crypto.ts";
import { SecretBox } from "../src/meta/secrets.ts";
import { ownerBootstrap } from "../src/bootstrap.ts";
import { demoProspect } from "./demo-prospect.mjs";

// DEMO_EMPTY=1: sistema VAZIO só com o dono (como será em produção), cadastro público fechado.
const EMPTY = process.env.DEMO_EMPTY === "1";
const OWNER_EMAIL = process.env.OWNER_EMAIL || "rubenscorteztrindade@gmail.com";

const root = path.resolve(import.meta.dirname, "..");
const PORT = Number(process.env.PORT || 8787);
const BASE = `http://127.0.0.1:${PORT}`;
const rnd = () => crypto.randomBytes(24).toString("hex");
const PEPPER = rnd(), SECRETS_KEY = rnd();
const PW = "Senha-Forte-123";
const APP_SECRET = "app-secret-demo";

if (!fs.existsSync(path.resolve(root, "../dist/index.html"))) {
  console.error("Falta o site compilado. Rode `npm run build` na raiz do projeto primeiro.");
  process.exit(1);
}

const wrangler = (args) => spawnSync("npx", ["wrangler", ...args], { cwd: root, shell: true, encoding: "utf8" });
fs.rmSync(path.join(root, ".wrangler", "state"), { recursive: true, force: true });
fs.writeFileSync(path.join(root, ".dev.vars"), `AUTH_PEPPER=${PEPPER}\nSECRETS_KEY=${SECRETS_KEY}\nAPP_URL=${BASE}\nMFA_POLICY=off\nALLOW_SIGNUP=${EMPTY ? "false" : "true"}\n`);
let r = wrangler(["d1", "migrations", "apply", "medhub-db", "--local"]);
if (r.status !== 0) { console.error(r.stdout + r.stderr); process.exit(1); }

const now = new Date().toISOString();
const hash = await hashPassword(PW, PEPPER);
const sealed = await new SecretBox(SECRETS_KEY).seal(APP_SECRET, "app|APP1|app_secret");
const q = (v) => (v === null || v === undefined ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);
const ins = (table, row) => {
  const all = { id: row.id, created_date: now, updated_date: now, ...row };
  const cols = Object.keys(all);
  return `INSERT INTO "${table}" (${cols.map((c) => `"${c}"`).join(",")}) VALUES (${cols.map((c) => q(all[c])).join(",")});`;
};
const owner = EMPTY ? await ownerBootstrap(OWNER_EMAIL) : null;
const sql = owner ? owner.sql.join("\n") : [
  ins("Holding", { id: "H1", name: "Grupo Demo", master_user_id: "uMaster", status: "active" }),
  ins("Organization", { id: "C1", name: "Clínica Alfa", holding_id: "H1", status: "active" }),
  ins("Organization", { id: "C2", name: "Clínica Beta", holding_id: "H1", status: "active" }),
  ins("User", { id: "uMaster", email: "master@demo.test", role: "master", full_name: "Master Demo", display_name: "Master Demo" }),
  ins("User", { id: "uAdmin", email: "admin@demo.test", role: "admin", full_name: "Admin Demo", display_name: "Dra. Ana (admin)" }),
  ins("User", { id: "uUser", email: "usuario@demo.test", role: "user", full_name: "Usuário Demo", display_name: "Bruno (usuário)" }),
  ...["uMaster", "uAdmin", "uUser"].map((u) => `INSERT INTO auth_credential (user_id, password_hash, created_at, updated_at) VALUES ('${u}', '${hash}', 1, 1);`),
  ins("ClinicMember", { id: "M1", email: "admin@demo.test", user_id: "uAdmin", holding_id: "H1", organization_id: "C1", role: "admin", status: "active" }),
  ins("ClinicMember", { id: "M2", email: "admin@demo.test", user_id: "uAdmin", holding_id: "H1", organization_id: "C2", role: "admin", status: "active" }),
  ins("ClinicMember", { id: "M3", email: "usuario@demo.test", user_id: "uUser", holding_id: "H1", organization_id: "C1", role: "user", custom_role_id: "R1", status: "active" }),
  ins("Role", { id: "R1", clinic_id: "C1", name: "Comercial", is_custom: 1, permissions: JSON.stringify(Object.fromEntries(["Dashboard", "Prospecção", "Agenda", "CRM", "Pacientes"].map((m) => [m, { view: true, create: true, edit: true }]))) }),
  ins("MetaApp", { id: "APP1", clinic_id: "C1", app_id: "123456789012345", app_name: "App Demo", verify_token: "vt_demo", public_key: "pk_demo", status: "connected" }),
  ins("ChannelSecret", { id: "S1", clinic_id: "C1", owner_type: "app", owner_id: "APP1", kind: "app_secret", value: sealed }),
  ins("MessagingChannel", { id: "CH1", clinic_id: "C1", meta_app_id: "APP1", type: "whatsapp", name: "WhatsApp da clínica", external_id: "PN1", waba_id: "WABA1", display_phone: "+55 11 4004-1234", status: "connected", label: "Recepção" }),
  ...demoProspect(ins),
].join("\n");
const sqlFile = path.join(os.tmpdir(), `medhub-demo-${Date.now()}.sql`);
fs.writeFileSync(sqlFile, sql);
r = wrangler(["d1", "execute", "medhub-db", "--local", "--file", sqlFile]);
fs.rmSync(sqlFile, { force: true });
if (r.status !== 0) { console.error(r.stdout + r.stderr); process.exit(1); }

// DEMO_IMPORT=<pasta>: aplica também os import-*.sql (dados reais importados) no banco local
if (process.env.DEMO_IMPORT) {
  const dir = path.resolve(process.env.DEMO_IMPORT);
  for (const f of fs.readdirSync(dir).filter((x) => /^import-\d+\.sql$/.test(x)).sort()) {
    r = wrangler(["d1", "execute", "medhub-db", "--local", "--file", path.join(dir, f)]);
    if (r.status !== 0) { console.error(r.stdout + r.stderr); process.exit(1); }
    console.log("importado:", f);
  }
}

const server = spawn("npx", ["wrangler", "dev", "--local", "--port", String(PORT)], { cwd: root, shell: true, stdio: "inherit" });
const stop = () => { try { spawnSync("taskkill", ["/pid", String(server.pid), "/T", "/F"], { stdio: "ignore" }); } catch { /* já encerrado */ } };
process.on("exit", stop);
process.on("SIGINT", () => process.exit(0));

// espera subir e injeta 2 conversas de WhatsApp (webhook assinado, como a Meta faria)
let up = false;
for (let i = 0; i < 60 && !up; i++) {
  try { up = (await fetch(`${BASE}/api/health`)).ok; } catch { await new Promise((s) => setTimeout(s, 1000)); }
}
const inbound = async (waId, name, text, id, ts) => {
  const raw = JSON.stringify({ object: "whatsapp_business_account", entry: [{ id: "WABA1", changes: [{ field: "messages", value: {
    messaging_product: "whatsapp", metadata: { display_phone_number: "551140041234", phone_number_id: "PN1" },
    contacts: [{ profile: { name }, wa_id: waId }],
    messages: [{ from: waId, id, timestamp: String(ts), type: "text", text: { body: text } }],
  } }] }] });
  const sig = "sha256=" + (await hmacHex(APP_SECRET, raw));
  return fetch(`${BASE}/functions/meta?k=pk_demo`, { method: "POST", headers: { "x-hub-signature-256": sig, "content-type": "application/json" }, body: raw });
};
if (up && !EMPTY) {
  const t = Math.floor(Date.now() / 1000);
  await inbound("5511999990001", "Maria Souza", "Olá, gostaria de agendar uma consulta", "wamid.d1", t - 3600);
  await inbound("5511999990002", "João Pereira", "Qual o valor da avaliação?", "wamid.d2", t - 600);
}
if (owner) {
  console.log(`\n=== MedHub VAZIO em ${BASE} ===\n  dono: ${owner.email}\n  link de primeiro acesso: ${BASE}/reset-password?token=${owner.token}\n`);
  await new Promise(() => {});
}
console.log(`\n=== MedHub demo em ${BASE} ===\n  admin:   admin@demo.test / ${PW}\n  usuário: usuario@demo.test / ${PW}\n  master:  master@demo.test / ${PW}\n(Ctrl+C para encerrar)\n`);
await new Promise(() => {});
