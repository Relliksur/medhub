import { test } from "node:test";
import assert from "node:assert/strict";
import { NodeDb } from "./d1-node.ts";
import { MemoryMailer, type Mail } from "../src/mailer.ts";
import { AuthService, checkPassword, normEmail, safePath, type AuthConfig } from "../src/auth.ts";
import { hashPassword, verifyPassword, sha256Hex, b64url } from "../src/crypto.ts";
import { HttpError, RateLimitError } from "../src/errors.ts";
import { DataService } from "../src/data.ts";
import { SERVICE } from "../src/actor.ts";
import { loadRlsUser } from "../src/access.ts";

const PEPPER = "pepper-de-teste-0123456789";
const PW = "Senha-Forte-123";

function mk(over: Partial<AuthConfig> = {}) {
  const db = new NodeDb();
  const mailer = new MemoryMailer();
  const clock = { t: Date.UTC(2026, 10, 12, 12, 0, 0) };
  const svc = new AuthService(db, mailer, { pepper: PEPPER, appUrl: "https://app.test", mfaPolicy: "off", allowSignup: true, now: () => clock.t, ...over });
  return { db, mailer, clock, svc, data: new DataService(db) };
}
const code = (m: Mail | undefined) => /\b(\d{6})\b/.exec(m!.text)![1];
const linkToken = (m: Mail | undefined) => decodeURIComponent(/token=([^\s]+)/.exec(m!.text)![1]);
async function rejects(p: Promise<unknown>, status: number, errCode?: string) {
  try { await p; } catch (e) {
    assert.ok(e instanceof HttpError, `erro inesperado: ${e}`);
    assert.equal(e.status, status, `${e.code}: ${e.message}`);
    if (errCode) assert.equal(e.code, errCode);
    return;
  }
  assert.fail(`esperava erro ${status}`);
}
async function signup(t: ReturnType<typeof mk>, email = "ana@clinica.com", pw = PW) {
  await t.svc.register(email, pw);
  return t.svc.verifySignup(email, code(t.mailer.last(email)));
}
const MIN = 60_000;

// ---------- criptografia de senha ----------
test("senha: hash com sal e pepper; troca de pepper invalida; formato versionado", async () => {
  const a = await hashPassword(PW, PEPPER);
  const b = await hashPassword(PW, PEPPER);
  assert.notEqual(a, b); // sal diferente
  assert.match(a, /^pbkdf2-sha256\$100000\$/);
  assert.ok(!a.includes(PW));
  assert.deepEqual(await verifyPassword(PW, a, PEPPER), { ok: true, needsRehash: false });
  assert.equal((await verifyPassword("outra", a, PEPPER)).ok, false);
  assert.equal((await verifyPassword(PW, a, "pepper-errado")).ok, false); // banco vazado sem o pepper = inútil
  assert.equal((await verifyPassword(PW, "lixo", PEPPER)).ok, false);
  const old = await hashPassword(PW, PEPPER, 1000);
  assert.deepEqual(await verifyPassword(PW, old, PEPPER), { ok: true, needsRehash: true });
});

test("validações: e-mail, senha fraca, caminho de retorno", () => {
  assert.equal(normEmail("  Ana@Clinica.COM "), "ana@clinica.com");
  for (const bad of ["", "x", "a@b", "a b@c.com", "<x>@c.com", null, 5]) assert.throws(() => normEmail(bad as any), HttpError);
  for (const bad of ["curta", "12345678", "aaaaaaaaaa", "Password", undefined, "x".repeat(129)]) assert.throws(() => checkPassword(bad as any), HttpError);
  assert.throws(() => checkPassword("ana@clinica.com", "ana@clinica.com"), HttpError);
  assert.equal(checkPassword(PW), PW);
  assert.equal(safePath("/crm?x=1"), "/crm?x=1");
  for (const evil of ["//evil.com", "https://evil.com", "/\\evil.com", "evil", "/a\nb", undefined, 7]) assert.equal(safePath(evil), "/");
});

