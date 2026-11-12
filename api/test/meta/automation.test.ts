// @ts-nocheck  (testes portados do Deno, escritos de forma solta; o comportamento é validado ao rodar)
// Testes das automações (rodar: deno test --import-map=base44-tests/meta/import_map.json -A base44-tests/meta/automation.test.ts)
import { assert, assertEquals, assertRejects, test, Deno } from './shim.ts';
import * as al from '../../src/meta/autolib.ts';
import * as core from '../../src/meta/core.ts';
import * as engine from '../../src/meta/engine.ts';
import * as tpl from '../../src/meta/templates.ts';
import { handler } from './stub.ts';
import { __db, __setUser } from './stub.ts';
import { calls, clearTable, installFetch, makeDb, realFetch, route, seedClinic, seedRow } from './testkit.ts';

const T0 = Date.parse('2025-10-09T12:00:00Z'); // quinta-feira, 09:00 em São Paulo
const H = 3600_000;
let now = T0;
const freeze = (ms: number) => { now = ms; engine.setClock(() => now); };
const end = () => { engine.setClock(null); globalThis.fetch = realFetch; };

const waIn = (id: string, text: string, ts = Math.floor(T0 / 1000), from = '5511999998888') => ({
  object: 'whatsapp_business_account',
  entry: [{ id: 'WABA1', changes: [{ field: 'messages', value: {
    messaging_product: 'whatsapp', metadata: { phone_number_id: 'PN1' },
    contacts: [{ profile: { name: 'Maria Souza' }, wa_id: from }],
    messages: [{ from, id, timestamp: String(ts), type: 'text', text: { body: text } }],
  } }] }],
});
const igIn = (account: string, mid: string, text: string, sender = 'U1') => ({
  object: 'instagram',
  entry: [{ id: account, messaging: [{ sender: { id: sender }, recipient: { id: account }, timestamp: T0, message: { mid, text } }] }],
});

async function setup() {
  installFetch(); freeze(T0);
  const db = makeDb();
  Object.assign(__db, db);
  const seed = await seedClinic(db);
  route('POST', '/messages', { messages: [{ id: 'wamid.out' }], message_id: 'm.out' });
  route('GET', '/U1', { name: 'João Lima', username: 'joao.lima' });
  return { db, ...seed };
}
const addRule = (db: any, r: any) => db.entities.Automation.create({
  clinic_id: 'C1', name: 'Regra', enabled: true, action_type: 'flow', version: 2, runs: 0,
  filters: {}, settings: {}, activated_at: new Date(T0 - 24 * H).toISOString(), ...r,
});
const addText = (db: any, body: string, extra: any = {}) => db.entities.MessageTemplate.create({
  clinic_id: 'C1', name: 'Msg', kind: 'text', body, status: 'draft', ...extra,
});
const outs = (db: any) => db.tables.Message.filter((m: any) => m.direction === 'out');
const sends = () => calls.filter((c) => c.method === 'POST' && c.url.pathname.endsWith('/messages'));

// =====================================================================
// autolib (puro)
// =====================================================================
test('variáveis: usa valor, fallback e acusa o que falta', () => {
  const r = al.renderText('Oi {{primeiro_nome}}, dia {{data_consulta}} com {{responsavel}}', { primeiro_nome: 'Ana' });
  assertEquals(r.text, 'Oi Ana, dia  com nossa equipe');
  assertEquals(r.missing, ['data_consulta']);
  assertEquals(al.extractVars('{{ nome }} e {{nome}} {{x_1}}'), ['nome', 'x_1']);
  const v = al.buildValues({ contact: { name: 'Maria Souza', instagram: 'maria' }, channel: { type: 'instagram', username: 'clinica_a' } });
  assertEquals([v.primeiro_nome, v.instagram, v.conta, v.canal], ['Maria', '@maria', '@clinica_a', 'Instagram']);
});

test('opt-out: só mensagens curtas que começam com o pedido', () => {
  for (const t of ['PARAR', 'Sair', 'stop', 'Não quero mais receber', 'parar de receber!', 'descadastrar']) assert(al.isOptOut(t), t);
  for (const t of ['quero sair às 10h', 'Posso parar de tomar o remédio?', 'oi', '', 'cancelar consulta']) assert(!al.isOptOut(t), t);
});

test('horário: fuso de São Paulo, janela comercial e próxima abertura', () => {
  const win = { start: '08:00', end: '18:00', days: [1, 2, 3, 4, 5] };
  assert(al.inWindow(T0, win));                                  // quinta 09:00
  assert(!al.inWindow(T0 + 10 * H, win));                        // quinta 19:00
  assertEquals(new Date(al.nextWindowOpen(T0 + 10 * H, win)).toISOString(), '2025-10-10T11:00:00.000Z'); // sexta 08:00
  const sat = Date.parse('2025-10-11T15:00:00Z');                // sábado 12:00
  assertEquals(new Date(al.nextWindowOpen(sat, win)).toISOString(), '2025-10-13T11:00:00.000Z');         // segunda 08:00
  assert(al.inWindow(Date.parse('2025-10-09T23:00:00Z'), { start: '18:00', end: '08:00', days: [4] }));   // vira a noite
  assertEquals(al.delayMs(2, 'hours'), 2 * H);
  const f = al.appointmentFireAt({ days_before: 1, at_time: '09:00' }, { date: '2025-10-10', start_time: '14:30' });
  assertEquals(new Date(f).toISOString(), '2025-10-09T12:00:00.000Z');
  assertEquals(new Date(al.appointmentFireAt({ timing: 'hours', hours_before: 2 }, { date: '2025-10-10', start_time: '14:30' })).toISOString(), '2025-10-10T15:30:00.000Z');
});

