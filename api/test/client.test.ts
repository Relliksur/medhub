// @ts-nocheck  (testa o cliente do navegador, que é JavaScript em ../src/api/client.js)
import { test, mock, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";

let calls: { url: string; init: any }[] = [];
let replies: ((url: string, init: any) => { status?: number; body?: unknown } | Promise<any>)[] = [];
const realFetch = globalThis.fetch;
const loc = { href: "", origin: "https://app.test" };
const doc = { visibilityState: "visible", addEventListener() {}, removeEventListener() {} };

function reply(fn) { replies.push(fn); }
function json(body, status = 200) { return () => ({ status, body }); }

beforeEach(() => {
  calls = []; replies = [];
  globalThis.window = { location: loc };
  globalThis.document = doc;
  doc.visibilityState = "visible";
  loc.href = "";
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    const fn = replies.shift();
    if (!fn) throw new TypeError("fetch failed");
    const r = await fn(String(url), init);
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), { status: r.status ?? 200, headers: { "content-type": "application/json" } });
  };
});
afterEach(() => { globalThis.fetch = realFetch; mock.timers.reset(); });

const { api, ApiError } = await import("../../src/api/client.js");
const body = (i = 0) => JSON.parse(calls[i].init.body);

test("entidades: cada método vira a chamada certa, com cookie de sessão", async () => {
  reply(json([{ id: "1" }])); reply(json([])); reply(json({ id: "1" })); reply(json({ id: "2" })); reply(json({ id: "2" })); reply(json({ deleted: 1 }));
  reply(json({ deleted: 3 })); reply(json({ updated: 2 })); reply(json([])); reply(json([]));
  const C = api.entities.Contact;
  assert.deepEqual(await C.filter({ clinic_id: "C1" }, "-created_date", 50, 10), [{ id: "1" }]);
  await C.list("name", 5);
  await C.get("1");
  await C.create({ name: "Ana" });
  await C.update("2", { name: "Bia" });
  await C.delete("2");
  await C.deleteMany({ clinic_id: "C1" });
  await C.updateMany({ status: "x" }, { status: "y" });
  await C.bulkCreate([{ name: "a" }]);
  await C.bulkUpdate([{ id: "1", name: "z" }]);

  const urls = calls.map((c) => c.url.replace("/api/entities/", ""));
  assert.deepEqual(urls, ["Contact/filter", "Contact/list", "Contact/get", "Contact/create", "Contact/update", "Contact/delete", "Contact/deleteMany", "Contact/updateMany", "Contact/bulkCreate", "Contact/bulkUpdate"]);
  assert.deepEqual(body(0), { query: { clinic_id: "C1" }, sort: "-created_date", limit: 50, skip: 10 });
  assert.deepEqual(body(3), { data: { name: "Ana" } });
  assert.deepEqual(body(4), { id: "2", data: { name: "Bia" } });
  assert.deepEqual(body(8), { items: [{ name: "a" }] });
  for (const c of calls) {
    assert.equal(c.init.method, "POST");
    assert.equal(c.init.credentials, "same-origin"); // cookie HttpOnly vai junto
    assert.equal(c.init.headers["Content-Type"], "application/json");
  }
});

test("erros: mensagem do servidor, status e o formato e.response.data que as telas já usam", async () => {
  reply(json({ error: "forbidden", message: "Acesso negado" }, 403));
  const e = await api.entities.Contact.create({ name: "x" }).catch((x) => x);
  assert.ok(e instanceof ApiError);
  assert.equal(e.message, "Acesso negado");
  assert.equal(e.status, 403);
  assert.deepEqual(e.response, { status: 403, data: { error: "forbidden", message: "Acesso negado" } });
  // sem conexão
  const off = await api.entities.Contact.list().catch((x) => x);
  assert.equal(off.status, 0);
  assert.match(off.message, /Sem conexão/);
  // resposta sem corpo
  reply(() => ({ status: 500 }));
  const sem = await api.entities.Contact.list().catch((x) => x);
  assert.equal(sem.message, "Erro 500");
});

test("funções e arquivos: invoke devolve { data }; upload manda multipart (sem JSON)", async () => {
  reply(json({ ok: true, channels: [] })); reply(json({ file_url: "https://app.test/api/media?k=x" }));
  const r = await api.functions.invoke("meta", { action: "status" });
  assert.deepEqual(r, { data: { ok: true, channels: [] } });
  assert.equal(calls[0].url, "/api/functions/meta");
  const file = new File([new Uint8Array([1, 2])], "a.png", { type: "image/png" });
  const up = await api.integrations.Core.UploadFile({ file });
  assert.equal(up.file_url, "https://app.test/api/media?k=x");
  assert.equal(calls[1].url, "/api/upload");
  assert.ok(calls[1].init.body instanceof FormData);
  assert.equal(calls[1].init.body.get("file").name, "a.png");
  assert.equal(calls[1].init.headers["Content-Type"], undefined); // o navegador define o boundary
});

test("login: devolve mfa_required; Google só leva caminhos do próprio site; logout vai para /login", async () => {
  reply(json({ ok: true, mfa_required: true }));
  assert.deepEqual(await api.auth.loginViaEmailPassword("a@x.com", "Senha-Forte-123"), { ok: true, mfa_required: true });
  assert.deepEqual(body(0), { email: "a@x.com", password: "Senha-Forte-123" });

  api.auth.loginWithProvider("google", "/crm?view=list");
  assert.equal(loc.href, "/api/auth/google/start?returnTo=%2Fcrm%3Fview%3Dlist");
  for (const evil of ["https://evil.example/x", "//evil.example", "/\\evil.example"]) {
    api.auth.loginWithProvider("google", evil);
    assert.equal(loc.href, "/api/auth/google/start?returnTo=%2F", evil);
  }
  assert.throws(() => api.auth.loginWithProvider("facebook"), /não suportado/);

  api.auth.redirectToLogin("https://app.test/crm?x=1");
  assert.equal(loc.href, "/login?returnTo=%2Fcrm%3Fx%3D1");
  api.auth.redirectToLogin("https://evil.example/crm");
  assert.equal(loc.href, "/login");

  reply(json({ ok: true }));
  await api.auth.logout();
  assert.equal(calls.at(-1).url, "/api/auth/logout");
  assert.equal(loc.href, "/login");
  api.auth.setToken("qualquer"); // não existe token no JavaScript: não faz nada
  assert.equal(await api.auth.isAuthenticated(), false); // sem resposta simulada = sem conexão
});

