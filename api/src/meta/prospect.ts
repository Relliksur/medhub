// Servidor do módulo Prospecção: ligação por VOIP (Twilio ou qualquer central que envie webhook), registro
// automático das ligações e das respostas de WhatsApp, e webhooks de saída para outras APIs.
//
//   /functions/voip?k=<chave>              — Twilio e centrais telefônicas (sem sessão, validados por assinatura)
//   /functions/voip  {action}              — telas de Configuração e Ligações (exige usuário logado)
//
// Segredos (token do Twilio, segredo de cada webhook) ficam em ChannelSecret, cifrados, e nunca voltam ao navegador.

import type { ServiceCtx } from './runtime.ts';
import { CoreError } from './core.ts';
import { timingSafeEqual } from './lib.ts';
import { canAccessClinic, canDo, isClinicAdmin } from './access-helpers.ts';
// @ts-ignore: regras puras compartilhadas com o site (JS)
import { afterNoAnswer, callResult, last8, loadOf, samePhone } from '../../../src/lib/calls.js';
// @ts-ignore
import { resolveConfig } from '../../../src/lib/prospect.js';

const json = (data: unknown, status = 200) => Response.json(data, { status });
const fail = (error: string, message: string, status = 200) => json({ ok: false, error, message }, status);
const xml = (body: string) => new Response(`<?xml version="1.0" encoding="UTF-8"?><Response>${body}</Response>`, { headers: { 'Content-Type': 'text/xml; charset=utf-8' } });
const esc = (s: string) => s.replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]!));

// ---------- fetch e relógio injetáveis (testes) ----------
let doFetch: (url: string, init?: RequestInit) => Promise<Response> = (url, init) => fetch(url, init);
export const setFetch = (fn: typeof doFetch | null) => { doFetch = fn || ((url, init) => fetch(url, init)); };
let nowFn = () => new Date();
export const setProspectNow = (fn: (() => Date) | null) => { nowFn = fn || (() => new Date()); };

const te = new TextEncoder();
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('');
async function hmac(algo: 'SHA-1' | 'SHA-256', key: string, data: string): Promise<ArrayBuffer> {
  const k = await crypto.subtle.importKey('raw', te.encode(key), { name: 'HMAC', hash: algo }, false, ['sign']);
  return crypto.subtle.sign('HMAC', k, te.encode(data));
}
const b64 = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const randomHex = (n: number) => hex(crypto.getRandomValues(new Uint8Array(n)).buffer);

/** Assinatura do Twilio: HMAC-SHA1 de (URL + parâmetros em ordem alfabética, chave+valor) com o Auth Token. */
export async function twilioSignature(token: string, url: string, params: Record<string, string>): Promise<string> {
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join('');
  return b64(await hmac('SHA-1', token, data));
}

// ---------- datas no fuso da empresa ----------
function localParts(tz: string) {
  const d = nowFn();
  const date = d.toLocaleDateString('sv-SE', { timeZone: tz });
  const time = d.toLocaleTimeString('pt-BR', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false });
  return { date, time };
}
const clinicTz = (cfg: any) => cfg?.company?.timezone || 'America/Sao_Paulo';

async function configOf(b: any, clinicId: string) {
  const row = (await b.entities.ProspectConfig.filter({ clinic_id: clinicId }, undefined, 1))[0] || null;
  return { row, cfg: resolveConfig(row) };
}

// ---------- segredos ----------
const secretOf = async (b: any, clinicId: string, ownerType: string, ownerId: string, kind: string) =>
  (await b.entities.ChannelSecret.filter({ clinic_id: clinicId, owner_type: ownerType, owner_id: ownerId, kind }))[0] || null;
async function putSecret(b: any, clinicId: string, ownerType: string, ownerId: string, kind: string, value: string) {
  const cur = await secretOf(b, clinicId, ownerType, ownerId, kind);
  if (cur) await b.entities.ChannelSecret.update(cur.id, { value });
  else await b.entities.ChannelSecret.create({ clinic_id: clinicId, owner_type: ownerType, owner_id: ownerId, kind, value });
}

// ============================ VOIP ============================

const PROVIDERS = ['twilio', 'generic', 'none'];
const phone = (v: unknown) => String(v ?? '').trim().slice(0, 30);
/** E.164 para o Twilio: 10–11 dígitos = Brasil (+55). */
export function e164(v: unknown): string {
  const d = String(v ?? '').replace(/\D/g, '');
  if (d.length < 10 || d.length > 15) throw new CoreError('invalid_phone', 'Telefone inválido (use DDD + número).');
  return '+' + (d.length <= 11 ? '55' + d : d);
}