test('modelo do WhatsApp: regras da Meta e payload com parâmetros nomeados', () => {
  const base = { name: 'Lembrete', language: 'pt_BR', category: 'utility', body: 'Olá {{primeiro_nome}}, sua consulta é em {{data_consulta}} às {{hora_consulta}}. Responda aqui se precisar remarcar.' };
  assertEquals(al.validateWaTemplate(base).errors, []);
  const e = (b: string) => al.validateWaTemplate({ ...base, body: b }).errors.join('|');
  assert(e('{{primeiro_nome}}, olá, tudo bem com você hoje?').includes('começando'));
  assert(e('Olá, tudo bem com você? Aqui é a {{clinica}}').includes('terminando'));
  assert(e('Olá {{nome}}{{clinica}} tudo certo por aí hoje?').includes('coladas'));
  assert(e('Olá {{ninguem}} tudo bem?').includes('desconhecida'));
  assert(e('x'.repeat(1025)).includes('1024'));
  assert(al.validateWaTemplate({ ...base, buttons: [{ type: 'url', text: 'Abrir', url: 'http://x.com' }] }).errors.join().includes('https'));
  assert(al.validateWaTemplate({ ...base, category: 'marketing' }).warnings.join().includes('Parar de receber'));

  const p = al.buildWaCreatePayload({ ...base, footer: 'Equipe', buttons: [{ type: 'url', text: 'Mapa', url: 'https://x.com' }, { type: 'quick_reply', text: 'Parar' }] }, 'lembrete_ab12');
  assertEquals(p.parameter_format, 'named');
  assertEquals(p.category, 'UTILITY');
  const body = p.components.find((c: any) => c.type === 'BODY');
  assertEquals(body.example.body_text_named_params.map((x: any) => x.param_name), ['primeiro_nome', 'data_consulta', 'hora_consulta']);
  assertEquals(p.components.find((c: any) => c.type === 'BUTTONS').buttons.map((b: any) => b.type), ['QUICK_REPLY', 'URL']); // grupos
  const s = al.buildWaSendComponents(base, { primeiro_nome: 'Ana', data_consulta: '10/10', hora_consulta: '14:30' });
  assertEquals(s.components[0].parameters[0], { type: 'text', parameter_name: 'primeiro_nome', text: 'Ana' });
  assertEquals(s.missing, []);
  assertEquals(al.buildWaSendComponents(base, { primeiro_nome: 'Ana' }).missing, ['data_consulta', 'hora_consulta']);
});

test('status da Meta vira status interno; classificação de erros de envio', () => {
  assertEquals(['APPROVED', 'PENDING', 'REJECTED', 'PAUSED', 'DISABLED', 'ARCHIVED', 'IN_APPEAL'].map(al.waStatusFrom), ['approved', 'pending', 'rejected', 'paused', 'disabled', 'archived', 'pending']);
  assertEquals(al.classifySendError({ code: 'window_template' }), 'skip');
  assertEquals(al.classifySendError({ code: 131049 }), 'skip');
  assertEquals(al.classifySendError({ code: 4 }), 'retry');
  assertEquals(al.classifySendError({ code: 131026 }), 'fail');
});

test('validação da automação: bloqueia o que não funciona e avisa o resto', () => {
  const lk = { templates: { t1: { id: 't1', name: 'Oi', kind: 'text', body: 'Oi' }, w1: { id: 'w1', name: 'Modelo', kind: 'whatsapp', status: 'pending', body: 'x' } }, channels: {}, stageIds: new Set(['s1']) };
  const v = (r: any) => al.validateRule({ name: 'A', trigger_type: 'new_lead', steps: [], ...r }, lk);
  assert(v({}).errors.join().includes('ao menos um passo'));
  assert(v({ trigger_type: 'stage_change', steps: [{ type: 'wait', amount: 1, unit: 'hours' }] }).errors.join().includes('etapa do funil'));
  assert(v({ steps: [{ type: 'send_message', template_id: 'nope' }] }).errors.join().includes('escolha a mensagem'));
  assert(v({ steps: [{ type: 'move_stage', stage_id: 'zzz' }] }).errors.join().includes('etapa de destino'));
  assert(v({ steps: [{ type: 'wait', amount: 0, unit: 'hours' }] }).errors.join().includes('esperar'));
  const ok = v({ steps: [{ type: 'send_message', template_id: 'w1' }] });
  assertEquals(ok.errors, []);
  assert(ok.warnings.join().includes('ainda não foi aprovado'));
  const late = v({ steps: [{ type: 'wait', amount: 2, unit: 'days' }, { type: 'send_message', template_id: 't1' }] });
  assert(late.warnings.join().includes('24h'));
  assert(v({ steps: [{ type: 'send_message', template_id: 't1', channel_mode: 'specific', channel_id: 'x' }] }).errors.join().includes('conta'));
});

// =====================================================================
// motor
// =====================================================================
// (importar entry.ts já liga o webhook ao motor, exatamente como em produção)
test('boas-vindas: lead novo, resposta automática uma única vez, execução registrada', async () => {
  const { db, app, wa } = await setup();
  await seedRow(db, 'Organization', { id: 'C1', name: 'Clínica Alfa' });
  const t = await addText(db, 'Olá {{primeiro_nome}}! Aqui é a {{clinica}}.');
  const rule = await addRule(db, { trigger_type: 'message_received', trigger_config: { scope: 'first' }, steps: [{ id: 's1', type: 'send_message', template_id: t.id, channel_mode: 'same' }] });

  await core.processWebhook(db, app, waIn('w1', 'Quero agendar'));
  const m = outs(db);
  assertEquals(m.length, 1);
  assertEquals(m[0].body, 'Olá Maria! Aqui é a Clínica Alfa.');
  assertEquals([m[0].sender_id, m[0].automation_id, m[0].automation_name], [`automation:${rule.id}`, rule.id, 'Regra']);
  const contact = db.tables.Contact[0];
  assertEquals([contact.source, contact.source_channel_id], ['WhatsApp', wa.id]);
  assert(contact.source_channel_label.startsWith('WhatsApp'));
  const run = db.tables.AutomationRun[0];
  assertEquals([run.status, run.contact_id, run.trigger_type], ['completed', contact.id, 'message_received']);
  assertEquals(db.tables.Automation[0].runs, 1);

  await core.processWebhook(db, app, waIn('w2', 'Tem horário amanhã?', Math.floor(T0 / 1000) + 30)); // não é a primeira
  await core.processWebhook(db, app, waIn('w1', 'Quero agendar'));                                  // reentrega do mesmo webhook
  assertEquals(outs(db).length, 1);
  assertEquals(sends().length, 1);
  assertEquals(db.tables.AutomationRun.length, 1);
  end();
});

