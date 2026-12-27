// Funções puras da integração Meta (WhatsApp, Messenger, Instagram): sem acesso a banco nem rede,
// para poderem ser testadas isoladamente. Tudo o que fala com o banco/Graph API fica em core.ts.

export const GRAPH_VERSION = 'v26.0';
export const GRAPH_HOST = 'https://graph.facebook.com';
export const IG_GRAPH_HOST = 'https://graph.instagram.com';

export type ChannelType = 'whatsapp' | 'messenger' | 'instagram';
export type MsgType =
  | 'text' | 'image' | 'audio' | 'video' | 'document' | 'sticker' | 'location'
  | 'template' | 'reaction' | 'unsupported';

export const HOUR = 3600 * 1000;
export const DAY = 24 * HOUR;

// ---------- assinatura do webhook ----------

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hmacSha256Hex(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  return toHex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data)));
}

export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// A Meta assina o corpo BRUTO da requisição: X-Hub-Signature-256: sha256=<hmac hex>.
export async function verifySignature(appSecret: string, rawBody: string, header: string | null): Promise<boolean> {
  if (!appSecret || !header || !header.startsWith('sha256=')) return false;
  const expected = await hmacSha256Hex(appSecret, rawBody);
  return timingSafeEqual(expected, header.slice(7).trim().toLowerCase());
}

export function randomToken(bytes = 24): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return Array.from(a).map((b) => b.toString(16).padStart(2, '0')).join('');
}

// ---------- telefone ----------

export function normPhone(raw: unknown): string {
  let d = String(raw ?? '').replace(/\D/g, '');
  if (d.startsWith('55') && d.length >= 12) d = d.slice(2);
  return d;
}

export function formatPhoneBR(d: string): string {
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return d;
}

// Números antigos do WhatsApp no Brasil podem vir sem o 9º dígito (e o CRM pode ter com ele).
export function phoneVariants(raw: unknown): string[] {
  const d = normPhone(raw);
  if (!d) return [];
  const out = new Set([d]);
  if (d.length === 10) out.add(d.slice(0, 2) + '9' + d.slice(2));
  if (d.length === 11 && d[2] === '9') out.add(d.slice(0, 2) + d.slice(3));
  return [...out];
}

// Número no formato que a Cloud API espera (só dígitos, com DDI).
export function toWaNumber(raw: unknown): string {
  const d = String(raw ?? '').replace(/\D/g, '');
  if (!d) return '';
  return d.length <= 11 ? '55' + d : d;
}

// Identificador do WhatsApp para quem usa username e esconde o telefone (ex.: "BR.1349…"). Não é telefone.
export function isWaUserId(raw: unknown): boolean {
  return /^[A-Z]{2}\.[A-Za-z0-9.]+$/.test(String(raw ?? ''));
}

