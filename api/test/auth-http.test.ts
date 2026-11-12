import { test } from "node:test";
import assert from "node:assert/strict";
import { NodeDb } from "./d1-node.ts";
import { MemoryMailer } from "../src/mailer.ts";
import { AuthService, type AuthConfig } from "../src/auth.ts";
import { createApp } from "../src/routes.ts";
import { SESSION_COOKIE } from "../src/auth-routes.ts";

const BASE = "https://app.test";
const PW = "Senha-Forte-123";
const clock = { t: Date.UTC(2026, 10, 12, 12) };

function mk(over: Partial<AuthConfig> = {}) {
  const db = new NodeDb();
  const mailer = new MemoryMailer();
  const cfg: AuthConfig = { pepper: "pepper-http-test", appUrl: BASE, mfaPolicy: "off", allowSignup: true, now: () => clock.t, google: { clientId: "cid", clientSecret: "sec" }, ...over };
  const api = createApp<object>({ db: () => db, auth: () => new AuthService(db, mailer, cfg) });
  let jar: Record<string, string> = {};
  const raw: string[] = [];
  async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const h: Record<string, string> = { ...headers };
    if (body !== undefined && !h["content-type"]) h["content-type"] = "application/json";
    const cookie = Object.entries(jar).map(([k, v]) => `${k}=${v}`).join("; ");
    if (cookie) h.cookie = cookie;
    const res = await api.request(BASE + path, { method, headers: h, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
    for (const sc of res.headers.getSetCookie()) {
      raw.push(sc);
      const [pair] = sc.split(";");
      const i = pair.indexOf("=");
      const name = pair.slice(0, i), val = pair.slice(i + 1);
      if (val === "" || /max-age=0/i.test(sc)) delete jar[name]; else jar[name] = val;
    }
    return res;
  }
  const post = (p: string, b: unknown, h?: Record<string, string>) => call("POST", p, b, h);
  const get = (p: string, h?: Record<string, string>) => call("GET", p, undefined, h);
  const code = () => /\b(\d{6})\b/.exec(mailer.last()!.text)![1];
  return { db, mailer, api, post, get, call, raw, jar: () => jar, clear: () => { jar = {}; }, code };
}

async function register(t: ReturnType<typeof mk>, email = "ana@x.com") {
  assert.equal((await t.post("/api/auth/register", { email, password: PW })).status, 200);
  return t.post("/api/auth/verify-otp", { email, otpCode: t.code() });
}

test("fluxo completo pelo navegador: cadastro, sessão em cookie seguro, dados, logout", async () => {
  const t = mk();
  const res = await register(t);
  assert.equal(res.status, 200);
  const sc = t.raw.find((c) => c.startsWith(SESSION_COOKIE + "="))!;
  assert.match(sc, /HttpOnly/i);
  assert.match(sc, /Secure/i);
  assert.match(sc, /SameSite=Lax/i);
  assert.match(sc, /Path=\//);
  assert.match(sc, /Max-Age=2592000/);
  const body = JSON.stringify(await res.json());
  assert.ok(!body.includes(t.jar()[SESSION_COOKIE])); // o token nunca vai no corpo (só no cookie HttpOnly)

  const me = (await (await t.get("/api/auth/me")).json()) as any;
  assert.equal(me.email, "ana@x.com");
  assert.equal(me.role, "user");
  assert.deepEqual(Object.keys(me).filter((k) => /pass|hash|token|secret/i.test(k)), []);

  // as rotas de dados passam a funcionar com o cookie (usuário sem clínicas: lista vazia)
  const list = await t.post("/api/entities/Contact/list", {});
  assert.equal(list.status, 200);
  assert.deepEqual(await list.json(), []);

  assert.equal((await t.post("/api/auth/logout", {})).status, 200);
  assert.equal(t.jar()[SESSION_COOKIE], undefined);
  assert.equal((await t.get("/api/auth/me")).status, 401);
  assert.equal((await t.post("/api/entities/Contact/list", {})).status, 401);
});

test("sem cookie, com cookie adulterado ou inventado: 401 em tudo", async () => {
  const t = mk();
  await register(t);
  const real = t.jar()[SESSION_COOKIE];
  for (const bad of ["", "x".repeat(43), real.slice(0, -2) + "ab", "../../etc/passwd", real + real]) {
    t.clear();
    const h: Record<string, string> = bad ? { cookie: `${SESSION_COOKIE}=${bad}` } : {};
    assert.equal((await t.get("/api/auth/me", h)).status, 401, bad);
    assert.equal((await t.post("/api/entities/User/list", {}, h)).status, 401, bad);
  }
});

test("CSRF: origem de outro site é barrada em login, dados e logout", async () => {
  const t = mk();
  await register(t);
  const evil = { origin: "https://evil.example" };
  assert.equal((await t.post("/api/auth/login", { email: "ana@x.com", password: PW }, evil)).status, 403);
  assert.equal((await t.post("/api/entities/Contact/list", {}, evil)).status, 403);
  assert.equal((await t.post("/api/auth/logout", {}, evil)).status, 403);
  assert.equal((await t.post("/api/auth/logout", {}, { "sec-fetch-site": "cross-site" })).status, 403);
  assert.equal((await t.post("/api/auth/me", { display_name: "x" }, evil)).status, 403);
  // a sessão sobreviveu aos ataques; origem correta passa
  assert.equal((await t.get("/api/auth/me")).status, 200);
  assert.equal((await t.post("/api/entities/Contact/list", {}, { origin: BASE })).status, 200);
  assert.equal((await t.post("/api/auth/logout", {}, { "sec-fetch-site": "same-origin" })).status, 200);
  // formulário clássico (cross-site simples) não é JSON
  const form = await t.post("/api/auth/login", "email=a&password=b", { "content-type": "application/x-www-form-urlencoded" });
  assert.equal(form.status, 415);
  assert.equal((await t.post("/api/auth/login", "{oops")).status, 400);
});

test("login por HTTP: erro genérico, 429 com Retry-After e perfil só com nome/telefone", async () => {
  const t = mk();
  await register(t);
  t.clear();
  const bad = await t.post("/api/auth/login", { email: "ana@x.com", password: "errada-123" });
  assert.equal(bad.status, 401);
  assert.deepEqual(await bad.json(), { error: "invalid_credentials", message: "E-mail ou senha inválidos" });
  assert.equal(t.jar()[SESSION_COOKIE], undefined);
  const ok = await t.post("/api/auth/login", { email: "ANA@x.com", password: PW });
  assert.deepEqual(await ok.json(), { ok: true, mfa_required: false });
  const me = (await (await t.post("/api/auth/me", { display_name: "Dra. Ana", role: "master", clinic_ids: ["X"], holding_id: "H" })).json()) as any;
  assert.equal(me.display_name, "Dra. Ana");
  assert.equal(me.role, "user");
  assert.deepEqual(me.clinic_ids, []);
  t.clear();
  let r!: Response;
  for (let i = 0; i < 10; i++) r = await t.post("/api/auth/login", { email: "ana@x.com", password: "errada-" + i });
  assert.equal(r.status, 429);
  assert.ok(Number(r.headers.get("retry-after")) > 0);
});

test("2º fator por HTTP: cookie pendente não abre rotas; depois do código abre", async () => {
  const t = mk({ mfaPolicy: "required" });
  await register(t);
  t.clear();
  const login = await t.post("/api/auth/login", { email: "ana@x.com", password: PW });
  assert.deepEqual(await login.json(), { ok: true, mfa_required: true });
  assert.match(t.raw.at(-1)!, /Max-Age=900/);
  const me = await t.get("/api/auth/me");
  assert.equal(me.status, 401);
  assert.equal(((await me.json()) as any).error, "mfa_required");
  assert.equal((await t.post("/api/entities/Contact/list", {})).status, 401);
  assert.equal((await t.post("/api/auth/mfa/verify", { code: "000000" })).status, 400);
  assert.equal((await t.post("/api/auth/mfa/verify", { code: t.code() })).status, 200);
  assert.equal((await t.get("/api/auth/me")).status, 200);
  assert.equal((await t.post("/api/entities/Contact/list", {})).status, 200);
});

test("redefinição de senha por HTTP e configuração pública", async () => {
  const t = mk();
  await register(t);
  t.clear();
  assert.equal((await t.post("/api/auth/reset-password-request", { email: "nao@existe.com" })).status, 200); // igual para qualquer e-mail
  assert.equal((await t.post("/api/auth/reset-password-request", { email: "ana@x.com" })).status, 200);
  const token = decodeURIComponent(/token=([^\s]+)/.exec(t.mailer.last("ana@x.com")!.text)![1]);
  assert.equal((await t.post("/api/auth/reset-password", { resetToken: token, newPassword: "curta" })).status, 400);
  assert.equal((await t.post("/api/auth/reset-password", { resetToken: token, newPassword: "Nova-Senha-456" })).status, 200);
  assert.equal((await t.post("/api/auth/reset-password", { resetToken: token, newPassword: "Nova-Senha-456" })).status, 400);
  assert.equal((await t.post("/api/auth/login", { email: "ana@x.com", password: "Nova-Senha-456" })).status, 200);
  assert.deepEqual(await (await t.get("/api/auth/config")).json(), { google: true, mfa_policy: "off", allow_signup: true });
});

test("convite por HTTP: usuário comum 403, admin 200", async () => {
  const t = mk();
  await register(t);
  assert.equal((await t.post("/api/auth/invite", { email: "novo@x.com", role: "user" })).status, 403);
  t.db.raw.prepare(`UPDATE "User" SET role = 'admin' WHERE email = 'ana@x.com'`).run();
  const r = await t.post("/api/auth/invite", { email: "novo@x.com", role: "user" });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true, already_active: false });
  t.clear();
  assert.equal((await t.post("/api/auth/invite", { email: "outro@x.com", role: "user" })).status, 401);
});