test('várias contas do Instagram: lead guarda de qual conta veio e a automação respeita o filtro de conta', async () => {
  const { db, app, igc } = await setup();
  const ig2 = await db.entities.MessagingChannel.create({ clinic_id: 'C1', meta_app_id: app.id, type: 'instagram', external_id: 'IG2', username: 'clinica_b', label: 'Projeto B', status: 'connected' });
  await db.entities.ChannelSecret.create({ clinic_id: 'C1', owner_type: 'channel', owner_id: ig2.id, kind: 'access_token', value: 'IG_TOKEN_2_000000000000' });
  await db.entities.MessagingChannel.update(igc.id, { username: 'clinica_a' });
  const t = await addText(db, 'Oi {{primeiro_nome}}, você falou com {{conta}}.');
  await addRule(db, { name: 'Só conta A', trigger_type: 'message_received', trigger_config: { scope: 'first' }, filters: { channel_ids: [igc.id] }, steps: [{ id: 's1', type: 'send_message', template_id: t.id, channel_mode: 'same' }] });

  await core.processWebhook(db, app, igIn('IG2', 'mid.1', 'Olá'));   // conta B: filtro barra
  assertEquals(outs(db).length, 0);
  const lead = db.tables.Contact[0];
  assertEquals([lead.instagram, lead.source_channel_id, lead.source_channel_label], ['joao.lima', ig2.id, 'Instagram · Projeto B']);

  await core.processWebhook(db, app, igIn('IG1', 'mid.2', 'Olá de novo'));   // mesma pessoa na conta A
  assertEquals(db.tables.Contact.length, 1);                                  // um lead só
  assertEquals(db.tables.Conversation.length, 2);                             // duas conversas, uma por conta
  assertEquals(db.tables.Conversation.map((c: any) => c.channel_id).sort(), [igc.id, ig2.id].sort());
  assertEquals(outs(db).length, 1);
  assertEquals(outs(db)[0].body, 'Oi João, você falou com @clinica_a.');
  assertEquals(db.tables.Contact[0].source_channel_id, ig2.id);               // a origem continua sendo a primeira conta
  end();
});

test('esperar + parar quando o cliente responde; continua quando não responde', async () => {
  const { db, app } = await setup();
  const t1 = await addText(db, 'Primeira');
  const t2 = await addText(db, 'Segunda, ainda tem interesse?');
  const steps = [
    { id: 's1', type: 'send_message', template_id: t1.id, channel_mode: 'same' },
    { id: 's2', type: 'wait', amount: 2, unit: 'hours' },
    { id: 's3', type: 'send_message', template_id: t2.id, channel_mode: 'same' },
  ];
  await addRule(db, { trigger_type: 'message_received', trigger_config: { scope: 'any' }, settings: { stop_on_reply: true }, steps });
  await core.processWebhook(db, app, waIn('a1', 'oi', Math.floor(T0 / 1000), '5511911110000'));
  await core.processWebhook(db, app, waIn('b1', 'oi', Math.floor(T0 / 1000), '5511922220000'));
  assertEquals(outs(db).length, 2);
  assertEquals(db.tables.AutomationRun.map((r: any) => r.status), ['waiting', 'waiting']);

  // o segundo cliente responde durante a espera
  const conv = db.tables.Conversation.find((c: any) => c.external_user_id === '5511922220000');
  await db.entities.Conversation.update(conv.id, { last_inbound_at: new Date(T0 + 1 * H).toISOString() });

  freeze(T0 + 1 * H);
  assertEquals((await engine.tick(db) as any).resumed, 0);               // ainda não venceu
  freeze(T0 + 2 * H + 61_000);
  const r = await engine.tick(db) as any;
  assertEquals(r.resumed, 2);
  const byContact = (cid: string) => db.tables.AutomationRun.find((x: any) => x.contact_id === cid);
  const c1 = db.tables.Contact.find((c: any) => c.phone === '(11) 91111-0000');
  const c2 = db.tables.Contact.find((c: any) => c.phone === '(11) 92222-0000');
  assertEquals(byContact(c1.id).status, 'completed');
  assertEquals(byContact(c2.id).status, 'stopped');
  assert(byContact(c2.id).log.some((l: any) => l.message.includes('respondeu')));
  assertEquals(outs(db).map((m: any) => m.body).sort(), ['Primeira', 'Primeira', 'Segunda, ainda tem interesse?']);
  end();
});

test('janela fechada: texto livre é ignorado; com modelo alternativo sai o modelo aprovado do WhatsApp', async () => {
  const { db } = await setup();
  const wa = db.tables.MessagingChannel.find((c: any) => c.type === 'whatsapp');
  const contact = await db.entities.Contact.create({ clinic_id: 'C1', name: 'Pedro Alves', phone: '(11) 97777-6666', type: 'lead', tags: [], history: [] });
  await db.entities.Conversation.create({ clinic_id: 'C1', channel_id: wa.id, channel_type: 'whatsapp', contact_id: contact.id, external_user_id: '5511977776666', last_inbound_at: new Date(T0 - 3 * 24 * H).toISOString(), status: 'open' });
  const text = await addText(db, 'Oi {{primeiro_nome}}');
  const hsm = await db.entities.MessageTemplate.create({
    clinic_id: 'C1', name: 'Retorno', kind: 'whatsapp', status: 'approved', wa_name: 'retorno_ab12', language: 'pt_BR',
    body: 'Olá {{primeiro_nome}}, faz tempo que não nos falamos. Posso ajudar com algo?',
  });
  const mk = (extra: any) => addRule(db, { trigger_type: 'stage_change', trigger_config: { stage_id: 'S9' }, steps: [{ id: 's1', type: 'send_message', template_id: text.id, channel_mode: 'same', ...extra }] });
  await mk({});
  await engine.clientEvent(db, 'C1', { type: 'stage_change', contact_id: contact.id, stage_id: 'S9', event_id: 'e1' });
  assertEquals(sends().length, 0);
  assertEquals(db.tables.AutomationRun[0].status, 'completed');
  assert(db.tables.AutomationRun[0].log[0].message.includes('janela'));
  assertEquals(db.tables.AutomationRun[0].log[0].outcome, 'skip');

  await clearTable(db, 'Automation'); await clearTable(db, 'AutomationRun');
  await mk({ fallback_template_id: hsm.id });
  await engine.clientEvent(db, 'C1', { type: 'stage_change', contact_id: contact.id, stage_id: 'S9', event_id: 'e2' });
  assertEquals(sends().length, 1);
  const body = sends()[0].body;
  assertEquals([body.type, body.template.name, body.template.language?.code ?? body.template.language], ['template', 'retorno_ab12', 'pt_BR']);
  assertEquals(body.template.components[0].parameters[0], { type: 'text', parameter_name: 'primeiro_nome', text: 'Pedro' });
  assertEquals(outs(db)[0].body, 'Olá Pedro, faz tempo que não nos falamos. Posso ajudar com algo?');
  end();
});