// ---------- cadastro ----------
test("cadastro: nada é gravado antes do código; depois o usuário entra com sessão", async () => {
  const t = mk();
  await t.svc.register("Ana@Clinica.com", PW, "1.1.1.1");
  assert.equal(t.mailer.sent.length, 1);
  assert.equal(t.mailer.sent[0].to, "ana@clinica.com");
  assert.equal(t.db.raw.prepare(`SELECT count(*) AS n FROM "User"`).get()!.n, 0);
  assert.equal(t.db.raw.prepare(`SELECT count(*) AS n FROM auth_credential`).get()!.n, 0);

  const { token, userId } = await t.svc.verifySignup("ana@clinica.com", code(t.mailer.last()));
  const u = await t.svc.userForSession(token);
  assert.equal(u!.id, userId);
  assert.equal(u!.email, "ana@clinica.com");
  assert.equal(u!.role, "user");
  // o banco só guarda hashes: nem a senha, nem o token da sessão, nem o código
  const dump = JSON.stringify([
    t.db.raw.prepare(`SELECT * FROM auth_credential`).all(), t.db.raw.prepare(`SELECT * FROM auth_session`).all(), t.db.raw.prepare(`SELECT * FROM auth_code`).all(),
  ]);
  assert.ok(!dump.includes(PW) && !dump.includes(token) && !dump.includes(code(t.mailer.last())));
  assert.equal(t.db.raw.prepare(`SELECT id FROM auth_session`).get()!.id, await sha256Hex(token));
});

test("código de cadastro: erra 5 vezes e morre; expira em 10 min; não reutiliza; reenvio invalida o antigo", async () => {
  const t = mk();
  await t.svc.register("a@x.com", PW);
  const right = code(t.mailer.last());
  const wrong = right === "000000" ? "111111" : "000000";
  for (let i = 0; i < 5; i++) await rejects(t.svc.verifySignup("a@x.com", wrong), 400, "invalid_code");
  await rejects(t.svc.verifySignup("a@x.com", right), 400, "invalid_code"); // já bloqueado

  await t.svc.resendOtp("a@x.com");
  const second = code(t.mailer.last());
  await t.svc.resendOtp("a@x.com");
  const third = code(t.mailer.last());
  if (second !== third) await rejects(t.svc.verifySignup("a@x.com", second), 400, "invalid_code"); // o antigo foi invalidado
  t.clock.t += 10 * MIN + 1;
  await rejects(t.svc.verifySignup("a@x.com", third), 400, "invalid_code"); // expirou
  await t.svc.resendOtp("a@x.com");
  const fresh = code(t.mailer.last());
  await t.svc.verifySignup("a@x.com", fresh);
  await rejects(t.svc.verifySignup("a@x.com", fresh), 400, "invalid_code"); // uso único
  await rejects(t.svc.verifySignup("a@x.com", "abc"), 400, "invalid_code");
});

test("sem enumeração: e-mail já cadastrado e e-mail novo respondem igual", async () => {
  const t = mk();
  await signup(t, "dono@x.com");
  const before = t.mailer.sent.length;
  await t.svc.register("dono@x.com", "Outra-Senha-9"); // não lança, igual a um cadastro novo
  assert.equal(t.mailer.sent.length, before + 1);
  assert.match(t.mailer.last("dono@x.com")!.subject, /Tentativa de cadastro/);
  assert.ok(!/\b\d{6}\b/.test(t.mailer.last("dono@x.com")!.text)); // sem código
  // a senha do dono NÃO mudou
  await t.svc.login("dono@x.com", PW);
  await rejects(t.svc.login("dono@x.com", "Outra-Senha-9"), 401, "invalid_credentials");
  // login: e-mail inexistente e senha errada dão o mesmo erro
  const e1 = await t.svc.login("nao@existe.com", "qualquer-coisa").catch((e) => e);
  const e2 = await t.svc.login("dono@x.com", "senha-errada-1").catch((e) => e);
  assert.deepEqual([e1.status, e1.code, e1.message], [e2.status, e2.code, e2.message]);
  // redefinição: pedir para e-mail inexistente não falha nem envia nada
  const n = t.mailer.sent.length;
  await t.svc.resetPasswordRequest("fantasma@x.com");
  assert.equal(t.mailer.sent.length, n);
  await t.svc.resendOtp("fantasma@x.com");
  assert.equal(t.mailer.sent.length, n);
});

test("cadastro fechado (allowSignup=false): bloqueia novos, mas convidado ainda consegue", async () => {
  const t = mk({ allowSignup: false });
  await rejects(t.svc.register("novo@x.com", PW), 403, "signup_disabled");
  await t.data.create(SERVICE, "User", { email: "convidado@x.com", role: "user" });
  await t.svc.register("convidado@x.com", PW); // existe (convite): confirma por código
  await t.svc.verifySignup("convidado@x.com", code(t.mailer.last()));
  await t.svc.login("convidado@x.com", PW);
});

