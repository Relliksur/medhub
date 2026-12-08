// VOIP (Twilio e central genérica), registro automático das ligações, webhooks de saída e resposta de WhatsApp → Funil.
import { test } from "node:test";
import assert from "node:assert/strict";
import { NodeDb } from "./d1-node.ts";
import { MemoryMailer } from "../src/mailer.ts";
import { AuthService } from "../src/auth.ts";
import { createApp } from "../src/routes.ts";
import { makeFunctionsDeps } from "../src/functions-deps.ts";
import { serviceClient } from "../src/meta/service-client.ts";
import { hmacHex } from "../src/crypto.ts";
import { SESSION_COOKIE } from "../src/auth-routes.ts";
import * as prospect from "../src/meta/prospect.ts";
import "../src/meta/handler.ts"; // liga o gancho de mensagens recebidas

const BASE = "https://app.test";
const KEY = "chave-de-teste-com-mais-de-32-caracteres-ok";
const PW = "Senha-Forte-123";
const APP_SECRET = "o-app-secret-da-meta";

async function mk() {
  const db = new NodeDb();
  const mailer = new MemoryMailer();
  const auth = new AuthService(db, mailer, { pepper: "pepper-func-test-0123456789", appUrl: BASE, mfaPolicy: "off", allowSignup: true });
  const b: any = serviceClient(db, { store: null, appUrl: BASE, secret: "media" }, { secretsKey: KEY });
  const api = createApp<object>({ db: () => db, auth: () => auth, functions: makeFunctionsDeps({ auth: () => auth, service: () => b, appUrl: () => BASE, media: () => ({ store: null, secret: "m" }) }) });
  let jar = "";
  async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}, raw?: string) {
    const h: Record<string, string> = { ...headers };
    if (body !== undefined || raw !== undefined) h["content-type"] ??= "application/json";
    if (jar) h.cookie = jar;
    const res = await api.request(BASE + path, { method, headers: h, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
    for (const sc of res.headers.getSetCookie()) { const [pair] = sc.split(";"); if (pair.startsWith(SESSION_COOKIE + "=")) jar = pair.endsWith("=") ? "" : pair; }
    return res;
  }
  await b.entities.Organization.create({ id: "C1", name: "Clínica", holding_id: "H1" });
  await b.entities.Organization.create({ id: "C2", name: "Outra", holding_id: "H1" });
  const app = await b.entities.MetaApp.create({ clinic_id: "C1", app_id: "123456789012345", app_name: "App", verify_token: "vt", public_key: "pk_abc", status: "connected" });
  await b.entities.ChannelSecret.create({ clinic_id: "C1", owner_type: "app", owner_id: app.id, kind: "app_secret", value: APP_SECRET });
  await b.entities.MessagingChannel.create({ clinic_id: "C1", meta_app_id: app.id, type: "whatsapp", external_id: "PN1", waba_id: "WABA1", status: "connected" });
  async function loginAs(email: string, role: "admin" | "user", clinic = "C1") {
    await call("POST", "/api/auth/register", { email, password: PW });
    await call("POST", "/api/auth/verify-otp", { email, otpCode: /\b(\d{6})\b/.exec(mailer.last(email)!.text)![1] });
    const u = db.raw.prepare(`SELECT id FROM "User" WHERE email = ?`).get(email) as any;
    db.raw.prepare(`UPDATE "User" SET role = ? WHERE id = ?`).run(role, u.id);
    await b.entities.ClinicMember.create({ organization_id: clinic, holding_id: "H1", user_id: u.id, email, role, status: "active" });
  }
  const fn = (action: string, extra: Record<string, unknown> = {}, clinic = "C1") => call("POST", "/api/functions/voip", { action, clinic_id: clinic, ...extra });
  return { db, b, call, loginAs, fn };
}

const fixedNow = () => new Date("2026-11-16T12:00:00Z"); // segunda, 09:00 em Brasília
const useClock = () => prospect.setProspectNow(fixedNow);

async function genericSetup(t: any) {
  await t.loginAs("admin@x.com", "admin");
  const r = await (await t.fn("voip_save", { provider: "generic", name: "Central" })).json();
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(r.webhook_secret, "o segredo aparece na criação");
  const key = new URL(r.account.webhook_url).searchParams.get("k")!;
  return { key, secret: r.webhook_secret as string };
}
const signed = async (secret: string, payload: unknown) => {
  const raw = JSON.stringify(payload);
  return { raw, headers: { "x-rubrocrm-signature": "sha256=" + (await hmacHex(secret, raw)) } };
};

test("central genérica: ligação sem atender entra no histórico, no respiro e no lead; repetida não duplica", async () => {
  useClock();
  const t = await mk();
  const { key, secret } = await genericSetup(t);
  const lead = await t.b.entities.ProspectLead.create({ clinic_id: "C1", name: "Ana", whatsapp: "wa.me/5554996445385", phase: "whatsapp", touch_count: 2 });
  const item = await t.b.entities.CallQueueItem.create({ clinic_id: "C1", lead_id: lead.id, name: "Ana", wa: "5554996445385", status: "ativo", attempts: 0, next_date: "2026-11-16", next_block: "9h", priority: 1 });

  const p = await signed(secret, { event: "call.ended", id: "c-1", direction: "outbound", to: "+55 54 99644-5385", status: "no-answer", duration: 0 });
  const bad = await t.call("POST", `/functions/voip?k=${key}`, undefined, { "x-rubrocrm-signature": "sha256=00" }, p.raw);
  assert.equal(bad.status, 403);
  assert.equal((await t.b.entities.CallLog.filter({})).length, 0);

  const ok = await t.call("POST", `/functions/voip?k=${key}`, undefined, p.headers, p.raw);
  assert.equal(ok.status, 200);
  const j: any = await ok.json();
  assert.equal(j.result, "nao-atendeu");
  const logs = await t.b.entities.CallLog.filter({});
  assert.equal(logs.length, 1);
  assert.deepEqual([logs[0].channel, logs[0].follow_pending, logs[0].date, logs[0].time, logs[0].block], ["voip", true, "2026-11-16", "09:00", "9h"]);
  const q = await t.b.entities.CallQueueItem.get(item.id);
  assert.equal(q.attempts, 1);
  assert.equal(q.next_date, "2026-11-17", "respiro de 1 dia");
  assert.equal(q.next_block, "13h", "outro bloco");
  const touches = await t.b.entities.ProspectTouch.filter({ lead_id: lead.id });
  assert.deepEqual(touches.map((x: any) => x.type), ["lig-tentativa"]);
  // a mesma ligação chega de novo: nada muda
  await t.call("POST", `/functions/voip?k=${key}`, undefined, p.headers, p.raw);
  assert.equal((await t.b.entities.CallLog.filter({})).length, 1);
  assert.equal((await t.b.entities.CallQueueItem.get(item.id)).attempts, 1);
});

test("6ª tentativa sem atender pausa o item e manda o lead para o follow infinito", async () => {
  useClock();
  const t = await mk();
  const { key, secret } = await genericSetup(t);
  const lead = await t.b.entities.ProspectLead.create({ clinic_id: "C1", name: "Bia", sdr_phone: "5511988887777", sdr_stage: "cadencia" });
  const item = await t.b.entities.CallQueueItem.create({ clinic_id: "C1", lead_id: lead.id, wa: "5511988887777", status: "ativo", attempts: 5, next_date: "2026-11-16", next_block: "9h" });
  const p = await signed(secret, { id: "c-6", direction: "out", to: "11988887777", status: "busy", duration: 0 });
  await t.call("POST", `/functions/voip?k=${key}`, undefined, p.headers, p.raw);
  const q = await t.b.entities.CallQueueItem.get(item.id);
  assert.deepEqual([q.status, q.attempts, q.next_date ?? null], ["pausado", 6, null]);
  assert.equal((await t.b.entities.ProspectLead.get(lead.id)).sdr_stage, "follow-infinito");
});

test("ligação atendida não mexe na fila (o desfecho é registrado na tela) e conta como 'atenderam o SDR'", async () => {
  useClock();
  const t = await mk();
  const { key, secret } = await genericSetup(t);
  const lead = await t.b.entities.ProspectLead.create({ clinic_id: "C1", name: "Caio", whatsapp: "5521977776666" });
  const item = await t.b.entities.CallQueueItem.create({ clinic_id: "C1", lead_id: lead.id, wa: "5521977776666", status: "ativo", attempts: 2, next_date: "2026-11-16", next_block: "9h" });
  const p = await signed(secret, { id: "c-ans", direction: "out", to: "5521977776666", status: "completed", duration: 184, recording_url: "https://rec.example.com/1.mp3" });
  const j: any = await (await t.call("POST", `/functions/voip?k=${key}`, undefined, p.headers, p.raw)).json();
  assert.equal(j.result, "atendeu");
  const [log] = await t.b.entities.CallLog.filter({});
  assert.deepEqual([log.result, log.outcome, log.follow_pending, log.duration, log.recording_url], ["atendeu", "", false, 184, "https://rec.example.com/1.mp3"]);
  assert.equal((await t.b.entities.CallQueueItem.get(item.id)).attempts, 2);
  assert.deepEqual((await t.b.entities.ProspectTouch.filter({ lead_id: lead.id })).map((x: any) => x.type), ["sdr-atendeu"]);
});

test("Twilio: assinatura é conferida, TwiML liga para o lead e o resultado vem da perna do lead", async () => {
  useClock();
  const t = await mk();
  await t.loginAs("admin@x.com", "admin");
  const SID = "AC" + "a".repeat(32);
  const calls: { url: string; init: any }[] = [];
  prospect.setFetch(async (url: string, init: any) => {
    calls.push({ url, init });
    if (url.endsWith("/Calls.json")) return Response.json({ sid: "CA123" }, { status: 201 });
    return Response.json({ status: "active" });
  });
  const save: any = await (await t.fn("voip_save", { provider: "twilio", account_sid: SID, auth_token: "tok-secreto", from_number: "+551140041234", agent_phone: "11 99999-0000", record_calls: false })).json();
  assert.equal(save.ok, true);
  assert.equal(save.has_token, true);
  assert.ok(!JSON.stringify(save).includes("tok-secreto"), "o token nunca volta ao navegador");
  const stored = t.db.raw.prepare(`SELECT value FROM "ChannelSecret" WHERE kind='auth_token'`).get() as any;
  assert.match(stored.value, /^enc:v1:/);

  const test1: any = await (await t.fn("voip_test")).json();
  assert.equal(test1.ok, true);
  assert.match(calls[0].url, new RegExp(`/Accounts/${SID}.json$`));
  assert.equal(test1.account.status, "connected");

  const dial: any = await (await t.fn("voip_dial", { to: "(54) 99644-5385", queue_id: "Q1" })).json();
  assert.equal(dial.ok, true);
  const dialCall = calls.find((c) => c.url.endsWith("/Calls.json"))!;
  const form = new URLSearchParams(dialCall.init.body as URLSearchParams);
  assert.equal(form.get("To"), "+5511999990000");
  assert.equal(form.get("From"), "+551140041234");
  const twimlUrl = new URL(form.get("Url")!);
  assert.equal(twimlUrl.searchParams.get("lead"), "5554996445385");
  assert.equal(twimlUrl.searchParams.get("twiml"), "1");

  // o Twilio busca o TwiML (assinado com o Auth Token)
  const params = { CallSid: "CA123", From: "+551140041234", To: "+5511999990000" };
  const path = twimlUrl.pathname + twimlUrl.search;
  const sig = await prospect.twilioSignature("tok-secreto", BASE + path, params);
  const formHdr = { "content-type": "application/x-www-form-urlencoded" };
  const noSig = await t.call("POST", path, undefined, formHdr, new URLSearchParams(params).toString());
  assert.equal(noSig.status, 403);
  const tw = await t.call("POST", path, undefined, { ...formHdr, "x-twilio-signature": sig }, new URLSearchParams(params).toString());
  assert.equal(tw.status, 200);
  const xmlBody = await tw.text();
  assert.match(xmlBody, /<Dial callerId="\+551140041234"/);
  assert.match(xmlBody, /<Number>\+5554996445385<\/Number>/);
  assert.match(xmlBody, /dialed=1/);

  // fim da perna do lead: ninguém atendeu
  const actUrl = /action="([^"]+)"/.exec(xmlBody)![1].replace(/&amp;/g, "&");
  const ap = { CallSid: "CA123", DialCallStatus: "no-answer", DialCallDuration: "0" };
  const act = new URL(actUrl);
  const asig = await prospect.twilioSignature("tok-secreto", actUrl, ap);
  const r = await t.call("POST", act.pathname + act.search, undefined, { ...formHdr, "x-twilio-signature": asig }, new URLSearchParams(ap).toString());
  assert.equal(r.status, 200);
  const [log] = await t.b.entities.CallLog.filter({});
  assert.deepEqual([log.external_id, log.result, log.channel], ["CA123", "nao-atendeu", "voip"]);
  prospect.setFetch(null);
});