test('lead de formulário sem conversa: modelo do WhatsApp inicia a conversa; modelo não aprovado não envia; opt-out respeitado', async () => {
  const { db } = await setup();
  const hsm = await db.entities.MessageTemplate.create({ clinic_id: 'C1', name: 'Boas-vindas', kind: 'whatsapp', status: 'pending', wa_name: 'bv_1', language: 'pt_BR', body: 'Olá {{primeiro_nome}}, recebemos seu cadastro. Em breve falamos com você!' });
  await addRule(db, { trigger_type: 'new_lead', steps: [{ id: 's1', type: 'send_message', template_id: hsm.id, channel_mode: 'same' }] });
  const mkLead = (name: string, phone: string, extra: any = {}) => db.entities.Contact.create({ clinic_id: 'C1', name, phone, type: 'lead', tags: [], history: [], created_date: new Date(T0 - 60_000).toISOString(), ...extra });

  const a = await mkLead('Ana Paula', '(11) 95555-4444');
  freeze(T0 + 5 * 60_000);
  await engine.tick(db);
  assertEquals(sends().length, 0);                                            // pendente na Meta
  assertEquals(db.tables.AutomationRun.find((r: any) => r.contact_id === a.id).status, 'failed');
  assert(db.tables.AutomationRun[0].error.includes('não está aprovado'));

  await db.entities.MessageTemplate.update(hsm.id, { status: 'approved' });
  const b2 = await mkLead('Bia Souza', '(11) 94444-3333');
  const c = await mkLead('Caio Dias', '(11) 93333-2222', { opted_out: true });
  freeze(T0 + 10 * 60_000);
  await engine.tick(db);
  assertEquals(sends().length, 1);
  assertEquals(sends()[0].body.to, '5511944443333');
  assertEquals(db.tables.Conversation.find((x: any) => x.contact_id === b2.id).channel_type, 'whatsapp');
  const runC = db.tables.AutomationRun.find((r: any) => r.contact_id === c.id);
  assertEquals(runC.log[0].outcome, 'skip');
  freeze(T0 + 20 * 60_000);
  await engine.tick(db);
  assertEquals(sends().length, 1);                                            // nada se repete no tick seguinte
  end();
});

test('novo lead: só vale para quem chegou depois de a automação ser ativada', async () => {
  const { db } = await setup();
  const t = await addText(db, 'x');
  await addRule(db, { trigger_type: 'new_lead', activated_at: new Date(T0).toISOString(), steps: [{ id: 's', type: 'add_tag', tag: 'novo' }] });
  await db.entities.Contact.create({ clinic_id: 'C1', name: 'Antigo', type: 'lead', tags: [], history: [], created_date: new Date(T0 - 5 * H).toISOString() });
  const fresh = await db.entities.Contact.create({ clinic_id: 'C1', name: 'Recente', type: 'lead', tags: [], history: [], created_date: new Date(T0 + 60_000).toISOString() });
  freeze(T0 + 10 * 60_000);
  await engine.tick(db);
  assertEquals(db.tables.AutomationRun.length, 1);
  assertEquals(db.tables.Contact.find((c: any) => c.id === fresh.id).tags, ['novo']);
  assertEquals(db.tables.Contact[0].tags, []);
  void t; end();
});

test('pedido de saída ("PARAR") marca o contato, interrompe execuções e bloqueia novos envios', async () => {
  const { db, app } = await setup();
  const t = await addText(db, 'Oi');
  await addRule(db, { trigger_type: 'message_received', trigger_config: { scope: 'first' }, steps: [{ id: 's1', type: 'send_message', template_id: t.id, channel_mode: 'same' }, { id: 's2', type: 'wait', amount: 1, unit: 'days' }, { id: 's3', type: 'send_message', template_id: t.id, channel_mode: 'same' }] });
  await core.processWebhook(db, app, waIn('w1', 'oi'));
  assertEquals(db.tables.AutomationRun[0].status, 'waiting');
  await core.processWebhook(db, app, waIn('w2', 'PARAR', Math.floor(T0 / 1000) + 5));
  const c = db.tables.Contact[0];
  assertEquals(c.opted_out, true);
  assertEquals(db.tables.AutomationRun[0].status, 'stopped');
  assert(c.history.some((h: any) => h.event.includes('não receber')));
  freeze(T0 + 25 * H); await engine.tick(db);
  assertEquals(outs(db).length, 1);
  end();
});

test('conversa parada: dispara uma vez por última mensagem e não responde a si mesma em loop', async () => {
  const { db } = await setup();
  const wa = db.tables.MessagingChannel.find((c: any) => c.type === 'whatsapp');
  const t = await addText(db, 'Ainda por aí?');
  const rule = await addRule(db, { trigger_type: 'conversation_idle', trigger_config: { idle_mode: 'awaiting_customer', idle_minutes: 60 }, steps: [{ id: 's1', type: 'send_message', template_id: t.id, channel_mode: 'same' }] });
  const contact = await db.entities.Contact.create({ clinic_id: 'C1', name: 'Rita Lima', phone: '(11) 92222-1111', type: 'lead', tags: [], history: [] });
  const conv = await db.entities.Conversation.create({
    clinic_id: 'C1', channel_id: wa.id, channel_type: 'whatsapp', contact_id: contact.id, external_user_id: '5511922221111', status: 'open',
    last_direction: 'out', last_message_at: new Date(T0 - 2 * H).toISOString(), last_inbound_at: new Date(T0 - 3 * H).toISOString(),
  });
  await db.entities.Message.create({ clinic_id: 'C1', conversation_id: conv.id, direction: 'out', channel: 'whatsapp', sender_id: 'u1', timestamp: conv.last_message_at });
  freeze(T0); await engine.tick(db);
  assertEquals(sends().length, 1);
  freeze(T0 + 70_000); await engine.tick(db);
  assertEquals(sends().length, 1);                                            // mesma chave: não repete
  // passou mais 2h; a última mensagem é da própria automação → não conversa sozinha
  freeze(T0 + 3 * H); await engine.tick(db);
  assertEquals(sends().length, 1);
  void rule; end();
});