test("sequestro de convite: quem cadastra um e-mail alheio não entra sem o código do e-mail", async () => {
  const t = mk();
  await t.data.create(SERVICE, "User", { email: "vitima@x.com", role: "admin" });
  await t.svc.register("vitima@x.com", "Senha-do-Atacante-1"); // atacante tenta
  await rejects(t.svc.login("vitima@x.com", "Senha-do-Atacante-1"), 401); // sem código, nada foi gravado
  await rejects(t.svc.verifySignup("vitima@x.com", "123456"), 400);
});

// ---------- login ----------
test("login: e-mail sem distinção de caixa, bloqueio por força bruta e desbloqueio após acerto", async () => {
  const t = mk();
  await signup(t, "ana@x.com");
  assert.ok((await t.svc.login("ANA@x.com ", PW)).token);
  for (let i = 0; i < 8; i++) await rejects(t.svc.login("ana@x.com", "errada-" + i), 401, "invalid_credentials");
  // 9ª tentativa: bloqueada MESMO com a senha certa
  const err = await t.svc.login("ana@x.com", PW).catch((e) => e);
  assert.ok(err instanceof RateLimitError);
  assert.ok(err.retryAfter > 0 && err.retryAfter <= 900);
  t.clock.t += 15 * MIN + 1000;
  assert.ok((await t.svc.login("ana@x.com", PW)).token); // janela passou
  // acerto zera o contador do e-mail
  for (let i = 0; i < 5; i++) await rejects(t.svc.login("ana@x.com", "errada-" + i), 401);
  await t.svc.login("ana@x.com", PW);
  for (let i = 0; i < 5; i++) await rejects(t.svc.login("ana@x.com", "errada-" + i), 401); // não acumulou com os 5 anteriores
});

test("login: limite por IP protege contra tentativa em muitos e-mails", async () => {
  const t = mk();
  let blocked = false;
  for (let i = 0; i < 70 && !blocked; i++) {
    try { await t.svc.login(`alvo${i}@x.com`, "senha-qualquer", { ip: "9.9.9.9" }); } catch (e) { blocked = e instanceof RateLimitError; }
  }
  assert.ok(blocked);
});

test("login: usuário desativado não entra; sessão existente deixa de valer", async () => {
  const t = mk();
  const { token, userId } = await signup(t, "a@x.com");
  assert.ok(await t.svc.userForSession(token));
  t.db.raw.prepare(`UPDATE "User" SET disabled = 1 WHERE id = ?`).run(userId);
  assert.equal(await t.svc.userForSession(token), null);
  await rejects(t.svc.login("a@x.com", PW), 401, "invalid_credentials");
  await t.svc.resetPasswordRequest("a@x.com");
  assert.equal(t.mailer.sent.filter((m) => /Redefinir/.test(m.subject)).length, 0);
});

test("login: senha com custo antigo é regravada com o custo atual", async () => {
  const t = mk();
  const { userId } = await signup(t, "a@x.com");
  const old = await hashPassword(PW, PEPPER, 2000);
  t.db.raw.prepare(`UPDATE auth_credential SET password_hash = ? WHERE user_id = ?`).run(old, userId);
  await t.svc.login("a@x.com", PW);
  assert.match((t.db.raw.prepare(`SELECT password_hash FROM auth_credential`).get() as any).password_hash, /\$100000\$/);
});

// ---------- 2º fator ----------
test("2º fator por e-mail: sessão pendente não acessa nada até confirmar o código", async () => {
  const t = mk({ mfaPolicy: "required" });
  await signup(t, "a@x.com");
  const r = await t.svc.login("a@x.com", PW);
  assert.equal(r.mfaRequired, true);
  assert.equal(await t.svc.userForSession(r.token), null); // pendente = sem acesso
  assert.deepEqual(await t.svc.sessionInfo(r.token), { userId: (await t.svc.sessionInfo(r.token))!.userId, mfaPending: true });
  const c = code(t.mailer.last("a@x.com"));
  const wrong = c === "000000" ? "111111" : "000000";
  await rejects(t.svc.verifyMfa(r.token, wrong), 400, "invalid_code");
  await rejects(t.svc.verifyMfa(undefined, c), 401);
  const full = await t.svc.verifyMfa(r.token, c);
  assert.ok(await t.svc.userForSession(full));
  assert.equal(await t.svc.sessionInfo(r.token), null); // o token pendente foi descartado
  await rejects(t.svc.verifyMfa(full, c), 401); // sessão completa não serve para a etapa
  // senha certa sem o código não adianta; e o código só vale uma vez
  const r2 = await t.svc.login("a@x.com", PW);
  await rejects(t.svc.verifyMfa(r2.token, c), 400, "invalid_code");
});

