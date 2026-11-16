import { test } from "node:test";
import assert from "node:assert/strict";
import { NodeDb } from "./d1-node.ts";
import { MemoryMailer } from "../src/mailer.ts";
import { AuthService } from "../src/auth.ts";
import { createApp } from "../src/routes.ts";
import { makeFunctionsDeps } from "../src/functions-deps.ts";
import { serviceClient } from "../src/meta/service-client.ts";
import { hmacHex } from "../src/crypto.ts";
import type { MediaStore } from "../src/meta/media.ts";
import { SESSION_COOKIE } from "../src/auth-routes.ts";

const BASE = "https://app.test";
const KEY = "chave-de-teste-com-mais-de-32-caracteres-ok";
const MEDIA_SECRET = "media-secret-de-teste";
const APP_SECRET = "o-app-secret-da-meta";
const PW = "Senha-Forte-123";

function memStore(): MediaStore & { objects: Map<string, { data: ArrayBuffer; type: string }> } {
  const objects = new Map<string, { data: ArrayBuffer; type: string }>();
  return {
    objects,
    async put(key, data, type) { objects.set(key, { data, type }); },
    async get(key) {
      const o = objects.get(key);
      return o ? { body: new Response(o.data).body!, contentType: o.type, size: o.data.byteLength } : null;
    },
  };
}