test("cadastro, código, redefinição e convite chamam as rotas certas", async () => {
  for (let i = 0; i < 6; i++) reply(json({ ok: true }));
  await api.auth.register({ email: "a@x.com", password: "Senha-Forte-123" });
  await api.auth.verifyOtp({ email: "a@x.com", otpCode: "123456" });
  await api.auth.resendOtp("a@x.com");
  await api.auth.resetPasswordRequest("a@x.com");
  await api.auth.resetPassword({ resetToken: "tok", newPassword: "Nova-Senha-456" });
  await api.users.inviteUser("novo@x.com", "admin");
  assert.deepEqual(calls.map((c) => c.url), ["/api/auth/register", "/api/auth/verify-otp", "/api/auth/resend-otp", "/api/auth/reset-password-request", "/api/auth/reset-password", "/api/auth/invite"]);
  assert.deepEqual(body(1), { email: "a@x.com", otpCode: "123456" });
  assert.deepEqual(body(4), { resetToken: "tok", newPassword: "Nova-Senha-456" });
  assert.deepEqual(body(5), { email: "novo@x.com", role: "admin" });
});

// ---------- tempo real ----------
const flush = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };
const ev = (id, updated) => ({ type: "update", id, data: { id, updated_date: updated, clinic_id: "C1" } });

test("tempo real: 1ª consulta pega o relógio; depois entrega só o novo, sem repetir, e para ao cancelar", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const got = [];
  reply(json({ events: [], next: "T1" }));
  reply(json({ events: [ev("a", "T2")], next: "T3" }));
  reply(json({ events: [ev("a", "T2"), ev("b", "T4")], next: "T5" })); // "a" repetido pela sobreposição
  const stop = api.entities.Conversation.subscribe((e) => got.push(e.id));
  mock.timers.tick(0); await flush();
  assert.equal(calls.length, 1);
  assert.equal(body(0).since, null);
  mock.timers.tick(4000); await flush();
  assert.equal(body(1).since, "T1");
  assert.deepEqual(got, ["a"]);
  mock.timers.tick(4000); await flush();
  assert.equal(body(2).since, "T3");
  assert.deepEqual(got, ["a", "b"]); // "a" não foi entregue de novo
  stop();
  const n = calls.length;
  mock.timers.tick(60000); await flush();
  assert.equal(calls.length, n); // cancelou: nenhuma consulta a mais
});

test("tempo real: espaçamento cresce quando nada muda (até 3x) e volta ao normal com novidade", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  for (let i = 0; i < 4; i++) reply(json({ events: [], next: "T" + i }));
  reply(json({ events: [ev("x", "T9")], next: "T10" }));
  reply(json({ events: [], next: "T11" }));
  const stop = api.entities.Message.subscribe(() => {});
  mock.timers.tick(0); await flush();                  // 1ª: relógio
  mock.timers.tick(4000); await flush();               // 2ª (vazia)
  mock.timers.tick(7999); await flush();
  assert.equal(calls.length, 2);                       // ainda esperando: agora são 8 s
  mock.timers.tick(1); await flush();
  assert.equal(calls.length, 3);
  mock.timers.tick(11999); await flush();
  assert.equal(calls.length, 3);                       // 12 s (teto de 3x)
  mock.timers.tick(1); await flush();
  assert.equal(calls.length, 4);
  mock.timers.tick(12000); await flush();              // teto: nunca passa de 12 s
  assert.equal(calls.length, 5);                       // esta trouxe novidade ("x")
  mock.timers.tick(4000); await flush();               // voltou ao ritmo normal (4 s)
  assert.equal(calls.length, 6);
  stop();
});

test("tempo real: aba escondida não consulta; sessão expirada (401) encerra", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  doc.visibilityState = "hidden";
  const stop1 = api.entities.Role.subscribe(() => {});
  mock.timers.tick(0); await flush();
  assert.equal(calls.length, 0);
  stop1();

  doc.visibilityState = "visible";
  reply(json({ error: "unauthenticated" }, 401));
  const stop2 = api.entities.Conversation.subscribe(() => {});
  mock.timers.tick(0); await flush();
  assert.equal(calls.length, 1);
  mock.timers.tick(60000); await flush();
  assert.equal(calls.length, 1); // parou
  stop2();
});

test("tempo real: vários ouvintes da mesma entidade compartilham UMA consulta", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  reply(json({ events: [], next: "T1" })); reply(json({ events: [ev("a", "T2")], next: "T3" }));
  const a = [], b = [];
  const s1 = api.entities.Conversation.subscribe((e) => a.push(e.id));
  const s2 = api.entities.Conversation.subscribe((e) => b.push(e.id));
  mock.timers.tick(0); await flush();
  mock.timers.tick(4000); await flush();
  assert.equal(calls.length, 2); // não 4
  assert.deepEqual([a, b], [["a"], ["a"]]);
  s1();
  mock.timers.tick(4000); await flush();
  assert.ok(calls.length >= 3); // ainda tem um ouvinte
  s2();
});
