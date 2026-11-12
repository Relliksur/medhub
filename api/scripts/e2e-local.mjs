// Teste ponta a ponta LOCAL no runtime real do Cloudflare (workerd via `wrangler dev --local`).
// Não toca a conta Cloudflare: usa um D1 simulado em .wrangler/ e segredos aleatórios descartáveis.
//   cobre: migrações, login (PBKDF2), cookie de sessão, webhook da Meta assinado, cifra dos
//   tokens (AES-GCM), RLS, rotas de dados, mídia sem bucket e o gatilho agendado.
// Uso: node scripts/e2e-local.mjs
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { hashPassword, hmacHex } from "../src/crypto.ts";
import { SecretBox } from "../src/meta/secrets.ts";

const root = path.resolve(import.meta.dirname, "..");
const PORT = 8799;
const BASE = `http://127.0.0.1:${PORT}`;
const rnd = () => crypto.randomBytes(24).toString("hex");
const PEPPER = rnd(), SECRETS_KEY = rnd();
const PW = "Senha-Forte-123";
const APP_SECRET = "app-secret-e2e";
let failed = 0;
const check = (name, ok, extra = "") => { console.log(`${ok ? "✔" : "✖"} ${name}${ok ? "" : "  " + extra}`); if (!ok) failed++; };

const wrangler = (args) => spawnSync("npx", ["wrangler", ...args], { cwd: root, shell: true, encoding: "utf8" });
const devVars = path.join(root, ".dev.vars");
const state = path.join(root, ".wrangler", "state");

// ---------- preparação ----------
fs.rmSync(state, { recursive: true, force: true });
fs.writeFileSync(devVars, `AUTH_PEPPER=${PEPPER}\nSECRETS_KEY=${SECRETS_KEY}\nAPP_URL=${BASE}\nMFA_POLICY=off\nALLOW_SIGNUP=true\n`);
let r = wrangler(["d1", "migrations", "apply", "medhub-db", "--local"]);
check("migrações 0001-0004 aplicadas", r.status === 0 && /0004_indexes\.sql/.test(r.stdout), r.stdout + r.stderr);