const accountOf = async (b: any, clinicId: string) => (await b.entities.VoipAccount.filter({ clinic_id: clinicId }, undefined, 1))[0] || null;
const publicAccount = (a: any, appUrl: string) => a && ({
  id: a.id, provider: a.provider, name: a.name, from_number: a.from_number, agent_phone: a.agent_phone, account_sid: a.account_sid,
  status: a.status, record_calls: !!a.record_calls, last_event_at: a.last_event_at, last_error: a.last_error,
  webhook_url: `${appUrl}/functions/voip?k=${a.public_key}`,
});

export async function voipStatus(b: any, clinicId: string, appUrl: string) {
  const a = await accountOf(b, clinicId);
  const hasToken = a ? !!(await secretOf(b, clinicId, 'voip', a.id, 'auth_token')) : false;
  const hasSecret = a ? !!(await secretOf(b, clinicId, 'voip', a.id, 'webhook_secret')) : false;
  return { account: publicAccount(a, appUrl), has_token: hasToken, has_webhook_secret: hasSecret };
}

export async function voipSave(b: any, clinicId: string, input: any, appUrl: string) {
  const provider = PROVIDERS.includes(input.provider) ? input.provider : 'none';
  const data: Record<string, unknown> = {
    provider, name: String(input.name || '').trim().slice(0, 80) || 'Telefonia', from_number: phone(input.from_number),
    agent_phone: phone(input.agent_phone), account_sid: String(input.account_sid || '').trim().slice(0, 60), record_calls: !!input.record_calls,
  };
  if (provider === 'twilio') {
    if (!/^AC[0-9a-f]{32}$/i.test(String(data.account_sid))) throw new CoreError('invalid', 'O Account SID do Twilio começa com "AC" e tem 34 caracteres.');
    e164(data.from_number); e164(data.agent_phone);
  }
  let a = await accountOf(b, clinicId);
  let secretOut: string | undefined;
  if (a) a = await b.entities.VoipAccount.update(a.id, { ...data, status: provider === 'none' ? 'inactive' : a.status || 'pending' });
  else a = await b.entities.VoipAccount.create({ ...data, clinic_id: clinicId, public_key: randomHex(16), status: provider === 'none' ? 'inactive' : 'pending' });
  const token = String(input.auth_token || '').trim();
  if (token) await putSecret(b, clinicId, 'voip', a.id, 'auth_token', token);
  if (provider === 'generic' && !(await secretOf(b, clinicId, 'voip', a.id, 'webhook_secret'))) {
    secretOut = randomHex(24); // mostrado uma única vez
    await putSecret(b, clinicId, 'voip', a.id, 'webhook_secret', secretOut);
  }
  if (input.rotate_secret && provider === 'generic') { secretOut = randomHex(24); await putSecret(b, clinicId, 'voip', a.id, 'webhook_secret', secretOut); }
  return { ...(await voipStatus(b, clinicId, appUrl)), webhook_secret: secretOut };
}

export async function voipTest(b: any, clinicId: string, appUrl: string) {
  const a = await accountOf(b, clinicId);
  if (!a || a.provider === 'none') throw new CoreError('not_configured', 'Escolha e salve um provedor primeiro.');
  if (a.provider === 'generic') {
    const s = await secretOf(b, clinicId, 'voip', a.id, 'webhook_secret');
    if (!s) throw new CoreError('not_configured', 'Falta o segredo do webhook.');
    return { ok: true, message: 'Central genérica: aponte o webhook da sua central para o endereço acima. A conexão é confirmada quando a primeira ligação chegar.', ...(await voipStatus(b, clinicId, appUrl)) };
  }
  const tok = await secretOf(b, clinicId, 'voip', a.id, 'auth_token');
  if (!tok) throw new CoreError('not_configured', 'Informe o Auth Token do Twilio.');
  let ok = false; let message = '';
  try {
    const r = await doFetch(`https://api.twilio.com/2010-04-01/Accounts/${a.account_sid}.json`, { headers: { Authorization: 'Basic ' + btoa(`${a.account_sid}:${tok.value}`) } });
    const j: any = await r.json().catch(() => ({}));
    ok = r.ok && (j.status === 'active' || !j.status);
    message = ok ? 'Conta do Twilio conectada.' : (r.status === 401 ? 'O Twilio recusou as credenciais (Account SID ou Auth Token errado).' : j.message || `Twilio respondeu ${r.status}.`);
  } catch (e) { message = 'Não foi possível falar com o Twilio agora.'; }
  await b.entities.VoipAccount.update(a.id, { status: ok ? 'connected' : 'error', last_error: ok ? '' : message });
  return { ok, message, ...(await voipStatus(b, clinicId, appUrl)) };
}

