// Mensagens salvas (texto livre) e modelos oficiais do WhatsApp: gravação, envio para aprovação da Meta,
// sincronização do status e exclusão. Recebe sempre `b` = base44.asServiceRole.

import * as core from './core.ts';
import { CoreError } from './core.ts';
import { GRAPH_HOST, GRAPH_VERSION, MetaError, randomToken } from './lib.ts';
import { VARIABLES, buildWaCreatePayload, extractVars, validateWaTemplate, waSlug, waStatusFrom } from './autolib.ts';

const iso = () => new Date().toISOString();
const TEXT_MAX = 1000; // Instagram aceita até 1000 caracteres por mensagem

const gGet = (path: string, token: string, query?: Record<string, string | number>) =>
  core.graph('GET', GRAPH_HOST, `/${GRAPH_VERSION}${path}`, { token, query });

const pick = (o: any, keys: string[]) => Object.fromEntries(keys.filter((k) => o?.[k] !== undefined).map((k) => [k, o[k]]));
const SUBMITTED = ['pending', 'approved', 'paused', 'disabled', 'archived'];

export async function tplSave(b: any, clinicId: string, input: any) {
  const cur = input.id ? await b.entities.MessageTemplate.get(String(input.id)).catch(() => null) : null;
  if (input.id && (!cur || cur.clinic_id !== clinicId)) throw new CoreError('not_found', 'Mensagem não encontrada.');

  const kind = cur ? cur.kind : input.kind === 'whatsapp' ? 'whatsapp' : 'text';
  const locked = !!cur && kind === 'whatsapp' && SUBMITTED.includes(cur.status);
  const clean = (s: unknown) => String(s ?? '').replace(/\r\n/g, '\n');

  let data: Record<string, unknown>;
  if (locked) {
    // depois de enviada à Meta só o nome interno e a descrição mudam (o conteúdo é o que foi analisado)
    data = pick(input, ['name', 'description']);
  } else {
    data = {
      name: String(input.name || '').trim(), description: String(input.description || '').trim(), kind,
      body: clean(input.body).trim(),
    };
    if (kind === 'whatsapp') {
      Object.assign(data, {
        header_text: String(input.header_text || '').trim(), footer: String(input.footer || '').trim(),
        buttons: (input.buttons || []).map((x: any) => ({ type: x.type, text: String(x.text || '').trim(), url: x.url ? String(x.url).trim() : undefined, phone: x.phone ? String(x.phone).trim() : undefined })),
        samples: input.samples || {}, category: input.category === 'marketing' ? 'marketing' : 'utility',
        language: input.language || 'pt_BR', channel_id: input.channel_id || cur?.channel_id || undefined,
      });
    } else {
      if (!data.name) throw new CoreError('invalid_template', 'Dê um nome à mensagem.');
      if (!data.body) throw new CoreError('invalid_template', 'Escreva o texto da mensagem.');
      if ((data.body as string).length > TEXT_MAX) throw new CoreError('invalid_template', `O texto passa de ${TEXT_MAX} caracteres (limite do Instagram).`);
      const bad = extractVars(data.body as string).filter((x) => !VARIABLES[x]);
      if (bad.length) throw new CoreError('invalid_template', `Variáveis desconhecidas: ${bad.join(', ')}.`);
    }
  }
  if ('name' in data && !data.name) throw new CoreError('invalid_template', 'Dê um nome à mensagem.');
  if (cur) return b.entities.MessageTemplate.update(cur.id, data);
  return b.entities.MessageTemplate.create({ ...data, clinic_id: clinicId, status: 'draft' });
}

async function waChannelFor(b: any, clinicId: string, channelId?: string) {
  const list = (await b.entities.MessagingChannel.filter({ clinic_id: clinicId, type: 'whatsapp' })).filter((c: any) => c.status !== 'disconnected' && c.waba_id);
  const ch = channelId ? list.find((c: any) => c.id === channelId) : list[0];
  if (!ch) throw new CoreError('no_whatsapp', 'Conecte um número de WhatsApp em Integrações antes de enviar modelos para aprovação.');
  return ch;
}

export async function tplSubmit(b: any, clinicId: string, id: string, channelId?: string) {
  const t = await b.entities.MessageTemplate.get(id).catch(() => null);
  if (!t || t.clinic_id !== clinicId) throw new CoreError('not_found', 'Mensagem não encontrada.');
  if (t.kind !== 'whatsapp') throw new CoreError('not_whatsapp', 'Só os modelos do WhatsApp precisam de aprovação da Meta.');
  if (!['draft', 'rejected'].includes(t.status)) throw new CoreError('already_submitted', 'Este modelo já foi enviado à Meta. Para mudar o texto, duplique-o e envie a cópia.');
  const v = validateWaTemplate(t);
  if (v.errors.length) throw new CoreError('invalid_template', v.errors.join(' '));
  const ch = await waChannelFor(b, clinicId, channelId || t.channel_id);
  const token = await core.channelToken(b, ch);
  // o nome na Meta precisa ser único por idioma; o sufixo evita colisão ao reenviar um modelo reprovado
  const waName = `${waSlug(t.name)}_${randomToken(3)}`;
  const res = await core.graph('POST', GRAPH_HOST, `/${GRAPH_VERSION}/${ch.waba_id}/message_templates`, { token, body: buildWaCreatePayload(t, waName) });
  return b.entities.MessageTemplate.update(t.id, {
    wa_name: waName, waba_id: ch.waba_id, channel_id: ch.id, meta_template_id: String(res.id || ''),
    status: waStatusFrom(res.status), category: res.category ? String(res.category).toLowerCase() : t.category,
    rejection_reason: '', submitted_at: iso(), status_updated_at: iso(),
  });
}