test("2º fator: código pendente expira em 15 min", async () => {
  const t = mk({ mfaPolicy: "required" });
  await signup(t, "a@x.com");
  const r = await t.svc.login("a@x.com", PW);
  t.clock.t += 16 * MIN;
  assert.equal(await t.svc.sessionInfo(r.token), null);
});

// ---------- redefinição de senha ----------
test("redefinição: link de uso único, derruba sessões, senha antiga deixa de valer", async () => {
  const t = mk();
  const s = await signup(t, "a@x.com");
  await t.svc.resetPasswordRequest("a@x.com");
  const tok = linkToken(t.mailer.last("a@x.com"));
  assert.match(t.mailer.last("a@x.com")!.text, /https:\/\/app\.test\/reset-password\?token=/);
  const dump = JSON.stringify(t.db.raw.prepare(`SELECT * FROM auth_code`).all());
  assert.ok(!dump.includes(tok)); // só o hash fica
  await rejects(t.svc.resetPassword(tok, "curta"), 400, "weak_password");
  await t.svc.resetPassword(tok, "Nova-Senha-456");
  assert.equal(await t.svc.userForSession(s.token), null); // sessão antiga derrubada
  await rejects(t.svc.login("a@x.com", PW), 401);
  assert.ok((await t.svc.login("a@x.com", "Nova-Senha-456")).token);
  await rejects(t.svc.resetPassword(tok, "Outra-Senha-789"), 400, "invalid_token"); // uso único
  await rejects(t.svc.resetPassword("token-qualquer-que-nao-existe", "Outra-Senha-789"), 400, "invalid_token");
});

test("redefinição: link expira em 1 hora; novo pedido invalida o anterior", async () => {
  const t = mk();
  await signup(t, "a@x.com");
  await t.svc.resetPasswordRequest("a@x.com");
  const first = linkToken(t.mailer.last());
  await t.svc.resetPasswordRequest("a@x.com");
  const second = linkToken(t.mailer.last());
  await rejects(t.svc.resetPassword(first, "Nova-Senha-456"), 400, "invalid_token");
  t.clock.t += 61 * MIN;
  await rejects(t.svc.resetPassword(second, "Nova-Senha-456"), 400, "invalid_token");
});

test("redefinição: pedidos de e-mail são limitados (anti-spam)", async () => {
  const t = mk();
  await signup(t, "a@x.com");
  const sentBefore = t.mailer.sent.length;
  let limited = false;
  for (let i = 0; i < 10; i++) { try { await t.svc.resetPasswordRequest("a@x.com"); } catch (e) { limited = e instanceof RateLimitError; } }
  assert.ok(limited);
  assert.ok(t.mailer.sent.length - sentBefore <= 5);
});