export async function voipDisconnect(b: any, clinicId: string) {
  const a = await accountOf(b, clinicId);
  if (!a) return;
  for (const kind of ['auth_token', 'webhook_secret']) {
    const s = await secretOf(b, clinicId, 'voip', a.id, kind);
    if (s) await b.entities.ChannelSecret.delete(s.id);
  }
  await b.entities.VoipAccount.delete(a.id);
}

/** Clique para ligar (Twilio): o telefone do atendente toca primeiro e, ao atender, a chamada é completada para o lead. */
export async function voipDial(b: any, clinicId: string, input: any, appUrl: string) {
  const a = await accountOf(b, clinicId);
  if (!a || a.provider !== 'twilio' || a.status !== 'connected') throw new CoreError('not_configured', 'Conecte o Twilio em Configuração → Ligações para discar pelo sistema.');
  const tok = await secretOf(b, clinicId, 'voip', a.id, 'auth_token');
  if (!tok) throw new CoreError('not_configured', 'Falta o Auth Token do Twilio.');
  const to = e164(input.to);
  const q = new URLSearchParams({ k: a.public_key, lead: to.replace('+', '') });
  if (input.queue_id) q.set('q', String(input.queue_id).slice(0, 40));
  const base = `${appUrl}/functions/voip?${q}`;
  const form = new URLSearchParams({ To: e164(a.agent_phone), From: e164(a.from_number), Url: `${base}&twiml=1`, Method: 'POST' });
  const r = await doFetch(`https://api.twilio.com/2010-04-01/Accounts/${a.account_sid}/Calls.json`, {
    method: 'POST', headers: { Authorization: 'Basic ' + btoa(`${a.account_sid}:${tok.value}`), 'Content-Type': 'application/x-www-form-urlencoded' }, body: form,
  });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new CoreError('voip_error', j.message || `O Twilio recusou a ligação (${r.status}).`);
  return { call_sid: j.sid, message: 'Seu telefone vai tocar; atenda para completar a ligação.' };
}

// ----- webhook de entrada (sem sessão) -----

interface CallEvent {
  external_id: string; direction: 'out' | 'in'; number: string; status: string; duration: number; recording_url?: string; queue_id?: string; started_at?: string;
}

async function nearestBlock(cfg: any, tz: string) {
  const { time } = localParts(tz);
  const m = (t: string) => { const [h, mi] = t.split(':').map(Number); return h * 60 + mi; };
  let best = cfg.calls.blocks[0]?.id || '';
  let d = Infinity;
  for (const bl of cfg.calls.blocks) { const x = Math.abs(m(time) - m(bl.time || '00:00')); if (x < d) { d = x; best = bl.id; } }
  return best;
}

async function findLead(b: any, clinicId: string, number: string) {
  const t = last8(number);
  if (!t) return null;
  for (const f of ['whatsapp', 'sdr_phone']) {
    const r = (await b.entities.ProspectLead.filter({ clinic_id: clinicId, [f]: { $regex: `${t}$` } }, undefined, 2))[0];
    if (r) return r;
  }
  return null;
}