test('agendamento: lembrete no horário certo, uma única vez, com tarefa na data da consulta', async () => {
  const { db } = await setup();
  const patient = await db.entities.Contact.create({ clinic_id: 'C1', name: 'Lia Gomes', type: 'patient', tags: [], history: [], owner_id: 'U9' });
  await db.entities.Appointment.create({ clinic_id: 'C1', patient_id: patient.id, patient_name: 'Lia Gomes', doctor_id: 'D1', doctor_name: 'Dra. Ana', date: '2025-10-10', start_time: '14:30', status: 'confirmed' });
  await db.entities.Appointment.create({ clinic_id: 'C1', patient_id: patient.id, date: '2025-10-10', start_time: '16:00', status: 'cancelled' });
  await addRule(db, { trigger_type: 'appointment_approaching', trigger_config: { timing: 'days', days_before: 1, at_time: '09:00' }, steps: [{ id: 's1', type: 'create_task', title: 'Confirmar {{primeiro_nome}} às {{hora_consulta}}', due_in_days: 0, priority: 'high' }] });
  freeze(T0 - 30 * 60_000); await engine.tick(db);                            // 08:30: ainda não
  assertEquals(db.tables.Task?.length ?? 0, 0);
  freeze(T0 + 5 * 60_000); await engine.tick(db);                             // 09:05
  assertEquals(db.tables.Task.length, 1);
  const task = db.tables.Task[0];
  assertEquals([task.title, task.assignee_id, task.priority, task.due_date], ['Confirmar Lia às 14:30', 'D1', 'high', '2025-10-10T17:30:00.000Z']);
  freeze(T0 + 20 * 60_000); await engine.tick(db);
  assertEquals(db.tables.Task.length, 1);
  end();
});

test('mudança de etapa (evento do CRM): move, conclui tarefas da etapa anterior, cria as da nova e encadeia', async () => {
  const { db } = await setup();
  const pipe = await db.entities.Pipeline.create({ clinic_id: 'C1', name: 'Vendas', type: 'sales' });
  const [s1, s2, s3] = await Promise.all(['Novo', 'Contato', 'Proposta'].map((name, order) => db.entities.PipelineStage.create({ clinic_id: 'C1', pipeline_id: pipe.id, name, order })));
  const tplOld = await db.entities.TaskTemplate.create({ pipeline_id: pipe.id, stage_id: s1.id, title: 'Ligar' });
  await db.entities.TaskTemplate.create({ pipeline_id: pipe.id, stage_id: s2.id, title: 'Enviar proposta', due_offset_days: 2 });
  const lead = await db.entities.Contact.create({ clinic_id: 'C1', name: 'Zé', type: 'lead', tags: [], history: [], pipeline_id: pipe.id, stage_id: s1.id });
  await db.entities.Task.create({ clinic_id: 'C1', lead_id: lead.id, template_id: tplOld.id, title: 'Ligar', due_date: '2026-01-01', status: 'pending' });
  await addRule(db, { name: 'Auto-avança', trigger_type: 'stage_change', trigger_config: { stage_id: s1.id }, steps: [{ id: 's1', type: 'move_stage', stage_id: s2.id }] });
  await addRule(db, { name: 'Ao chegar em Contato', trigger_type: 'stage_change', trigger_config: { stage_id: s2.id }, steps: [{ id: 's1', type: 'add_tag', tag: 'em-contato' }] });

  const r = await engine.clientEvent(db, 'C1', { type: 'stage_change', contact_id: lead.id, stage_id: s1.id, event_id: 'x' });
  assertEquals(r.changed, true);
  const c = db.tables.Contact[0];
  assertEquals([c.stage_id, c.tags], [s2.id, ['em-contato']]);                // moveu e a regra encadeada rodou
  assertEquals(db.tables.Task.find((t: any) => t.title === 'Ligar').status, 'completed');
  assertEquals(db.tables.Task.find((t: any) => t.title === 'Enviar proposta').status, 'pending');
  assert(c.history.some((h: any) => h.event.includes('Movido para a etapa “Contato”') && h.user_name === 'Automação: Auto-avança'));
  // ciclo A→B→A não vira loop infinito
  await addRule(db, { name: 'Volta', trigger_type: 'stage_change', trigger_config: { stage_id: s2.id }, steps: [{ id: 's1', type: 'move_stage', stage_id: s1.id }] });
  await engine.clientEvent(db, 'C1', { type: 'stage_change', contact_id: lead.id, stage_id: s1.id, event_id: 'y' });
  assert(db.tables.AutomationRun.length < 20);
  void s3; end();
});

test('regra antiga (sem passos) é migrada e continua funcionando', async () => {
  const { db } = await setup();
  const lead = await db.entities.Contact.create({ clinic_id: 'C1', name: 'Zé Silva', type: 'lead', tags: [], history: [], owner_id: 'U7' });
  await db.entities.Automation.create({ clinic_id: 'C1', name: 'Antiga', enabled: true, trigger_type: 'stage_change', trigger_config: { stage_id: 'SX' }, action_type: 'create_task', action_config: { task_title: 'Ligar para o lead' }, runs: 3 });
  await engine.clientEvent(db, 'C1', { type: 'stage_change', contact_id: lead.id, stage_id: 'SX', event_id: 'z' });
  const rule = db.tables.Automation[0];
  assertEquals([rule.version, rule.action_type, rule.steps[0].type, rule.runs], [2, 'flow', 'create_task', 4]);
  assertEquals([db.tables.Task[0].title, db.tables.Task[0].assignee_id, db.tables.Task[0].lead_id], ['Ligar para o lead', 'U7', lead.id]);
  end();
});

test('envio com falha temporária tenta de novo; erro definitivo para o fluxo', async () => {
  const { db, app } = await setup();
  const t = await addText(db, 'Oi');
  await addRule(db, { trigger_type: 'message_received', trigger_config: { scope: 'any' }, steps: [{ id: 's1', type: 'send_message', template_id: t.id, channel_mode: 'same' }] });
  // a Meta pede para esperar (código 4): reagenda em 5 min
  globalThis.fetch = (async (input: any, init: any = {}) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith('/messages')) return new Response(JSON.stringify({ error: { code: 4, message: 'rate' } }), { status: 400 });
    return new Response('{}');
  }) as typeof fetch;
  await core.processWebhook(db, app, waIn('w1', 'oi'));
  let run = db.tables.AutomationRun[0];
  assertEquals([run.status, run.attempts, run.step_index], ['waiting', 1, 0]);
  assertEquals(new Date(run.next_run_at).getTime(), T0 + 5 * 60_000);
  // outro erro (usuário fora do WhatsApp: 131026) = falha definitiva
  globalThis.fetch = (async () => new Response(JSON.stringify({ error: { code: 131026, message: 'undeliverable' } }), { status: 400 })) as typeof fetch;
  freeze(T0 + 6 * 60_000); await engine.tick(db);
  run = db.tables.AutomationRun[0];
  assertEquals(run.status, 'failed');
  end();
});

