// Testes da função `meta` (rodar: deno test --import-map=base44-tests/meta/import_map.json -A base44-tests/meta/meta.test.ts)
import { assert, assertEquals, assertRejects } from 'jsr:@std/assert@1';
import * as lib from '../../base44/functions/meta/lib.ts';
import * as core from '../../base44/functions/meta/core.ts';
import handler from '../../base44/functions/meta/entry.ts';
import { __setUser, __db } from './sdk_stub.ts';

// ---------- banco em memória ----------
function makeDb() {
  const tables: Record<string, any[]> = {};
  let n = 0;
  const table = (name: string) => (tables[name] ||= []);
  const matches = (row: any, q: Record<string, unknown>) => Object.entries(q || {}).every(([k, v]) => row[k] === v);
  const entity = (name: string) => ({
    async filter(q: any = {}, sort?: string, limit?: number) {
      let rows = table(name).filter((r) => matches(r, q));
      if (sort) {
        const desc = sort.startsWith('-');
        const f = sort.replace(/^-/, '');
        rows = [...rows].sort((a, c) => (String(a[f] ?? '') < String(c[f] ?? '') ? -1 : 1) * (desc ? -1 : 1));
      }
      return limit ? rows.slice(0, limit) : rows;
    },
    async list() { return [...table(name)]; },
    async get(id: string) {
      const r = table(name).find((x) => x.id === id);
      if (!r) throw new Error('not found');
      return r;
    },
    async create(d: any) {
      const r = { id: `${name}_${++n}`, created_date: new Date().toISOString(), updated_date: new Date().toISOString(), ...d };
      table(name).push(r);
      return r;
    },
    async update(id: string, d: any) {
      const r = table(name).find((x) => x.id === id);
      Object.assign(r, d, { updated_date: new Date().toISOString() });
      return r;
    },
    async delete(id: string) { tables[name] = table(name).filter((x) => x.id !== id); },
  });
  const entities = new Proxy({}, { get: (_t, p: string) => entity(p) });
  return { entities, tables, integrations: { Core: {
    async UploadPrivateFile() { return { file_uri: 'private/x/file' }; },
    async CreateFileSignedUrl({ file_uri }: any) { return { signed_url: `https://signed/${file_uri}` }; },
  } } };
}

// ---------- Graph API simulada ----------
type Call = { method: string; url: URL; headers: Record<string, string>; body: any };
let calls: Call[] = [];
let routes: Array<{ match: (c: Call) => boolean; reply: () => { status?: number; body: unknown } }> = [];
const realFetch = globalThis.fetch;
function installFetch() {
  calls = []; routes = [];
  globalThis.fetch = (async (input: any, init: any = {}) => {
    const url = new URL(String(input));
    const c: Call = { method: init.method || 'GET', url, headers: init.headers || {}, body: init.body ? JSON.parse(init.body) : undefined };
    calls.push(c);
    const r = routes.find((x) => x.match(c));
    const rep = r ? r.reply() : { status: 404, body: { error: { message: `sem rota ${c.method} ${url.pathname}`, code: 1 } } };
    return new Response(JSON.stringify(rep.body), { status: rep.status || 200 });
  }) as typeof fetch;
}
const route = (method: string, pathPart: string, body: unknown, status = 200) =>
  routes.push({ match: (c) => c.method === method && c.url.pathname.includes(pathPart), reply: () => ({ status, body }) });

// ---------- payloads de exemplo ----------
const waPayload = (extra: any = {}) => ({
  object: 'whatsapp_business_account',
  entry: [{ id: 'WABA1', changes: [{ field: 'messages', value: {
    messaging_product: 'whatsapp', metadata: { display_phone_number: '551140041234', phone_number_id: 'PN1' },
    contacts: [{ profile: { name: 'Maria Souza' }, wa_id: '5511999998888' }],
    messages: [{ from: '5511999998888', id: 'wamid.1', timestamp: '1760000000', type: 'text', text: { body: 'Olá, quero agendar' } }],
    ...extra,
  } }] }],
});

async function seedClinic(db: any) {
  const app = await db.entities.MetaApp.create({
    clinic_id: 'C1', app_id: '123456789012345', app_name: 'App', verify_token: 'vt_secret', public_key: 'pk_abc', status: 'connected',
  });
  await db.entities.ChannelSecret.create({ clinic_id: 'C1', owner_type: 'app', owner_id: app.id, kind: 'app_secret', value: 'shh' });
  await db.entities.ChannelSecret.create({ clinic_id: 'C1', owner_type: 'app', owner_id: app.id, kind: 'system_token', value: 'SYS_TOKEN_000000000000' });
  const wa = await db.entities.MessagingChannel.create({
    clinic_id: 'C1', meta_app_id: app.id, type: 'whatsapp', external_id: 'PN1', waba_id: 'WABA1', status: 'connected',
  });
  const page = await db.entities.MessagingChannel.create({
    clinic_id: 'C1', meta_app_id: app.id, type: 'messenger', external_id: 'PAGE1', status: 'connected',
  });
  await db.entities.ChannelSecret.create({ clinic_id: 'C1', owner_type: 'channel', owner_id: page.id, kind: 'access_token', value: 'PAGE_TOKEN_00000000000' });
  const igc = await db.entities.MessagingChannel.create({
    clinic_id: 'C1', meta_app_id: app.id, type: 'instagram', external_id: 'IG1', status: 'connected',
  });
  await db.entities.ChannelSecret.create({ clinic_id: 'C1', owner_type: 'channel', owner_id: igc.id, kind: 'access_token', value: 'IG_TOKEN_0000000000000' });
  return { app, wa, page, igc };
}

// =====================================================================
// lib: assinatura
// =====================================================================
Deno.test('assinatura: aceita HMAC correto do corpo bruto e rejeita o resto', async () => {
  const body = '{"object":"page","text":"açaí \\u00e7"}';
  const sig = 'sha256=' + await lib.hmacSha256Hex('segredo', body);
  assert(await lib.verifySignature('segredo', body, sig));
  assert(!(await lib.verifySignature('outro', body, sig)));
  assert(!(await lib.verifySignature('segredo', body + ' ', sig)));
  assert(!(await lib.verifySignature('segredo', body, null)));
  assert(!(await lib.verifySignature('segredo', body, 'sha1=abc')));
  assert(!(await lib.verifySignature('', body, sig)));
});

