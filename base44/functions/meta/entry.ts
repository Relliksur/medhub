import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';
import * as core from './core.ts';
import * as engine from './engine.ts';
import * as templates from './templates.ts';
import * as automations from './automations.ts';
import { REQUIRED_SCOPES, safeOrigin, timingSafeEqual, verifySignature, webhookUrl } from './lib.ts';

// Integração com a plataforma Meta: WhatsApp (Cloud API), Messenger e Instagram Direct.
//
// Esta função faz três papéis, no mesmo endereço /functions/meta:
//   • GET  ?hub.mode=subscribe...   — a Meta confirma o webhook (verify token);
//   • POST com X-Hub-Signature-256  — a Meta entrega mensagens e status (validado com o App Secret);
//   • POST com JSON { action }      — a tela do sistema (Atendimento / Integrações), exige usuário logado.
// As chaves (App Secret, tokens) ficam na entidade ChannelSecret, sem nenhuma permissão de leitura
// para o navegador: só esta função (service role) as enxerga.

// Liga o webhook ao motor de automações e aos modelos (core.ts não importa nenhum dos dois).
core.hooks.onInbound = (b, info) => engine.onInbound(b, info);
core.hooks.onTemplateStatus = async (b, app, value) => { await templates.applyTemplateStatusEvent(b, app.clinic_id, value); };

const DEFAULT_ORIGIN = 'https://med-hub.base44.app';
const BAD_SIGNATURE_MSG = 'A Meta enviou uma mensagem com assinatura inválida. Confira se o App Secret salvo é o do app (Configurações do app → Básico) e salve de novo.';

const json = (data: unknown, status = 200) => Response.json(data, { status });
const fail = (error: string, message: string, status = 200) => json({ ok: false, error, message }, status);

function canAccessClinic(user: any, clinicId: string) {
  if (!user || !clinicId) return false;
  if (user.role === 'master') return true;
  const ids = user.clinic_ids || user.data?.clinic_ids || [];
  return ids.includes(clinicId);
}

async function isClinicAdmin(b: any, user: any, clinicId: string) {
  if (!user) return false;
  if (user.role === 'master') return true;
  if (!canAccessClinic(user, clinicId)) return false;
  const email = String(user.email || '').toLowerCase();
  const rows = await b.entities.ClinicMember.filter({ organization_id: clinicId });
  return rows.some((m: any) => m.role === 'admin' && (m.user_id === user.id || String(m.email || '').toLowerCase() === email));
}

// Espelha as permissões do módulo "Comunicação" que a tela aplica: master e admin da empresa têm
// tudo; os demais dependem da função personalizada (view para ler, create para enviar).
async function canUseInbox(b: any, user: any, clinicId: string, op: 'view' | 'create') {
  return canDo(b, user, clinicId, 'Comunicação', op);
}

// Mesma regra de usePermissions() no navegador, para qualquer módulo ("Comunicação", "Automações"…).
async function canDo(b: any, user: any, clinicId: string, module: string, op: string) {
  if (!canAccessClinic(user, clinicId)) return false;
  if (user.role === 'master' || user.role === 'admin') return true;
  const email = String(user.email || '').toLowerCase();
  const rows = await b.entities.ClinicMember.filter({ organization_id: clinicId });
  const me = rows.find((m: any) => m.user_id === user.id || String(m.email || '').toLowerCase() === email);
  if (!me) return false;
  if (me.role === 'admin') return true;
  if (!me.custom_role_id) return false;
  const role = await b.entities.Role.get(me.custom_role_id).catch(() => null);
  return role?.clinic_id === clinicId && role?.permissions?.[module]?.[op] === true;
}

async function handleWebhookGet(b: any, url: URL) {
  const key = url.searchParams.get('k') || '';
  const challenge = url.searchParams.get('hub.challenge') || '';
  const token = url.searchParams.get('hub.verify_token') || '';
  if (url.searchParams.get('hub.mode') !== 'subscribe' || !key) return new Response('Forbidden', { status: 403 });
  const app = (await b.entities.MetaApp.filter({ public_key: key }))[0];
  if (!app || !timingSafeEqual(String(app.verify_token || ''), token)) return new Response('Forbidden', { status: 403 });
  return new Response(challenge, { status: 200, headers: { 'Content-Type': 'text/plain' } });
}

