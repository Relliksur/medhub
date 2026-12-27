// Lógica da integração Meta que conversa com o banco (service role) e com a Graph API.
// Recebe sempre `b` = base44.asServiceRole, para ser testável com um banco em memória.

import {
  GRAPH_HOST, GRAPH_VERSION, IG_GRAPH_HOST, DAY,
  MetaError, buildSend, describeMetaError, extractSentId, formatPhoneBR, missingScopes,
  isWaUserId, nextStatus, normInstagram, normPhone, outType, parseWebhook, phoneVariants, previewOf,
  randomToken, serviceWindow,
} from './lib.ts';
import type {
  ChannelType, InboundMessage, OutContent, StatusEvent, WebhookEvent,
} from './lib.ts';

export class CoreError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

// Relógio (os testes das automações o controlam; em produção é Date.now).
let nowFn = () => Date.now();
export const setNow = (fn: (() => number) | null) => { nowFn = fn || (() => Date.now()); };

// Ganchos preenchidos por entry.ts (motor de automações / modelos), para core.ts não depender deles.
export const hooks: {
  onInbound?: (b: any, info: any) => Promise<void>;
  onTemplateStatus?: (b: any, app: any, value: any) => Promise<void>;
} = {};

const LEGACY_CHANNEL: Record<ChannelType, string> = {
  whatsapp: 'whatsapp', messenger: 'facebook', instagram: 'instagram',
};
const SOURCE_LABEL: Record<ChannelType, string> = {
  whatsapp: 'WhatsApp', messenger: 'Messenger', instagram: 'Instagram',
};
const MAX_MEDIA_BYTES = 20 * 1024 * 1024;

// ---------- Graph API ----------

interface GraphOpts {
  token?: string;                    // token de usuário do sistema / página / Instagram → Authorization: Bearer
  appToken?: string;                 // "APP_ID|APP_SECRET" → vai em access_token (a Graph API exige assim)
  query?: Record<string, string | number | boolean | undefined>;
  body?: Record<string, unknown>;
}