// ---------- convites ----------
test("convite: só admin/master convida; define senha pelo link; papel master nunca é concedido", async () => {
  const t = mk();
  const admin = (await loadRlsUser(t.db, (await signup(t, "admin@x.com")).userId))!;
  t.db.raw.prepare(`UPDATE "User" SET role = 'admin' WHERE id = ?`).run(admin.id);
  const adm = { ...admin, role: "admin" };
  const plain = { ...admin, role: "user" };
  await rejects(t.svc.inviteUser(plain, "novo@x.com", "user"), 403);
  assert.deepEqual(await t.svc.inviteUser({ ...adm, data: { ...adm.data, holding_id: "H1" } }, "Novo@X.com", "master"), { already_active: false });
  // o convidado já nasce na holding de quem convidou (para a tela de Equipe mostrar o nome)
  assert.equal((t.db.raw.prepare(`SELECT holding_id FROM "User" WHERE email = 'novo@x.com'`).get() as any).holding_id, "H1");
  const row = t.db.raw.prepare(`SELECT role FROM "User" WHERE email = 'novo@x.com'`).get() as any;
  assert.equal(row.role, "user"); // "master" pedido, "user" concedido
  const mail = t.mailer.last("novo@x.com")!;
  assert.match(mail.text, /\/reset-password\?token=/);
  await rejects(t.svc.login("novo@x.com", PW), 401); // sem senha ainda
  await t.svc.resetPassword(linkToken(mail), "Senha-Do-Convidado-1");
  assert.ok((await t.svc.login("novo@x.com", "Senha-Do-Convidado-1")).token);
  // convidar quem já tem conta: não manda e-mail nem muda o papel
  const n = t.mailer.sent.length;
  assert.deepEqual(await t.svc.inviteUser(adm, "novo@x.com", "admin"), { already_active: true });
  assert.equal(t.mailer.sent.length, n);
  assert.equal((t.db.raw.prepare(`SELECT role FROM "User" WHERE email = 'novo@x.com'`).get() as any).role, "user");
  // reenviar convite a quem ainda não definiu a senha gera link novo
  await t.svc.inviteUser(adm, "pendente@x.com", "admin");
  const l1 = linkToken(t.mailer.last("pendente@x.com"));
  await t.svc.inviteUser(adm, "pendente@x.com", "admin");
  await rejects(t.svc.resetPassword(l1, "Senha-Do-Convidado-1"), 400, "invalid_token");
  assert.equal((t.db.raw.prepare(`SELECT role FROM "User" WHERE email = 'pendente@x.com'`).get() as any).role, "admin");
});

// ---------- sessão ----------
test("sessão: expira, renova deslizando (com poucas escritas), logout e limpeza", async () => {
  const t = mk({ sessionDays: 30 });
  const { token } = await signup(t, "a@x.com");
  const exp0 = (t.db.raw.prepare(`SELECT expires_at, last_seen_at FROM auth_session`).get() as any);
  t.clock.t += 5 * MIN;
  await t.svc.sessionInfo(token);
  assert.deepEqual(t.db.raw.prepare(`SELECT expires_at, last_seen_at FROM auth_session`).get(), exp0); // <10 min: não escreve
  t.clock.t += 6 * MIN;
  await t.svc.sessionInfo(token);
  assert.ok((t.db.raw.prepare(`SELECT expires_at FROM auth_session`).get() as any).expires_at > exp0.expires_at);
  assert.equal(await t.svc.sessionInfo("lixo"), null);
  assert.equal(await t.svc.sessionInfo(undefined), null);
  t.clock.t += 31 * 86400_000;
  assert.equal(await t.svc.sessionInfo(token), null); // expirou
  const uid = (t.db.raw.prepare(`SELECT id FROM "User"`).get() as any).id;
  const s2 = await t.svc.createSession(uid);
  await t.svc.logout(s2);
  assert.equal(await t.svc.sessionInfo(s2), null);
  await t.svc.cleanup();
  assert.equal((t.db.raw.prepare(`SELECT count(*) AS n FROM auth_session WHERE expires_at <= ?`).get(t.clock.t) as any).n, 0);
});

test("perfil: o cliente só altera nome e telefone", async () => {
  const t = mk();
  const { userId } = await signup(t, "a@x.com");
  const me = await t.svc.updateMe(userId, { display_name: "  Dra. Ana ", phone: "11 99999-0000", role: "master", holding_id: "H", clinic_ids: ["X"], email: "outro@x.com" });
  assert.equal(me!.display_name, "Dra. Ana");
  assert.equal(me!.phone, "11 99999-0000");
  assert.equal(me!.role, "user");
  assert.equal(me!.email, "a@x.com");
  assert.deepEqual(me!.clinic_ids, []);
  assert.equal((me!.data as any).display_name, "Dra. Ana");
  await rejects(t.svc.updateMe(userId, { display_name: { x: 1 } }), 422);
  assert.equal((await t.svc.updateMe(userId, { phone: null }))!.phone, undefined);
});