// =====================================================================
// lib: parser
// =====================================================================
Deno.test('parser WhatsApp: texto, mídia, localização, botão e status', () => {
  const ev = lib.parseWebhook(waPayload({
    messages: [
      { from: '5511999998888', id: 'w1', timestamp: '1760000000', type: 'text', text: { body: 'oi' } },
      { from: '5511999998888', id: 'w2', timestamp: '1760000001', type: 'image', image: { id: 'MID9', mime_type: 'image/jpeg', caption: 'exame' } },
      { from: '5511999998888', id: 'w3', timestamp: '1760000002', type: 'location', location: { latitude: -23.5, longitude: -46.6, name: 'Clínica' } },
      { from: '5511999998888', id: 'w4', timestamp: '1760000003', type: 'button', button: { text: 'Confirmar', payload: 'x' } },
      { from: '5511999998888', id: 'w5', timestamp: '1760000004', type: 'interactive', interactive: { button_reply: { title: 'Sim' } } },
      { from: '5511999998888', id: 'w6', timestamp: '1760000005', type: 'order' },
    ],
    statuses: [
      { id: 'wamid.out', status: 'delivered', timestamp: '1760000010', recipient_id: '5511999998888' },
      { id: 'wamid.bad', status: 'failed', timestamp: '1760000011', errors: [{ code: 131047, title: 'Re-engagement message' }] },
      { id: 'wamid.x', status: 'deleted', timestamp: '1760000012' },
    ],
  }));
  const msgs = ev.filter((e) => e.kind === 'message') as lib.InboundMessage[];
  assertEquals(msgs.map((m) => m.msg_type), ['text', 'image', 'location', 'text', 'text', 'unsupported']);
  assertEquals(msgs[0].from_name, 'Maria Souza');
  assertEquals(msgs[1].media?.id, 'MID9');
  assertEquals(msgs[1].text, 'exame');
  assertEquals(msgs[3].text, 'Confirmar');
  assertEquals(msgs[0].ts, 1760000000000);
  const st = ev.filter((e) => e.kind === 'status') as lib.StatusEvent[];
  assertEquals(st.map((s) => s.status), ['delivered', 'failed']);
  assert(st[1].error?.includes('131047'));
});

Deno.test('parser Messenger/Instagram: texto, anexos, eco, leitura', () => {
  const page = lib.parseWebhook({
    object: 'page',
    entry: [{ id: 'PAGE1', time: 1, messaging: [
      { sender: { id: 'PSID1' }, recipient: { id: 'PAGE1' }, timestamp: 1760000000000, message: { mid: 'm1', text: 'oi' } },
      { sender: { id: 'PAGE1' }, recipient: { id: 'PSID1' }, timestamp: 1760000001000, message: { mid: 'm2', text: 'resposta', is_echo: true } },
      { sender: { id: 'PSID1' }, recipient: { id: 'PAGE1' }, timestamp: 1760000002000, message: { mid: 'm3', attachments: [
        { type: 'image', payload: { url: 'https://cdn/a.jpg' } }, { type: 'file', payload: { url: 'https://cdn/b.pdf' } }] } },
      { sender: { id: 'PSID1' }, recipient: { id: 'PAGE1' }, timestamp: 1760000003000, read: { watermark: 1760000001500 } },
      { sender: { id: 'PSID1' }, recipient: { id: 'PAGE1' }, timestamp: 1760000004000, message: { mid: 'm9', is_deleted: true } },
    ] }],
  });
  const msgs = page.filter((e) => e.kind === 'message') as lib.InboundMessage[];
  assertEquals(msgs.map((m) => [m.mid, m.msg_type, m.echo, m.from_id]), [
    ['m1', 'text', false, 'PSID1'], ['m2', 'text', true, 'PSID1'], ['m3', 'image', false, 'PSID1'], ['m3#1', 'document', false, 'PSID1'],
  ]);
  const read = page.find((e) => e.kind === 'status') as lib.StatusEvent;
  assertEquals([read.status, read.watermark, read.peer_id], ['read', 1760000001500, 'PSID1']);

  const igEv = lib.parseWebhook({
    object: 'instagram',
    entry: [{ id: 'IG1', messaging: [
      { sender: { id: 'IGSID1' }, recipient: { id: 'IG1' }, timestamp: 1760000000000, message: { mid: 'i1', text: 'oi' } },
      { sender: { id: 'IG1' }, recipient: { id: 'IGSID1' }, timestamp: 1760000001000, message: { mid: 'i2', text: 'x' } },
      { sender: { id: 'IGSID1' }, recipient: { id: 'IG1' }, timestamp: 1760000002000, read: { mid: 'i2' } },
    ] }],
  }) as any[];
  assertEquals(igEv[0].channel, 'instagram');
  assertEquals(igEv[1].echo, true); // remetente = a própria conta, mesmo sem is_echo
  assertEquals(igEv[1].from_id, 'IGSID1');
  assertEquals(igEv[2].mid, 'i2');
  assertEquals(lib.parseWebhook({ object: 'user', entry: [{}] }), []);
  assertEquals(lib.parseWebhook(null), []);
});

// =====================================================================
// lib: janela, envio, erros, utilitários
// =====================================================================
Deno.test('janela de atendimento por canal', () => {
  const now = Date.parse('2026-10-24T12:00:00Z');
  const ago = (h: number) => new Date(now - h * 3600e3).toISOString();
  assertEquals(lib.serviceWindow('whatsapp', ago(2), now).mode, 'free');
  assertEquals(lib.serviceWindow('whatsapp', ago(25), now).mode, 'template_only');
  assertEquals(lib.serviceWindow('whatsapp', undefined, now).mode, 'template_only');
  assertEquals(lib.serviceWindow('messenger', ago(25), now).mode, 'human_agent');
  assertEquals(lib.serviceWindow('instagram', ago(24 * 6), now).mode, 'human_agent');
  assertEquals(lib.serviceWindow('instagram', ago(24 * 8), now).mode, 'closed');
  assertEquals(lib.serviceWindow('messenger', null, now).open, false);
  assertEquals(lib.serviceWindow('whatsapp', ago(23), now).expires_at, new Date(now + 3600e3).toISOString());
});