/** Registra uma ligação que veio do VOIP: histórico, fila (respiros), toque no lead e webhooks de saída. */
export async function ingestCall(b: any, clinicId: string, ev: CallEvent) {
  const dup = (await b.entities.CallLog.filter({ clinic_id: clinicId, external_id: ev.external_id }, undefined, 1))[0];
  if (dup) {
    const patch: Record<string, unknown> = {};
    if (ev.recording_url && !dup.recording_url) patch.recording_url = ev.recording_url;
    if (Object.keys(patch).length) await b.entities.CallLog.update(dup.id, patch);
    return { duplicate: true, call: dup.id };
  }
  const { cfg } = await configOf(b, clinicId);
  const tz = clinicTz(cfg);
  const { date, time } = localParts(tz);
  const queue = await b.entities.CallQueueItem.filter({ clinic_id: clinicId, status: { $in: ['ativo', 'pausado'] } }, undefined, 500);
  const item = (ev.queue_id && queue.find((x: any) => x.id === ev.queue_id)) || queue.find((x: any) => samePhone(x.wa, ev.number) || samePhone(x.tel, ev.number)) || null;
  const lead = (item?.lead_id && (await b.entities.ProspectLead.get(item.lead_id).catch(() => null))) || (await findLead(b, clinicId, ev.number));
  const result = callResult({ status: ev.status, duration: ev.duration });
  const block = item?.next_block || (await nearestBlock(cfg, tz));
  const log = await b.entities.CallLog.create({
    clinic_id: clinicId, queue_key: item?.id, lead_id: lead?.id, name: item?.name || lead?.full_name || lead?.name, wa: ev.number, origin: item?.origin, date, time, block,
    channel: 'voip', result, outcome: '', follow_pending: result === 'nao-atendeu', follow_sent: false, by_who: 'voip', external_id: ev.external_id,
    duration: ev.duration, recording_url: ev.recording_url, direction: ev.direction,
    note: result === 'atendeu' ? `Atendida (${Math.round(ev.duration)} s). Registre o desfecho.` : 'Não atendeu (registrado pelo VOIP).',
  });
  let paused = false;
  if (item && result === 'nao-atendeu' && ev.direction === 'out') {
    const r = afterNoAnswer(item, { date, block }, cfg.calls, loadOf(queue));
    paused = r.paused;
    await b.entities.CallQueueItem.update(item.id, r.patch);
  }
  if (lead) {
    await b.entities.ProspectTouch.create({
      clinic_id: clinicId, lead_id: lead.id, type: result === 'atendeu' ? 'sdr-atendeu' : 'lig-tentativa', date, time, channel: 'voip', by_who: 'voip',
      text: result === 'atendeu' ? `Ligação atendida (${Math.round(ev.duration)} s)` : 'Ligação sem atender',
    });
    const patch: Record<string, unknown> = { touch_count: (lead.touch_count || 0) + 1, last_interaction: date };
    if (paused) patch.sdr_stage = 'follow-infinito';
    await b.entities.ProspectLead.update(lead.id, patch);
  }
  await b.entities.VoipAccount.filter({ clinic_id: clinicId }, undefined, 1).then((r: any[]) => r[0] && b.entities.VoipAccount.update(r[0].id, { last_event_at: nowFn().toISOString(), last_error: '', status: 'connected' }));
  await emitEvent(b, clinicId, 'call.ended', { call_id: log.id, lead_id: lead?.id, queue_id: item?.id, number: ev.number, result, duration: ev.duration, direction: ev.direction, date, time, paused });
  return { duplicate: false, call: log.id, result, paused, lead: lead?.id || null };
}

async function readBody(req: Request, raw: string): Promise<Record<string, string>> {
  const ct = req.headers.get('content-type') || '';
  if (ct.includes('application/json')) { try { const j = JSON.parse(raw); return j && typeof j === 'object' ? j : {}; } catch { return {}; } }
  return Object.fromEntries(new URLSearchParams(raw));
}