const box = new SecretBox(SECRETS_KEY);
const esc = (s) => String(s).replace(/'/g, "''");
const now = new Date().toISOString();
const hash = await hashPassword(PW, PEPPER);
const sealed = await box.seal(APP_SECRET, "app|APP1|app_secret");
const seed = `
INSERT INTO "Organization" (id, created_date, updated_date, name, holding_id) VALUES ('C1', '${now}', '${now}', 'Clínica E2E', 'H1');
INSERT INTO "MetaApp" (id, created_date, updated_date, clinic_id, app_id, app_name, verify_token, public_key, status) VALUES ('APP1', '${now}', '${now}', 'C1', '123456789012345', 'App', 'vt_e2e', 'pk_e2e', 'connected');
INSERT INTO "ChannelSecret" (id, created_date, updated_date, clinic_id, owner_type, owner_id, kind, value) VALUES ('S1', '${now}', '${now}', 'C1', 'app', 'APP1', 'app_secret', '${esc(sealed)}');
INSERT INTO "MessagingChannel" (id, created_date, updated_date, clinic_id, meta_app_id, type, external_id, waba_id, status) VALUES ('CH1', '${now}', '${now}', 'C1', 'APP1', 'whatsapp', 'PN1', 'WABA1', 'connected');
INSERT INTO "User" (id, created_date, updated_date, email, role) VALUES ('uAdmin', '${now}', '${now}', 'admin@e2e.test', 'admin');
INSERT INTO "User" (id, created_date, updated_date, email, role) VALUES ('uOutro', '${now}', '${now}', 'outro@e2e.test', 'admin');
INSERT INTO auth_credential (user_id, password_hash, created_at, updated_at) VALUES ('uAdmin', '${hash}', 1, 1);
INSERT INTO auth_credential (user_id, password_hash, created_at, updated_at) VALUES ('uOutro', '${hash}', 1, 1);
INSERT INTO "ClinicMember" (id, created_date, updated_date, email, user_id, holding_id, organization_id, role, status) VALUES ('M1', '${now}', '${now}', 'admin@e2e.test', 'uAdmin', 'H1', 'C1', 'admin', 'active');
INSERT INTO "Organization" (id, created_date, updated_date, name, holding_id) VALUES ('C2', '${now}', '${now}', 'Outra Clínica', 'H2');
INSERT INTO "ClinicMember" (id, created_date, updated_date, email, user_id, holding_id, organization_id, role, status) VALUES ('M2', '${now}', '${now}', 'outro@e2e.test', 'uOutro', 'H2', 'C2', 'admin', 'active');
`;
const seedFile = path.join(os.tmpdir(), `medhub-e2e-seed-${Date.now()}.sql`);
fs.writeFileSync(seedFile, seed);
r = wrangler(["d1", "execute", "medhub-db", "--local", "--file", seedFile]);
check("dados de teste inseridos (segredo já cifrado)", r.status === 0, r.stdout + r.stderr);
fs.rmSync(seedFile, { force: true });

// ---------- servidor ----------
const server = spawn("npx", ["wrangler", "dev", "--local", "--port", String(PORT), "--test-scheduled"], { cwd: root, shell: true, stdio: "ignore" });
const stop = () => { try { spawnSync("taskkill", ["/pid", String(server.pid), "/T", "/F"], { stdio: "ignore" }); } catch { /* já encerrado */ } };
process.on("exit", stop);
let up = false;
for (let i = 0; i < 60 && !up; i++) {
  try { up = (await fetch(`${BASE}/api/health`)).ok; } catch { await new Promise((s) => setTimeout(s, 1000)); }
}
check("Worker subiu no workerd", up);
if (!up) { stop(); process.exit(1); }

let cookie = "";
async function call(method, p, body, headers = {}, raw) {
  const h = { ...headers };
  if (body !== undefined || raw !== undefined) h["content-type"] ??= "application/json";
  if (cookie) h.cookie = cookie;
  const res = await fetch(BASE + p, { method, headers: h, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)), redirect: "manual" });
  const sc = res.headers.getSetCookie?.() ?? [];
  for (const c of sc) if (c.startsWith("medhub_session=")) cookie = c.split(";")[0].endsWith("=") ? "" : c.split(";")[0];
  return res;
}
const json = async (res) => { try { return await res.json(); } catch { return null; } };