test('fora do horário de envio: o passo espera abrir a janela comercial', async () => {
  const { db, app } = await setup();
  freeze(Date.parse('2025-10-09T22:00:00Z'));                                // quinta 19:00
  const t = await addText(db, 'Bom dia!');
  await addRule(db, { trigger_type: 'message_received', trigger_config: { scope: 'any' }, settings: { send_window: { enabled: true, start: '08:00', end: '18:00', days: [1, 2, 3, 4, 5] } }, steps: [{ id: 's1', type: 'send_message', template_id: t.id, channel_mode: 'same' }] });
  await core.processWebhook(db, app, waIn('w1', 'oi', Math.floor(now / 1000)));
  assertEquals(sends().length, 0);
  assertEquals(db.tables.AutomationRun[0].next_run_at, '2025-10-10T11:00:00.000Z');
  freeze(Date.parse('2025-10-10T11:01:00Z')); await engine.tick(db);
  assertEquals(sends().length, 1);
  end();
});

// =====================================================================
// modelos do WhatsApp (envio para aprovação, webhook, sincronização)
// =====================================================================
test('modelo do WhatsApp: rascunho → enviado à Meta → aprovado pelo webhook; conteúdo trava; exclusão protegida', async () => {
  const { db, app } = await setup();
  route('POST', '/message_templates', { id: 'T123', status: 'PENDING', category: 'UTILITY' });
  const row = await tpl.tplSave(db, 'C1', { kind: 'whatsapp', name: 'Lembrete de consulta', category: 'utility', language: 'pt_BR', body: 'Olá {{primeiro_nome}}, sua consulta é amanhã às {{hora_consulta}}. Responda aqui para remarcar.' });
  assertEquals(row.status, 'draft');
  const bad = await tpl.tplSave(db, 'C1', { kind: 'whatsapp', name: 'Ruim', body: '{{nome}} oi' });
  await assertRejects(() => tpl.tplSubmit(db, 'C1', bad.id), Error, 'começando');

  const sent = await tpl.tplSubmit(db, 'C1', row.id);
  assertEquals([sent.status, sent.meta_template_id], ['pending', 'T123']);
  assert(/^lembrete_de_consulta_[0-9a-f]{6}$/.test(sent.wa_name));
  const call = calls.find((c) => c.url.pathname.endsWith('/WABA1/message_templates'))!;
  assertEquals(call.body.name, sent.wa_name);
  assertEquals(call.body.parameter_format, 'named');
  await assertRejects(() => tpl.tplSubmit(db, 'C1', row.id), Error, 'já foi enviado');

  // conteúdo travado depois de enviado; o nome interno ainda muda
  const edited = await tpl.tplSave(db, 'C1', { id: row.id, name: 'Lembrete 24h', body: 'OUTRO TEXTO' });
  assertEquals([edited.name, edited.body], ['Lembrete 24h', row.body]);

  // a Meta aprova (webhook message_template_status_update, idioma com hífen)
  const payload = { object: 'whatsapp_business_account', entry: [{ id: 'WABA1', changes: [{ field: 'message_template_status_update', value: { event: 'APPROVED', message_template_id: 'T123', message_template_name: sent.wa_name, message_template_language: 'pt-BR', reason: 'NONE', message_template_category: 'UTILITY' } }] }] };
  await core.processWebhook(db, app, payload);
  assertEquals(db.tables.MessageTemplate.find((t: any) => t.id === row.id).status, 'approved');

  // usada por automação → não pode excluir
  const rule = await addRule(db, { name: 'Lembretes', trigger_type: 'new_lead', steps: [{ id: 's1', type: 'send_message', template_id: row.id }] });
  await assertRejects(() => tpl.tplDelete(db, 'C1', row.id), Error, 'Lembretes');
  await db.entities.Automation.delete(rule.id);
  route('DELETE', '/message_templates', { success: true });
  await tpl.tplDelete(db, 'C1', row.id);
  assert(!db.tables.MessageTemplate.some((t: any) => t.id === row.id));
  end();
});

test('sincronização: reprovado volta com motivo; modelo que sumiu da Meta é arquivado; nada some se a lista vier vazia', async () => {
  const { db } = await setup();
  const mk = (n: string, extra: any) => db.entities.MessageTemplate.create({ clinic_id: 'C1', name: n, kind: 'whatsapp', body: 'b', status: 'pending', wa_name: n, language: 'pt_BR', waba_id: 'WABA1', ...extra });
  const a = await mk('a_1', { meta_template_id: 'A' });
  const b2 = await mk('b_1', { meta_template_id: 'B' });
  route('GET', '/WABA1/message_templates', { data: [{ id: 'A', name: 'a_1', status: 'REJECTED', language: 'pt_BR', category: 'MARKETING', rejected_reason: 'INVALID_FORMAT' }, { id: 'Z', name: 'outro', status: 'APPROVED', language: 'pt_BR' }] });
  const r = await tpl.syncClinicTemplates(db, 'C1');
  const A = db.tables.MessageTemplate.find((t: any) => t.id === a.id);
  assertEquals([A.status, A.rejection_reason, A.category], ['rejected', 'INVALID_FORMAT', 'marketing']);
  assertEquals(db.tables.MessageTemplate.find((t: any) => t.id === b2.id).status, 'archived');
  assertEquals(r.updated, 2);
  // lista vazia (ex.: sem permissão) não arquiva nada
  const c = await mk('c_1', { meta_template_id: 'C' });
  installFetch(); route('GET', '/WABA1/message_templates', { data: [] });
  await tpl.syncClinicTemplates(db, 'C1');
  assertEquals(db.tables.MessageTemplate.find((t: any) => t.id === c.id).status, 'pending');
  end();
});

// =====================================================================
// entry: permissões e o que o navegador pode escrever
// =====================================================================
const post = (body: any) => handler(new Request('https://x/functions/meta', { method: 'POST', body: JSON.stringify({ clinic_id: 'C1', ...body }) }));
const jsonOf = async (r: Response) => ({ status: r.status, ...(await r.json()) });

