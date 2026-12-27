// @ts-nocheck  (testes portados do Deno, escritos de forma solta; o comportamento é validado ao rodar)
// Testes da função `meta` (rodar: deno test --import-map=base44-tests/meta/import_map.json -A base44-tests/meta/meta.test.ts)
import { assert, assertEquals, assertRejects, test, Deno } from './shim.ts';
import * as lib from '../../src/meta/lib.ts';
import * as core from '../../src/meta/core.ts';
import { handler } from './stub.ts';
import { mediaIntegration } from '../../src/meta/media.ts';
import { __setUser, __db } from './stub.ts';

import { calls, clearTable, installFetch, makeDb, patchRow, realFetch, resetRoutes, route, seedClinic, setFields } from './testkit.ts';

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

// =====================================================================
// lib: assinatura
// =====================================================================
test('assinatura: aceita HMAC correto do corpo bruto e rejeita o resto', async () => {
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
test('parser WhatsApp: texto, mídia, localização, botão e status', () => {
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

test('parser Messenger/Instagram: texto, anexos, eco, leitura', () => {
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
test('janela de atendimento por canal', () => {
  const now = Date.parse('2026-10-24T12:00:00Z');
  const ago = (h: number) => new Date(now - h * 3600e3).toISOString();
  assertEquals(lib.serviceWindow('whatsapp', ago(2), now).mode, 'free');
  assertEquals(lib.serviceWindow('whatsapp', ago(25), now).mode, 'template_only');
  assertEquals(lib.serviceWindow('whatsapp', undefined, now).mode, 'template_only');
  assertEquals(lib.serviceWindow('messenger', ago(25), now).mode, 'closed'); // 7 dias só com a opção ligada
  assertEquals(lib.serviceWindow('messenger', ago(25), now, true).mode, 'human_agent');
  assertEquals(lib.serviceWindow('instagram', ago(24 * 6), now, true).mode, 'human_agent');
  assertEquals(lib.serviceWindow('instagram', ago(24 * 8), now, true).mode, 'closed');
  assertEquals(lib.serviceWindow('whatsapp', ago(25), now, true).mode, 'template_only');
  assertEquals(lib.serviceWindow('messenger', null, now).open, false);
  assertEquals(lib.serviceWindow('whatsapp', ago(23), now).expires_at, new Date(now + 3600e3).toISOString());
});

test('payloads de envio', () => {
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

test('status só avança; telefone com/sem nono dígito; origem segura; erros', () => {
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
test('webhook WhatsApp cria lead na Triagem, conversa e mensagem; duplicado é ignorado', async () => {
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

test('webhook WhatsApp reaproveita contato existente (com ou sem o 9º dígito) e ignora canal desconhecido', async () => {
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

test('webhook ignora contato apagado e cria um novo lead', async () => {
  const db: any = makeDb();
  const { app } = await seedClinic(db);
  await db.entities.Contact.create({ clinic_id: 'C1', name: 'Apagado', phone: '(11) 99999-8888', deleted_at: '2026-01-01' });
  await core.processWebhook(db, app, waPayload());
  assertEquals(db.tables.Contact.length, 2);
  assertEquals(db.tables.Conversation[0].contact_id, db.tables.Contact[1].id);
});

test('mensagens simultâneas do mesmo cliente novo não duplicam conversa nem lead', async () => {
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

test('status do WhatsApp atualiza a mensagem sem regredir e guarda o erro', async () => {
  const db: any = makeDb();
  const { app, wa } = await seedClinic(db);
  const m = await db.entities.Message.create({
    clinic_id: 'C1', channel: 'whatsapp', channel_id: wa.id, direction: 'out', external_id: 'wamid.out', status: 'sent', timestamp: new Date().toISOString(),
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

test('Messenger: perfil vira lead, eco do sistema não duplica, watermark marca como lido', async () => {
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
    clinic_id: 'C1', channel: 'facebook', channel_id: page.id, conversation_id: conv.id, direction: 'out', external_id: 'mid.out', status: 'sent',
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

test('eco de mensagem enviada fora do sistema vira mensagem de saída', async () => {
  const db: any = makeDb();
  const { app } = await seedClinic(db);
  installFetch();
  route('GET', '/IGSID1', { name: 'Ana', username: 'Ana.Silva' });
  const echo = { object: 'instagram', entry: [{ id: 'IG1', messaging: [{ sender: { id: 'IG1' }, recipient: { id: 'IGSID1' }, timestamp: 1760000000000, message: { mid: 'ig.echo', text: 'respondi pelo app' } }] }] };
  // prospecção pelo celular: quem nunca escreveu não vira contato nem conversa
  await core.processWebhook(db, app, echo);
  assertEquals([(db.tables.Message || []).length, (db.tables.Contact || []).length], [0, 0]);

  // a pessoa respondeu: a conversa nasce e, daí em diante, o que é mandado pelo celular aparece nela
  const msg = (from: string, to: string, mid: string, ts: number) => ({ object: 'instagram', entry: [{ id: 'IG1', messaging: [{ sender: { id: from }, recipient: { id: to }, timestamp: ts, message: { mid, text: 'oi' } }] }] });
  await core.processWebhook(db, app, msg('IGSID1', 'IG1', 'ig.in', 1760000001000));
  await core.processWebhook(db, app, msg('IG1', 'IGSID1', 'ig.echo2', 1760000002000));
  const out = db.tables.Message.find((m: any) => m.external_id === 'ig.echo2');
  assertEquals([out.direction, out.sender_name], ['out', 'Enviado fora do sistema']);
  const conv = db.tables.Conversation[0];
  assertEquals([conv.last_direction, conv.username], ['out', 'ana.silva']);
  assertEquals(db.tables.Contact[0].instagram, 'ana.silva');
  globalThis.fetch = realFetch;
});

// =====================================================================
// core: envio
// =====================================================================
test('envio: WhatsApp dentro da janela, grava mensagem e zera não lidas', async () => {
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

test('envio: fora de 24h no WhatsApp só aceita modelo; no Messenger a tag de atendente depende da opção do app', async () => {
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

  const before = calls.length;
  const off = await assertRejects(() => core.sendMessage(db, { conversation_id: c2.id, text: 'retorno' })) as any;
  assertEquals([off.code, calls.length], ['window_closed', before]);
  await core.setHumanAgent(db, app, true);
  await assertRejects(() => core.sendMessage(db, { conversation_id: c2.id, text: 'robô', automation: { id: 'A1', name: 'Auto' } }));
  const tag = await core.sendMessage(db, { conversation_id: c2.id, text: 'retorno' });
  assertEquals(tag.external_id, 'mid.tag');
  const sent = calls.find((c) => c.url.pathname.includes('/PAGE1/messages'))!;
  assertEquals([sent.body.messaging_type, sent.body.tag], ['MESSAGE_TAG', 'HUMAN_AGENT']);

  await setFields(db, 'Conversation', c2, { last_inbound_at: new Date(Date.now() - 9 * 24 * 3600e3).toISOString() });
  const closed = await assertRejects(() => core.sendMessage(db, { conversation_id: c2.id, text: 'x' })) as any;
  assertEquals(closed.code, 'window_closed');
  await assertRejects(() => core.sendMessage(db, { conversation_id: c2.id, template: { name: 'a', language: 'pt_BR' } }));
  globalThis.fetch = realFetch;
});

test('envio: erro da Meta vira mensagem em português e nada é gravado', async () => {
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

test('iniciar conversa: só WhatsApp, com modelo, reaproveita conversa existente', async () => {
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

test('marcar como lido: zera contador e envia recibo ao WhatsApp', async () => {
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
test('saveApp valida App ID + Secret na Meta e impede app em duas empresas', async () => {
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

  resetRoutes();
  route('GET', '/999999999999999', { error: { message: 'Invalid OAuth', code: 190 } }, 400);
  const e3 = await assertRejects(() => core.saveApp(db, 'C4', { app_id: '999999999999999', app_secret: 'errado' })) as any;
  assertEquals(e3.code, 'invalid_app');
  globalThis.fetch = realFetch;
});

test('saveSystemToken valida app do token e lista permissões faltantes', async () => {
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

  resetRoutes();
  route('GET', '/debug_token', { data: { is_valid: true, app_id: '555', scopes: [] } });
  const wrong = await assertRejects(() => core.saveSystemToken(db, app, 'OUTRO_TOKEN_1234567890')) as any;
  assertEquals(wrong.code, 'wrong_app');
  resetRoutes();
  route('GET', '/debug_token', { data: { is_valid: false } });
  const bad = await assertRejects(() => core.saveSystemToken(db, app, 'TOKEN_INVALIDO_123456789')) as any;
  assertEquals(bad.code, 'bad_token');
  globalThis.fetch = realFetch;
});

test('registerWebhook assina whatsapp, page e instagram com a URL do webhook', async () => {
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

  resetRoutes();
  route('POST', '/subscriptions', { error: { message: 'x', code: 100 } }, 400);
  const bad = await core.registerWebhook(db, app, 'https://x/functions/meta?k=pk_abc');
  assertEquals(bad.every((r) => !r.ok), true);
  assertEquals(app.webhook_subscribed, false);
  globalThis.fetch = realFetch;
});

test('discover lê ativos do token; connect_* cria canais e guarda token da página/Instagram', async () => {
  const db: any = makeDb();
  const { app } = await seedClinic(db);
  await clearTable(db, 'MessagingChannel'); // começa sem canais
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

test('WhatsApp: registro por etapas valida código e PIN antes de chamar a Meta', async () => {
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

test('manutenção: token do sistema revogado marca erro; token do Instagram é renovado após 7 dias', async () => {
  const db: any = makeDb();
  const { app, igc } = await seedClinic(db);
  const igSecret = db.tables.ChannelSecret.find((s: any) => s.owner_id === igc.id);
  await setFields(db, 'ChannelSecret', igSecret, { updated_date: new Date(Date.now() - 8 * 24 * 3600e3).toISOString() });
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

test('mídia: baixa uma vez, guarda em armazenamento privado e reutiliza', async () => {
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

test('entry: verificação do webhook (GET) exige chave pública e verify token corretos', async () => {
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

test('entry: POST do webhook só é aceito com assinatura válida do App Secret', async () => {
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

test('entry: permissões por papel (master, admin, usuário com e sem função) e por empresa', async () => {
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
  await __db.entities.ClinicMember.create({ organization_id: 'C1', holding_id: 'H1', email: 'u@x.com', user_id: 'U1', role: 'user' });
  __setUser(plain);
  assertEquals((await call(send)).status, 403);
  assertEquals((await call(read)).status, 403);
  assertEquals((await call(cfg)).status, 403);
  assertEquals((await call({ action: 'save_app', clinic_id: 'C1', app_id: '123456789012345', app_secret: 'x' })).status, 403);

  // usuário com função "só visualizar" Comunicação: lê (mark_read) mas não envia
  const viewRole = await __db.entities.Role.create({ clinic_id: 'C1', name: 'Leitura', permissions: { 'Comunicação': { view: true, create: false } } });
  await patchRow(__db, 'ClinicMember', 0, { custom_role_id: viewRole.id });
  assertEquals((await call(read)).json.ok, true);
  assertEquals((await call(send)).status, 403);
  assertEquals((await call(cfg)).status, 403);

  // função com "criar": envia, mas continua sem acesso à configuração
  await setFields(__db, 'Role', viewRole, { permissions: { 'Comunicação': { view: true, create: true } } });
  assertEquals((await call(send)).json.ok, true);
  assertEquals((await call(cfg)).status, 403);

  // função de OUTRA empresa não vale
  const foreignRole = await __db.entities.Role.create({ clinic_id: 'C9', name: 'Outra', permissions: { 'Comunicação': { view: true, create: true } } });
  await patchRow(__db, 'ClinicMember', 0, { custom_role_id: foreignRole.id });
  assertEquals((await call(send)).status, 403);

  // usuário de outra empresa
  __setUser({ id: 'U2', email: 'z@x.com', role: 'user', clinic_ids: ['C9'] });
  assertEquals((await call(send)).status, 403);

  // admin da empresa: atendimento e configuração, sem nunca receber segredos
  await patchRow(__db, 'ClinicMember', 0, { role: 'admin' });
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

test('entry: erro da Meta no envio volta como ok:false com explicação (HTTP 200)', async () => {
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

// =====================================================================
// WhatsApp sem telefone (username / BSUID)
// =====================================================================
const BSUID_A = 'BR.13491208655302741918';
const BSUID_B = 'BR.99887766554433221100';
const bsuidPayload = (userId: string, mid: string, o: { phone?: string; username?: string; name?: string } = {}) => waPayload({
  contacts: [{ profile: { name: o.name, username: o.username }, user_id: userId, ...(o.phone ? { wa_id: o.phone } : {}) }],
  messages: [{ ...(o.phone ? { from: o.phone } : {}), from_user_id: userId, id: mid, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: mid } }],
});

test('BSUID: sem telefone, cada pessoa tem a própria conversa e o ID não vira telefone', async () => {
  const db: any = makeDb();
  const { app } = await seedClinic(db);
  await core.processWebhook(db, app, bsuidPayload(BSUID_A, 'a1', { username: 'ana', name: 'Ana' }));
  await core.processWebhook(db, app, bsuidPayload(BSUID_B, 'b1', { username: 'bia' }));
  await core.processWebhook(db, app, bsuidPayload(BSUID_A, 'a2', { username: 'ana', name: 'Ana' }));
  assertEquals(db.tables.Conversation.map((c: any) => [c.external_user_id, c.unread_count]), [[BSUID_A, 2], [BSUID_B, 1]]);
  assertEquals(db.tables.Contact.map((c: any) => [c.name, c.phone ?? null, c.custom_fields.wa_user_id]), [['Ana', null, BSUID_A], ['@bia', null, BSUID_B]]);

  installFetch();
  route('POST', '/PN1/messages', { messages: [{ id: 'wamid.r' }] });
  await core.sendMessage(db, { conversation_id: db.tables.Conversation[0].id, text: 'oi' });
  assertEquals([calls[0].body.recipient, 'to' in calls[0].body], [BSUID_A, false]);
  globalThis.fetch = realFetch;
});

test('BSUID: quem esconde o telefone depois continua na mesma conversa; telefone compartilhado depois é salvo', async () => {
  const db: any = makeDb();
  const { app } = await seedClinic(db);
  await core.processWebhook(db, app, bsuidPayload(BSUID_A, 'a1', { phone: '5511999998888', name: 'Ana' }));
  await core.processWebhook(db, app, bsuidPayload(BSUID_A, 'a2', { username: 'ana' }));
  assertEquals([db.tables.Conversation.length, db.tables.Contact.length], [1, 1]);
  assertEquals([db.tables.Conversation[0].external_user_id, db.tables.Contact[0].phone], ['5511999998888', '(11) 99999-8888']);

  await core.processWebhook(db, app, bsuidPayload(BSUID_B, 'b1', { username: 'bia' }));
  await core.processWebhook(db, app, bsuidPayload(BSUID_B, 'b2', { username: 'bia', phone: '5521988887777' }));
  assertEquals([db.tables.Conversation.length, db.tables.Contact.length], [2, 2]);
  assertEquals(db.tables.Contact[1].phone, '(21) 98888-7777');
});

test('WhatsApp: mensagem sem nenhum identificador é ignorada, não misturada', async () => {
  const db: any = makeDb();
  const { app } = await seedClinic(db);
  const r = await core.processWebhook(db, app, waPayload({ contacts: [], messages: [{ id: 'x', timestamp: '1', type: 'text', text: { body: '?' } }] }));
  assertEquals([r.ignored, r.created, db.tables.Conversation?.length ?? 0], [1, 0, 0]);
});

// =====================================================================
// conexão: número verificado, descoberta de contas, chave do Instagram
// =====================================================================
test('registro: número já verificado (136024) segue para o PIN; outros erros continuam aparecendo', async () => {
  const db: any = makeDb();
  const { app } = await seedClinic(db);
  installFetch();
  route('POST', '/PN1/request_code', { error: { message: 'already verified', code: 136024 } }, 400);
  const r = await core.whatsappRegistration(db, app, { phone_number_id: 'PN1', step: 'request_code' });
  assertEquals(r.code_verification_status, 'VERIFIED');
  resetRoutes();
  route('POST', '/PN1/request_code', { error: { message: 'x', code: 100 } }, 400);
  await assertRejects(() => core.whatsappRegistration(db, app, { phone_number_id: 'PN1', step: 'request_code' }));
  globalThis.fetch = realFetch;
});

test('discover: sem target_ids procura pelas empresas do token e aceita o ID digitado', async () => {
  const db: any = makeDb();
  const { app } = await seedClinic(db);
  await clearTable(db, 'MessagingChannel');
  installFetch();
  route('GET', '/debug_token', { data: { is_valid: true, scopes: lib.REQUIRED_SCOPES, granular_scopes: [{ scope: 'whatsapp_business_management' }] } });
  route('GET', '/me/businesses', { data: [{ id: 'BIZ1' }] });
  route('GET', '/BIZ1/owned_whatsapp_business_accounts', { data: [{ id: '1111111111' }] });
  route('GET', '/BIZ1/client_whatsapp_business_accounts', { data: [] });
  route('GET', '/phone_numbers', { data: [] });
  route('GET', '/1111111111', { id: '1111111111', name: 'Própria' });
  route('GET', '/2222222222', { id: '2222222222', name: 'Digitada' });
  route('GET', '/me/accounts', { data: [] });
  assertEquals((await core.discover(db, app)).wabas.map((w: any) => w.name), ['Própria']);
  assertEquals((await core.discover(db, app, { waba_id: ' 2222222222 ' })).wabas.map((w: any) => w.name), ['Própria', 'Digitada']);
  const bad = await core.discover(db, app, { waba_id: '3333333333' });
  assert(bad.warnings.some((w: string) => w.includes('3333333333')));
  const err = await assertRejects(() => core.discover(db, app, { waba_id: 'abc' })) as any;
  assertEquals(err.code, 'bad_waba_id');
  globalThis.fetch = realFetch;
});

test('assinatura do webhook: aceita a chave principal ou a do Instagram; a do Instagram nunca volta para a tela', async () => {
  Object.assign(__db, makeDb());
  await seedClinic(__db);
  const igKey = 'abcdef0123456789abcdef0123456789';
  const raw = JSON.stringify({ object: 'instagram', entry: [] });
  const send = async (key: string) => (await handler(post(raw, { 'X-Hub-Signature-256': 'sha256=' + await lib.hmacSha256Hex(key, raw) }, '?k=pk_abc'))).status;
  assertEquals(await send(igKey), 403);
  assert(String(__db.tables.MetaApp[0].last_error).includes('Instagram'));

  installFetch();
  route('GET', '/123456789012345', { id: '123456789012345', name: 'App' });
  const bad = await assertRejects(() => core.saveApp(__db, 'C1', { app_id: '123456789012345', ig_app_secret: 'curta' })) as any;
  assertEquals(bad.code, 'bad_ig_secret');
  await core.saveApp(__db, 'C1', { app_id: '123456789012345', ig_app_secret: igKey });
  assertEquals([await send(igKey), await send('shh'), await send('outra')], [200, 200, 403]);

  __setUser({ id: 'M', role: 'master' });
  const st = await (await handler(post({ action: 'status', clinic_id: 'C1' }))).json();
  assertEquals([st.app.has_ig_secret, st.app.human_agent], [true, false]);
  assert(!JSON.stringify(st).includes(igKey));

  // salvar de novo sem a chave mantém; trocar de app descarta a chave do app antigo
  await core.saveApp(__db, 'C1', { app_id: '123456789012345' });
  assertEquals(await send(igKey), 200);
  route('GET', '/999999999999999', { id: '999999999999999', name: 'Outro' });
  await core.saveApp(__db, 'C1', { app_id: '999999999999999' });
  assertEquals(await send(igKey), 403);
  globalThis.fetch = realFetch;
});

test('extensão de 7 dias: só administrador liga, sobrevive à troca de token e chega ao Atendimento', async () => {
  Object.assign(__db, makeDb());
  const { app } = await seedClinic(__db);
  const call = async (body: any) => { const r = await handler(post(body)); return { status: r.status, json: await r.json() }; };
  __setUser({ id: 'U1', email: 'u@x.com', role: 'user', clinic_ids: ['C1'] });
  assertEquals((await call({ action: 'set_human_agent', clinic_id: 'C1', enabled: true })).status, 403);
  assertEquals((await call({ action: 'inbox_config', clinic_id: 'C1' })).status, 403);
  __setUser({ id: 'M', role: 'master' });
  assertEquals((await call({ action: 'inbox_config', clinic_id: 'C1' })).json, { ok: true, human_agent: false, media_storage: true });
  assertEquals((await call({ action: 'set_human_agent', clinic_id: 'C1', enabled: true })).json.human_agent, true);
  installFetch();
  route('GET', '/debug_token', { data: { is_valid: true, app_id: '123456789012345', scopes: [] } });
  await core.saveSystemToken(__db, await __db.entities.MetaApp.get(app.id), 'NEW_TOKEN_1234567890123');
  assertEquals((await call({ action: 'inbox_config', clinic_id: 'C1' })).json.human_agent, true);
  globalThis.fetch = realFetch;
});

// =====================================================================
// Instagram: eco das respostas dadas pelo celular
// =====================================================================
test('message_echoes é assinado no app e na conta do Instagram', async () => {
  const db: any = makeDb();
  const { app } = await seedClinic(db);
  installFetch();
  route('POST', '/subscriptions', { success: true });
  route('GET', '/me', { user_id: 'IG1', username: 'clinica' });
  route('POST', '/IG1/subscribed_apps', { success: true });
  await core.registerWebhook(db, app, 'https://x/functions/meta?k=pk_abc');
  await core.connectInstagram(db, app, { ig_token: 'IG_LONG_TOKEN_0000000000' });
  const ig = calls.find((c) => c.url.searchParams.get('object') === 'instagram')!;
  assert(ig.url.searchParams.get('fields')!.split(',').includes('message_echoes'));
  const acc = calls.find((c) => c.url.pathname.endsWith('/IG1/subscribed_apps'))!;
  assert(acc.url.searchParams.get('subscribed_fields')!.split(',').includes('message_echoes'));
  globalThis.fetch = realFetch;
});

test('eco do Instagram não duplica o que o CRM enviou, chegue antes ou durante o envio', async () => {
  const db: any = makeDb();
  const { app, igc } = await seedClinic(db);
  const contact = await db.entities.Contact.create({ clinic_id: 'C1', name: 'Ana' });
  const conv = await db.entities.Conversation.create({ clinic_id: 'C1', channel_id: igc.id, channel_type: 'instagram', contact_id: contact.id, external_user_id: 'IGSID1', last_inbound_at: new Date().toISOString() });
  const echo = (mid: string) => ({ object: 'instagram', entry: [{ id: 'IG1', messaging: [{ sender: { id: 'IG1' }, recipient: { id: 'IGSID1' }, timestamp: Date.now(), message: { mid, text: 'olá', is_echo: true } }] }] });

  // o eco é gravado antes de a resposta do envio voltar da Meta
  installFetch();
  route('POST', '/IG1/messages', { message_id: 'mid.1' });
  await core.processWebhook(db, app, echo('mid.1'));
  await core.sendMessage(db, { conversation_id: conv.id, text: 'olá', sender: { id: 'U1', name: 'Bia' } });
  assertEquals(db.tables.Message.map((m: any) => [m.external_id, m.direction, m.sender_name]), [['mid.1', 'out', 'Bia']]);

  // o envio grava enquanto o eco ainda localiza a conversa
  const orig = db.entities;
  let injected = false;
  const racing = { ...db, entities: new Proxy({}, { get: (_t, p: string) => (p !== 'Conversation' ? orig[p] : { ...orig[p], filter: async (...a: any[]) => {
    if (!injected) { injected = true; await orig.Message.create({ clinic_id: 'C1', channel: 'instagram', channel_id: igc.id, conversation_id: conv.id, direction: 'out', external_id: 'mid.2', status: 'sent', sender_name: 'Bia' }); }
    return orig[p].filter(...a);
  } }) }) };
  const r = await core.processWebhook(racing, app, echo('mid.2'));
  assertEquals([r.duplicates, db.tables.Message.filter((m: any) => m.external_id === 'mid.2').map((m: any) => m.sender_name)], [1, ['Bia']]);

  // resposta dada pelo celular: aparece como enviada e não conta como não lida
  await core.processWebhook(db, app, echo('mid.3'));
  const m3 = db.tables.Message.find((m: any) => m.external_id === 'mid.3');
  assertEquals([m3.direction, m3.sender_name, m3.conversation_id], ['out', 'Enviado fora do sistema', conv.id]);
  assertEquals([conv.unread_count || 0, conv.last_direction], [0, 'out']);
  globalThis.fetch = realFetch;
});

// =====================================================================
// mídia sem armazenamento; funções da tela (src/lib/meta.js)
// =====================================================================
test('mídia sem armazenamento: aviso claro, sem erro interno e sem baixar da Meta', async () => {
  const seed: any = makeDb();
  seed.integrations = mediaIntegration(null, 'https://x', 's');
  Object.assign(__db, seed);
  const { app } = await seedClinic(__db);
  await core.processWebhook(__db, app, waPayload({ messages: [{ from: '5511999998888', id: 'wamid.img', timestamp: '1760000000', type: 'image', image: { id: 'MEDIA1' } }] }));
  installFetch();
  __setUser({ id: 'M', role: 'master' });
  const r = await handler(post({ action: 'media', message_id: __db.tables.Message[0].id }));
  const j = await r.json();
  assertEquals([r.status, j.ok, j.error, calls.length], [200, false, 'storage_unavailable', 0]);
  assert(j.message.includes('ainda não foi ativado'));
  assertEquals((await (await handler(post({ action: 'status', clinic_id: 'C1' }))).json()).media_storage, false);
  globalThis.fetch = realFetch;
});

// O arquivo da tela usa atalhos do Vite: aqui só as funções puras interessam, sem os imports.
async function loadFrontLib(): Promise<any> {
  const src = await Deno.readTextFile(new URL('../../../src/lib/meta.js', import.meta.url));
  const stubs = 'const MessageCircle=0,Instagram=0,Facebook=0,base44={};';
  return import('data:text/javascript,' + encodeURIComponent(stubs + src.replace(/^import .*$/gm, '')));
}

test('tela: variáveis de modelo com nome e numeradas', async () => {
  const f = await loadFrontLib();
  const named = { components: [
    { type: 'HEADER', format: 'TEXT', text: 'Oi {{primeiro_nome}}' },
    { type: 'BODY', text: '{{primeiro_nome}}, sua consulta é {{data_consulta}} às {{hora_consulta}}. Até {{data_consulta}}!' }] };
  assertEquals(f.templateVariables(named), ['primeiro_nome', 'data_consulta', 'hora_consulta']);
  assertEquals(f.templateVariableCount(named), 3);
  assertEquals(f.renderTemplate(named, ['Ana', '10/01', '']), 'Ana, sua consulta é 10/01 às {{hora_consulta}}. Até 10/01!');
  const t = (parameter_name: string, text: string) => ({ type: 'text', parameter_name, text });
  assertEquals(f.templateComponents(['Ana', '10/01', '9h'], named), [
    { type: 'header', parameters: [t('primeiro_nome', 'Ana')] },
    { type: 'body', parameters: [t('primeiro_nome', 'Ana'), t('data_consulta', '10/01'), t('hora_consulta', '9h')] },
  ]);
  const num = { components: [{ type: 'BODY', text: '{{2}} e {{1}}' }] };
  assertEquals([f.templateVariableCount(num), f.renderTemplate(num, ['A', 'B'])], [2, 'B e A']);
  const plain = [{ type: 'body', parameters: [{ type: 'text', text: 'A' }, { type: 'text', text: 'B' }] }];
  assertEquals(f.templateComponents(['A', 'B'], num), plain);
  assertEquals(f.templateComponents(['A', 'B']), plain);
  assertEquals(f.templateVariableCount({ components: [{ type: 'BODY', text: 'sem variável' }] }), 0);
});

test('tela: etapa do registro e janela de resposta', async () => {
  const f = await loadFrontLib();
  assertEquals(f.registrationStage({ code_verification_status: 'VERIFIED' }), 'pin');
  assertEquals(f.registrationStage({ code_verification_status: 'NOT_VERIFIED' }), 'start');
  assertEquals(f.registrationStage({ code_verification_status: 'VERIFIED' }, 'done'), 'done');
  const now = Date.now();
  const old = new Date(now - 30 * 3600e3).toISOString();
  assertEquals([f.serviceWindow('instagram', old, now).mode, f.serviceWindow('instagram', old, now, true).mode], ['closed', 'human_agent']);
});