try {
  // saúde e esquema
  const health = await json(await call("GET", "/api/health"));
  check("saúde: 29 tabelas presentes", health?.ok === true && health.entities === 29, JSON.stringify(health));

  // login (PBKDF2 no workerd) e cookie
  check("login com senha errada é recusado", (await call("POST", "/api/auth/login", { email: "admin@e2e.test", password: "errada-1234" })).status === 401);
  const t0 = Date.now();
  const login = await call("POST", "/api/auth/login", { email: "admin@e2e.test", password: PW });
  const ms = Date.now() - t0;
  check(`login com a senha certa (${ms} ms)`, login.status === 200 && cookie.startsWith("medhub_session="));
  const me = await json(await call("GET", "/api/auth/me"));
  check("sessão: /me devolve clínicas calculadas no servidor", me?.email === "admin@e2e.test" && me.clinic_ids?.[0] === "C1" && me.holding_id === "H1", JSON.stringify(me));

  // webhook da Meta assinado (HMAC + AES-GCM + D1 no workerd)
  const raw = JSON.stringify({ object: "whatsapp_business_account", entry: [{ id: "WABA1", changes: [{ field: "messages", value: {
    messaging_product: "whatsapp", metadata: { display_phone_number: "551140041234", phone_number_id: "PN1" },
    contacts: [{ profile: { name: "Maria Souza" }, wa_id: "5511999998888" }],
    messages: [{ from: "5511999998888", id: "wamid.e2e", timestamp: "1760000000", type: "text", text: { body: "Olá do teste ponta a ponta" } }],
  } }] }] });
  const sig = "sha256=" + (await hmacHex(APP_SECRET, raw));
  const savedCookie = cookie; cookie = ""; // a Meta não tem sessão
  check("webhook com assinatura errada é recusado", (await call("POST", "/functions/meta?k=pk_e2e", undefined, { "x-hub-signature-256": "sha256=" + "0".repeat(64) }, raw)).status === 403);
  const wh = await call("POST", "/functions/meta?k=pk_e2e", undefined, { "x-hub-signature-256": sig }, raw);
  check("webhook assinado é aceito (segredo decifrado do banco)", wh.status === 200, await wh.text());
  check("verificação GET do webhook devolve o desafio", (await (await call("GET", "/functions/meta?hub.mode=subscribe&hub.verify_token=vt_e2e&hub.challenge=ola42&k=pk_e2e")).text()) === "ola42");
  cookie = savedCookie;

  // a mensagem apareceu para o admin da clínica, e NÃO para o admin de outra
  const msgs = await json(await call("POST", "/api/entities/Message/list", {}));
  check("RLS: admin da clínica vê a mensagem recebida", Array.isArray(msgs) && msgs.some((m) => m.body === "Olá do teste ponta a ponta"), JSON.stringify(msgs)?.slice(0, 200));
  const contacts = await json(await call("POST", "/api/entities/Contact/list", {}));
  check("lead criado na Triagem a partir do WhatsApp", Array.isArray(contacts) && contacts.length === 1 && contacts[0].clinic_id === "C1");
  const secrets = await json(await call("POST", "/api/entities/ChannelSecret/list", {}));
  check("RLS: segredos dos canais nunca saem pela API de dados", Array.isArray(secrets) && secrets.length === 0);
  check("RLS: criar contato em clínica alheia é negado", (await call("POST", "/api/entities/Contact/create", { data: { name: "x", clinic_id: "C2" } })).status === 403);

  cookie = "";
  await call("POST", "/api/auth/login", { email: "outro@e2e.test", password: PW });
  const other = await json(await call("POST", "/api/entities/Message/list", {}));
  check("RLS: admin de OUTRA clínica não vê a mensagem", Array.isArray(other) && other.length === 0, JSON.stringify(other)?.slice(0, 120));

  // segurança das funções
  cookie = "";
  check("tick não é mais acionável por quem conhece a URL", (await call("POST", "/functions/meta", { action: "automation_tick" })).status === 401);
  check("CSRF: origem alheia é barrada", (await call("POST", "/api/auth/logout", {}, { origin: "https://evil.example" })).status === 403);
  check("mídia sem bucket responde 404", (await call("GET", "/api/media?k=media/x&exp=9999999999&sig=abc")).status === 404);

  // agendador: dispara o cron único e confere que não quebra (sem automações = sem trabalho)
  const cron = await call("GET", "/cdn-cgi/handler/scheduled?cron=*%2F5+*+*+*+*");
  check("gatilho agendado executa sem erro no workerd", cron.status === 200, `HTTP ${cron.status}`);
  const lock = await json(await call("GET", "/api/health"));
  check("Worker segue saudável depois do agendador", lock?.ok === true);
} catch (e) {
  failed++;
  console.log("✖ erro inesperado:", e);
} finally {
  stop();
  fs.rmSync(devVars, { force: true });
  // o workerd demora um instante para soltar os arquivos: tenta algumas vezes e não falha o teste por isso
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(state, { recursive: true, force: true }); break; } catch { await new Promise((s) => setTimeout(s, 1000)); }
  }
}
console.log(failed === 0 ? "\nPonta a ponta: tudo certo." : `\nPonta a ponta: ${failed} falha(s).`);
process.exit(failed === 0 ? 0 : 1);