test('entry: automações e mensagens exigem o módulo "Automações" (master, admin, função com permissão, sem função, outra empresa)', async () => {
  const { db } = await setup();
  const t = await addText(db, 'Oi');
  const rule = { name: 'Nova', trigger_type: 'new_lead', steps: [{ type: 'send_message', template_id: t.id }], enabled: true };
  const cases: Array<[string, any, boolean]> = [];
  await db.entities.Role.create({ id: 'R_all', clinic_id: 'C1', name: 'Função', permissions: { 'Automações': { view: true, create: true, edit: true, delete: true } } });
  await db.entities.Role.create({ id: 'R_view', clinic_id: 'C1', name: 'Função', permissions: { 'Automações': { view: true } } });
  await db.entities.Role.create({ id: 'R_other', clinic_id: 'C2', name: 'Função', permissions: { 'Automações': { create: true } } });
  await db.entities.ClinicMember.create({ organization_id: 'C1', holding_id: 'H1', user_id: 'uA', email: 'a@x', role: 'admin' });
  await db.entities.ClinicMember.create({ organization_id: 'C1', holding_id: 'H1', user_id: 'uP', email: 'p@x', role: 'user', custom_role_id: 'R_all' });
  await db.entities.ClinicMember.create({ organization_id: 'C1', holding_id: 'H1', user_id: 'uV', email: 'v@x', role: 'user', custom_role_id: 'R_view' });
  await db.entities.ClinicMember.create({ organization_id: 'C1', holding_id: 'H1', user_id: 'uN', email: 'n@x', role: 'user' });
  await db.entities.ClinicMember.create({ organization_id: 'C1', holding_id: 'H1', user_id: 'uX', email: 'x@x', role: 'user', custom_role_id: 'R_other' });
  const U = (id: string, role = 'user', clinics = ['C1']) => ({ id, email: `${id.slice(1).toLowerCase()}@x`, role, clinic_ids: clinics });
  cases.push(['master', U('uM', 'master', []), true], ['admin da empresa', U('uA'), true], ['função com permissão', U('uP'), true],
    ['função só de leitura', U('uV'), false], ['sem função', U('uN'), false], ['função de outra empresa', U('uX'), false],
    ['usuário de outra empresa', U('uA', 'user', ['C2']), false]);
  for (const [label, user, allowed] of cases) {
    __setUser(user);
    const r = await jsonOf(await post({ action: 'auto_save', ...rule }));
    assertEquals(r.ok === true, allowed, `${label}: auto_save`);
    if (!allowed) assert([403, 404].includes(r.status) || r.error, label);
  }
  // só leitura vê a pré-visualização, mas não grava mensagens
  __setUser(U('uV'));
  assertEquals((await jsonOf(await post({ action: 'tpl_save', name: 'x', body: 'y', kind: 'text' }))).ok, false);
  // sem login
  __setUser(null);
  assertEquals((await jsonOf(await post({ action: 'auto_save', ...rule }))).status, 401);
  end();
});

test('entry: evento do CRM e salvar regra inválida/ativar sem mensagem', async () => {
  const { db } = await setup();
  await db.entities.ClinicMember.create({ organization_id: 'C1', holding_id: 'H1', user_id: 'uN', email: 'n@x', role: 'user' });
  const lead = await db.entities.Contact.create({ clinic_id: 'C1', name: 'Zé', type: 'lead', tags: [], history: [] });
  await addRule(db, { trigger_type: 'stage_change', trigger_config: { stage_id: 'S1' }, steps: [{ id: 's', type: 'add_tag', tag: 'ok' }] });
  __setUser({ id: 'uN', email: 'n@x', role: 'user', clinic_ids: ['C1'] });
  const r = await jsonOf(await post({ action: 'automation_event', type: 'stage_change', contact_id: lead.id, stage_id: 'S1', event_id: 'e' }));
  assertEquals([r.ok, r.started, r.changed], [true, 1, true]);
  // usuário de outra empresa não dispara eventos nesta
  __setUser({ id: 'uN', email: 'n@x', role: 'user', clinic_ids: ['C2'] });
  assertEquals((await jsonOf(await post({ action: 'automation_event', type: 'stage_change', contact_id: lead.id, stage_id: 'S1' }))).status, 403);
  // master: regra inválida não pode ser ativada, mas pode ser salva como rascunho
  __setUser({ id: 'uM', email: 'm@x', role: 'master', clinic_ids: [] });
  const bad = await jsonOf(await post({ action: 'auto_save', name: 'Vazia', trigger_type: 'new_lead', steps: [], enabled: true }));
  assertEquals(bad.ok, false);
  const draft = await jsonOf(await post({ action: 'auto_save', name: 'Vazia', trigger_type: 'new_lead', steps: [], enabled: false }));
  assertEquals([draft.ok, draft.errors.length > 0, draft.rule.enabled], [true, true, false]);
  const tog = await jsonOf(await post({ action: 'auto_toggle', id: draft.rule.id, enabled: true }));
  assertEquals(tog.ok, false);
  // pré-visualização com dados reais e exclusão que interrompe execuções em espera
  const t = await addText(db, 'Oi {{primeiro_nome}}!');
  const pv = await jsonOf(await post({ action: 'auto_preview', contact_id: lead.id, trigger_type: 'new_lead', steps: [{ type: 'send_message', template_id: t.id }] }));
  assertEquals(pv.steps[0].text, 'Oi Zé!');
  end();
});

test('segurança: tick e manutenção NÃO são ações HTTP (só o agendador interno as chama)', async () => {
  await setup();
  // Na Base44 essas ações eram públicas (qualquer pessoa com a URL). Agora exigem sessão e,
  // mesmo logado, não existem como ação: o agendador do Worker chama engine.tick direto.
  __setUser(null);
  for (const action of ['automation_tick', 'maintenance']) {
    const res = await post({ action });
    assertEquals(res.status, 401, action);
    assertEquals((await jsonOf(res)).error, 'unauthorized', action);
  }
  __setUser({ id: 'M', email: 'm@x.com', role: 'master' });
  for (const action of ['automation_tick', 'maintenance']) {
    const r = await jsonOf(await post({ action, clinic_id: 'C1' }));
    assertEquals(r.ok, false, action);
    assert(['unknown_action', 'no_app'].includes(r.error), `${action}: ${r.error}`);
  }
  end();
});

test('engine.tick (chamado pelo agendador): só roda o que está vencido e respeita o intervalo mínimo', async () => {
  const { db } = await setup();
  const r1 = await engine.tick(db);
  assertEquals(r1.ok, true);
  const r2: any = await engine.tick(db);
  assertEquals(r2.skipped, 'throttled');
  freeze(T0 + 61_000);
  assertEquals(((await engine.tick(db)) as any).skipped, undefined);
  end();
});