Deno.test('payloads de envio', () => {
  const free = lib.serviceWindow('whatsapp', new Date().toISOString());
  const wa = lib.buildSend('whatsapp', { account_id: 'PN1', to: '11999998888' }, { text: 'Olá' }, free);
  assertEquals(wa.path, '/v26.0/PN1/messages');
  assertEquals(wa.body, { messaging_product: 'whatsapp', recipient_type: 'individual', to: '5511999998888', type: 'text', text: { body: 'Olá', preview_url: true } });

  const tpl = lib.buildSend('whatsapp', { account_id: 'PN1', to: '5511999998888' },
    { template: { name: 'lembrete', language: 'pt_BR', components: [{ type: 'body', parameters: [{ type: 'text', text: 'Ana' }] }] } }, free) as any;
  assertEquals(tpl.body.type, 'template');
  assertEquals(tpl.body.template.language, { code: 'pt_BR' });
  const doc = lib.buildSend('whatsapp', { account_id: 'PN1', to: '5511999998888' },
    { text: 'Receita', attachment: { type: 'document', url: 'https://x/y.pdf', filename: 'y.pdf' } }, free) as any;
  assertEquals(doc.body.document, { link: 'https://x/y.pdf', caption: 'Receita', filename: 'y.pdf' });

  const m = lib.buildSend('messenger', { account_id: 'PAGE1', to: 'PSID1' }, { text: 'oi' }, free);
  assertEquals(m.host, 'https://graph.facebook.com');
  assertEquals(m.body, { recipient: { id: 'PSID1' }, message: { text: 'oi' }, messaging_type: 'RESPONSE' });
  const tag = lib.buildSend('messenger', { account_id: 'PAGE1', to: 'PSID1' }, { text: 'oi' }, { mode: 'human_agent', open: true, expires_at: null });
  assertEquals([tag.body.messaging_type, tag.body.tag], ['MESSAGE_TAG', 'HUMAN_AGENT']);
  const i = lib.buildSend('instagram', { account_id: 'IG1', to: 'IGSID1' },
    { attachment: { type: 'image', url: 'https://x/a.jpg' } }, free) as any;
  assertEquals(i.host, 'https://graph.instagram.com');
  assertEquals(i.body.message.attachment, { type: 'image', payload: { url: 'https://x/a.jpg', is_reusable: false } });
  assertEquals(lib.extractSentId('whatsapp', { messages: [{ id: 'wamid.Z' }] }), 'wamid.Z');
  assertEquals(lib.extractSentId('messenger', { message_id: 'mid.Z', recipient_id: 'x' }), 'mid.Z');
});

Deno.test('status só avança; telefone com/sem nono dígito; origem segura; erros', () => {
  assertEquals(lib.nextStatus('sent', 'delivered'), 'delivered');
  assertEquals(lib.nextStatus('read', 'delivered'), null);
  assertEquals(lib.nextStatus('delivered', 'failed'), 'failed');
  assertEquals(lib.nextStatus('failed', 'failed'), null);
  assertEquals(lib.nextStatus(undefined, 'sent'), 'sent');

  assertEquals(lib.phoneVariants('5511988887777').sort(), ['1188887777', '11988887777']);
  assertEquals(lib.phoneVariants('551188887777').sort(), ['1188887777', '11988887777']);
  assertEquals(lib.phoneVariants(''), []);
  assertEquals(lib.toWaNumber('(11) 98888-7777'), '5511988887777');
  assertEquals(lib.toWaNumber('5511988887777'), '5511988887777');

  assertEquals(lib.safeOrigin('https://med-hub.base44.app/x', 'F'), 'https://med-hub.base44.app');
  assertEquals(lib.safeOrigin('http://med-hub.base44.app', 'F'), 'F');
  assertEquals(lib.safeOrigin('https://localhost:5173', 'F'), 'F');
  assertEquals(lib.safeOrigin('lixo', 'F'), 'F');
  assertEquals(lib.webhookUrl('https://a.b/', 'KEY'), 'https://a.b/functions/meta?k=KEY');

  assert(lib.describeMetaError({ code: 131047 }).includes('24 horas'));
  assert(lib.describeMetaError({ code: 190 }).includes('token'));
  assert(lib.describeMetaError({ code: 999, message: 'xyz' }) === 'xyz');
  assertEquals(lib.missingScopes(['pages_messaging']).includes('pages_messaging'), false);
  assert(lib.missingScopes([]).length === lib.REQUIRED_SCOPES.length);
});

// =====================================================================
// core: webhook → contato → conversa → mensagem
// =====================================================================
Deno.test('webhook WhatsApp cria lead na Triagem, conversa e mensagem; duplicado é ignorado', async () => {
  const db: any = makeDb();
  const { app, wa } = await seedClinic(db);
  const r1 = await core.processWebhook(db, app, waPayload());
  assertEquals([r1.created, r1.duplicates, r1.errors], [1, 0, 0]);
  const contact = db.tables.Contact[0];
  assertEquals([contact.name, contact.phone, contact.type, contact.source], ['Maria Souza', '(11) 99999-8888', 'lead', 'WhatsApp']);
  assertEquals(db.tables.Pipeline[0].is_triage, true);
  const conv = db.tables.Conversation[0];
  assertEquals([conv.channel_id, conv.unread_count, conv.last_message_preview, conv.status], [wa.id, 1, 'Olá, quero agendar', 'open']);
  assertEquals(conv.last_inbound_at, new Date(1760000000000).toISOString());
  assertEquals(db.tables.Message[0].direction, 'in');
  assertEquals(db.tables.Message[0].channel, 'whatsapp');

  const r2 = await core.processWebhook(db, app, waPayload());
  assertEquals([r2.created, r2.duplicates], [0, 1]);
  assertEquals(db.tables.Message.length, 1);
  assertEquals(db.tables.Contact.length, 1);
  assertEquals(db.tables.Conversation[0].unread_count, 1);
});

Deno.test('webhook WhatsApp reaproveita contato existente (com ou sem o 9º dígito) e ignora canal desconhecido', async () => {
  const db: any = makeDb();
  const { app } = await seedClinic(db);
  await db.entities.Contact.create({ clinic_id: 'C1', name: 'Maria do CRM', phone: '(11) 8888-7777', type: 'patient' });
  const p = waPayload();
  p.entry[0].changes[0].value.contacts[0].wa_id = '551188887777';
  (p.entry[0].changes[0].value.messages[0] as any).from = '551188887777';
  await core.processWebhook(db, app, p);
  assertEquals(db.tables.Contact.length, 1);
  assertEquals(db.tables.Conversation[0].contact_id, db.tables.Contact[0].id);

  const other = waPayload();
  other.entry[0].changes[0].value.metadata.phone_number_id = 'DESCONHECIDO';
  const r = await core.processWebhook(db, app, other);
  assertEquals([r.ignored, r.created], [1, 0]);
});