async function mk(opts: { withStore?: boolean } = {}) {
  const db = new NodeDb();
  const mailer = new MemoryMailer();
  const auth = new AuthService(db, mailer, { pepper: "pepper-func-test-0123456789", appUrl: BASE, mfaPolicy: "off", allowSignup: true });
  const store = opts.withStore === false ? null : memStore();
  const b: any = serviceClient(db, { store, appUrl: BASE, secret: MEDIA_SECRET }, { secretsKey: KEY });
  const api = createApp<object>({
    db: () => db,
    auth: () => auth,
    functions: makeFunctionsDeps({ auth: () => auth, service: () => b, appUrl: () => BASE, media: () => ({ store, secret: MEDIA_SECRET }) }),
  });
  let jar = "";
  async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}, raw?: string) {
    const h: Record<string, string> = { ...headers };
    if (body !== undefined || raw !== undefined) h["content-type"] ??= "application/json";
    if (jar) h.cookie = jar;
    const res = await api.request(BASE + path, { method, headers: h, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
    for (const sc of res.headers.getSetCookie()) {
      const [pair] = sc.split(";");
      if (pair.startsWith(SESSION_COOKIE + "=")) jar = pair.endsWith("=") ? "" : pair;
    }
    return res;
  }
  // dados de uma empresa com WhatsApp conectado (segredos passam pela cifra, como em produção)
  const app = await b.entities.MetaApp.create({ clinic_id: "C1", app_id: "123456789012345", app_name: "App", verify_token: "vt_secret", public_key: "pk_abc", status: "connected" });
  await b.entities.ChannelSecret.create({ clinic_id: "C1", owner_type: "app", owner_id: app.id, kind: "app_secret", value: APP_SECRET });
  const wa = await b.entities.MessagingChannel.create({ clinic_id: "C1", meta_app_id: app.id, type: "whatsapp", external_id: "PN1", waba_id: "WABA1", status: "connected" });

  async function loginAs(email: string, role: "admin" | "user", clinic = "C1", withMembership = true) {
    await call("POST", "/api/auth/register", { email, password: PW });
    await call("POST", "/api/auth/verify-otp", { email, otpCode: /\b(\d{6})\b/.exec(mailer.last(email)!.text)![1] });
    const u = db.raw.prepare(`SELECT id FROM "User" WHERE email = ?`).get(email) as any;
    db.raw.prepare(`UPDATE "User" SET role = ? WHERE id = ?`).run(role, u.id);
    if (!withMembership) return u.id as string;
    await b.entities.Organization.create({ id: clinic, name: "Clínica", holding_id: "H1" }).catch(() => {});
    await b.entities.ClinicMember.create({ organization_id: clinic, holding_id: "H1", user_id: u.id, email, role, status: "active" });
    return u.id as string;
  }
  return { db, b, api, call, app, wa, store, loginAs, jarHeader: () => jar, clear: () => { jar = ""; } };
}

const waBody = (text = "Olá, quero agendar") =>
  JSON.stringify({
    object: "whatsapp_business_account",
    entry: [{ id: "WABA1", changes: [{ field: "messages", value: {
      messaging_product: "whatsapp", metadata: { display_phone_number: "551140041234", phone_number_id: "PN1" },
      contacts: [{ profile: { name: "Maria Souza" }, wa_id: "5511999998888" }],
      messages: [{ from: "5511999998888", id: "wamid.1", timestamp: "1760000000", type: "text", text: { body: text } }],
    } }] }],
  });

test("webhook da Meta: verificação (GET) só com o token certo", async () => {
  const t = await mk();
  const q = (token: string, k = "pk_abc") => `/functions/meta?hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=abc123&k=${k}`;
  const ok = await t.call("GET", q("vt_secret"));
  assert.equal(ok.status, 200);
  assert.equal(await ok.text(), "abc123");
  assert.equal((await t.call("GET", q("errado"))).status, 403);
  assert.equal((await t.call("GET", q("vt_secret", "pk_outra"))).status, 403);
  assert.equal((await t.call("GET", "/functions/meta?hub.mode=subscribe&hub.challenge=x")).status, 403);
  assert.deepEqual(await (await t.call("GET", "/functions/meta")).json(), { ok: true, service: "meta" });
});

test("webhook da Meta: mensagem assinada vira lead + conversa + mensagem; assinatura errada é recusada", async () => {
  const t = await mk();
  const raw = waBody();
  const sign = async (secret: string) => "sha256=" + (await hmacHex(secret, raw));
  const bad = await t.call("POST", "/functions/meta?k=pk_abc", undefined, { "x-hub-signature-256": await sign("segredo-errado") }, raw);
  assert.equal(bad.status, 403);
  assert.equal((await t.b.entities.Message.filter({})).length, 0);
  const noKey = await t.call("POST", "/functions/meta?k=pk_inexistente", undefined, { "x-hub-signature-256": await sign(APP_SECRET) }, raw);
  assert.equal(noKey.status, 403);

  const ok = await t.call("POST", "/functions/meta?k=pk_abc", undefined, { "x-hub-signature-256": await sign(APP_SECRET) }, raw);
  assert.equal(ok.status, 200);
  const msgs = await t.b.entities.Message.filter({});
  assert.equal(msgs.length, 1);
  assert.equal(msgs[0].body, "Olá, quero agendar");
  const contacts = await t.b.entities.Contact.filter({});
  assert.equal(contacts.length, 1);
  assert.equal(contacts[0].clinic_id, "C1");
  // a Meta reenvia o mesmo evento: não duplica
  await t.call("POST", "/functions/meta?k=pk_abc", undefined, { "x-hub-signature-256": await sign(APP_SECRET) }, raw);
  assert.equal((await t.b.entities.Message.filter({})).length, 1);
  assert.equal((await t.b.entities.Contact.filter({})).length, 1);
  // o App Secret está cifrado no banco e mesmo assim a assinatura foi conferida
  const stored = t.db.raw.prepare(`SELECT value FROM "ChannelSecret" WHERE kind='app_secret'`).get() as any;
  assert.match(stored.value, /^enc:v1:/);
});

test("segurança: tick/manutenção não são mais acionáveis por quem conhece a URL", async () => {
  const t = await mk();
  for (const path of ["/functions/meta", "/api/functions/meta"]) {
    for (const action of ["automation_tick", "maintenance"]) {
      const r = await t.call("POST", path, { action });
      assert.equal(r.status, 401, `${path} ${action}`);
    }
  }
  // métodos estranhos e funções que não existem
  assert.equal((await t.call("DELETE", "/functions/meta")).status, 405);
  assert.equal((await t.call("POST", "/functions/inexistente", {})).status, 404);
});

test("ações de tela exigem sessão e respeitam a empresa e o papel", async () => {
  const t = await mk();
  assert.equal((await t.call("POST", "/api/functions/meta", { action: "status", clinic_id: "C1" })).status, 401);

  await t.loginAs("usuario@x.com", "user");
  // usuário comum não configura integrações
  const asUser = await t.call("POST", "/api/functions/meta", { action: "status", clinic_id: "C1" });
  assert.equal(asUser.status, 403);
  t.clear();

  await t.loginAs("admin@x.com", "admin");
  const st = (await (await t.call("POST", "/api/functions/meta", { action: "status", clinic_id: "C1" })).json()) as any;
  assert.equal(st.ok, true);
  assert.equal(st.webhook_url, `${BASE}/functions/meta?k=pk_abc`); // endereço fixo do servidor
  assert.ok(!JSON.stringify(st).includes(APP_SECRET)); // o segredo nunca volta ao navegador
  assert.equal(st.channels.length, 1);
  // o navegador não escolhe o endereço do webhook (antes aceitava qualquer https)
  const evil = (await (await t.call("POST", "/api/functions/meta", { action: "status", clinic_id: "C1", origin: "https://evil.example" })).json()) as any;
  assert.equal(evil.webhook_url, `${BASE}/functions/meta?k=pk_abc`);
  // outra empresa
  const other = await t.call("POST", "/api/functions/meta", { action: "status", clinic_id: "C9" });
  assert.equal(other.status, 403);
});

test("CSRF nas funções: origem de outro site é barrada mesmo com a sessão", async () => {
  const t = await mk();
  await t.loginAs("admin@x.com", "admin");
  const r = await t.call("POST", "/api/functions/meta", { action: "status", clinic_id: "C1" }, { origin: "https://evil.example" });
  assert.equal(r.status, 403);
  const ok = await t.call("POST", "/api/functions/meta", { action: "status", clinic_id: "C1" }, { origin: BASE });
  assert.equal(ok.status, 200);
});

test("planilhas: ping/push públicos só com o token da integração; leitura manual exige sessão e empresa", async () => {
  const t = await mk();
  const token = "tok_" + "a".repeat(24);
  const integ = await t.b.entities.SheetIntegration.create({ clinic_id: "C1", name: "Planilha de leads", sheet_id: "abc123", webhook_token: token, status: "active", method: "push" });
  const ping = (tk: string) => t.call("POST", "/functions/sheetSync", { action: "ping", token: tk });
  assert.deepEqual(await (await ping(token)).json(), { ok: true, integration: "Planilha de leads" });
  assert.equal((await ping("tok_errado_errado_errado")).status, 403);
  assert.equal((await ping("")).status, 403);
  // "pull" manual e "preview" são de tela
  assert.equal((await t.call("POST", "/functions/sheetSync", { action: "pull", integration_id: integ.id })).status, 401);
  assert.equal((await t.call("POST", "/functions/sheetSync", { action: "preview", sheet_url: "https://docs.google.com/spreadsheets/d/abc" })).status, 401);
  await t.loginAs("admin@x.com", "admin", "C2"); // admin de OUTRA empresa
  assert.equal((await t.call("POST", "/functions/sheetSync", { action: "pull", integration_id: integ.id })).status, 403);
});

test("mídia: link assinado entrega o arquivo isolado; adulterado, expirado ou sem bucket dá 404", async () => {
  const t = await mk();
  const core = t.b.integrations.Core;
  const file = new File([new Uint8Array([1, 2, 3, 4, 5])], "foto.png", { type: "image/png" });
  const { file_uri } = await core.UploadPrivateFile({ file });
  assert.match(file_uri, /^media\/[A-Za-z0-9_-]{20,}$/);
  const { signed_url } = await core.CreateFileSignedUrl({ file_uri, expires_in: 3600 });
  const path = signed_url.replace(BASE, "");

  const res = await t.call("GET", path);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "image/png");
  assert.deepEqual([...new Uint8Array(await res.arrayBuffer())], [1, 2, 3, 4, 5]);
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.match(res.headers.get("content-security-policy")!, /sandbox/); // conteúdo de terceiros fica isolado

  const u = new URL(signed_url);
  const k = u.searchParams.get("k")!, exp = u.searchParams.get("exp")!, sig = u.searchParams.get("sig")!;
  const enc = encodeURIComponent;
  assert.equal((await t.call("GET", `/api/media?k=${enc(k)}&exp=${exp}&sig=${"0".repeat(64)}`)).status, 404); // assinatura falsa
  assert.equal((await t.call("GET", `/api/media?k=${enc(k)}&exp=${Number(exp) + 99999}&sig=${sig}`)).status, 404); // prazo esticado
  assert.equal((await t.call("GET", `/api/media?k=${enc("media/outro")}&exp=${exp}&sig=${sig}`)).status, 404); // outro arquivo
  assert.equal((await t.call("GET", `/api/media?k=${enc("media/../x")}&exp=${exp}&sig=${sig}`)).status, 404);
  const past = Math.floor(Date.now() / 1000) - 10;
  const oldSig = await hmacHex(MEDIA_SECRET, `media:${k}:${past}`);
  assert.equal((await t.call("GET", `/api/media?k=${enc(k)}&exp=${past}&sig=${oldSig}`)).status, 404); // expirado
  assert.equal((await t.call("GET", "/api/media")).status, 404);

  // sem bucket configurado: o envio falha com mensagem clara e a rota não entrega nada
  const semR2 = await mk({ withStore: false });
  await assert.rejects(() => semR2.b.integrations.Core.UploadPrivateFile({ file }), /armazenamento/i);
  assert.equal((await semR2.call("GET", path)).status, 404);
});