// Confere na Meta o status de todos os modelos da empresa (webhook pode atrasar ou não estar assinado).
export async function syncClinicTemplates(b: any, clinicId: string) {
  const mine = (await b.entities.MessageTemplate.filter({ clinic_id: clinicId, kind: 'whatsapp' }, '-created_date', 500)).filter((t: any) => t.wa_name);
  if (!mine.length) return { updated: 0, checked: 0 };
  const channels = (await b.entities.MessagingChannel.filter({ clinic_id: clinicId, type: 'whatsapp' })).filter((c: any) => c.status !== 'disconnected' && c.waba_id);
  const wabas = new Map<string, any>();
  for (const c of channels) if (!wabas.has(c.waba_id)) wabas.set(c.waba_id, c);
  let updated = 0;
  const seen = new Set<string>();
  const listed = new Map<string, number>();
  for (const [wabaId, ch] of wabas) {
    const token = await core.channelToken(b, ch);
    let after: string | undefined;
    for (let page = 0; page < 5; page++) {
      const r = await gGet(`/${wabaId}/message_templates`, token, { fields: 'id,name,status,category,language,rejected_reason,quality_score', limit: 100, ...(after ? { after } : {}) });
      for (const m of r.data || []) {
        const row = mine.find((t: any) => (t.meta_template_id && t.meta_template_id === String(m.id)) || (t.wa_name === m.name && (t.language || 'pt_BR') === m.language));
        listed.set(wabaId, (listed.get(wabaId) || 0) + 1);
        if (!row) continue;
        seen.add(row.id);
        const status = waStatusFrom(m.status);
        const reason = m.rejected_reason && m.rejected_reason !== 'NONE' ? String(m.rejected_reason) : '';
        const quality = m.quality_score?.score || '';
        const patch: Record<string, unknown> = { last_synced_at: iso() };
        if (status !== row.status) { patch.status = status; patch.status_updated_at = iso(); updated++; }
        if (reason !== (row.rejection_reason || '')) patch.rejection_reason = reason;
        if (m.category && String(m.category).toLowerCase() !== row.category) patch.category = String(m.category).toLowerCase();
        if (quality && quality !== row.quality) patch.quality = quality;
        if (!row.meta_template_id) patch.meta_template_id = String(m.id);
        await b.entities.MessageTemplate.update(row.id, patch);
      }
      after = r.paging?.cursors?.after;
      if (!r.paging?.next || !after) break;
    }
  }
  // modelo que não aparece mais na Meta foi excluído por lá
  for (const t of mine) {
    if (!seen.has(t.id) && t.status !== 'archived' && wabas.has(t.waba_id) && (listed.get(t.waba_id) || 0) > 0) {
      await b.entities.MessageTemplate.update(t.id, { status: 'archived', status_updated_at: iso(), last_synced_at: iso() });
      updated++;
    }
  }
  return { updated, checked: mine.length };
}

export async function tplDelete(b: any, clinicId: string, id: string) {
  const t = await b.entities.MessageTemplate.get(id).catch(() => null);
  if (!t || t.clinic_id !== clinicId) throw new CoreError('not_found', 'Mensagem não encontrada.');
  const autos = (await b.entities.Automation.filter({ clinic_id: clinicId }, '-created_date', 500))
    .filter((a: any) => (a.steps || []).some((s: any) => s.template_id === id || s.fallback_template_id === id));
  if (autos.length) throw new CoreError('in_use', `Esta mensagem é usada pelas automações: ${autos.map((a: any) => a.name).join(', ')}. Remova-a delas antes de excluir.`);
  if (t.kind === 'whatsapp' && t.wa_name && t.waba_id) {
    try {
      const ch = await waChannelFor(b, clinicId, t.channel_id);
      await core.graph('DELETE', GRAPH_HOST, `/${GRAPH_VERSION}/${t.waba_id}/message_templates`, {
        token: await core.channelToken(b, ch), query: { name: t.wa_name, ...(t.meta_template_id ? { hsm_id: t.meta_template_id } : {}) },
      });
    } catch (e) {
      // já não existe na Meta (ou número desconectado): o que importa é limpar aqui
      if (!(e instanceof MetaError) && !(e instanceof CoreError)) throw e;
    }
  }
  await b.entities.MessageTemplate.delete(id);
}

// Webhook message_template_status_update: a Meta avisa aprovação, reprovação, pausa…
export async function applyTemplateStatusEvent(b: any, clinicId: string, v: any) {
  const lang = String(v.message_template_language || '').replace('-', '_');
  const mine = await b.entities.MessageTemplate.filter({ clinic_id: clinicId, kind: 'whatsapp' }, '-created_date', 500);
  const row = mine.find((t: any) => (t.meta_template_id && t.meta_template_id === String(v.message_template_id))
    || (t.wa_name === v.message_template_name && (!lang || (t.language || 'pt_BR') === lang)));
  if (!row) return false;
  const reason = v.rejection_info?.reason
    ? `${v.rejection_info.reason}${v.rejection_info.recommendation ? ` ${v.rejection_info.recommendation}` : ''}`
    : v.reason && v.reason !== 'NONE' ? String(v.reason) : '';
  const patch: Record<string, unknown> = { status: waStatusFrom(v.event), status_updated_at: iso() };
  if (['REJECTED', 'DISABLED', 'FLAGGED', 'PAUSED'].includes(String(v.event))) patch.rejection_reason = reason;
  else if (String(v.event) === 'APPROVED') patch.rejection_reason = '';
  if (v.message_template_category) patch.category = String(v.message_template_category).toLowerCase();
  await b.entities.MessageTemplate.update(row.id, patch);
  return true;
}