export async function graph(method: 'GET' | 'POST' | 'DELETE', host: string, path: string, opts: GraphOpts = {}) {
  const url = new URL(host + (path.startsWith('/') ? path : `/${path}`));
  for (const [k, v] of Object.entries(opts.query || {})) if (v !== undefined) url.searchParams.set(k, String(v));
  if (opts.appToken) url.searchParams.set('access_token', opts.appToken);
  const headers: Record<string, string> = {};
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  let body: string | undefined;
  if (opts.body && method !== 'GET') {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  let res: Response;
  try {
    res = await fetch(url.toString(), { method, headers, body });
  } catch (_e) {
    throw new MetaError('Não foi possível conectar à Meta agora.', 0, 0);
  }
  const text = await res.text();
  let json: any = {};
  try { json = text ? JSON.parse(text) : {}; } catch (_e) { json = { raw: text }; }
  if (!res.ok || json?.error) {
    const e = json?.error || {};
    throw new MetaError(
      String(e.error_user_msg || e.message || `HTTP ${res.status}`),
      Number(e.code) || 0, res.status, e.error_subcode ? Number(e.error_subcode) : undefined,
    );
  }
  return json;
}

const g = (path: string, opts?: GraphOpts) => graph('GET', GRAPH_HOST, `/${GRAPH_VERSION}${path}`, opts);
const gp = (path: string, opts?: GraphOpts) => graph('POST', GRAPH_HOST, `/${GRAPH_VERSION}${path}`, opts);
const ig = (path: string, opts?: GraphOpts) => graph('GET', IG_GRAPH_HOST, `/${GRAPH_VERSION}${path}`, opts);

export function metaErrorPayload(e: unknown) {
  if (e instanceof MetaError) {
    return { ok: false, error: 'meta_error', code: e.code, subcode: e.subcode, message: describeMetaError(e), raw: e.message };
  }
  return null;
}

// ---------- segredos (ChannelSecret: nunca lido pelo navegador) ----------

async function getSecret(b: any, ownerType: string, ownerId: string, kind: string) {
  const list = await b.entities.ChannelSecret.filter({ owner_type: ownerType, owner_id: ownerId, kind });
  return list[0] || null;
}

export async function setSecret(
  b: any, clinicId: string, ownerType: string, ownerId: string, kind: string, value: string, expiresAt?: string,
) {
  const cur = await getSecret(b, ownerType, ownerId, kind);
  const data: Record<string, unknown> = { value };
  if (expiresAt !== undefined) data.expires_at = expiresAt;
  if (cur) return b.entities.ChannelSecret.update(cur.id, data);
  return b.entities.ChannelSecret.create({ clinic_id: clinicId, owner_type: ownerType, owner_id: ownerId, kind, ...data });
}

async function deleteSecrets(b: any, ownerType: string, ownerId: string) {
  const list = await b.entities.ChannelSecret.filter({ owner_type: ownerType, owner_id: ownerId });
  for (const s of list) await b.entities.ChannelSecret.delete(s.id);
}

async function appSecretValue(b: any, app: any): Promise<string> {
  const s = await getSecret(b, 'app', app.id, 'app_secret');
  if (!s) throw new CoreError('no_secret', 'O App Secret ainda não foi informado.');
  return s.value;
}

async function appToken(b: any, app: any): Promise<string> {
  return `${app.app_id}|${await appSecretValue(b, app)}`;
}

async function systemToken(b: any, app: any): Promise<string> {
  const s = await getSecret(b, 'app', app.id, 'system_token');
  if (!s) throw new CoreError('no_token', 'O token do usuário do sistema ainda não foi informado.');
  return s.value;
}

export async function channelToken(b: any, ch: any, app?: any): Promise<string> {
  if (ch.type === 'whatsapp') {
    const a = app || (await b.entities.MetaApp.get(ch.meta_app_id));
    return systemToken(b, a);
  }
  const s = await getSecret(b, 'channel', ch.id, 'access_token');
  if (!s) throw new CoreError('no_token', 'Este canal está sem token. Reconecte-o em Integrações.');
  return s.value;
}

export async function getAppSecretForVerify(b: any, app: any): Promise<string | null> {
  const s = await getSecret(b, 'app', app.id, 'app_secret');
  return s ? s.value : null;
}

// Chaves que podem assinar o webhook: a do app e, se informada, a do Instagram (a Meta não documenta
// qual das duas usa no login do Instagram). A do Instagram fica em ChannelSecret com kind 'signing'.
export async function getVerifySecrets(b: any, app: any): Promise<string[]> {
  const [main, ig] = await Promise.all([getAppSecretForVerify(b, app), getSecret(b, 'app', app.id, 'signing')]);
  return [main, ig?.value].filter(Boolean) as string[];
}

// ---------- CRM (mesmas regras do sheetSync) ----------

async function getTriageTarget(b: any, clinicId: string) {
  const pipes = await b.entities.Pipeline.filter({ clinic_id: clinicId, is_triage: true });
  let pipe = pipes[0];
  if (!pipe) {
    pipe = await b.entities.Pipeline.create({
      clinic_id: clinicId, name: 'Triagem', type: 'custom', is_default: false, is_triage: true, order: -1,
    });
  }
  const stages = await b.entities.PipelineStage.filter({ pipeline_id: pipe.id });
  stages.sort((a: any, c: any) => (a.order || 0) - (c.order || 0));
  let stage = stages[0];
  if (!stage) {
    stage = await b.entities.PipelineStage.create({
      pipeline_id: pipe.id, clinic_id: clinicId, name: 'Entrada', order: 0, color: '#94a3b8',
    });
  }
  return { pipeline_id: pipe.id as string, stage_id: stage.id as string };
}

function spDateStr(d: Date): string {
  return new Date(d.getTime() - 3 * 3600 * 1000).toISOString().slice(0, 10);
}

async function findContactByPhone(b: any, clinicId: string, waId: string) {
  const variants = phoneVariants(waId);
  for (const v of variants) {
    const hit = await b.entities.Contact.filter({ clinic_id: clinicId, phone: formatPhoneBR(v) });
    const live = hit.find((c: any) => !c.deleted_at);
    if (live) return live;
  }
  // formatos digitados à mão: varre os contatos da empresa (só quando nasce uma conversa nova)
  const all = await b.entities.Contact.filter({ clinic_id: clinicId }, '-created_date', 5000);
  const set = new Set(variants);
  return all.find((c: any) => !c.deleted_at && set.has(normPhone(c.phone))) || null;
}

async function findContactByInstagram(b: any, clinicId: string, handle: string) {
  if (!handle) return null;
  const hit = await b.entities.Contact.filter({ clinic_id: clinicId, instagram: handle });
  const live = hit.find((c: any) => !c.deleted_at);
  if (live) return live;
  const all = await b.entities.Contact.filter({ clinic_id: clinicId }, '-created_date', 5000);
  return all.find((c: any) => !c.deleted_at && normInstagram(c.instagram) === handle) || null;
}

// O BSUID fica no contato: liga as mensagens de quem passou a esconder o telefone à conversa que já existia.
async function findContactByWaUserId(b: any, clinicId: string, userId: string) {
  const all = await b.entities.Contact.filter({ clinic_id: clinicId }, '-created_date', 5000);
  return all.find((c: any) => !c.deleted_at && c.custom_fields?.wa_user_id === userId) || null;
}

async function rememberWaUser(b: any, contactId: string, peer: Peer) {
  if (!peer.waUserId || !contactId) return;
  const c = await b.entities.Contact.get(contactId).catch(() => null);
  if (!c) return;
  const patch: Record<string, unknown> = {};
  if (c.custom_fields?.wa_user_id !== peer.waUserId) patch.custom_fields = { ...(c.custom_fields || {}), wa_user_id: peer.waUserId };
  if (!c.phone && !isWaUserId(peer.id)) patch.phone = formatPhoneBR(normPhone(peer.id));
  if (Object.keys(patch).length) await b.entities.Contact.update(c.id, patch);
}

export function channelLabel(ch: any): string {
  const who = ch.label || (ch.type === 'whatsapp' ? ch.display_phone : ch.username ? `@${ch.username}` : '') || ch.name || '';
  return `${SOURCE_LABEL[ch.type as ChannelType] || ''}${who ? ` · ${who}` : ''}`;
}

async function createLead(b: any, clinicId: string, ch: any, f: { name: string; phone?: string; instagram?: string }) {
  const channel = ch.type as ChannelType;
  const target = await getTriageTarget(b, clinicId);
  const payload: Record<string, unknown> = {
    clinic_id: clinicId, name: f.name || 'Contato sem nome', type: 'lead',
    pipeline_id: target.pipeline_id, stage_id: target.stage_id,
    source: SOURCE_LABEL[channel], source_channel_id: ch.id, source_channel_label: channelLabel(ch),
    entered_date: spDateStr(new Date()), status: 'active',
    tags: [], custom_fields: {},
    history: [{
      event: `Lead recebido via ${SOURCE_LABEL[channel]}`, date: new Date().toISOString(),
      details: 'Entrou na Triagem ao enviar a primeira mensagem.', user_id: null, user_name: 'Atendimento',
    }],
  };
  if (f.phone) payload.phone = formatPhoneBR(normPhone(f.phone));
  if (f.instagram) payload.instagram = f.instagram;
  return b.entities.Contact.create(payload);
}

// ---------- canais / conversas ----------

async function findChannel(b: any, cache: Map<string, any>, clinicId: string, type: ChannelType, accountId: string) {
  const key = `${type}:${accountId}`;
  if (cache.has(key)) return cache.get(key);
  let list = await b.entities.MessagingChannel.filter({ clinic_id: clinicId, type, external_id: accountId });
  if (!list[0] && type === 'instagram') {
    list = await b.entities.MessagingChannel.filter({ clinic_id: clinicId, type, alt_external_id: accountId });
  }
  const ch = list.find((c: any) => c.status !== 'disconnected') || null;
  cache.set(key, ch);
  return ch;
}

async function fetchProfile(b: any, ch: ChannelLike, peerId: string): Promise<{ name?: string; username?: string }> {
  try {
    const token = await channelToken(b, ch);
    if (ch.type === 'instagram') {
      const r = await graph('GET', IG_GRAPH_HOST, `/${GRAPH_VERSION}/${peerId}`, { token, query: { fields: 'name,username' } });
      return { name: r.name, username: r.username ? normInstagram(r.username) : undefined };
    }
    if (ch.type === 'messenger') {
      const r = await g(`/${peerId}`, { token, query: { fields: 'name' } });
      return { name: r.name };
    }
  } catch (_e) { /* perfil é opcional: a conversa funciona sem nome */ }
  return {};
}

type ChannelLike = { id: string; type: ChannelType; clinic_id: string; meta_app_id?: string };

interface Peer { id: string; name?: string; username?: string; waUserId?: string }

async function ensureConversation(b: any, ch: any, peer: Peer) {
  const peerId = peer.id;
  const byExternal = async (id: string) => (await b.entities.Conversation.filter({ channel_id: ch.id, external_user_id: id }))[0];
  let found = await byExternal(peerId);
  if (!found && peer.waUserId && peer.waUserId !== peerId) found = await byExternal(peer.waUserId);
  let known: any = null;
  if (!found && peer.waUserId) {
    known = await findContactByWaUserId(b, ch.clinic_id, peer.waUserId);
    // só reaproveita quando o telefone não veio: com telefone, a conversa certa é a daquele número
    if (known && isWaUserId(peerId)) {
      found = (await b.entities.Conversation.filter({ channel_id: ch.id, contact_id: known.id }, '-last_message_at', 1))[0];
    }
  }
  if (found) {
    await rememberWaUser(b, found.contact_id, peer);
    return found;
  }

  let profile: { name?: string; username?: string } = { name: peer.name, username: peer.username };
  if (ch.type !== 'whatsapp') profile = { ...profile, ...(await fetchProfile(b, ch, peerId)) };

  let contact: any = null;
  if (ch.type === 'whatsapp') contact = (isWaUserId(peerId) ? null : await findContactByPhone(b, ch.clinic_id, peerId)) || known;
  else if (ch.type === 'instagram') contact = await findContactByInstagram(b, ch.clinic_id, profile.username || '');
  let createdContact = false;
  if (!contact) {
    contact = await createLead(b, ch.clinic_id, ch, {
      name: profile.name || (profile.username ? `@${profile.username}` : ''),
      phone: ch.type === 'whatsapp' && !isWaUserId(peerId) ? peerId : undefined,
      instagram: ch.type === 'instagram' ? profile.username : undefined,
    });
    createdContact = true;
  }
  // lead que já existia (formulário, outra conta) e ainda não tinha origem: guarda por onde falou primeiro
  if (!createdContact && !contact.source_channel_id) {
    await b.entities.Contact.update(contact.id, { source_channel_id: ch.id, source_channel_label: channelLabel(ch) }).catch(() => null);
  }
  await rememberWaUser(b, contact.id, peer);
  const conv = await b.entities.Conversation.create({
    clinic_id: ch.clinic_id, channel_id: ch.id, channel_type: ch.type, contact_id: contact.id,
    external_user_id: peerId, display_name: profile.name || contact.name || '', username: profile.username || '',
    unread_count: 0, status: 'open',
  });

  // Duas mensagens do mesmo cliente podem chegar em paralelo e criar duas conversas. A mais antiga
  // vence; a nossa (e o lead que criamos só para ela) é descartada.
  const all = await b.entities.Conversation.filter({ channel_id: ch.id, external_user_id: peerId });
  if (all.length > 1) {
    all.sort((x: any, y: any) => String(x.created_date).localeCompare(String(y.created_date)) || String(x.id).localeCompare(String(y.id)));
    const winner = all[0];
    if (winner.id !== conv.id) {
      await b.entities.Conversation.delete(conv.id);
      if (createdContact) await b.entities.Contact.delete(contact.id).catch(() => null);
      return winner;
    }
  }
  // sinais (não gravados) para o motor de automações: primeira mensagem deste contato neste canal / lead novo
  return { ...conv, _new: true, _contactCreated: createdContact };
}

const newer = (ts: string | undefined, than: string | undefined) =>
  !than || (ts !== undefined && new Date(ts).getTime() >= new Date(than).getTime());

async function ingestMessage(b: any, ch: any, ev: InboundMessage) {
  if (ev.msg_type === 'reaction') return 'ignored';
  // sem identificador não dá para saber de quem é: juntar com outra conversa seria pior que ignorar
  if (!ev.from_id) { console.error('meta webhook: mensagem sem remetente', ev.mid); return 'ignored'; }

  const dup = async () => (await b.entities.Message.filter({ channel_id: ch.id, external_id: ev.mid }))[0];
  if (await dup()) return 'duplicate';
  // eco de mensagem enviada pelo próprio sistema: dá tempo de o envio gravar o ID antes de duplicar
  if (ev.echo) {
    await new Promise((r) => setTimeout(r, 1500));
    if (await dup()) return 'duplicate';
  }

  // Instagram: mensagem que NÓS mandamos pelo celular a quem nunca escreveu não vira contato (a prospecção encheria a
  // Triagem). Quando a pessoa responder, a conversa nasce normalmente.
  if (ev.echo && ch.type === 'instagram' && !(await b.entities.Conversation.filter({ channel_id: ch.id, external_user_id: ev.from_id }))[0]) return 'ignored';

  const conv = await ensureConversation(b, ch, { id: ev.from_id, name: ev.from_name, username: ev.from_username, waUserId: ev.wa_user_id });
  const iso = new Date(ev.ts).toISOString();
  const inbound = !ev.echo;

  const media = ev.media || ev.location ? { ...(ev.media || {}), ...(ev.location || {}) } : undefined;
  const row = await b.entities.Message.create({
    clinic_id: ch.clinic_id, contact_id: conv.contact_id, contact_name: conv.display_name || '',
    conversation_id: conv.id, channel_id: ch.id, channel: LEGACY_CHANNEL[ch.type as ChannelType],
    direction: inbound ? 'in' : 'out', body: ev.text, msg_type: ev.msg_type, media,
    external_id: ev.mid, timestamp: iso, status: inbound ? 'received' : 'sent',
    sender_name: inbound ? conv.display_name || '' : 'Enviado fora do sistema',
  });
  // o envio pode ter gravado a mesma mensagem enquanto a conversa era localizada: fica a dele, com o autor
  if (ev.echo) {
    const twin = (await b.entities.Message.filter({ channel_id: ch.id, external_id: ev.mid })).find((m: any) => m.id !== row.id);
    if (twin) { await b.entities.Message.delete(row.id); return 'duplicate'; }
  }

  const patch: Record<string, unknown> = {};
  if (newer(iso, conv.last_message_at)) {
    patch.last_message_at = iso;
    patch.last_message_preview = previewOf(ev);
    patch.last_direction = inbound ? 'in' : 'out';
  }
  if (inbound) {
    if (newer(iso, conv.last_inbound_at)) patch.last_inbound_at = iso;
    patch.unread_count = (Number(conv.unread_count) || 0) + 1;
    if (conv.status === 'closed') patch.status = 'open';
    if (!conv.display_name && ev.from_name) patch.display_name = ev.from_name;
  }
  if (Object.keys(patch).length) await b.entities.Conversation.update(conv.id, patch);
  if (inbound && newer(iso, ch.last_inbound_at)) {
    await b.entities.MessagingChannel.update(ch.id, { last_inbound_at: iso });
    ch.last_inbound_at = iso;
  }
  if (inbound && hooks.onInbound) {
    // automações nunca podem derrubar o recebimento: a mensagem já está gravada
    try {
      await hooks.onInbound(b, {
        channel: ch, conversation: { ...conv, ...patch }, contact_id: conv.contact_id, mid: ev.mid, text: ev.text || '',
        msg_type: ev.msg_type, ts: ev.ts, createdContact: !!conv._contactCreated, createdConversation: !!conv._new,
      });
    } catch (e) { console.error('automation inbound error:', (e as Error)?.message); }
  }
  return 'created';
}

async function applyStatus(b: any, ch: any, ev: StatusEvent) {
  if (ev.mid) {
    const m = (await b.entities.Message.filter({ channel_id: ch.id, external_id: ev.mid }))[0];
    if (m && m.direction === 'out') {
      const next = nextStatus(m.status, ev.status);
      if (next) {
        const patch: Record<string, unknown> = { status: next };
        if (next === 'failed' && ev.error) patch.error = ev.error;
        await b.entities.Message.update(m.id, patch);
      }
      return 'updated';
    }
    if (!ev.watermark) return 'unknown';
  }
  // Messenger: "tudo até esta data foi entregue/lido"
  if (ev.watermark && ev.peer_id) {
    const conv = (await b.entities.Conversation.filter({ channel_id: ch.id, external_user_id: ev.peer_id }))[0];
    if (!conv) return 'unknown';
    const msgs = await b.entities.Message.filter({ conversation_id: conv.id, direction: 'out' }, '-timestamp', 50);
    for (const m of msgs) {
      if (new Date(m.timestamp).getTime() > ev.watermark) continue;
      const next = nextStatus(m.status, ev.status);
      if (next) await b.entities.Message.update(m.id, { status: next });
    }
    return 'updated';
  }
  return 'unknown';
}

export async function processWebhook(b: any, app: any, payload: any) {
  const events: WebhookEvent[] = parseWebhook(payload);
  const cache = new Map<string, any>();
  const out = { events: events.length, created: 0, duplicates: 0, statuses: 0, ignored: 0, errors: 0 };
  for (const ev of events) {
    try {
      if (ev.kind === 'template_status') {
        if (hooks.onTemplateStatus) await hooks.onTemplateStatus(b, app, ev.value);
        out.statuses++;
        continue;
      }
      const ch = await findChannel(b, cache, app.clinic_id, ev.channel, ev.account_id);
      if (!ch) { out.ignored++; continue; }
      if (ev.kind === 'message') {
        const r = await ingestMessage(b, ch, ev);
        if (r === 'created') out.created++;
        else if (r === 'duplicate') out.duplicates++;
        else out.ignored++;
      } else {
        await applyStatus(b, ch, ev);
        out.statuses++;
      }
    } catch (e) {
      out.errors++;
      console.error('meta webhook event error:', (e as Error)?.message);
    }
  }
  return out;
}

// ---------- envio ----------

export interface SendInput {
  conversation_id: string;
  text?: string;
  attachment?: OutContent['attachment'];
  template?: OutContent['template'] & { preview?: string };
  sender?: { id?: string; name?: string };
  automation?: { id: string; name: string };
}

async function loadConversation(b: any, id: string) {
  const conv = id ? await b.entities.Conversation.get(id).catch(() => null) : null;
  if (!conv) throw new CoreError('not_found', 'Conversa não encontrada.');
  return conv;
}

export const humanAgentOn = (app: any) => app?.token_info?.human_agent === true;

export async function sendOnConversation(b: any, conv: any, input: Omit<SendInput, 'conversation_id'>) {
  const ch = await b.entities.MessagingChannel.get(conv.channel_id).catch(() => null);
  if (!ch || ch.status === 'disconnected') throw new CoreError('channel_off', 'O canal desta conversa está desconectado.');

  const content: OutContent = { text: (input.text || '').trim() };
  if (input.attachment?.url) content.attachment = input.attachment;
  if (input.template?.name) content.template = input.template;
  if (!content.text && !content.attachment && !content.template) throw new CoreError('empty', 'Escreva uma mensagem.');
  if (content.template && ch.type !== 'whatsapp') throw new CoreError('no_templates', 'Modelos só existem no WhatsApp.');

  let win = serviceWindow(ch.type, conv.last_inbound_at, nowFn());
  // a extensão de 7 dias é só para gente respondendo, nunca para automação
  if (win.mode === 'closed' && !input.automation && humanAgentOn(await b.entities.MetaApp.get(ch.meta_app_id).catch(() => null))) {
    win = serviceWindow(ch.type, conv.last_inbound_at, nowFn(), true);
  }
  if (!content.template && !win.open) {
    throw new CoreError(
      win.mode === 'template_only' ? 'window_template' : 'window_closed',
      win.mode === 'template_only'
        ? 'Passaram mais de 24 horas desde a última mensagem do cliente. No WhatsApp só é possível enviar um modelo aprovado.'
        : 'A janela de resposta de 24 horas se encerrou. Aguarde o cliente escrever de novo.',
    );
  }

  const token = await channelToken(b, ch);
  const req = buildSend(ch.type, { account_id: ch.external_id, to: conv.external_user_id }, content, win);
  const res = await graph('POST', req.host, req.path, { token, body: req.body });
  const mid = extractSentId(ch.type, res);

  const now = new Date().toISOString();
  const type = outType(content);
  const body = content.template ? (input.template?.preview || `Modelo: ${content.template.name}`) : content.text || '';
  const data = {
    clinic_id: conv.clinic_id, contact_id: conv.contact_id, contact_name: conv.display_name || '',
    conversation_id: conv.id, channel_id: ch.id, channel: LEGACY_CHANNEL[ch.type as ChannelType],
    direction: 'out', body, msg_type: type,
    media: content.attachment ? { url: content.attachment.url, filename: content.attachment.filename } : undefined,
    external_id: mid || undefined, timestamp: now, status: 'sent',
    sender_id: input.sender?.id, sender_name: input.sender?.name,
    automation_id: input.automation?.id, automation_name: input.automation?.name,
  };
  // o eco (Messenger/Instagram) pode chegar antes desta linha: completa a mensagem em vez de duplicar
  const echoed = mid && ch.type !== 'whatsapp' ? (await b.entities.Message.filter({ channel_id: ch.id, external_id: mid }))[0] : null;
  const msg = echoed ? await b.entities.Message.update(echoed.id, data) : await b.entities.Message.create(data);
  await b.entities.Conversation.update(conv.id, {
    last_message_at: now, last_message_preview: previewOf({ msg_type: type, text: body }), last_direction: 'out',
    unread_count: 0,
  });
  return msg;
}

export async function sendMessage(b: any, input: SendInput) {
  const conv = await loadConversation(b, input.conversation_id);
  return sendOnConversation(b, conv, input);
}

// Primeira mensagem a um lead do CRM (WhatsApp, fora da janela → exige modelo aprovado).
export async function startConversation(
  b: any, input: { channel_id: string; contact_id: string; template: SendInput['template']; sender?: SendInput['sender']; automation?: SendInput['automation'] },
) {
  const ch = await b.entities.MessagingChannel.get(input.channel_id).catch(() => null);
  if (!ch || ch.status === 'disconnected') throw new CoreError('channel_off', 'Canal desconectado.');
  if (ch.type !== 'whatsapp') throw new CoreError('wa_only', 'Só o WhatsApp permite iniciar uma conversa. No Messenger e no Instagram o cliente precisa escrever primeiro.');
  const contact = await b.entities.Contact.get(input.contact_id).catch(() => null);
  if (!contact || contact.clinic_id !== ch.clinic_id) throw new CoreError('not_found', 'Contato não encontrado.');
  const digits = normPhone(contact.phone);
  if (digits.length < 10) throw new CoreError('no_phone', 'Este contato não tem telefone válido.');
  const waId = '55' + digits;

  let conv = (await b.entities.Conversation.filter({ channel_id: ch.id, external_user_id: waId }))[0];
  if (!conv) {
    for (const v of phoneVariants(digits)) {
      conv = (await b.entities.Conversation.filter({ channel_id: ch.id, external_user_id: '55' + v }))[0];
      if (conv) break;
    }
  }
  if (!conv) {
    conv = await b.entities.Conversation.create({
      clinic_id: ch.clinic_id, channel_id: ch.id, channel_type: 'whatsapp', contact_id: contact.id,
      external_user_id: waId, display_name: contact.name || '', unread_count: 0, status: 'open',
    });
  }
  const msg = await sendOnConversation(b, conv, { template: input.template, sender: input.sender, automation: input.automation });
  return { conversation_id: conv.id, message: msg };
}

export async function markRead(b: any, conversationId: string) {
  const conv = await loadConversation(b, conversationId);
  if (Number(conv.unread_count) > 0) await b.entities.Conversation.update(conv.id, { unread_count: 0 });
  // recibo de leitura para o cliente (melhor esforço: nunca falha a ação)
  try {
    const ch = await b.entities.MessagingChannel.get(conv.channel_id);
    if (!ch || ch.status !== 'connected') return;
    const token = await channelToken(b, ch);
    if (ch.type === 'whatsapp') {
      const last = (await b.entities.Message.filter({ conversation_id: conv.id, direction: 'in' }, '-timestamp', 1))[0];
      if (last?.external_id) {
        await gp(`/${ch.external_id}/messages`, {
          token, body: { messaging_product: 'whatsapp', status: 'read', message_id: last.external_id },
        });
      }
    } else if (new Date(conv.last_inbound_at || 0).getTime() > Date.now() - DAY) {
      const host = ch.type === 'instagram' ? IG_GRAPH_HOST : GRAPH_HOST;
      await graph('POST', host, `/${GRAPH_VERSION}/${ch.external_id}/messages`, {
        token, body: { recipient: { id: conv.external_user_id }, sender_action: 'mark_seen' },
      });
    }
  } catch (_e) { /* ignore */ }
}

export async function listTemplates(b: any, channelId: string) {
  const ch = await b.entities.MessagingChannel.get(channelId).catch(() => null);
  if (!ch || ch.type !== 'whatsapp') throw new CoreError('wa_only', 'Modelos só existem no WhatsApp.');
  if (!ch.waba_id) throw new CoreError('no_waba', 'Canal sem conta do WhatsApp Business associada.');
  const token = await channelToken(b, ch);
  const r = await g(`/${ch.waba_id}/message_templates`, {
    token, query: { fields: 'name,language,status,category,components', limit: 100 },
  });
  return (r.data || [])
    .filter((t: any) => t.status === 'APPROVED')
    .map((t: any) => ({ name: t.name, language: t.language, category: t.category, components: t.components || [] }));
}

// ---------- mídia (baixa da Meta uma vez e guarda em armazenamento privado) ----------

export const STORAGE_OFF_MSG = 'O armazenamento de arquivos ainda não foi ativado neste sistema: imagens, áudios e documentos não abrem aqui. Veja o arquivo no aplicativo do celular.';
export const mediaStorageOn = (b: any): boolean => b.integrations?.Core?.available !== false;

export async function resolveMedia(b: any, messageId: string) {
  const msg = await b.entities.Message.get(messageId).catch(() => null);
  if (!msg) throw new CoreError('not_found', 'Mensagem não encontrada.');
  const media = msg.media || {};
  const sign = async (uri: string) =>
    (await b.integrations.Core.CreateFileSignedUrl({ file_uri: uri, expires_in: 3600 })).signed_url as string;

  if (!mediaStorageOn(b)) throw new CoreError('storage_unavailable', STORAGE_OFF_MSG);
  if (media.file_uri) return { url: await sign(media.file_uri), mime: media.mime };

  const ch = msg.channel_id ? await b.entities.MessagingChannel.get(msg.channel_id).catch(() => null) : null;
  let download = media.url as string | undefined;
  let headers: Record<string, string> = {};
  let mime = media.mime as string | undefined;
  if (media.id && ch?.type === 'whatsapp') {
    const token = await channelToken(b, ch);
    const meta = await g(`/${media.id}`, { token });
    download = meta.url;
    mime = meta.mime_type || mime;
    headers = { Authorization: `Bearer ${token}` };
  }
  if (!download) throw new CoreError('no_media', 'Esta mensagem não tem arquivo para baixar.');

  let res: Response;
  try { res = await fetch(download, { headers }); } catch (_e) {
    throw new CoreError('download', 'Não foi possível baixar o arquivo da Meta.');
  }
  if (!res.ok) throw new CoreError('expired', 'O arquivo expirou na Meta e não está mais disponível.');
  const blob = await res.blob();
  if (blob.size > MAX_MEDIA_BYTES) return { url: download, mime, external: true, too_large: true };
  const type = blob.type || mime || 'application/octet-stream';
  const name = media.filename || `${msg.msg_type || 'arquivo'}-${messageId}`;
  const { file_uri } = await b.integrations.Core.UploadPrivateFile({ file: new File([blob], name, { type }) });
  await b.entities.Message.update(msg.id, { media: { ...media, file_uri, mime: type } });
  return { url: await sign(file_uri), mime: type };
}

// ---------- configuração do app ----------

export async function getAppByClinic(b: any, clinicId: string) {
  return (await b.entities.MetaApp.filter({ clinic_id: clinicId }))[0] || null;
}

export function publicApp(app: any, extra: Record<string, unknown> = {}) {
  if (!app) return null;
  return {
    id: app.id, app_id: app.app_id, app_name: app.app_name, status: app.status,
    public_key: app.public_key, verify_token: app.verify_token,
    webhook_subscribed: !!app.webhook_subscribed, last_error: app.last_error || '',
    token_info: app.token_info || null, human_agent: humanAgentOn(app), last_webhook_at: app.last_webhook_at || null, ...extra,
  };
}

export async function saveApp(
  b: any, clinicId: string, input: { app_id: string; app_secret?: string; app_name?: string; ig_app_secret?: string },
) {
  const appId = String(input.app_id || '').replace(/\D/g, '');
  if (appId.length < 8) throw new CoreError('bad_app_id', 'O App ID é um número (15 a 16 dígitos). Copie-o em Configurações do app → Básico.');

  const other = (await b.entities.MetaApp.filter({ app_id: appId })).find((a: any) => a.clinic_id !== clinicId);
  if (other) throw new CoreError('app_in_use', 'Este app já está conectado a outra empresa. Cada empresa precisa do seu próprio app da Meta.');

  let app = await getAppByClinic(b, clinicId);
  const secretIn = String(input.app_secret || '').trim();
  const igSecret = String(input.ig_app_secret || '').trim();
  if (igSecret && !/^[a-z0-9]{20,}$/i.test(igSecret)) {
    throw new CoreError('bad_ig_secret', 'A chave secreta do Instagram parece incompleta (só letras e números, cerca de 32). Copie-a de novo na configuração da API do Instagram.');
  }
  const existing = app ? await getSecret(b, 'app', app.id, 'app_secret') : null;
  const secret = secretIn || existing?.value || '';
  if (!secret) throw new CoreError('no_secret', 'Informe o App Secret (Configurações do app → Básico → Chave secreta do app).');

  // valida App ID + App Secret perguntando à Meta quem é esse app
  let name = input.app_name || '';
  try {
    const r = await graph('GET', GRAPH_HOST, `/${GRAPH_VERSION}/${appId}`, {
      appToken: `${appId}|${secret}`, query: { fields: 'id,name' },
    });
    name = r.name || name;
  } catch (e) {
    if (e instanceof MetaError) {
      throw new CoreError('invalid_app', 'A Meta não reconheceu esse App ID com esse App Secret. Confira os dois valores e tente de novo.');
    }
    throw e;
  }

  if (!app) {
    app = await b.entities.MetaApp.create({
      clinic_id: clinicId, app_id: appId, app_name: name, status: 'draft',
      verify_token: randomToken(16), public_key: randomToken(12),
      webhook_subscribed: false,
    });
  } else if (app.app_id !== appId) {
    // a chave do Instagram é do app anterior
    const old = await getSecret(b, 'app', app.id, 'signing');
    if (old) await b.entities.ChannelSecret.delete(old.id);
    app = await b.entities.MetaApp.update(app.id, { app_id: appId, app_name: name, webhook_subscribed: false, status: 'draft' });
  } else {
    app = await b.entities.MetaApp.update(app.id, { app_name: name });
  }
  await setSecret(b, clinicId, 'app', app.id, 'app_secret', secret);
  if (igSecret) await setSecret(b, clinicId, 'app', app.id, 'signing', igSecret);
  return app;
}

export async function setHumanAgent(b: any, app: any, enabled: boolean) {
  return b.entities.MetaApp.update(app.id, { token_info: { ...(app.token_info || {}), human_agent: enabled } });
}

export async function saveSystemToken(b: any, app: any, token: string) {
  const t = String(token || '').trim();
  if (t.length < 20) throw new CoreError('bad_token', 'Cole o token completo gerado para o usuário do sistema.');
  const secret = await appSecretValue(b, app);
  let info: any;
  try {
    info = (await g('/debug_token', { appToken: `${app.app_id}|${secret}`, query: { input_token: t } })).data;
  } catch (e) {
    if (e instanceof MetaError) throw new CoreError('bad_token', 'A Meta não aceitou esse token. Gere-o de novo no usuário do sistema.');
    throw e;
  }
  if (!info?.is_valid) throw new CoreError('bad_token', 'Token inválido ou expirado. Gere um novo token do usuário do sistema.');
  if (String(info.app_id) !== String(app.app_id)) {
    throw new CoreError('wrong_app', 'Esse token foi gerado para outro app. No usuário do sistema, escolha o app que você conectou aqui antes de gerar o token.');
  }
  const scopes: string[] = info.scopes || [];
  const missing = missingScopes(scopes);
  await setSecret(b, app.clinic_id, 'app', app.id, 'system_token', t,
    info.expires_at ? new Date(info.expires_at * 1000).toISOString() : '');
  const summary = {
    type: info.type, never_expires: !info.expires_at, expires_at: info.expires_at ? new Date(info.expires_at * 1000).toISOString() : null,
    scopes, missing_scopes: missing,
  };
  await b.entities.MetaApp.update(app.id, { token_info: { ...summary, human_agent: humanAgentOn(app) }, status: 'connected', last_error: '' });
  return summary;
}

// message_echoes: respostas dadas pelo celular também aparecem no Atendimento.
const IG_FIELDS = 'messages,message_echoes,messaging_seen,messaging_postbacks';

// Registra o webhook em nível de app: um único endereço recebe WhatsApp, Messenger e Instagram.
export async function registerWebhook(b: any, app: any, callbackUrl: string) {
  const secret = await appSecretValue(b, app);
  const token = `${app.app_id}|${secret}`;
  const plan: Array<{ object: string; fields: string }> = [
    { object: 'whatsapp_business_account', fields: 'messages,message_template_status_update' },
    { object: 'page', fields: 'messages,messaging_postbacks,message_echoes,message_deliveries,message_reads' },
    { object: 'instagram', fields: IG_FIELDS },
  ];
  const results: Array<{ object: string; ok: boolean; message?: string }> = [];
  for (const p of plan) {
    try {
      await gp(`/${app.app_id}/subscriptions`, {
        appToken: token,
        query: { object: p.object, callback_url: callbackUrl, verify_token: app.verify_token, fields: p.fields, include_values: 'true' },
      });
      results.push({ object: p.object, ok: true });
    } catch (e) {
      results.push({ object: p.object, ok: false, message: describeMetaError(e as MetaError) });
    }
  }
  const all = results.every((r) => r.ok);
  await b.entities.MetaApp.update(app.id, {
    webhook_subscribed: all, last_error: all ? '' : results.filter((r) => !r.ok).map((r) => `${r.object}: ${r.message}`).join(' | ').slice(0, 500),
  });
  return results;
}

// ---------- descoberta de contas ----------

// Com permissão para "tudo", a Meta não lista as contas no token: procura pelas empresas que ele enxerga.
async function wabasByBusiness(token: string, seed: string[], warnings: string[]): Promise<string[]> {
  const businesses = new Set(seed);
  try {
    for (const x of (await g('/me/businesses', { token, query: { fields: 'id', limit: 50 } })).data || []) businesses.add(String(x.id));
  } catch (e) { warnings.push(`Empresas do token: ${describeMetaError(e as MetaError)}`); }
  const ids: string[] = [];
  for (const id of businesses) {
    for (const edge of ['owned_whatsapp_business_accounts', 'client_whatsapp_business_accounts']) {
      try {
        for (const w of (await g(`/${id}/${edge}`, { token, query: { fields: 'id', limit: 50 } })).data || []) ids.push(String(w.id));
      } catch (e) { if (edge.startsWith('owned')) warnings.push(`Empresa ${id}: ${describeMetaError(e as MetaError)}`); }
    }
  }
  return ids;
}

export async function discover(b: any, app: any, input: { waba_id?: string } = {}) {
  const manual = String(input.waba_id || '').replace(/\D/g, '');
  if (input.waba_id && manual.length < 8) {
    throw new CoreError('bad_waba_id', 'O ID da conta do WhatsApp Business é só número (cerca de 15 dígitos). Copie-o em Configurações do negócio → Contas → Contas do WhatsApp.');
  }
  const secret = await appSecretValue(b, app);
  const token = await systemToken(b, app);
  const dbg = (await g('/debug_token', { appToken: `${app.app_id}|${secret}`, query: { input_token: token } })).data || {};
  if (!dbg.is_valid) throw new CoreError('bad_token', 'O token do usuário do sistema não é mais válido. Gere outro.');

  const granular: Array<{ scope: string; target_ids?: string[] }> = dbg.granular_scopes || [];
  const targets = (scope: string) => granular.filter((x) => x.scope === scope).flatMap((x) => x.target_ids || []);
  const warnings: string[] = [];

  const channels = await b.entities.MessagingChannel.filter({ clinic_id: app.clinic_id });
  const live = channels.filter((c: any) => c.status !== 'disconnected');
  let listed = targets('whatsapp_business_management');
  if (!listed.length) listed = await wabasByBusiness(token, targets('business_management'), warnings);
  const wabaIds = [...new Set([...listed, ...live.map((c: any) => c.waba_id).filter(Boolean), ...(manual ? [manual] : [])].map(String))];
  const wabas: any[] = [];
  for (const id of wabaIds) {
    try {
      const w = await g(`/${id}`, { token, query: { fields: 'id,name,currency' } });
      const ph = await g(`/${id}/phone_numbers`, {
        token, query: { fields: 'id,display_phone_number,verified_name,quality_rating,status,platform_type,code_verification_status', limit: 50 },
      });
      wabas.push({ id: w.id, name: w.name, currency: w.currency, phones: ph.data || [] });
    } catch (e) {
      warnings.push(`WhatsApp ${id}: ${describeMetaError(e as MetaError)}`);
    }
  }

  const pageIds = new Set<string>([...targets('pages_messaging'), ...targets('pages_show_list')]);
  try {
    const acc = await g('/me/accounts', { token, query: { fields: 'id', limit: 50 } });
    for (const p of acc.data || []) pageIds.add(String(p.id));
  } catch (_e) { /* tokens de usuário do sistema nem sempre listam; os alvos do token bastam */ }
  const pages: any[] = [];
  for (const id of pageIds) {
    try {
      const p = await g(`/${id}`, { token, query: { fields: 'id,name,instagram_business_account{id,username}' } });
      pages.push({ id: p.id, name: p.name, instagram: p.instagram_business_account || null });
    } catch (e) {
      warnings.push(`Página ${id}: ${describeMetaError(e as MetaError)}`);
    }
  }

  return {
    token: {
      type: dbg.type, never_expires: !dbg.expires_at,
      scopes: dbg.scopes || [], missing_scopes: missingScopes(dbg.scopes || []),
    },
    wabas, pages, warnings,
    connected: live.map((c: any) => ({ type: c.type, external_id: c.external_id })),
  };
}

// ---------- conexão de canais ----------

async function upsertChannel(b: any, clinicId: string, app: any, data: Record<string, unknown>) {
  const type = data.type as string;
  const externalId = data.external_id as string;
  const taken = (await b.entities.MessagingChannel.filter({ type, external_id: externalId }))
    .find((c: any) => c.clinic_id !== clinicId && c.status !== 'disconnected');
  if (taken) throw new CoreError('channel_in_use', 'Este canal já está conectado a outra empresa.');
  const cur = (await b.entities.MessagingChannel.filter({ clinic_id: clinicId, type, external_id: externalId }))[0];
  const row = { ...data, clinic_id: clinicId, meta_app_id: app.id, status: 'connected', last_error: '' };
  return cur ? b.entities.MessagingChannel.update(cur.id, row) : b.entities.MessagingChannel.create(row);
}

export async function connectWhatsApp(b: any, app: any, input: { waba_id: string; phone_number_id: string }) {
  const token = await systemToken(b, app);
  const wabaId = String(input.waba_id || '');
  const phoneId = String(input.phone_number_id || '');
  const list = await g(`/${wabaId}/phone_numbers`, {
    token, query: { fields: 'id,display_phone_number,verified_name,status,platform_type,quality_rating', limit: 50 },
  });
  const phone = (list.data || []).find((p: any) => String(p.id) === phoneId);
  if (!phone) throw new CoreError('not_found', 'Esse número não pertence à conta do WhatsApp Business informada.');
  await gp(`/${wabaId}/subscribed_apps`, { token });
  const channel = await upsertChannel(b, app.clinic_id, app, {
    type: 'whatsapp', external_id: phoneId, waba_id: wabaId, name: phone.verified_name || phone.display_phone_number,
    display_phone: phone.display_phone_number,
  });
  return { channel, phone, registered: phone.platform_type === 'CLOUD_API' && phone.status === 'CONNECTED' };
}

export async function whatsappRegistration(
  b: any, app: any, input: { phone_number_id: string; step: 'request_code' | 'verify_code' | 'register'; code?: string; pin?: string },
) {
  const token = await systemToken(b, app);
  const id = String(input.phone_number_id || '');
  if (input.step === 'request_code') {
    try {
      await gp(`/${id}/request_code`, { token, body: { code_method: 'SMS', language: 'pt_BR' } });
    } catch (e) {
      // 136024: número já verificado (ex.: no WhatsApp Manager) → falta só o PIN
      if (!(e instanceof MetaError && e.code === 136024)) throw e;
      return { code_verification_status: 'VERIFIED' };
    }
  } else if (input.step === 'verify_code') {
    const code = String(input.code || '').replace(/\D/g, '');
    if (code.length !== 6) throw new CoreError('bad_code', 'O código recebido por SMS tem 6 dígitos.');
    await gp(`/${id}/verify_code`, { token, body: { code } });
  } else {
    const pin = String(input.pin || '').replace(/\D/g, '');
    if (pin.length !== 6) throw new CoreError('bad_pin', 'O PIN de verificação em duas etapas tem 6 dígitos. Crie um e guarde-o.');
    await gp(`/${id}/register`, { token, body: { messaging_product: 'whatsapp', pin } });
  }
  const info = await g(`/${id}`, { token, query: { fields: 'status,platform_type,code_verification_status,display_phone_number' } });
  return info;
}

export async function connectMessenger(b: any, app: any, input: { page_id: string }) {
  const token = await systemToken(b, app);
  const pageId = String(input.page_id || '');
  const page = await g(`/${pageId}`, { token, query: { fields: 'id,name,access_token,instagram_business_account{id,username}' } });
  if (!page.access_token) {
    throw new CoreError('no_page_token', 'A Meta não devolveu o token da Página. No usuário do sistema, adicione esta Página como ativo com controle total.');
  }
  await gp(`/${pageId}/subscribed_apps`, {
    token: page.access_token,
    body: { subscribed_fields: 'messages,messaging_postbacks,message_echoes,message_deliveries,message_reads' },
  });
  const channel = await upsertChannel(b, app.clinic_id, app, {
    type: 'messenger', external_id: pageId, page_id: pageId, name: page.name,
  });
  await setSecret(b, app.clinic_id, 'channel', channel.id, 'access_token', page.access_token);
  return { channel, page: { id: page.id, name: page.name } };
}

export async function connectInstagram(b: any, app: any, input: { ig_token: string }) {
  const tok = String(input.ig_token || '').trim();
  if (tok.length < 20) throw new CoreError('bad_token', 'Cole o token gerado em "Gerar token" na configuração da API do Instagram.');
  let me: any;
  try {
    me = await graph('GET', IG_GRAPH_HOST, `/${GRAPH_VERSION}/me`, {
      token: tok, query: { fields: 'user_id,username,name,account_type,profile_picture_url' },
    });
  } catch (e) {
    if (e instanceof MetaError) throw new CoreError('bad_token', `O Instagram não aceitou o token. ${describeMetaError(e)}`);
    throw e;
  }
  const igId = String(me.user_id || me.id || '');
  if (!igId) throw new CoreError('bad_token', 'Não foi possível identificar a conta do Instagram por esse token.');
  await graph('POST', IG_GRAPH_HOST, `/${GRAPH_VERSION}/${igId}/subscribed_apps`, {
    token: tok, query: { subscribed_fields: IG_FIELDS },
  });
  const expires = new Date(Date.now() + 60 * DAY).toISOString();
  const channel = await upsertChannel(b, app.clinic_id, app, {
    type: 'instagram', external_id: igId, alt_external_id: me.id && String(me.id) !== igId ? String(me.id) : undefined,
    name: me.name || me.username, username: me.username ? normInstagram(me.username) : undefined,
    profile_picture: me.profile_picture_url, token_expires_at: expires,
  });
  await setSecret(b, app.clinic_id, 'channel', channel.id, 'access_token', tok, expires);
  return { channel, account: { id: igId, username: me.username, name: me.name, account_type: me.account_type } };
}

export async function disconnectChannel(b: any, channelId: string) {
  const ch = await b.entities.MessagingChannel.get(channelId).catch(() => null);
  if (!ch) throw new CoreError('not_found', 'Canal não encontrado.');
  await b.entities.MessagingChannel.update(ch.id, { status: 'disconnected' });
  if (ch.type !== 'whatsapp') await deleteSecrets(b, 'channel', ch.id);
  return ch;
}

// ---------- manutenção agendada ----------

const MAINTENANCE_THROTTLE_MS = 20 * 60 * 1000;
const IG_REFRESH_AFTER_MS = 7 * DAY;

export async function maintenance(b: any) {
  const apps = await b.entities.MetaApp.list();
  const summary: Record<string, unknown>[] = [];
  for (const app of apps) {
    const last = app.last_maintenance_at ? new Date(app.last_maintenance_at).getTime() : 0;
    if (Date.now() - last < MAINTENANCE_THROTTLE_MS) continue;
    const row: Record<string, unknown> = { app: app.id };
    try {
      await b.entities.MetaApp.update(app.id, { last_maintenance_at: new Date().toISOString() });
      const channels = (await b.entities.MessagingChannel.filter({ meta_app_id: app.id })).filter((c: any) => c.status !== 'disconnected');

      // 1) token do usuário do sistema ainda vale?
      const sys = await getSecret(b, 'app', app.id, 'system_token');
      if (sys) {
        try {
          const dbg = (await g('/debug_token', { appToken: await appToken(b, app), query: { input_token: sys.value } })).data || {};
          const ok = !!dbg.is_valid;
          row.system_token_valid = ok;
          await b.entities.MetaApp.update(app.id, {
            status: ok ? 'connected' : 'error',
            last_error: ok ? '' : 'O token do usuário do sistema expirou ou foi revogado. Gere um novo em Integrações → Meta.',
          });
          for (const c of channels.filter((x: any) => x.type !== 'instagram')) {
            await b.entities.MessagingChannel.update(c.id, {
              status: ok ? 'connected' : 'error', last_error: ok ? '' : 'Token do app inválido.',
            });
          }
        } catch (e) { row.system_token_error = String((e as Error).message).slice(0, 120); }
      }

      // 2) tokens do Instagram duram 60 dias: renova semanalmente
      for (const c of channels.filter((x: any) => x.type === 'instagram')) {
        const s = await getSecret(b, 'channel', c.id, 'access_token');
        if (!s) continue;
        const age = Date.now() - new Date(s.updated_date || s.created_date || 0).getTime();
        if (age < IG_REFRESH_AFTER_MS) continue;
        try {
          const r = await graph('GET', IG_GRAPH_HOST, '/refresh_access_token', {
            query: { grant_type: 'ig_refresh_token', access_token: s.value },
          });
          const expires = new Date(Date.now() + (Number(r.expires_in) || 60 * 86400) * 1000).toISOString();
          await setSecret(b, c.clinic_id, 'channel', c.id, 'access_token', r.access_token || s.value, expires);
          await b.entities.MessagingChannel.update(c.id, { token_expires_at: expires, status: 'connected', last_error: '' });
          row.instagram_refreshed = ((row.instagram_refreshed as number) || 0) + 1;
        } catch (e) {
          await b.entities.MessagingChannel.update(c.id, {
            status: 'error', last_error: `Não foi possível renovar o token do Instagram: ${describeMetaError(e as MetaError)}`.slice(0, 300),
          });
        }
      }
    } catch (e) {
      row.error = String((e as Error).message).slice(0, 120);
    }
    summary.push(row);
  }
  return { ok: true, checked: summary.length, summary };
}

export async function secretFlags(b: any, app: any) {
  const [s, t, i] = await Promise.all([
    getSecret(b, 'app', app.id, 'app_secret'),
    getSecret(b, 'app', app.id, 'system_token'),
    getSecret(b, 'app', app.id, 'signing'),
  ]);
  return { has_secret: !!s, has_token: !!t, has_ig_secret: !!i };
}

// Apelido da conta ("Instagram do projeto A"): aparece no Atendimento, no lead e nas automações.
export async function setChannelLabel(b: any, clinicId: string, channelId: string, label: string) {
  const ch = await b.entities.MessagingChannel.get(channelId).catch(() => null);
  if (!ch || ch.clinic_id !== clinicId) throw new CoreError('not_found', 'Canal não encontrado.');
  const clean = String(label || '').trim().slice(0, 60);
  return b.entities.MessagingChannel.update(ch.id, { label: clean });
}