async function handleWebhookPost(b: any, url: URL, raw: string, signature: string) {
  const key = url.searchParams.get('k') || '';
  const app = key ? (await b.entities.MetaApp.filter({ public_key: key }))[0] : null;
  if (!app) return new Response('Forbidden', { status: 403 });
  const secret = await core.getAppSecretForVerify(b, app);
  if (!secret || !(await verifySignature(secret, raw, signature))) {
    console.error('meta webhook: assinatura inválida');
    // deixa o motivo visível em Integrações (App Secret trocado ou digitado errado é a causa mais comum)
    if (app.last_error !== BAD_SIGNATURE_MSG) await b.entities.MetaApp.update(app.id, { last_error: BAD_SIGNATURE_MSG });
    return new Response('Forbidden', { status: 403 });
  }
  let payload: unknown;
  try { payload = JSON.parse(raw); } catch (_e) { return new Response('Bad Request', { status: 400 }); }
  const result = await core.processWebhook(b, app, payload);
  const last = app.last_webhook_at ? new Date(app.last_webhook_at).getTime() : 0;
  if (Date.now() - last > 60_000 || app.last_error === BAD_SIGNATURE_MSG) {
    await b.entities.MetaApp.update(app.id, {
      last_webhook_at: new Date().toISOString(),
      ...(app.last_error === BAD_SIGNATURE_MSG ? { last_error: '' } : {}),
    });
  }
  return json({ ok: true, ...result });
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const b = base44.asServiceRole;
    const url = new URL(req.url);

    if (req.method === 'GET') {
      if (url.searchParams.get('hub.mode')) return await handleWebhookGet(b, url);
      return json({ ok: true, service: 'meta' });
    }

    const raw = await req.text();
    const signature = req.headers.get('x-hub-signature-256');
    if (signature) return await handleWebhookPost(b, url, raw, signature);

    let body: any = {};
    try { body = raw ? JSON.parse(raw) : {}; } catch (_e) { return fail('bad_request', 'JSON inválido.', 400); }
    const action = String(body.action || '');

    // Disparo agendado (sem usuário): renova tokens e confere a saúde das conexões.
    if (action === 'maintenance') return json(await core.maintenance(b));
    // Disparo agendado (a cada 5 min): retoma esperas e varre leads novos, conversas paradas e agendamentos.
    if (action === 'automation_tick') return json(await engine.tick(b));

    let user: any = null;
    try { user = await base44.auth.me(); } catch (_e) { /* sem sessão */ }
    if (!user) return fail('unauthorized', 'Faça login para continuar.', 401);

    // ----- ações de atendimento: qualquer membro da empresa -----
    if (action === 'send' || action === 'mark_read' || action === 'media' || action === 'templates' || action === 'start_conversation') {
      let clinicId = '';
      if (action === 'send' || action === 'mark_read') {
        const c = await b.entities.Conversation.get(String(body.conversation_id || '')).catch(() => null);
        clinicId = c?.clinic_id || '';
      } else if (action === 'media') {
        const m = await b.entities.Message.get(String(body.message_id || '')).catch(() => null);
        clinicId = m?.clinic_id || '';
      } else {
        const ch = await b.entities.MessagingChannel.get(String(body.channel_id || '')).catch(() => null);
        clinicId = ch?.clinic_id || '';
      }
      if (!clinicId) return fail('not_found', 'Registro não encontrado.', 404);
      const op = action === 'send' || action === 'start_conversation' ? 'create' : 'view';
      if (!(await canUseInbox(b, user, clinicId, op))) {
        return fail('forbidden', 'Você não tem permissão para esta ação em Atendimento.', 403);
      }
      const sender = { id: user.id, name: user.full_name || user.email };

      if (action === 'send') {
        const msg = await core.sendMessage(b, {
          conversation_id: body.conversation_id, text: body.text, attachment: body.attachment, template: body.template, sender,
        });
        return json({ ok: true, message: msg });
      }
      if (action === 'start_conversation') {
        return json({
          ok: true,
          ...(await core.startConversation(b, { channel_id: body.channel_id, contact_id: body.contact_id, template: body.template, sender })),
        });
      }
      if (action === 'mark_read') {
        await core.markRead(b, body.conversation_id);
        return json({ ok: true });
      }
      if (action === 'templates') return json({ ok: true, templates: await core.listTemplates(b, body.channel_id) });
      return json({ ok: true, ...(await core.resolveMedia(b, body.message_id)) });
    }

    const clinicId = String(body.clinic_id || '');

    // ----- eventos do CRM (mudou de etapa, concluiu tarefa): qualquer membro da empresa -----
    if (action === 'automation_event') {
      if (!clinicId || !canAccessClinic(user, clinicId)) return fail('forbidden', 'Sem acesso a esta empresa.', 403);
      const r = await engine.clientEvent(b, clinicId, body);
      return json({ ok: true, started: r.started, changed: r.changed });
    }

    // ----- automações e mensagens: permissão do módulo "Automações" -----
    const AUTO_OPS: Record<string, string> = {
      auto_save: body.id ? 'edit' : 'create', auto_toggle: 'edit', auto_delete: 'delete', auto_preview: 'view', run_cancel: 'edit',
      tpl_save: body.id ? 'edit' : 'create', tpl_submit: 'edit', tpl_sync: 'view', tpl_delete: 'delete',
    };
    if (AUTO_OPS[action]) {
      if (!clinicId) return fail('bad_request', 'Empresa não informada.', 400);
      if (!(await canDo(b, user, clinicId, 'Automações', AUTO_OPS[action]))) {
        return fail('forbidden', 'Você não tem permissão para esta ação em Automações.', 403);
      }
      if (action === 'auto_save') return json({ ok: true, ...(await automations.autoSave(b, clinicId, body)) });
      if (action === 'auto_toggle') return json({ ok: true, ...(await automations.autoToggle(b, clinicId, String(body.id || ''), !!body.enabled)) });
      if (action === 'auto_delete') { await automations.autoDelete(b, clinicId, String(body.id || '')); return json({ ok: true }); }
      if (action === 'auto_preview') return json({ ok: true, ...(await automations.previewRule(b, clinicId, body)) });
      if (action === 'run_cancel') return json({ ok: true, run: await engine.cancelRun(b, clinicId, String(body.run_id || '')) });
      if (action === 'tpl_save') return json({ ok: true, template: await templates.tplSave(b, clinicId, body) });
      if (action === 'tpl_submit') return json({ ok: true, template: await templates.tplSubmit(b, clinicId, String(body.id || ''), body.channel_id) });
      if (action === 'tpl_sync') return json({ ok: true, ...(await templates.syncClinicTemplates(b, clinicId)) });
      await templates.tplDelete(b, clinicId, String(body.id || ''));
      return json({ ok: true });
    }

    // ----- configuração: apenas administradores da empresa (ou master) -----
    if (!clinicId) return fail('bad_request', 'Empresa não informada.', 400);
    if (!(await isClinicAdmin(b, user, clinicId))) {
      return fail('forbidden', 'Apenas administradores podem configurar as integrações da Meta.', 403);
    }
    const origin = safeOrigin(body.origin, DEFAULT_ORIGIN);

    if (action === 'status') {
      const app = await core.getAppByClinic(b, clinicId);
      const channels = await b.entities.MessagingChannel.filter({ clinic_id: clinicId });
      return json({
        ok: true,
        app: core.publicApp(app, app ? await core.secretFlags(b, app) : {}),
        webhook_url: app ? webhookUrl(origin, app.public_key) : null,
        required_scopes: REQUIRED_SCOPES,
        channels,
      });
    }

    if (action === 'save_app') {
      const app = await core.saveApp(b, clinicId, { app_id: body.app_id, app_secret: body.app_secret, app_name: body.app_name });
      return json({ ok: true, app: core.publicApp(app, await core.secretFlags(b, app)), webhook_url: webhookUrl(origin, app.public_key) });
    }

    // as demais ações exigem o app já cadastrado
    const app = await core.getAppByClinic(b, clinicId);
    if (!app) return fail('no_app', 'Cadastre primeiro o App ID e o App Secret do app da Meta.');

    if (action === 'save_token') return json({ ok: true, token: await core.saveSystemToken(b, app, body.token) });
    if (action === 'register_webhook') {
      return json({ ok: true, results: await core.registerWebhook(b, app, webhookUrl(origin, app.public_key)) });
    }
    if (action === 'discover') return json({ ok: true, ...(await core.discover(b, app)) });
    if (action === 'connect_whatsapp') return json({ ok: true, ...(await core.connectWhatsApp(b, app, body)) });
    if (action === 'wa_registration') return json({ ok: true, phone: await core.whatsappRegistration(b, app, body) });
    if (action === 'connect_messenger') return json({ ok: true, ...(await core.connectMessenger(b, app, body)) });
    if (action === 'connect_instagram') return json({ ok: true, ...(await core.connectInstagram(b, app, body)) });
    if (action === 'set_channel_label') {
      return json({ ok: true, channel: await core.setChannelLabel(b, clinicId, String(body.channel_id || ''), body.label) });
    }
    if (action === 'disconnect') {
      const ch = await b.entities.MessagingChannel.get(String(body.channel_id || '')).catch(() => null);
      if (!ch || ch.clinic_id !== clinicId) return fail('not_found', 'Canal não encontrado.', 404);
      await core.disconnectChannel(b, ch.id);
      return json({ ok: true });
    }

    return fail('unknown_action', `Ação desconhecida: ${action}`, 400);
  } catch (error) {
    if (error instanceof core.CoreError) return fail(error.code, error.message);
    const meta = core.metaErrorPayload(error);
    if (meta) return json(meta);
    console.error('meta error:', (error as Error)?.message);
    return json({ ok: false, error: 'internal', message: (error as Error)?.message || 'Erro interno.' }, 500);
  }
}