Deno.test('webhook ignora contato apagado e cria um novo lead', async () => {
  const db: any = makeDb();
  const { app } = await seedClinic(db);
  await db.entities.Contact.create({ clinic_id: 'C1', name: 'Apagado', phone: '(11) 99999-8888', deleted_at: '2026-01-01' });
  await core.processWebhook(db, app, waPayload());
  assertEquals(db.tables.Contact.length, 2);
  assertEquals(db.tables.Conversation[0].contact_id, db.tables.Contact[1].id);
});

Deno.test('mensagens simultâneas do mesmo cliente novo não duplicam conversa nem lead', async () => {
  const db: any = makeDb();
  const { app } = await seedClinic(db);
  // simula outra requisição que cria a conversa (com um lead próprio) no meio da nossa
  const realCreate = db.entities.Conversation.create;
  let injected = false;
  const orig = db.entities;
  db.entities = new Proxy({}, { get: (_t, p: string) => {
    const e = orig[p];
    if (p !== 'Conversation') return e;
    return { ...e, create: async (d: any) => {
      if (!injected) {
        injected = true;
        const rival = await db.entities.Contact.create({ clinic_id: 'C1', name: 'Rival', phone: '(11) 99999-8888' });
        await e.create({ ...d, contact_id: rival.id, created_date: '2000-01-01T00:00:00.000Z' });
      }
      return e.create(d);
    } };
  } });
  void realCreate;
  const r = await core.processWebhook(db, app, waPayload());
  assertEquals(r.errors, 0);
  assertEquals(db.tables.Conversation.length, 1);
  assertEquals(db.tables.Conversation[0].contact_id, db.tables.Contact.find((c: any) => c.name === 'Rival').id);
  assertEquals(db.tables.Contact.length, 1); // o lead que criamos foi descartado junto
  assertEquals(db.tables.Message.length, 1);
  assertEquals(db.tables.Message[0].conversation_id, db.tables.Conversation[0].id);
});

Deno.test('status do WhatsApp atualiza a mensagem sem regredir e guarda o erro', async () => {
  const db: any = makeDb();
  const { app, wa } = await seedClinic(db);
  const m = await db.entities.Message.create({
    clinic_id: 'C1', channel_id: wa.id, direction: 'out', external_id: 'wamid.out', status: 'sent', timestamp: new Date().toISOString(),
  });
  const st = (status: string, extra: any = {}) => waPayload({ messages: undefined, statuses: [{ id: 'wamid.out', status, timestamp: '1760000010', ...extra }] });
  await core.processWebhook(db, app, st('read'));
  assertEquals(m.status, 'read');
  await core.processWebhook(db, app, st('delivered'));
  assertEquals(m.status, 'read');
  await core.processWebhook(db, app, st('failed', { errors: [{ code: 131047, title: 'Re-engagement message' }] }));
  assertEquals(m.status, 'failed');
  assert(String(m.error).includes('131047'));
});

Deno.test('Messenger: perfil vira lead, eco do sistema não duplica, watermark marca como lido', async () => {
  const db: any = makeDb();
  const { app, page } = await seedClinic(db);
  installFetch();
  route('GET', '/PSID1', { id: 'PSID1', name: 'João Lima' });
  const inbound = {
    object: 'page',
    entry: [{ id: 'PAGE1', messaging: [{ sender: { id: 'PSID1' }, recipient: { id: 'PAGE1' }, timestamp: 1760000000000, message: { mid: 'mid.1', text: 'bom dia' } }] }],
  };
  await core.processWebhook(db, app, inbound);
  const conv = db.tables.Conversation[0];
  assertEquals([conv.display_name, conv.channel_type], ['João Lima', 'messenger']);
  assertEquals(db.tables.Contact[0].source, 'Messenger');
  assertEquals(db.tables.Message[0].channel, 'facebook');
  assert(calls[0].headers.Authorization === 'Bearer PAGE_TOKEN_00000000000');
  assert(!calls[0].url.search.includes('PAGE_TOKEN'));

  // mensagem enviada pelo sistema já gravada; o eco chega depois → não duplica
  const out = await db.entities.Message.create({
    clinic_id: 'C1', channel_id: page.id, conversation_id: conv.id, direction: 'out', external_id: 'mid.out', status: 'sent',
    timestamp: new Date(1760000001000).toISOString(),
  });
  const echo = { object: 'page', entry: [{ id: 'PAGE1', messaging: [{ sender: { id: 'PAGE1' }, recipient: { id: 'PSID1' }, timestamp: 1760000001000, message: { mid: 'mid.out', text: 'resp', is_echo: true } }] }] };
  const r = await core.processWebhook(db, app, echo);
  assertEquals(r.duplicates, 1);
  assertEquals(db.tables.Message.length, 2);

  const read = { object: 'page', entry: [{ id: 'PAGE1', messaging: [{ sender: { id: 'PSID1' }, recipient: { id: 'PAGE1' }, timestamp: 1760000005000, read: { watermark: 1760000003000 } }] }] };
  await core.processWebhook(db, app, read);
  assertEquals(out.status, 'read');
  globalThis.fetch = realFetch;
});

Deno.test('eco de mensagem enviada fora do sistema vira mensagem de saída', async () => {
  const db: any = makeDb();
  const { app } = await seedClinic(db);
  installFetch();
  route('GET', '/IGSID1', { name: 'Ana', username: 'Ana.Silva' });
  const echo = { object: 'instagram', entry: [{ id: 'IG1', messaging: [{ sender: { id: 'IG1' }, recipient: { id: 'IGSID1' }, timestamp: 1760000000000, message: { mid: 'ig.echo', text: 'respondi pelo app' } }] }] };
  await core.processWebhook(db, app, echo);
  assertEquals(db.tables.Message[0].direction, 'out');
  assertEquals(db.tables.Message[0].sender_name, 'Enviado fora do sistema');
  const conv = db.tables.Conversation[0];
  assertEquals([conv.unread_count, conv.last_direction, conv.username], [0, 'out', 'ana.silva']);
  assertEquals(conv.last_inbound_at, undefined);
  assertEquals(db.tables.Contact[0].instagram, 'ana.silva');
  globalThis.fetch = realFetch;
});