// ---------- Google ----------
async function googleKit() {
  const kp = (await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const jwk = (await crypto.subtle.exportKey("jwk", kp.publicKey)) as JsonWebKey;
  const enc = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));
  async function sign(payload: Record<string, unknown>, opts: { kid?: string; alg?: string; key?: CryptoKey } = {}) {
    const h = enc({ alg: opts.alg ?? "RS256", kid: opts.kid ?? "k1", typ: "JWT" });
    const p = enc(payload);
    const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", opts.key ?? kp.privateKey, new TextEncoder().encode(`${h}.${p}`)));
    return `${h}.${p}.${b64url(sig)}`;
  }
  const state: { idToken: string; tokenStatus: number; calls: string[] } = { idToken: "", tokenStatus: 200, calls: [] };
  const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    state.calls.push(u);
    if (u.includes("/oauth2/v3/certs")) return new Response(JSON.stringify({ keys: [{ ...jwk, kid: "k1", alg: "RS256", use: "sig" }] }));
    if (u.includes("oauth2.googleapis.com/token")) {
      assert.match(String(init?.body), /code_verifier=/);
      return new Response(JSON.stringify({ id_token: state.idToken }), { status: state.tokenStatus });
    }
    return new Response("nope", { status: 404 });
  }) as typeof fetch;
  return { sign, state, fetchFn, otherKey: ((await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"])) as CryptoKeyPair).privateKey };
}

async function googleLogin(t: ReturnType<typeof mk>, kit: Awaited<ReturnType<typeof googleKit>>, claims: Record<string, unknown> = {}, tweak: { cookie?: string; state?: string } = {}) {
  const start = await t.svc.googleStart("/crm");
  const url = new URL(start.url);
  assert.equal(url.origin + url.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
  assert.equal(url.searchParams.get("redirect_uri"), "https://app.test/api/auth/google/callback");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  const nonce = url.searchParams.get("nonce")!;
  kit.state.idToken = await kit.sign({
    iss: "https://accounts.google.com", aud: "cid", sub: "g-123", email: "ana@gmail.com", email_verified: true, name: "Ana G",
    exp: Math.floor(t.clock.t / 1000) + 3600, nonce, ...claims,
  });
  return t.svc.googleCallback("auth-code", tweak.state ?? start.state, tweak.cookie ?? start.state);
}
const gcfg = { clientId: "cid", clientSecret: "secret" };

test("Google: cria usuário, vincula a identidade e reconhece o mesmo usuário depois", async () => {
  const kit = await googleKit();
  const t = mk({ google: gcfg, fetchFn: kit.fetchFn });
  const r = await googleLogin(t, kit);
  assert.equal(r.returnTo, "/crm");
  assert.equal(r.mfaRequired, false);
  const u = await t.svc.userForSession(r.token);
  assert.equal(u!.email, "ana@gmail.com");
  const r2 = await googleLogin(t, kit, { email: "mudou-de-email@gmail.com" }); // mesmo sub = mesma pessoa
  assert.equal((await t.svc.userForSession(r2.token))!.id, u!.id);
  assert.equal((t.db.raw.prepare(`SELECT count(*) AS n FROM "User"`).get() as any).n, 1);
});

test("Google: convidado com o mesmo e-mail é vinculado; cadastro fechado barra desconhecidos", async () => {
  const kit = await googleKit();
  const t = mk({ google: gcfg, fetchFn: kit.fetchFn, allowSignup: false });
  await rejects(googleLogin(t, kit), 403, "signup_disabled");
  await t.data.create(SERVICE, "User", { email: "Ana@Gmail.com", role: "admin" });
  const r = await googleLogin(t, kit);
  const u = await t.svc.userForSession(r.token);
  assert.equal(u!.role, "admin"); // manteve o papel do convite
});

test("Google: MFA por e-mail também vale para o login social", async () => {
  const kit = await googleKit();
  const t = mk({ google: gcfg, fetchFn: kit.fetchFn, mfaPolicy: "required" });
  const r = await googleLogin(t, kit);
  assert.equal(r.mfaRequired, true);
  assert.equal(await t.svc.userForSession(r.token), null);
  assert.ok(await t.svc.userForSession(await t.svc.verifyMfa(r.token, code(t.mailer.last("ana@gmail.com")))));
});

test("Google: rejeita state falso, cookie ausente, state reutilizado, token adulterado ou de outro app", async () => {
  const kit = await googleKit();
  const t = mk({ google: gcfg, fetchFn: kit.fetchFn });
  await rejects(googleLogin(t, kit, {}, { cookie: "outro-valor" }), 400, "invalid_oauth_state"); // login CSRF
  await rejects(googleLogin(t, kit, {}, { state: "inventado", cookie: "inventado" }), 400, "invalid_oauth_state");
  await rejects(t.svc.googleCallback("c", "x", undefined), 400, "invalid_oauth_state");
  // reutilização do mesmo state
  const start = await t.svc.googleStart("/");
  const nonce = new URL(start.url).searchParams.get("nonce")!;
  kit.state.idToken = await kit.sign({ iss: "accounts.google.com", aud: "cid", sub: "s", email: "x@gmail.com", email_verified: true, exp: Math.floor(t.clock.t / 1000) + 600, nonce });
  await t.svc.googleCallback("c", start.state, start.state);
  await rejects(t.svc.googleCallback("c", start.state, start.state), 400, "invalid_oauth_state");

  const base = { iss: "https://accounts.google.com", aud: "cid", sub: "g1", email: "v@gmail.com", email_verified: true };
  await rejects(googleLogin(t, kit, { aud: "outro-app" }), 401, "invalid_google_token");
  await rejects(googleLogin(t, kit, { iss: "https://evil.com" }), 401, "invalid_google_token");
  await rejects(googleLogin(t, kit, { exp: Math.floor(t.clock.t / 1000) - 10 }), 401, "invalid_google_token");
  await rejects(googleLogin(t, kit, { nonce: "reaproveitado" }), 401, "invalid_google_token");
  await rejects(googleLogin(t, kit, { email_verified: false }), 403, "email_not_verified");

  // assinatura de outra chave / algoritmo "none" / token adulterado
  const start2 = await t.svc.googleStart("/");
  const n2 = new URL(start2.url).searchParams.get("nonce")!;
  const good = { ...base, exp: Math.floor(t.clock.t / 1000) + 600, nonce: n2 };
  kit.state.idToken = await kit.sign(good, { key: kit.otherKey });
  await rejects(t.svc.googleCallback("c", start2.state, start2.state), 401, "invalid_google_token");
  const start3 = await t.svc.googleStart("/");
  const n3 = new URL(start3.url).searchParams.get("nonce")!;
  const forged = await kit.sign({ ...good, nonce: n3, email: "admin@gmail.com" });
  const [h, , s] = forged.split(".");
  kit.state.idToken = `${h}.${b64url(new TextEncoder().encode(JSON.stringify({ ...good, nonce: n3, email: "vitima@gmail.com" })))}.${s}`; // payload trocado
  await rejects(t.svc.googleCallback("c", start3.state, start3.state), 401, "invalid_google_token");
  const start4 = await t.svc.googleStart("/");
  kit.state.idToken = `${b64url(new TextEncoder().encode(JSON.stringify({ alg: "none", kid: "k1" })))}.${b64url(new TextEncoder().encode(JSON.stringify(good)))}.`;
  await rejects(t.svc.googleCallback("c", start4.state, start4.state), 401, "invalid_google_token");
  // o Google recusou a troca do código
  const start5 = await t.svc.googleStart("/");
  kit.state.tokenStatus = 400;
  await rejects(t.svc.googleCallback("c", start5.state, start5.state), 401, "google_exchange_failed");
});

test("Google: state vale por 10 min; returnTo malicioso vira '/'; sem configuração responde 501", async () => {
  const kit = await googleKit();
  const t = mk({ google: gcfg, fetchFn: kit.fetchFn });
  const s = await t.svc.googleStart("https://evil.com/phish");
  t.clock.t += 11 * MIN;
  await rejects(t.svc.googleCallback("c", s.state, s.state), 400, "invalid_oauth_state");
  const r = await googleLogin(t, kit);
  assert.equal(r.returnTo, "/crm");
  const t2 = mk();
  await rejects(t2.svc.googleStart("/"), 501);
  const t3 = mk({ google: gcfg, fetchFn: kit.fetchFn });
  const st = await t3.svc.googleStart("//evil.com");
  const nonce = new URL(st.url).searchParams.get("nonce")!;
  kit.state.idToken = await kit.sign({ iss: "https://accounts.google.com", aud: "cid", sub: "z", email: "z@gmail.com", email_verified: true, exp: Math.floor(t3.clock.t / 1000) + 600, nonce });
  assert.equal((await t3.svc.googleCallback("c", st.state, st.state)).returnTo, "/");
});