async function handleWebhook(b: any, req: Request, raw: string, appUrl: string) {
  const url = new URL(req.url);
  const key = url.searchParams.get('k') || '';
  const a = key ? (await b.entities.VoipAccount.filter({ public_key: key }, undefined, 1))[0] : null;
  if (!a) return new Response('Forbidden', { status: 403 });
  const clinicId = a.clinic_id;
  const body = await readBody(req, raw);

  if (a.provider === 'twilio') {
    const tok = await secretOf(b, clinicId, 'voip', a.id, 'auth_token');
    const sig = req.headers.get('x-twilio-signature') || '';
    const full = `${appUrl}${url.pathname}${url.search}`;
    const params = Object.fromEntries(Object.entries(body).map(([k, v]) => [k, String(v)]));
    if (!tok || !sig || !timingSafeEqual(await twilioSignature(tok.value, full, params), sig)) {
      console.error('voip webhook: assinatura do Twilio inválida');
      return new Response('Forbidden', { status: 403 });
    }
    const lead = (url.searchParams.get('lead') || '').replace(/\D/g, '');
    if (url.searchParams.get('twiml') === '1') {
      if (lead.length < 10) return xml('<Say language="pt-BR">Número inválido.</Say>');
      const act = `${appUrl}/functions/voip?${new URLSearchParams({ k: key, lead, ...(url.searchParams.get('q') ? { q: url.searchParams.get('q')! } : {}), dialed: '1' })}`;
      const rec = a.record_calls ? ` record="record-from-answer-dual" recordingStatusCallback="${esc(act.replace('dialed=1', 'rec=1'))}"` : '';
      return xml(`<Dial callerId="${esc(a.from_number)}" action="${esc(act)}" method="POST"${rec}><Number>+${lead}</Number></Dial>`);
    }
    if (url.searchParams.get('rec') === '1' && body.RecordingUrl) {
      await ingestCall(b, clinicId, { external_id: body.CallSid, direction: 'out', number: lead, status: 'completed', duration: 0, recording_url: body.RecordingUrl });
      return xml('');
    }
    if (url.searchParams.get('dialed') === '1') {
      await ingestCall(b, clinicId, {
        external_id: body.CallSid, direction: 'out', number: lead, status: body.DialCallStatus || body.CallStatus || '', duration: Number(body.DialCallDuration || 0),
        queue_id: url.searchParams.get('q') || undefined,
      });
      return xml('');
    }
    return xml('');
  }

  if (a.provider === 'generic') {
    const sec = await secretOf(b, clinicId, 'voip', a.id, 'webhook_secret');
    const sig = (req.headers.get('x-rubrocrm-signature') || '').replace(/^sha256=/, '');
    if (!sec || !sig || !timingSafeEqual(hex(await hmac('SHA-256', sec.value, raw)), sig)) {
      console.error('voip webhook: assinatura inválida');
      return new Response('Forbidden', { status: 403 });
    }
    const j: any = body;
    if (String(j.event || 'call.ended') !== 'call.ended') return json({ ok: true, ignored: true });
    const out = String(j.direction || 'out').startsWith('in') ? 'in' : 'out';
    const number = out === 'out' ? j.to : j.from;
    if (!j.id || !last8(number)) return fail('bad_request', 'Faltam "id" e o número do lead ("to" ou "from").', 400);
    const r = await ingestCall(b, clinicId, {
      external_id: `g:${String(j.id).slice(0, 80)}`, direction: out, number: String(number), status: String(j.status || ''), duration: Number(j.duration) || 0,
      recording_url: typeof j.recording_url === 'string' ? j.recording_url.slice(0, 500) : undefined, queue_id: typeof j.queue_id === 'string' ? j.queue_id : undefined,
    });
    return json({ ok: true, ...r });
  }
  return new Response('Forbidden', { status: 403 });
}

// ============================ webhooks de saída (outras APIs) ============================

export const HOOK_EVENTS = ['call.ended', 'touch.created', 'lead.phase_changed', 'lead.replied', 'meeting.scheduled', 'test'];

/** Só https público: nada de IP, localhost, endereços internos ou usuário:senha na URL. */
export function checkHookUrl(raw: string): string {
  let u: URL;
  try { u = new URL(String(raw || '').trim()); } catch { throw new CoreError('invalid_url', 'Endereço inválido.'); }
  if (u.protocol !== 'https:') throw new CoreError('invalid_url', 'Use um endereço https://.');
  if (u.username || u.password) throw new CoreError('invalid_url', 'Não coloque usuário e senha no endereço.');
  const h = u.hostname.toLowerCase();
  if (!h.includes('.') || /^[\d.]+$/.test(h) || h.includes(':') || h === 'localhost' || /\.(local|localhost|internal|lan|home|corp)$/.test(h)) {
    throw new CoreError('invalid_url', 'Use o endereço público (nome de domínio) do serviço.');
  }
  if (u.port && u.port !== '443') throw new CoreError('invalid_url', 'Só a porta padrão (443) é permitida.');
  return u.toString();
}