// =====================================================================
// core: envio
// =====================================================================
Deno.test('envio: WhatsApp dentro da janela, grava mensagem e zera não lidas', async () => {
  const db: any = makeDb();
  const { app } = await seedClinic(db);
  await core.processWebhook(db, app, waPayload({ messages: [{ from: '5511999998888', id: 'wamid.in', timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: 'oi' } }] }));
  installFetch();
  route('POST', '/PN1/messages', { messages: [{ id: 'wamid.sent' }] });
  const conv = db.tables.Conversation[0];
  const msg = await core.sendMessage(db, { conversation_id: conv.id, text: ' Olá! ', sender: { id: 'U1', name: 'Rubens' } });
  assertEquals([msg.external_id, msg.status, msg.body, msg.sender_name], ['wamid.sent', 'sent', 'Olá!', 'Rubens']);
  assertEquals(calls[0].headers.Authorization, 'Bearer SYS_TOKEN_000000000000');
  assertEquals(calls[0].body.to, '5511999998888');
  assertEquals([conv.unread_count, conv.last_direction, conv.last_message_preview], [0, 'out', 'Olá!']);
  globalThis.fetch = realFetch;
});

Deno.test('envio: fora de 24h no WhatsApp só aceita modelo; no Messenger usa a tag de atendente', async () => {
  const db: any = makeDb();
  const { app, wa, page } = await seedClinic(db);
  const old = new Date(Date.now() - 30 * 3600e3).toISOString();
  const c1 = await db.entities.Conversation.create({ clinic_id: 'C1', channel_id: wa.id, channel_type: 'whatsapp', contact_id: 'K1', external_user_id: '5511999998888', last_inbound_at: old });
  const c2 = await db.entities.Conversation.create({ clinic_id: 'C1', channel_id: page.id, channel_type: 'messenger', contact_id: 'K2', external_user_id: 'PSID1', last_inbound_at: old });
  installFetch();
  route('POST', '/PN1/messages', { messages: [{ id: 'wamid.tpl' }] });
  route('POST', '/PAGE1/messages', { message_id: 'mid.tag', recipient_id: 'PSID1' });

  const err = await assertRejects(() => core.sendMessage(db, { conversation_id: c1.id, text: 'oi' })) as any;
  assertEquals(err.code, 'window_template');
  assertEquals(calls.length, 0);

  const tpl = await core.sendMessage(db, { conversation_id: c1.id, template: { name: 'lembrete', language: 'pt_BR', preview: 'Olá, Ana! Lembrete da consulta.' } });
  assertEquals([tpl.msg_type, tpl.body], ['template', 'Olá, Ana! Lembrete da consulta.']);

  const tag = await core.sendMessage(db, { conversation_id: c2.id, text: 'retorno' });
  assertEquals(tag.external_id, 'mid.tag');
  const sent = calls.find((c) => c.url.pathname.includes('/PAGE1/messages'))!;
  assertEquals([sent.body.messaging_type, sent.body.tag], ['MESSAGE_TAG', 'HUMAN_AGENT']);

  c2.last_inbound_at = new Date(Date.now() - 9 * 24 * 3600e3).toISOString();
  const closed = await assertRejects(() => core.sendMessage(db, { conversation_id: c2.id, text: 'x' })) as any;
  assertEquals(closed.code, 'window_closed');
  await assertRejects(() => core.sendMessage(db, { conversation_id: c2.id, template: { name: 'a', language: 'pt_BR' } }));
  void app;
  globalThis.fetch = realFetch;
});

Deno.test('envio: erro da Meta vira mensagem em português e nada é gravado', async () => {
  const db: any = makeDb();
  await seedClinic(db);
  const wa = db.tables.MessagingChannel[0];
  const conv = await db.entities.Conversation.create({ clinic_id: 'C1', channel_id: wa.id, channel_type: 'whatsapp', contact_id: 'K1', external_user_id: '5511999998888', last_inbound_at: new Date().toISOString() });
  installFetch();
  route('POST', '/PN1/messages', { error: { message: '(#131047) Re-engagement message', code: 131047 } }, 400);
  const err = await assertRejects(() => core.sendMessage(db, { conversation_id: conv.id, text: 'oi' })) as any;
  assertEquals(err.code, 131047);
  const p = core.metaErrorPayload(err)!;
  assert(String(p.message).includes('24 horas'));
  assertEquals(db.tables.Message?.length ?? 0, 0);
  globalThis.fetch = realFetch;
});

Deno.test('iniciar conversa: só WhatsApp, com modelo, reaproveita conversa existente', async () => {
  const db: any = makeDb();
  const { wa, page } = await seedClinic(db);
  const contact = await db.entities.Contact.create({ clinic_id: 'C1', name: 'Lead', phone: '(11) 99999-8888' });
  installFetch();
  route('POST', '/PN1/messages', { messages: [{ id: 'wamid.n' }] });
  const r = await core.startConversation(db, { channel_id: wa.id, contact_id: contact.id, template: { name: 'boas_vindas', language: 'pt_BR' } });
  assertEquals(db.tables.Conversation.length, 1);
  assertEquals(calls[0].body.to, '5511999998888');
  const r2 = await core.startConversation(db, { channel_id: wa.id, contact_id: contact.id, template: { name: 'boas_vindas', language: 'pt_BR' } });
  assertEquals(r.conversation_id, r2.conversation_id);
  assertEquals(db.tables.Conversation.length, 1);
  await assertRejects(() => core.startConversation(db, { channel_id: page.id, contact_id: contact.id, template: { name: 'x', language: 'pt_BR' } }));
  const semFone = await db.entities.Contact.create({ clinic_id: 'C1', name: 'Sem' });
  await assertRejects(() => core.startConversation(db, { channel_id: wa.id, contact_id: semFone.id, template: { name: 'x', language: 'pt_BR' } }));
  globalThis.fetch = realFetch;
});

Deno.test('marcar como lido: zera contador e envia recibo ao WhatsApp', async () => {
  const db: any = makeDb();
  const { app } = await seedClinic(db);
  await core.processWebhook(db, app, waPayload());
  installFetch();
  route('POST', '/PN1/messages', { success: true });
  const conv = db.tables.Conversation[0];
  await core.markRead(db, conv.id);
  assertEquals(conv.unread_count, 0);
  assertEquals(calls[0].body, { messaging_product: 'whatsapp', status: 'read', message_id: 'wamid.1' });
  globalThis.fetch = realFetch;
});