// ---------- upload (Atendimento) ----------
const form = (name: string, type: string, bytes: Uint8Array | number[]) => {
  const fd = new FormData();
  fd.append("file", new File([new Uint8Array(bytes)], name, { type }));
  return fd;
};
const upload = (t: Awaited<ReturnType<typeof mk>>, fd: FormData | null, headers: Record<string, string> = {}) =>
  t.api.request(BASE + "/api/upload", { method: "POST", headers: { ...(t.jarHeader() ? { cookie: t.jarHeader() } : {}), ...headers }, body: fd ?? undefined });

test("upload: exige login e uma empresa; devolve link assinado que a Meta consegue baixar", async () => {
  const t = await mk();
  assert.equal((await upload(t, form("a.png", "image/png", [1, 2, 3]))).status, 401);

  await t.loginAs("admin@x.com", "admin");
  const ok = await upload(t, form("foto.png", "image/png", [1, 2, 3, 4]));
  assert.equal(ok.status, 200);
  const { file_url } = (await ok.json()) as any;
  assert.ok(file_url.startsWith(BASE + "/api/media?k=media%2F"), file_url);
  // a Meta baixa o link SEM cookie de sessão
  t.clear();
  const dl = await t.call("GET", file_url.replace(BASE, ""));
  assert.equal(dl.status, 200);
  assert.equal(dl.headers.get("content-type"), "image/png");
  assert.equal(dl.headers.get("content-disposition"), "inline");
  assert.deepEqual([...new Uint8Array(await dl.arrayBuffer())], [1, 2, 3, 4]);
  // o link vale 24 h
  const exp = Number(new URL(file_url).searchParams.get("exp"));
  assert.ok(exp - Math.floor(Date.now() / 1000) > 86000 && exp - Math.floor(Date.now() / 1000) <= 86400);
});