async function sendHook(b: any, clinicId: string, hook: any, event: string, data: unknown) {
  // Só vale webhook criado por um administrador (é ele quem gera o segredo). Linha acrescentada direto na
  // configuração por outro usuário não tem segredo e por isso nunca recebe nada.
  const sec = await secretOf(b, clinicId, 'webhook', hook.id, 'signing');
  if (!sec) throw new Error('webhook sem segredo: ignorado');
  const body = JSON.stringify({ event, clinic_id: clinicId, at: nowFn().toISOString(), data });
  const headers: Record<string, string> = { 'Content-Type': 'application/json', 'User-Agent': 'RubroCRM-Webhook/1', 'X-RubroCRM-Signature': 'sha256=' + hex(await hmac('SHA-256', sec.value, body)) };
  const r = await doFetch(checkHookUrl(hook.url), { method: 'POST', headers, body, redirect: 'manual', signal: AbortSignal.timeout(5000) });
  return r.status;
}

/** Dispara os webhooks da empresa que escutam este evento. Nunca derruba quem chamou. */
export async function emitEvent(b: any, clinicId: string, event: string, data: unknown) {
  try {
    const { cfg } = await configOf(b, clinicId);
    const hooks = (cfg.integrations.webhooks || []).filter((h: any) => h.enabled !== false && (h.events || []).includes(event));
    await Promise.all(hooks.map((h: any) => sendHook(b, clinicId, h, event, data).catch((e) => console.error('webhook de saída falhou:', h.id, (e as Error)?.message))));
  } catch (e) { console.error('emitEvent:', (e as Error)?.message); }
}

async function saveHooks(b: any, clinicId: string, mutate: (list: any[]) => any[]) {
  const { row, cfg } = await configOf(b, clinicId);
  const next = mutate([...(cfg.integrations.webhooks || [])]);
  const integrations = { ...(row?.integrations || {}), webhooks: next };
  if (row) await b.entities.ProspectConfig.update(row.id, { integrations });
  else await b.entities.ProspectConfig.create({ clinic_id: clinicId, integrations });
  return next;
}

export async function hookSave(b: any, clinicId: string, input: any) {
  const url = checkHookUrl(input.url);
  const events = (Array.isArray(input.events) ? input.events : []).filter((e: string) => HOOK_EVENTS.includes(e) && e !== 'test');
  if (!events.length) throw new CoreError('invalid', 'Escolha ao menos um evento.');
  const { cfg } = await configOf(b, clinicId);
  const list = cfg.integrations.webhooks || [];
  if (!input.id && list.length >= 10) throw new CoreError('invalid', 'Limite de 10 webhooks por empresa.');
  const id = input.id && list.some((h: any) => h.id === input.id) ? String(input.id) : `wh_${randomHex(6)}`;
  const isNew = !list.some((h: any) => h.id === id);
  const item = { id, name: String(input.name || '').trim().slice(0, 80) || 'Webhook', url, events, enabled: input.enabled !== false };
  await saveHooks(b, clinicId, (l) => (isNew ? [...l, item] : l.map((h) => (h.id === id ? item : h))));
  let secret: string | undefined;
  if (isNew || input.rotate_secret) { secret = randomHex(24); await putSecret(b, clinicId, 'webhook', id, 'signing', secret); }
  return { hook: item, secret }; // o segredo só aparece agora
}

export async function hookDelete(b: any, clinicId: string, id: string) {
  await saveHooks(b, clinicId, (l) => l.filter((h) => h.id !== id));
  const s = await secretOf(b, clinicId, 'webhook', id, 'signing');
  if (s) await b.entities.ChannelSecret.delete(s.id);
}

export async function hookTest(b: any, clinicId: string, id: string) {
  const { cfg } = await configOf(b, clinicId);
  const hook = (cfg.integrations.webhooks || []).find((h: any) => h.id === id);
  if (!hook) throw new CoreError('not_found', 'Webhook não encontrado.');
  try { const status = await sendHook(b, clinicId, hook, 'test', { message: 'Teste do MedHub' }); return { ok: status >= 200 && status < 300, status }; }
  catch (e) { return { ok: false, status: 0, message: (e as Error).message }; }
}

// ============================ WhatsApp → Funil ============================