test("permissões: usuário comum não configura telefonia; outra empresa não acessa; sem sessão não entra", async () => {
  useClock();
  const t = await mk();
  assert.equal((await t.fn("voip_status")).status, 401);
  await t.loginAs("user@x.com", "user");
  assert.equal((await t.fn("voip_status")).status, 200, "ver o status é permitido ao membro");
  const r = await t.fn("voip_save", { provider: "generic" });
  assert.equal(r.status, 403);
  assert.equal((await t.fn("hook_save", { url: "https://x.example.com", events: ["call.ended"] })).status, 403);
  assert.equal((await t.fn("voip_status", {}, "C2")).status, 403);
  assert.equal((await t.b.entities.VoipAccount.filter({})).length, 0);
});

test("webhooks de saída: só https público, assinado, segredo mostrado uma vez e disparo no fim da ligação", async () => {
  useClock();
  const t = await mk();
  const { key, secret } = await genericSetup(t);
  for (const url of ["http://api.example.com/x", "https://localhost/x", "https://127.0.0.1/x", "https://intranet.local/x", "https://user:pw@api.example.com/x", "https://api.example.com:8443/x", "nao-e-url"]) {
    const r: any = await (await t.fn("hook_save", { url, events: ["call.ended"] })).json();
    assert.equal(r.ok, false, url);
  }
  const noEv: any = await (await t.fn("hook_save", { url: "https://api.example.com/x", events: [] })).json();
  assert.equal(noEv.ok, false);

  const sent: { url: string; body: string; sig: string }[] = [];
  prospect.setFetch(async (url: string, init: any) => { sent.push({ url, body: init.body, sig: init.headers["X-RubroCRM-Signature"] }); return new Response("ok", { status: 200 }); });
  const saved: any = await (await t.fn("hook_save", { name: "CRM externo", url: "https://api.example.com/hook", events: ["call.ended", "invalido"] })).json();
  assert.equal(saved.ok, true);
  assert.deepEqual(saved.hook.events, ["call.ended"]);
  assert.match(saved.secret, /^[0-9a-f]{48}$/);
  const cfg = await t.b.entities.ProspectConfig.filter({ clinic_id: "C1" });
  assert.ok(!JSON.stringify(cfg).includes(saved.secret), "o segredo não fica na configuração legível");

  const p = await signed(secret, { id: "c-hook", direction: "out", to: "5511900001111", status: "no-answer", duration: 0 });
  await t.call("POST", `/functions/voip?k=${key}`, undefined, p.headers, p.raw);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, "https://api.example.com/hook");
  assert.equal(JSON.parse(sent[0].body).event, "call.ended");
  assert.equal(sent[0].sig, "sha256=" + (await hmacHex(saved.secret, sent[0].body)), "quem recebe consegue conferir a assinatura");

  const tested: any = await (await t.fn("hook_test", { id: saved.hook.id })).json();
  assert.deepEqual([tested.ok, tested.status], [true, 200]);
  assert.equal(JSON.parse(sent[1].body).event, "test");

  // webhook acrescentado direto na configuração (sem passar pelo administrador) não recebe nada
  const row = (await t.b.entities.ProspectConfig.filter({ clinic_id: "C1" }))[0];
  await t.b.entities.ProspectConfig.update(row.id, { integrations: { ...row.integrations, webhooks: [...row.integrations.webhooks, { id: "wh_falso", name: "x", url: "https://evil.example.com/x", events: ["call.ended"], enabled: true }] } });
  const before = sent.length;
  const p2 = await signed(secret, { id: "c-hook2", direction: "out", to: "5511900002222", status: "no-answer", duration: 0 });
  await t.call("POST", `/functions/voip?k=${key}`, undefined, p2.headers, p2.raw);
  assert.equal(sent.length, before + 1, "só o webhook legítimo foi chamado");
  assert.ok(!sent.some((x) => x.url.includes("evil")));

  await t.fn("hook_delete", { id: saved.hook.id });
  assert.equal((t.db.raw.prepare(`SELECT COUNT(*) AS n FROM "ChannelSecret" WHERE owner_type='webhook'`).get() as any).n, 0);
  prospect.setFetch(null);
});

