// Cria (ou reativa) o usuário dono do sistema e imprime o link de primeiro acesso.
//   node scripts/bootstrap-owner.mjs <email> [--local | --remote] [--url https://seu-site] [--name "Seu Nome"]
// Sem senha no comando: o link permite que a própria pessoa escolha a senha (vale 7 dias, uso único).
// Padrão: --local. Para o D1 real use --remote (as migrações precisam estar aplicadas).
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ownerBootstrap } from "../src/bootstrap.ts";

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const email = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--url" && args[i - 1] !== "--name");
if (!email) { console.error('Uso: node scripts/bootstrap-owner.mjs <email> [--local|--remote] [--url https://site] [--name "Nome"]'); process.exit(2); }
const target = flag("--remote") ? "--remote" : "--local";
const base = (opt("--url") ?? (target === "--remote" ? "https://SEU-SITE" : "http://127.0.0.1:8787")).replace(/\/$/, "");

const b = await ownerBootstrap(email, { displayName: opt("--name") });
const file = path.join(os.tmpdir(), `medhub-owner-${Date.now()}.sql`);
fs.writeFileSync(file, b.sql.join("\n") + "\n");
const root = path.resolve(import.meta.dirname, "..");
const r = spawnSync("npx", ["wrangler", "d1", "execute", "medhub-db", target, "--file", file], { cwd: root, shell: true, encoding: "utf8" });
fs.rmSync(file, { force: true });
if (r.status !== 0) { console.error(r.stdout + r.stderr); process.exit(1); }

console.log(`Usuário master pronto: ${b.email} (${target.slice(2)})`);
console.log(`\nLink de primeiro acesso (uso único, vale 7 dias — abra e escolha sua senha):\n  ${base}/reset-password?token=${b.token}\n`);
if (target === "--remote" && !opt("--url")) console.log("Troque SEU-SITE pelo endereço onde o Worker foi publicado.");