test('RLS: o navegador não escreve em Automation, MessageTemplate nem AutomationRun; contatos e canais', async () => {
  const rd = async (n: string) => JSON.parse(await Deno.readTextFile(new URL(`../../../base44/entities/${n}.jsonc`, import.meta.url)));
  for (const n of ['Automation', 'MessageTemplate', 'AutomationRun', 'MessagingChannel', 'Conversation']) {
    const e = await rd(n);
    assertEquals([e.rls.create, e.rls.delete], [false, false], `${n}: create/delete`);
    if (n !== 'Conversation') assertEquals(e.rls.update, false, `${n}: update`);
    assert(e.rls.read && e.rls.read !== false, `${n}: leitura da empresa`);
  }
  const rule = await rd('Automation');
  assert(rule.properties.trigger_type.enum.includes('message_received') && rule.properties.steps);
});

// =====================================================================
// várias contas na mesma empresa / em empresas diferentes
// =====================================================================
const igAccounts: Record<string, any> = {
  TOK_A_0000000000000000: { user_id: 'IGA', username: 'clinica_a', name: 'Clínica A' },
  TOK_B_0000000000000000: { user_id: 'IGB', username: 'dra.bia', name: 'Dra. Bia' },
};
function installIgFetch() {
  globalThis.fetch = (async (input: any, init: any = {}) => {
    const url = new URL(String(input));
    const tok = String((init.headers || {}).Authorization || '').replace('Bearer ', '');
    if (url.hostname === 'graph.instagram.com' && url.pathname.endsWith('/me')) return new Response(JSON.stringify(igAccounts[tok] || {}), { status: igAccounts[tok] ? 200 : 400 });
    return new Response('{}');
  }) as typeof fetch;
}

test('várias contas do Instagram na mesma empresa: cada token vira um canal; a mesma conta não entra em duas empresas', async () => {
  const { db, app } = await setup();
  installIgFetch();
  const a = await core.connectInstagram(db, app, { ig_token: 'TOK_A_0000000000000000' });
  const b2 = await core.connectInstagram(db, app, { ig_token: 'TOK_B_0000000000000000' });
  const live = db.tables.MessagingChannel.filter((c: any) => c.clinic_id === 'C1' && c.type === 'instagram' && c.external_id.startsWith('IG') && ['IGA', 'IGB'].includes(c.external_id));
  assertEquals(live.map((c: any) => c.username).sort(), ['clinica_a', 'dra.bia']);
  assertEquals(db.tables.ChannelSecret.filter((s: any) => s.kind === 'access_token' && [a.channel.id, b2.channel.id].includes(s.owner_id)).length, 2);

  // reconectar a mesma conta atualiza o canal (não duplica) e preserva o apelido
  await core.setChannelLabel(db, 'C1', a.channel.id, '  Instagram do projeto A  ');
  await core.connectInstagram(db, app, { ig_token: 'TOK_A_0000000000000000' });
  assertEquals(db.tables.MessagingChannel.filter((c: any) => c.external_id === 'IGA').length, 1);
  assertEquals(db.tables.MessagingChannel.find((c: any) => c.external_id === 'IGA').label, 'Instagram do projeto A');

  // outra empresa tenta conectar a mesma conta: recusado
  const app2 = await db.entities.MetaApp.create({ clinic_id: 'C2', app_id: '999', verify_token: 'v', public_key: 'k2', status: 'connected' });
  await assertRejects(() => core.connectInstagram(db, app2, { ig_token: 'TOK_A_0000000000000000' }), Error, 'outra empresa');
  // ...mas contas distintas de empresas diferentes convivem
  igAccounts.TOK_C_0000000000000000 = { user_id: 'IGC', username: 'outra_empresa', name: 'Outra' };
  await core.connectInstagram(db, app2, { ig_token: 'TOK_C_0000000000000000' });
  assertEquals(db.tables.MessagingChannel.filter((c: any) => c.clinic_id === 'C2').length, 1);

  // desconectar uma conta não derruba a outra: a mensagem da conta B continua chegando
  await core.disconnectChannel(db, a.channel.id);
  installFetch(); route('GET', '/U1', { name: 'João', username: 'joao' });
  await core.processWebhook(db, app, igIn('IGB', 'mid.b1', 'oi'));
  await core.processWebhook(db, app, igIn('IGA', 'mid.a1', 'oi'));
  assertEquals(db.tables.Conversation.filter((c: any) => c.channel_id === b2.channel.id).length, 1);
  assertEquals(db.tables.Conversation.filter((c: any) => c.channel_id === a.channel.id).length, 0);
  end();
});

test('entry: só administrador dá apelido à conta; usuário comum e outra empresa não', async () => {
  const { db, igc } = await setup();
  await db.entities.ClinicMember.create({ organization_id: 'C1', holding_id: 'H1', user_id: 'uA', email: 'a@x', role: 'admin' });
  await db.entities.ClinicMember.create({ organization_id: 'C1', holding_id: 'H1', user_id: 'uN', email: 'n@x', role: 'user' });
  const call = async (u: any) => { __setUser(u); return jsonOf(await post({ action: 'set_channel_label', channel_id: igc.id, label: 'Projeto A' })); };
  assertEquals((await call({ id: 'uN', email: 'n@x', role: 'user', clinic_ids: ['C1'] })).ok, false);
  assertEquals((await call({ id: 'uA', email: 'a@x', role: 'user', clinic_ids: ['C2'] })).ok, false);
  assertEquals((await call({ id: 'uA', email: 'a@x', role: 'user', clinic_ids: ['C1'] })).ok, true);
  assertEquals(db.tables.MessagingChannel.find((c: any) => c.id === igc.id).label, 'Projeto A');
  end();
});

test('Instagram após 24 h: automação não usa a janela de 7 dias do atendimento humano', async () => {
  const { db, igc } = await setup();
  const contact = await db.entities.Contact.create({ clinic_id: 'C1', name: 'Lia', instagram: 'lia', type: 'lead', tags: [], history: [] });
  await db.entities.Conversation.create({ clinic_id: 'C1', channel_id: igc.id, channel_type: 'instagram', contact_id: contact.id, external_user_id: 'U1', status: 'open', last_inbound_at: new Date(T0 - 3 * 24 * H).toISOString() });
  const t = await addText(db, 'Oi');
  await addRule(db, { trigger_type: 'stage_change', trigger_config: { stage_id: 'S1' }, steps: [{ id: 's', type: 'send_message', template_id: t.id, channel_mode: 'same' }] });
  await engine.clientEvent(db, 'C1', { type: 'stage_change', contact_id: contact.id, stage_id: 'S1', event_id: 'q' });
  assertEquals(sends().length, 0);
  assert(db.tables.AutomationRun[0].log[0].message.includes('7 dias'));
  end();
});