export function normInstagram(raw: unknown): string {
  let s = String(raw ?? '').trim();
  if (!s) return '';
  const m = s.match(/instagram\.com\/([A-Za-z0-9._]+)/i);
  if (m) s = m[1];
  return s.replace(/^@+/, '').replace(/[/?#].*$/, '').trim().toLowerCase();
}

// ---------- eventos recebidos ----------

export interface InboundMessage {
  kind: 'message';
  channel: ChannelType;
  account_id: string;        // phone_number_id / page id / ig id (a nossa conta)
  from_id: string;           // wa_id / PSID / IGSID (o cliente); BSUID quando o WhatsApp omite o telefone
  from_name?: string;
  from_username?: string;    // username do WhatsApp, quando a pessoa usa um
  wa_user_id?: string;       // BSUID: vem sempre, com ou sem telefone
  mid: string;
  ts: number;                // ms
  msg_type: MsgType;
  text: string;
  media?: { id?: string; url?: string; mime?: string; filename?: string };
  location?: { latitude: number; longitude: number; name?: string; address?: string };
  echo: boolean;             // mensagem enviada PELA conta (fora do sistema) — Messenger/Instagram
}

export interface StatusEvent {
  kind: 'status';
  channel: ChannelType;
  account_id: string;
  mid?: string;              // mensagem que mudou de status
  status: 'sent' | 'delivered' | 'read' | 'failed';
  ts: number;
  peer_id?: string;
  watermark?: number;        // Messenger: tudo até esta data foi entregue/lido
  error?: string;
}

// A Meta avisa que um modelo do WhatsApp foi aprovado, reprovado, pausado…
export interface TemplateStatusEvent {
  kind: 'template_status';
  channel: 'whatsapp';
  account_id: string;        // WABA
  value: Record<string, any>;
}

export type WebhookEvent = InboundMessage | StatusEvent | TemplateStatusEvent;

const WA_LABEL: Record<string, string> = {
  image: 'Imagem', audio: 'Áudio', video: 'Vídeo', document: 'Documento', sticker: 'Figurinha',
  location: 'Localização', reaction: 'Reação', template: 'Modelo', unsupported: 'Mensagem não suportada',
};

export function previewOf(m: { msg_type: string; text?: string }): string {
  const t = (m.text || '').trim();
  if (m.msg_type === 'text') return t.slice(0, 140);
  const label = WA_LABEL[m.msg_type] || 'Mensagem';
  return t ? `${label}: ${t}`.slice(0, 140) : label;
}

function waError(errs: any): string | undefined {
  const e = Array.isArray(errs) ? errs[0] : null;
  if (!e) return undefined;
  const parts = [e.code ? `#${e.code}` : '', e.title || e.message || '', e.error_data?.details || ''].filter(Boolean);
  return parts.join(' ').slice(0, 300);
}

function parseWhatsApp(entry: any, out: WebhookEvent[]) {
  for (const ch of entry?.changes || []) {
    if (ch?.field === 'message_template_status_update' && ch.value) {
      out.push({ kind: 'template_status', channel: 'whatsapp', account_id: String(entry.id || ''), value: ch.value });
      continue;
    }
    if (ch?.field !== 'messages') continue;
    const v = ch.value || {};
    const phoneId = String(v.metadata?.phone_number_id || '');
    if (!phoneId) continue;
    const contacts: any[] = v.contacts || [];

    for (const m of v.messages || []) {
      if (!m?.id) continue;
      const phone = String(m.from || '');
      const c = contacts.find((x) => (phone && String(x?.wa_id || '') === phone) || (m.from_user_id && x?.user_id === m.from_user_id))
        || (contacts.length === 1 ? contacts[0] : null);
      const userId = String(m.from_user_id || c?.user_id || '');
      const base = {
        kind: 'message' as const, channel: 'whatsapp' as const, account_id: phoneId, from_id: phone || userId,
        from_name: c?.profile?.name || undefined, from_username: c?.profile?.username || undefined,
        wa_user_id: userId || undefined, mid: String(m.id),
        ts: (Number(m.timestamp) || Math.floor(Date.now() / 1000)) * 1000, echo: false,
      };
      const type = String(m.type || '');
      if (type === 'text') {
        out.push({ ...base, msg_type: 'text', text: String(m.text?.body || '') });
      } else if (['image', 'audio', 'video', 'document', 'sticker'].includes(type)) {
        const x = m[type] || {};
        out.push({
          ...base, msg_type: type as MsgType, text: String(x.caption || ''),
          media: { id: x.id ? String(x.id) : undefined, mime: x.mime_type, filename: x.filename },
        });
      } else if (type === 'location') {
        const l = m.location || {};
        out.push({
          ...base, msg_type: 'location', text: [l.name, l.address].filter(Boolean).join(' — '),
          location: { latitude: Number(l.latitude), longitude: Number(l.longitude), name: l.name, address: l.address },
        });
      } else if (type === 'button') {
        out.push({ ...base, msg_type: 'text', text: String(m.button?.text || m.button?.payload || '') });
      } else if (type === 'interactive') {
        const r = m.interactive?.button_reply || m.interactive?.list_reply || {};
        out.push({ ...base, msg_type: 'text', text: String(r.title || '') });
      } else if (type === 'reaction') {
        out.push({ ...base, msg_type: 'reaction', text: String(m.reaction?.emoji || '') });
      } else {
        out.push({ ...base, msg_type: 'unsupported', text: '' });
      }
    }

    for (const s of v.statuses || []) {
      if (!s?.id) continue;
      const st = String(s.status || '');
      if (!['sent', 'delivered', 'read', 'failed'].includes(st)) continue;
      out.push({
        kind: 'status', channel: 'whatsapp', account_id: phoneId, mid: String(s.id),
        status: st as StatusEvent['status'], ts: (Number(s.timestamp) || 0) * 1000,
        peer_id: s.recipient_id ? String(s.recipient_id) : undefined, error: waError(s.errors),
      });
    }
  }
}

function attachmentToMessage(att: any): Pick<InboundMessage, 'msg_type' | 'media' | 'location' | 'text'> {
  const t = String(att?.type || '');
  const url = att?.payload?.url ? String(att.payload.url) : undefined;
  if (t === 'image' || t === 'audio' || t === 'video') return { msg_type: t, media: { url }, text: '' };
  if (t === 'file') return { msg_type: 'document', media: { url }, text: '' };
  if (t === 'location') {
    const c = att.payload?.coordinates || {};
    return {
      msg_type: 'location', text: String(att.title || ''),
      location: { latitude: Number(c.lat), longitude: Number(c.long) },
    };
  }
  if (t === 'share' || t === 'story_mention' || t === 'ig_reel' || t === 'reel') {
    return { msg_type: 'text', text: url ? `Conteúdo compartilhado: ${url}` : 'Conteúdo compartilhado', media: undefined };
  }
  return { msg_type: 'unsupported', text: '' };
}

// Messenger (object "page") e Instagram (object "instagram") usam o mesmo formato "messaging".
function parseMessaging(entry: any, channel: 'messenger' | 'instagram', out: WebhookEvent[]) {
  const accountId = String(entry?.id || '');
  for (const ev of entry?.messaging || []) {
    const sender = String(ev?.sender?.id || '');
    const recipient = String(ev?.recipient?.id || '');
    const ts = Number(ev?.timestamp) || Date.now();

    if (ev?.message) {
      const m = ev.message;
      if (m.is_deleted) continue;
      const echo = !!m.is_echo || (accountId !== '' && sender === accountId);
      const peer = echo ? recipient : sender;
      const mid = String(m.mid || '');
      if (!mid || !peer) continue;
      const base = { kind: 'message' as const, channel, account_id: accountId, from_id: peer, mid, ts, echo };
      if (typeof m.text === 'string' && m.text !== '' && !m.attachments?.length) {
        out.push({ ...base, msg_type: 'text', text: m.text });
      } else if (m.attachments?.length) {
        // um evento pode trazer vários anexos: o primeiro leva o ID da mensagem, os outros um sufixo estável
        m.attachments.forEach((att: any, i: number) => {
          const part = attachmentToMessage(att);
          out.push({
            ...base, mid: i === 0 ? mid : `${mid}#${i}`,
            ...part, text: i === 0 && m.text ? String(m.text) : part.text,
          });
        });
      } else {
        out.push({ ...base, msg_type: 'unsupported', text: '' });
      }
      continue;
    }

    if (ev?.postback) {
      const mid = String(ev.postback.mid || `pb_${sender}_${ts}`);
      out.push({
        kind: 'message', channel, account_id: accountId, from_id: sender, mid, ts, echo: false,
        msg_type: 'text', text: String(ev.postback.title || ev.postback.payload || ''),
      });
      continue;
    }

    if (ev?.read) {
      out.push({
        kind: 'status', channel, account_id: accountId, status: 'read', ts,
        peer_id: sender || undefined,
        mid: ev.read.mid ? String(ev.read.mid) : undefined,
        watermark: ev.read.watermark ? Number(ev.read.watermark) : undefined,
      });
      continue;
    }
    if (ev?.delivery) {
      out.push({
        kind: 'status', channel, account_id: accountId, status: 'delivered', ts,
        peer_id: sender || undefined, watermark: ev.delivery.watermark ? Number(ev.delivery.watermark) : undefined,
        mid: Array.isArray(ev.delivery.mids) ? String(ev.delivery.mids[0] || '') || undefined : undefined,
      });
    }
  }
}

export function parseWebhook(payload: any): WebhookEvent[] {
  const out: WebhookEvent[] = [];
  const obj = payload?.object;
  for (const entry of payload?.entry || []) {
    if (obj === 'whatsapp_business_account') parseWhatsApp(entry, out);
    else if (obj === 'page') parseMessaging(entry, 'messenger', out);
    else if (obj === 'instagram') parseMessaging(entry, 'instagram', out);
  }
  return out;
}

// ---------- janela de atendimento ----------

export type WindowMode = 'free' | 'human_agent' | 'template_only' | 'closed';

export interface WindowState {
  mode: WindowMode;
  open: boolean;
  expires_at: string | null;
}

// WhatsApp: 24h de mensagem livre após a última mensagem do cliente; depois, só modelo aprovado.
// Messenger/Instagram: 24h. A extensão de 7 dias (tag HUMAN_AGENT) exige aprovação da Meta: só com humanAgent ligado.
export function serviceWindow(channel: ChannelType, lastInboundAt: string | null | undefined, now = Date.now(), humanAgent = false): WindowState {
  const last = lastInboundAt ? new Date(lastInboundAt).getTime() : NaN;
  if (isNaN(last)) {
    return { mode: channel === 'whatsapp' ? 'template_only' : 'closed', open: false, expires_at: null };
  }
  const free = last + DAY;
  if (now < free) return { mode: 'free', open: true, expires_at: new Date(free).toISOString() };
  if (channel === 'whatsapp') return { mode: 'template_only', open: false, expires_at: null };
  const human = last + 7 * DAY;
  if (humanAgent && now < human) return { mode: 'human_agent', open: true, expires_at: new Date(human).toISOString() };
  return { mode: 'closed', open: false, expires_at: null };
}

// ---------- envio ----------

export interface OutContent {
  text?: string;
  attachment?: { type: 'image' | 'audio' | 'video' | 'document'; url: string; filename?: string };
  template?: { name: string; language: string; components?: unknown[] };
}

export function outType(c: OutContent): MsgType {
  if (c.template) return 'template';
  if (c.attachment) return c.attachment.type;
  return 'text';
}

export interface GraphRequest {
  host: string;
  path: string;
  body: Record<string, unknown>;
}

export function buildSend(
  channel: ChannelType,
  ids: { account_id: string; to: string },
  content: OutContent,
  win: WindowState,
): GraphRequest {
  if (channel === 'whatsapp') {
    const base: Record<string, unknown> = {
      messaging_product: 'whatsapp', recipient_type: 'individual',
      ...(isWaUserId(ids.to) ? { recipient: ids.to } : { to: toWaNumber(ids.to) }),
    };
    if (content.template) {
      base.type = 'template';
      base.template = {
        name: content.template.name, language: { code: content.template.language },
        ...(content.template.components?.length ? { components: content.template.components } : {}),
      };
    } else if (content.attachment) {
      const a = content.attachment;
      base.type = a.type;
      base[a.type] = {
        link: a.url,
        ...(content.text && a.type !== 'audio' ? { caption: content.text } : {}),
        ...(a.type === 'document' && a.filename ? { filename: a.filename } : {}),
      };
    } else {
      base.type = 'text';
      base.text = { body: content.text || '', preview_url: true };
    }
    return { host: GRAPH_HOST, path: `/${GRAPH_VERSION}/${ids.account_id}/messages`, body: base };
  }

  // Messenger e Instagram
  const msg: Record<string, unknown> = {};
  if (content.attachment) {
    const t = content.attachment.type === 'document' ? 'file' : content.attachment.type;
    msg.attachment = { type: t, payload: { url: content.attachment.url, is_reusable: false } };
  } else {
    msg.text = content.text || '';
  }
  const body: Record<string, unknown> = { recipient: { id: ids.to }, message: msg };
  if (win.mode === 'human_agent') {
    body.messaging_type = 'MESSAGE_TAG';
    body.tag = 'HUMAN_AGENT';
  } else {
    body.messaging_type = 'RESPONSE';
  }
  if (channel === 'messenger') {
    return { host: GRAPH_HOST, path: `/${GRAPH_VERSION}/${ids.account_id}/messages`, body };
  }
  return { host: IG_GRAPH_HOST, path: `/${GRAPH_VERSION}/${ids.account_id}/messages`, body };
}

export function extractSentId(channel: ChannelType, res: any): string {
  if (channel === 'whatsapp') return String(res?.messages?.[0]?.id || '');
  return String(res?.message_id || '');
}

// ---------- erros da Graph API ----------

export class MetaError extends Error {
  code: number;
  subcode?: number;
  status: number;
  constructor(message: string, code: number, status: number, subcode?: number) {
    super(message);
    this.code = code;
    this.status = status;
    this.subcode = subcode;
  }
}

// Traduz os códigos mais comuns em orientação prática para o atendente / administrador.
export function describeMetaError(e: { code?: number; subcode?: number; message?: string }): string {
  const c = e.code;
  const s = e.subcode;
  if (c === 131047 || c === 131051) return 'Passaram mais de 24 horas desde a última mensagem do cliente. Envie um modelo (template) aprovado para reabrir a conversa.';
  if (c === 131030) return 'Este número não está na lista de destinatários permitidos. Enquanto o app/número está em modo de teste, só números cadastrados recebem mensagens.';
  if (c === 131026) return 'A mensagem não pôde ser entregue: o número não tem WhatsApp ou não aceitou os termos.';
  if (c === 131056 || c === 130429) return 'Muitas mensagens em pouco tempo para este número. Aguarde alguns segundos e tente de novo.';
  if (c === 131042) return 'Há um problema de pagamento na conta do WhatsApp Business. Verifique a forma de pagamento no WhatsApp Manager.';
  if (c === 131031) return 'A conta do WhatsApp Business está bloqueada ou restrita pela Meta.';
  if (c === 132000 || c === 132001 || c === 132005 || c === 132012) return 'O modelo (template) não existe, não está aprovado ou os parâmetros estão incorretos.';
  if (c === 133010) return 'O número do WhatsApp ainda não foi registrado. Conclua o registro (PIN) no assistente de conexão.';
  if (c === 190 || s === 463 || s === 467) return 'O token de acesso expirou ou foi invalidado. Gere um novo token e reconecte o canal.';
  if (c === 10 || c === 200 || c === 299 || (c !== undefined && c >= 200 && c <= 299)) return 'Falta permissão no token. Gere o token do usuário do sistema novamente marcando todas as permissões de WhatsApp, Messenger e Instagram.';
  if (c === 551) return 'O cliente não está disponível para receber mensagens neste momento.';
  if (c === 2534022 || s === 2534022 || c === 2018278 || s === 2018278) return 'A janela de resposta de 24 horas já passou. Aguarde o cliente escrever novamente.';
  if (c === 2534014 || s === 2534014 || s === 2018001) return 'Este usuário não foi encontrado ou não permite receber mensagens deste perfil.';
  if (c === 3 || c === 100) return 'A Meta recusou a requisição. Confira se o canal está conectado ao app correto e se as permissões foram aprovadas.';
  if (c === 4 || c === 17 || c === 32 || c === 613) return 'Limite de requisições da Meta atingido. Tente novamente em alguns minutos.';
  return e.message || 'Erro desconhecido ao falar com a Meta.';
}

// ---------- permissões exigidas no token do usuário do sistema ----------

export const REQUIRED_SCOPES = [
  'whatsapp_business_management',
  'whatsapp_business_messaging',
  'pages_messaging',
  'pages_show_list',
  'pages_manage_metadata',
  'pages_read_engagement',
  'business_management',
  'instagram_basic',
  'instagram_manage_messages',
];

export function missingScopes(granted: string[]): string[] {
  const g = new Set(granted || []);
  return REQUIRED_SCOPES.filter((s) => !g.has(s));
}

// ---------- URL do webhook ----------

export function webhookUrl(origin: string, publicKey: string): string {
  return `${origin.replace(/\/+$/, '')}/functions/meta?k=${publicKey}`;
}

export function safeOrigin(raw: unknown, fallback: string): string {
  try {
    const u = new URL(String(raw || ''));
    if (u.protocol !== 'https:') return fallback;
    if (/^(localhost|127\.|\[::1\])/.test(u.hostname)) return fallback;
    return u.origin;
  } catch (_e) {
    return fallback;
  }
}

const STATUS_RANK: Record<string, number> = { sent: 1, delivered: 2, read: 3 };

// Status só avança (sent → delivered → read); "failed" sempre prevalece.
export function nextStatus(current: string | undefined, incoming: string): string | null {
  if (incoming === 'failed') return current === 'failed' ? null : 'failed';
  const a = STATUS_RANK[current || ''] || 0;
  const b = STATUS_RANK[incoming] || 0;
  return b > a ? incoming : null;
}