test("Google por HTTP: redireciona com cookie de estado; falhas voltam ao /login sem erro 500", async () => {
  const t = mk();
  const start = await t.get("/api/auth/google/start?returnTo=/crm");
  assert.equal(start.status, 302);
  const loc = new URL(start.headers.get("location")!);
  assert.equal(loc.host, "accounts.google.com");
  assert.equal(loc.searchParams.get("state"), t.jar()["medhub_oauth"]);
  assert.match(t.raw.find((c) => c.startsWith("medhub_oauth="))!, /HttpOnly/i);
  // retorno com estado que não confere
  const bad = await t.get("/api/auth/google/callback?code=x&state=forjado");
  assert.equal(bad.status, 302);
  assert.equal(bad.headers.get("location"), "/login?error=invalid_oauth_state");
  assert.equal(t.jar()[SESSION_COOKIE], undefined);
  // usuário cancelou no Google
  const denied = await t.get("/api/auth/google/callback?error=access_denied");
  assert.equal(denied.headers.get("location"), "/login?error=google_denied");
  // sem Google configurado
  const t2 = mk({ google: undefined });
  assert.equal((await t2.get("/api/auth/google/start")).status, 501);
  assert.equal(((await (await t2.get("/api/auth/config")).json()) as any).google, false);
});

test("e-mail indisponível: erro 503 claro, sem vazar detalhes", async () => {
  const db = new NodeDb();
  const failing = { send: async () => { throw new Error("chave secreta re_abc123 inválida"); } };
  const api = createApp<object>({ db: () => db, auth: () => new AuthService(db, failing, { pepper: "p", appUrl: BASE, mfaPolicy: "off", allowSignup: true }) });
  const res = await api.request(BASE + "/api/auth/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "a@x.com", password: PW }) });
  assert.equal(res.status, 503);
  const text = await res.text();
  assert.ok(!text.includes("re_abc123"));
});