// =====================================================================
// core: configuração
// =====================================================================
Deno.test('saveApp valida App ID + Secret na Meta e impede app em duas empresas', async () => {
  const db: any = makeDb();
  installFetch();
  route('GET', '/123456789012345', { id: '123456789012345', name: 'Clínica Bonevie' });
  const app = await core.saveApp(db, 'C1', { app_id: '123456789012345', app_secret: 'segredo' });
  assertEquals(app.app_name, 'Clínica Bonevie');
  assertEquals(app.public_key.length, 24);
  assertEquals(db.tables.ChannelSecret[0].value, 'segredo');
  assertEquals(calls[0].url.searchParams.get('access_token'), '123456789012345|segredo');

  // reenviar sem o secret reaproveita o guardado e mantém as chaves do webhook
  const again = await core.saveApp(db, 'C1', { app_id: '123456789012345' });
  assertEquals([again.public_key, db.tables.MetaApp.length, db.tables.ChannelSecret.length], [app.public_key, 1, 1]);

  const e1 = await assertRejects(() => core.saveApp(db, 'C2', { app_id: '123456789012345', app_secret: 'x' })) as any;
  assertEquals(e1.code, 'app_in_use');
  const e2 = await assertRejects(() => core.saveApp(db, 'C3', { app_id: '12', app_secret: 'x' })) as any;
  assertEquals(e2.code, 'bad_app_id');

  routes = [];
  route('GET', '/999999999999999', { error: { message: 'Invalid OAuth', code: 190 } }, 400);
  const e3 = await assertRejects(() => core.saveApp(db, 'C4', { app_id: '999999999999999', app_secret: 'errado' })) as any;
  assertEquals(e3.code, 'invalid_app');
  globalThis.fetch = realFetch;
});

Deno.test('saveSystemToken valida app do token e lista permissões faltantes', async () => {
  const db: any = makeDb();
  const { app } = await seedClinic(db);
  installFetch();
  route('GET', '/debug_token', { data: { is_valid: true, app_id: '123456789012345', type: 'SYSTEM_USER', scopes: ['pages_messaging', 'whatsapp_business_management'], expires_at: 0 } });
  const info = await core.saveSystemToken(db, app, 'NEW_TOKEN_1234567890123');
  assert(info.never_expires);
  assert(info.missing_scopes.includes('instagram_manage_messages'));
  assert(!info.missing_scopes.includes('pages_messaging'));
  assertEquals(db.tables.ChannelSecret.find((s: any) => s.kind === 'system_token').value, 'NEW_TOKEN_1234567890123');
  assert(!JSON.stringify(db.tables.MetaApp[0]).includes('NEW_TOKEN'));

  routes = [];
  route('GET', '/debug_token', { data: { is_valid: true, app_id: '555', scopes: [] } });
  const wrong = await assertRejects(() => core.saveSystemToken(db, app, 'OUTRO_TOKEN_1234567890')) as any;
  assertEquals(wrong.code, 'wrong_app');
  routes = [];
  route('GET', '/debug_token', { data: { is_valid: false } });
  const bad = await assertRejects(() => core.saveSystemToken(db, app, 'TOKEN_INVALIDO_123456789')) as any;
  assertEquals(bad.code, 'bad_token');
  globalThis.fetch = realFetch;
});

Deno.test('registerWebhook assina whatsapp, page e instagram com a URL do webhook', async () => {
  const db: any = makeDb();
  const { app } = await seedClinic(db);
  installFetch();
  route('POST', '/subscriptions', { success: true });
  const res = await core.registerWebhook(db, app, 'https://med-hub.base44.app/functions/meta?k=pk_abc');
  assertEquals(res.map((r) => r.ok), [true, true, true]);
  assertEquals(calls.map((c) => c.url.searchParams.get('object')), ['whatsapp_business_account', 'page', 'instagram']);
  assertEquals(calls[0].url.searchParams.get('verify_token'), 'vt_secret');
  assertEquals(calls[0].url.searchParams.get('callback_url'), 'https://med-hub.base44.app/functions/meta?k=pk_abc');
  assertEquals(app.webhook_subscribed, true);

  routes = [];
  route('POST', '/subscriptions', { error: { message: 'x', code: 100 } }, 400);
  const bad = await core.registerWebhook(db, app, 'https://x/functions/meta?k=pk_abc');
  assertEquals(bad.every((r) => !r.ok), true);
  assertEquals(app.webhook_subscribed, false);
  globalThis.fetch = realFetch;
});

Deno.test('discover lê ativos do token; connect_* cria canais e guarda token da página/Instagram', async () => {
  const db: any = makeDb();
  const { app } = await seedClinic(db);
  db.tables.MessagingChannel.length = 0; // começa sem canais
  installFetch();
  route('GET', '/debug_token', { data: { is_valid: true, app_id: '123456789012345', type: 'SYSTEM_USER', scopes: lib.REQUIRED_SCOPES, granular_scopes: [
    { scope: 'whatsapp_business_management', target_ids: ['WABA1'] }, { scope: 'pages_messaging', target_ids: ['PAGE1'] }] } });
  route('GET', '/WABA1/phone_numbers', { data: [{ id: 'PN1', display_phone_number: '+55 11 4004-1234', verified_name: 'Clínica', status: 'CONNECTED', platform_type: 'CLOUD_API' }] });
  route('GET', '/WABA1', { id: 'WABA1', name: 'Conta Clínica', currency: 'BRL' });
  route('GET', '/me/accounts', { data: [{ id: 'PAGE1' }] });
  route('GET', '/PAGE1', { id: 'PAGE1', name: 'Clínica FB', access_token: 'PAGE_TOK_999999999999', instagram_business_account: { id: 'IG1', username: 'clinica' } });
  route('POST', '/WABA1/subscribed_apps', { success: true });
  route('POST', '/PAGE1/subscribed_apps', { success: true });
  route('GET', '/me', { user_id: 'IG1', id: 'IGAPP1', username: 'Clinica', name: 'Clínica', account_type: 'BUSINESS' });
  route('POST', '/IG1/subscribed_apps', { success: true });

  const d = await core.discover(db, app);
  assertEquals([d.wabas.length, d.pages.length, d.token.missing_scopes.length], [1, 1, 0]);
  assertEquals(d.pages[0].instagram.username, 'clinica');
  assert(!JSON.stringify(d).includes('PAGE_TOK'));

  const w = await core.connectWhatsApp(db, app, { waba_id: 'WABA1', phone_number_id: 'PN1' });
  assertEquals([w.registered, w.channel.display_phone], [true, '+55 11 4004-1234']);
  await assertRejects(() => core.connectWhatsApp(db, app, { waba_id: 'WABA1', phone_number_id: 'OUTRO' }));

  const m = await core.connectMessenger(db, app, { page_id: 'PAGE1' });
  assertEquals(m.channel.name, 'Clínica FB');
  const sec = db.tables.ChannelSecret.find((s: any) => s.owner_id === m.channel.id);
  assertEquals(sec.value, 'PAGE_TOK_999999999999');
  assert(!JSON.stringify(m).includes('PAGE_TOK'));

  const i = await core.connectInstagram(db, app, { ig_token: 'IG_LONG_TOKEN_0000000000' });
  assertEquals([i.channel.external_id, i.channel.alt_external_id, i.channel.username], ['IG1', 'IGAPP1', 'clinica']);
  assert(db.tables.ChannelSecret.some((s: any) => s.owner_id === i.channel.id && s.value === 'IG_LONG_TOKEN_0000000000'));

  // reconectar o mesmo canal não duplica
  await core.connectMessenger(db, app, { page_id: 'PAGE1' });
  assertEquals(db.tables.MessagingChannel.filter((c: any) => c.type === 'messenger').length, 1);
  // outro cliente não pode "roubar" o canal
  const other = await db.entities.MetaApp.create({ clinic_id: 'C2', app_id: '222222222222222', public_key: 'k2', verify_token: 'v2' });
  await db.entities.ChannelSecret.create({ clinic_id: 'C2', owner_type: 'app', owner_id: other.id, kind: 'system_token', value: 'T2_TOKEN_000000000000' });
  const taken = await assertRejects(() => core.connectMessenger(db, other, { page_id: 'PAGE1' })) as any;
  assertEquals(taken.code, 'channel_in_use');

  await core.disconnectChannel(db, m.channel.id);
  assertEquals(db.tables.MessagingChannel.find((c: any) => c.id === m.channel.id).status, 'disconnected');
  assert(!db.tables.ChannelSecret.some((s: any) => s.owner_id === m.channel.id));
  globalThis.fetch = realFetch;
});