/** Resposta de WhatsApp de um lead do Funil vira o toque "Ele respondeu" (liga/desliga na Configuração). */
export async function onInbound(b: any, info: { channel: any; text: string; ts: number; contact_id: string; msg_type?: string }) {
  if (info.channel?.type !== 'whatsapp') return;
  const clinicId = info.channel.clinic_id;
  const { cfg } = await configOf(b, clinicId);
  if (cfg.integrations.log_whatsapp_replies === false) return;
  const contact = await b.entities.Contact.get(info.contact_id).catch(() => null);
  if (!contact?.phone) return;
  const lead = await findLead(b, clinicId, contact.phone);
  if (!lead) return;
  const { date, time } = localParts(clinicTz(cfg));
  const text = String(info.text || '').slice(0, 1000) || (info.msg_type ? `(${info.msg_type})` : '');
  await b.entities.ProspectTouch.create({ clinic_id: clinicId, lead_id: lead.id, type: 'resposta-lead', date, time, channel: 'whatsapp', text, by_who: 'lead' });
  await b.entities.ProspectLead.update(lead.id, {
    last_in_date: date, last_speaker: 'lead', last_interaction: date, touch_count: (lead.touch_count || 0) + 1,
    sdr_last_speaker: 'lead', sdr_last_speech_date: date, sdr_waiting: false,
  });
  await emitEvent(b, clinicId, 'lead.replied', { lead_id: lead.id, channel: 'whatsapp', date, time });
}

// ============================ entrada HTTP ============================

const EVENT_FIELDS: Record<string, string[]> = {
  'touch.created': ['lead_id', 'type', 'date', 'account'],
  'lead.phase_changed': ['lead_id', 'from', 'to'],
  'meeting.scheduled': ['lead_id', 'date', 'time', 'owner'],
};

export async function handleVoip(req: Request, ctx: ServiceCtx): Promise<Response> {
  try {
    const b = ctx.asServiceRole;
    if (req.method === 'GET') return json({ ok: true, service: 'voip' });
    const raw = await req.text();
    const url = new URL(req.url);
    if (url.searchParams.get('k')) return await handleWebhook(b, req, raw, ctx.appUrl);

    let body: any = {};
    try { body = raw ? JSON.parse(raw) : {}; } catch { return fail('bad_request', 'JSON inválido.', 400); }
    let user: any = null;
    try { user = await ctx.auth.me(); } catch { /* sem sessão */ }
    if (!user) return fail('unauthorized', 'Faça login para continuar.', 401);
    const clinicId = String(body.clinic_id || '');
    if (!clinicId || !canAccessClinic(user, clinicId)) return fail('forbidden', 'Sem acesso a esta empresa.', 403);
    const action = String(body.action || '');

    if (action === 'voip_status') return json({ ok: true, ...(await voipStatus(b, clinicId, ctx.appUrl)) });
    if (action === 'voip_dial') {
      if (!(await canDo(b, user, clinicId, 'Prospecção', 'create'))) return fail('forbidden', 'Você não tem permissão para ligar.', 403);
      return json({ ok: true, ...(await voipDial(b, clinicId, body, ctx.appUrl)) });
    }
    if (action === 'prospect_event') {
      if (!(await canDo(b, user, clinicId, 'Prospecção', 'create'))) return fail('forbidden', 'Sem permissão.', 403);
      const fields = EVENT_FIELDS[String(body.event)];
      if (!fields) return fail('bad_request', 'Evento desconhecido.', 400);
      const data = Object.fromEntries(fields.map((f) => [f, typeof body.data?.[f] === 'string' ? body.data[f].slice(0, 120) : null]));
      await emitEvent(b, clinicId, String(body.event), data);
      return json({ ok: true });
    }
    const admin = ['voip_save', 'voip_test', 'voip_disconnect', 'hook_save', 'hook_delete', 'hook_test'];
    if (!admin.includes(action)) return fail('unknown_action', 'Ação desconhecida.', 400);
    if (!(await isClinicAdmin(b, user, clinicId))) return fail('forbidden', 'Apenas administradores da empresa podem configurar a telefonia e as integrações.', 403);
    if (action === 'voip_save') return json({ ok: true, ...(await voipSave(b, clinicId, body, ctx.appUrl)) });
    if (action === 'voip_test') return json(await voipTest(b, clinicId, ctx.appUrl));
    if (action === 'voip_disconnect') { await voipDisconnect(b, clinicId); return json({ ok: true }); }
    if (action === 'hook_save') return json({ ok: true, ...(await hookSave(b, clinicId, body)) });
    if (action === 'hook_delete') { await hookDelete(b, clinicId, String(body.id || '')); return json({ ok: true }); }
    return json(await hookTest(b, clinicId, String(body.id || '')));
  } catch (e) {
    if (e instanceof CoreError) return fail(e.code, e.message, 200);
    console.error('voip error:', (e as Error)?.message);
    return fail('internal', 'Erro interno.', 500);
  }
}