test("WhatsApp: resposta de um lead do Funil vira toque 'Ele respondeu' (e dá para desligar)", async () => {
  useClock();
  const t = await mk();
  const lead = await t.b.entities.ProspectLead.create({ clinic_id: "C1", name: "Maria", whatsapp: "wa.me/5511999998888", phase: "whatsapp", last_speaker: "us", touch_count: 3 });
  const other = await t.b.entities.ProspectLead.create({ clinic_id: "C2", name: "Outra empresa", whatsapp: "wa.me/5511999998888" });
  const send = async (id: string, text: string) => {
    const raw = JSON.stringify({ object: "whatsapp_business_account", entry: [{ id: "WABA1", changes: [{ field: "messages", value: {
      messaging_product: "whatsapp", metadata: { display_phone_number: "551140041234", phone_number_id: "PN1" }, contacts: [{ profile: { name: "Maria" }, wa_id: "5511999998888" }],
      messages: [{ from: "5511999998888", id, timestamp: "1760000000", type: "text", text: { body: text } }] } }] }] });
    const sig = "sha256=" + (await hmacHex(APP_SECRET, raw));
    return t.call("POST", "/functions/meta?k=pk_abc", undefined, { "x-hub-signature-256": sig }, raw);
  };
  assert.equal((await send("wamid.1", "Oi, pode ligar às 15h")).status, 200);
  const touches = await t.b.entities.ProspectTouch.filter({ lead_id: lead.id });
  assert.equal(touches.length, 1);
  assert.deepEqual([touches[0].type, touches[0].channel, touches[0].text, touches[0].date], ["resposta-lead", "whatsapp", "Oi, pode ligar às 15h", "2026-11-16"]);
  const l = await t.b.entities.ProspectLead.get(lead.id);
  assert.deepEqual([l.last_speaker, l.last_in_date, l.touch_count], ["lead", "2026-11-16", 4]);
  assert.equal((await t.b.entities.ProspectTouch.filter({ lead_id: other.id })).length, 0, "lead de outra empresa não é tocado");
  // reenvio da Meta: não duplica
  await send("wamid.1", "Oi, pode ligar às 15h");
  assert.equal((await t.b.entities.ProspectTouch.filter({ lead_id: lead.id })).length, 1);
  // desligado na Configuração
  await t.b.entities.ProspectConfig.create({ clinic_id: "C1", integrations: { log_whatsapp_replies: false } });
  await send("wamid.2", "Outra mensagem");
  assert.equal((await t.b.entities.ProspectTouch.filter({ lead_id: lead.id })).length, 1);
});