Deno.test('WhatsApp: registro por etapas valida código e PIN antes de chamar a Meta', async () => {
  const db: any = makeDb();
  const { app } = await seedClinic(db);
  installFetch();
  route('POST', '/PN1/request_code', { success: true });
  route('POST', '/PN1/verify_code', { success: true });
  route('POST', '/PN1/register', { success: true });
  route('GET', '/PN1', { status: 'CONNECTED', platform_type: 'CLOUD_API' });
  await core.whatsappRegistration(db, app, { phone_number_id: 'PN1', step: 'request_code' });
  assertEquals(calls[0].body, { code_method: 'SMS', language: 'pt_BR' });
  await assertRejects(() => core.whatsappRegistration(db, app, { phone_number_id: 'PN1', step: 'verify_code', code: '12' }));
  await assertRejects(() => core.whatsappRegistration(db, app, { phone_number_id: 'PN1', step: 'register', pin: '123' }));
  const n = calls.length;
  await core.whatsappRegistration(db, app, { phone_number_id: 'PN1', step: 'verify_code', code: '123-456' });
  assertEquals(calls[n].body, { code: '123456' });
  const phone = await core.whatsappRegistration(db, app, { phone_number_id: 'PN1', step: 'register', pin: '246810' });
  assertEquals(calls.find((c) => c.url.pathname.endsWith('/register'))!.body, { messaging_product: 'whatsapp', pin: '246810' });
  assertEquals(phone.platform_type, 'CLOUD_API');
  globalThis.fetch = realFetch;
});

Deno.test('manutenção: token do sistema revogado marca erro; token do Instagram é renovado após 7 dias', async () => {
  const db: any = makeDb();
  const { app, igc } = await seedClinic(db);
  const igSecret = db.tables.ChannelSecret.find((s: any) => s.owner_id === igc.id);
  igSecret.updated_date = new Date(Date.now() - 8 * 24 * 3600e3).toISOString();
  installFetch();
  route('GET', '/debug_token', { data: { is_valid: false } });
  route('GET', '/refresh_access_token', { access_token: 'IG_NEW_TOKEN_0000000000', expires_in: 5184000 });
  const r = await core.maintenance(db);
  assertEquals(r.checked, 1);
  assertEquals(app.status, 'error');
  assertEquals(db.tables.MessagingChannel.find((c: any) => c.type === 'whatsapp').status, 'error');
  assertEquals(igSecret.value, 'IG_NEW_TOKEN_0000000000');
  const again = await core.maintenance(db); // throttle de 20 min
  assertEquals(again.checked, 0);
  globalThis.fetch = realFetch;
});

Deno.test('mídia: baixa uma vez, guarda em armazenamento privado e reutiliza', async () => {
  const db: any = makeDb();
  const { app, wa } = await seedClinic(db);
  await core.processWebhook(db, app, waPayload({ messages: [{ from: '5511999998888', id: 'wamid.img', timestamp: '1760000000', type: 'image', image: { id: 'MEDIA1', mime_type: 'image/jpeg' } }] }));
  const msg = db.tables.Message[0];
  installFetch();
  route('GET', '/MEDIA1', { url: 'https://lookaside.fbsbx.com/whatsapp_business/x', mime_type: 'image/jpeg' });
  route('GET', '/whatsapp_business/x', 'binário');
  const r = await core.resolveMedia(db, msg.id);
  assertEquals(r.url, 'https://signed/private/x/file');
  assertEquals(msg.media.file_uri, 'private/x/file');
  const dl = calls.find((c) => c.url.hostname === 'lookaside.fbsbx.com')!;
  assertEquals(dl.headers.Authorization, 'Bearer SYS_TOKEN_000000000000');
  const n = calls.length;
  await core.resolveMedia(db, msg.id);
  assertEquals(calls.length, n);
  void wa;
  globalThis.fetch = realFetch;
});

// =====================================================================
// entry: roteamento HTTP, assinatura e permissões
// =====================================================================
function post(body: unknown, headers: Record<string, string> = {}, qs = '') {
  return new Request(`https://med-hub.base44.app/functions/meta${qs}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

Deno.test('entry: verificação do webhook (GET) exige chave pública e verify token corretos', async () => {
  const seed = makeDb();
  Object.assign(__db, seed);
  await seedClinic(__db);
  const ok = await handler(new Request('https://x/functions/meta?k=pk_abc&hub.mode=subscribe&hub.verify_token=vt_secret&hub.challenge=987'));
  assertEquals([ok.status, await ok.text()], [200, '987']);
  for (const qs of ['k=pk_abc&hub.mode=subscribe&hub.verify_token=errado&hub.challenge=1', 'k=nada&hub.mode=subscribe&hub.verify_token=vt_secret&hub.challenge=1', 'hub.mode=subscribe&hub.verify_token=vt_secret&hub.challenge=1']) {
    const r = await handler(new Request(`https://x/functions/meta?${qs}`));
    assertEquals(r.status, 403);
    await r.text();
  }
  const health = await handler(new Request('https://x/functions/meta'));
  assertEquals((await health.json()).service, 'meta');
});