test("upload: tipos perigosos são baixados (não abrem no navegador); limites, CSRF e bucket ausente", async () => {
  const t = await mk();
  await t.loginAs("admin@x.com", "admin");
  const html = await upload(t, form("x.html", "text/html", new TextEncoder().encode("<script>alert(1)</script>")));
  const url = ((await html.json()) as any).file_url as string;
  const res = await t.api.request(url);
  assert.equal(res.headers.get("content-disposition"), "attachment");
  assert.match(res.headers.get("content-security-policy")!, /sandbox/);
  const svg = ((await (await upload(t, form("x.svg", "image/svg+xml", [60, 115, 118, 103]))).json()) as any).file_url as string;
  assert.equal((await t.api.request(svg)).headers.get("content-disposition"), "attachment");
  const pdf = ((await (await upload(t, form("x.pdf", "application/pdf", [37, 80, 68, 70]))).json()) as any).file_url as string;
  assert.equal((await t.api.request(pdf)).headers.get("content-disposition"), "inline");

  assert.equal((await upload(t, form("vazio.png", "image/png", []))).status, 400);
  assert.equal((await upload(t, null)).status, 400); // sem corpo
  const big = new Uint8Array(16 * 1024 * 1024 + 1);
  assert.equal((await upload(t, form("grande.mp4", "video/mp4", big))).status, 413);
  assert.equal((await upload(t, form("a.png", "image/png", [1]), { origin: "https://evil.example" })).status, 403);

  // sem clínica nenhuma: sem upload
  t.clear();
  await t.loginAs("solto@x.com", "user", "C1", false);
  assert.equal((await upload(t, form("a.png", "image/png", [1]))).status, 403);
});

test("upload sem bucket configurado: 503 claro e nada é gravado", async () => {
  const t = await mk({ withStore: false });
  await t.loginAs("admin@x.com", "admin");
  const r = await upload(t, form("a.png", "image/png", [1, 2, 3]));
  assert.equal(r.status, 503);
  assert.equal(((await r.json()) as any).error, "storage_unavailable");
});