Deno.test('entry: POST do webhook só é aceito com assinatura válida do App Secret', async () => {
  Object.assign(__db, makeDb());
  await seedClinic(__db);
  const raw = JSON.stringify(waPayload());
  const sig = 'sha256=' + await lib.hmacSha256Hex('shh', raw);
  const good = await handler(post(raw, { 'X-Hub-Signature-256': sig }, '?k=pk_abc'));
  assertEquals(good.status, 200);
  assertEquals((await good.json()).created, 1);
  assertEquals(__db.tables.Message.length, 1);

  assert(__db.tables.MetaApp[0].last_webhook_at);
  const forged = await handler(post(raw.replace('agendar', 'hackear'), { 'X-Hub-Signature-256': sig }, '?k=pk_abc'));
  assertEquals(forged.status, 403);
  await forged.text();
  assert(String(__db.tables.MetaApp[0].last_error).includes('assinatura inválida'));
  const wrongKey = await handler(post(raw, { 'X-Hub-Signature-256': sig }, '?k=outra'));
  assertEquals(wrongKey.status, 403);
  await wrongKey.text();
  const noKey = await handler(post(raw, { 'X-Hub-Signature-256': sig }));
  assertEquals(noKey.status, 403);
  await noKey.text();
  assertEquals(__db.tables.Message.length, 1);
  // um webhook legítimo depois limpa o aviso de assinatura
  const again = await handler(post(raw, { 'X-Hub-Signature-256': sig }, '?k=pk_abc'));
  assertEquals(again.status, 200);
  await again.text();
  assertEquals(__db.tables.MetaApp[0].last_error, '');
});

Deno.test('entry: permissões por papel (master, admin, usuário com e sem função) e por empresa', async () => {
  Object.assign(__db, makeDb());
  await seedClinic(__db);
  const conv = await __db.entities.Conversation.create({ clinic_id: 'C1', channel_id: __db.tables.MessagingChannel[0].id, channel_type: 'whatsapp', contact_id: 'K', external_user_id: '5511999998888', last_inbound_at: new Date().toISOString() });
  installFetch();
  route('POST', '/PN1/messages', { messages: [{ id: 'wamid.ok' }] });
  const call = async (body: any) => { const r = await handler(post(body)); return { status: r.status, json: await r.json() }; };
  const send = { action: 'send', conversation_id: conv.id, text: 'oi' };
  const read = { action: 'mark_read', conversation_id: conv.id };
  const cfg = { action: 'status', clinic_id: 'C1', origin: 'https://med-hub.base44.app' };

  // sem login
  __setUser(null);
  assertEquals((await call(cfg)).status, 401);

  // usuário comum SEM função atribuída: nada de atendimento nem configuração
  const plain = { id: 'U1', email: 'u@x.com', role: 'user', clinic_ids: ['C1'] };
  await __db.entities.ClinicMember.create({ organization_id: 'C1', email: 'u@x.com', user_id: 'U1', role: 'user' });
  __setUser(plain);
  assertEquals((await call(send)).status, 403);
  assertEquals((await call(read)).status, 403);
  assertEquals((await call(cfg)).status, 403);
  assertEquals((await call({ action: 'save_app', clinic_id: 'C1', app_id: '123456789012345', app_secret: 'x' })).status, 403);

  // usuário com função "só visualizar" Comunicação: lê (mark_read) mas não envia
  const viewRole = await __db.entities.Role.create({ clinic_id: 'C1', name: 'Leitura', permissions: { 'Comunicação': { view: true, create: false } } });
  __db.tables.ClinicMember[0].custom_role_id = viewRole.id;
  assertEquals((await call(read)).json.ok, true);
  assertEquals((await call(send)).status, 403);
  assertEquals((await call(cfg)).status, 403);

  // função com "criar": envia, mas continua sem acesso à configuração
  viewRole.permissions['Comunicação'].create = true;
  assertEquals((await call(send)).json.ok, true);
  assertEquals((await call(cfg)).status, 403);

  // função de OUTRA empresa não vale
  const foreignRole = await __db.entities.Role.create({ clinic_id: 'C9', name: 'Outra', permissions: { 'Comunicação': { view: true, create: true } } });
  __db.tables.ClinicMember[0].custom_role_id = foreignRole.id;
  assertEquals((await call(send)).status, 403);

  // usuário de outra empresa
  __setUser({ id: 'U2', email: 'z@x.com', role: 'user', clinic_ids: ['C9'] });
  assertEquals((await call(send)).status, 403);

  // admin da empresa: atendimento e configuração, sem nunca receber segredos
  __db.tables.ClinicMember[0].role = 'admin';
  __setUser(plain);
  assertEquals((await call(send)).json.ok, true);
  const st = (await call(cfg)).json;
  assertEquals(st.ok, true);
  assertEquals(st.webhook_url, 'https://med-hub.base44.app/functions/meta?k=pk_abc');
  assertEquals([st.app.has_secret, st.app.has_token, st.channels.length], [true, true, 3]);
  const text = JSON.stringify(st);
  assert(!text.includes('shh') && !text.includes('SYS_TOKEN') && !text.includes('PAGE_TOKEN') && !text.includes('IG_TOKEN'));

  // master: tudo
  __setUser({ id: 'M', email: 'm@x.com', role: 'master' });
  assertEquals((await call(cfg)).json.ok, true);
  assertEquals((await call(send)).json.ok, true);
  assertEquals((await call({ action: 'nada', clinic_id: 'C1' })).status, 400);
  globalThis.fetch = realFetch;
});

Deno.test('entry: erro da Meta no envio volta como ok:false com explicação (HTTP 200)', async () => {
  Object.assign(__db, makeDb());
  await seedClinic(__db);
  const conv = await __db.entities.Conversation.create({ clinic_id: 'C1', channel_id: __db.tables.MessagingChannel[0].id, channel_type: 'whatsapp', contact_id: 'K', external_user_id: '5511999998888', last_inbound_at: new Date().toISOString() });
  installFetch();
  route('POST', '/PN1/messages', { error: { message: 'Recipient not in allowed list', code: 131030 } }, 400);
  __setUser({ id: 'U1', email: 'u@x.com', role: 'master' });
  const r = await handler(post({ action: 'send', conversation_id: conv.id, text: 'oi' }));
  const j = await r.json();
  assertEquals([r.status, j.ok, j.code], [200, false, 131030]);
  assert(j.message.includes('lista de destinatários'));
  const w = await handler(post({ action: 'send', conversation_id: conv.id }));
  assertEquals((await w.json()).error, 'empty');
  globalThis.fetch = realFetch;
});
