import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';

// Motor de integração com planilhas do Google.
//
// Duas portas de entrada para as mesmas linhas:
//   • push  — o Apps Script da planilha envia as linhas assim que a planilha muda
//             (autenticado por um token secreto por integração, sem usuário logado);
//   • pull  — a função lê o CSV público da planilha (agendada a cada 15 min pelo workflow
//             "Sincronizar planilhas" e pelo botão "Sincronizar agora").
// Ambas passam por processRows(): idempotente por linha (row_key), então rodar duas vezes,
// ou receber a mesma linha por push e por pull, nunca duplica nada.
//
// Toda linha nova vira um lead na "Triagem" da empresa de destino, sem responsável, para o
// operador decidir. Se o lead já existir (telefone, Instagram ou e-mail), não cria outro:
// só registra o novo preenchimento no histórico do lead existente.

const SP_OFFSET_MS = -3 * 3600 * 1000; // America/Sao_Paulo (sem horário de verão desde 2019)
const MAX_NEW_ROWS_PER_RUN = 120;
const SCHEDULED_THROTTLE_MS = 5 * 60 * 1000;
const MAPPABLE = ['name', 'phone', 'instagram', 'email', 'submitted_at'];

class SheetError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

// ---------- CSV ----------

function parseCsv(input: string): string[][] {
  const text = input.replace(/^﻿/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cur += '"'; i++; } else inQuotes = false;
      } else cur += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cur); cur = '';
      rows.push(row); row = [];
    } else cur += ch;
  }
  if (cur !== '' || row.length > 0) { row.push(cur); rows.push(row); }
  return rows;
}

function csvToRecords(text: string) {
  const grid = parseCsv(text).filter(r => r.some(c => c.trim() !== ''));
  if (grid.length === 0) return { headers: [] as string[], records: [] as Record<string, string>[] };
  const seen: Record<string, number> = {};
  const headers = grid[0].map((h) => {
    const base = h.trim();
    if (!base) return '';
    seen[base] = (seen[base] || 0) + 1;
    return seen[base] > 1 ? `${base} (${seen[base]})` : base;
  });
  const records = grid.slice(1).map((cells) => {
    const o: Record<string, string> = {};
    headers.forEach((h, i) => { if (h) o[h] = (cells[i] ?? '').trim(); });
    return o;
  });
  return { headers: headers.filter(Boolean), records };
}

async function fetchSheet(sheetId: string, gid?: string) {
  const url = `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=${gid || '0'}`;
  let res: Response;
  try {
    res = await fetch(url, { redirect: 'follow' });
  } catch (_e) {
    throw new SheetError('network', 'Não foi possível acessar o Google Sheets agora.');
  }
  const type = res.headers.get('content-type') || '';
  // Planilha privada (ou link inexistente) devolve a página de login do Google, em HTML.
  if (!res.ok || type.includes('text/html')) {
    throw new SheetError('private', 'A planilha não está compartilhada como "qualquer pessoa com o link pode ver".');
  }
  return csvToRecords(await res.text());
}

// ---------- normalizadores ----------

function normPhone(raw: unknown): string {
  let d = String(raw ?? '').replace(/\D/g, '');
  if (d.startsWith('55') && d.length >= 12) d = d.slice(2);
  return d;
}

function formatPhoneBR(d: string): string {
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return d;
}

function normInstagram(raw: unknown): string {
  let s = String(raw ?? '').trim();
  if (!s) return '';
  const m = s.match(/instagram\.com\/([A-Za-z0-9._]+)/i);
  if (m) s = m[1];
  return s.replace(/^@+/, '').replace(/[/?#].*$/, '').trim().toLowerCase();
}

function humanizeHandle(handle: string): string {
  return handle
    .replace(/[._]+/g, ' ')
    .replace(/\d+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');
}

// Datas sem fuso (como as de formulário) são lidas como horário de Brasília.
function parseDateTime(raw: unknown): string | null {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  let iso: string | null = null;
  const br = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (br) {
    const [, dd, mm, yyyy, hh = '00', mi = '00', ss = '00'] = br;
    iso = `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}T${hh.padStart(2, '0')}:${mi}:${ss}-03:00`;
  } else if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const t = s.replace(' ', 'T');
    iso = /(Z|[+-]\d{2}:?\d{2})$/.test(t) ? t : `${t.length === 10 ? t + 'T00:00:00' : t}-03:00`;
  }
  if (!iso) return null;
  const d = new Date(iso);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

function spDateStr(d: Date): string {
  return new Date(d.getTime() + SP_OFFSET_MS).toISOString().slice(0, 10);
}

async function hashRow(row: Record<string, string>): Promise<string> {
  const joined = Object.keys(row).sort().map((k) => `${k}=${row[k]}`).join('|');
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(joined));
  return 'h_' + Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

// ---------- CRM ----------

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

async function buildContactIndex(b: any, clinicId: string) {
  const contacts = await b.entities.Contact.filter(
    { clinic_id: clinicId }, '-created_date', 5000, 0, ['id', 'phone', 'instagram', 'email', 'history', 'deleted_at'],
  );
  const phone = new Map<string, any>();
  const instagram = new Map<string, any>();
  const email = new Map<string, any>();
  for (const c of contacts) {
    if (c.deleted_at) continue;
    const p = normPhone(c.phone);
    if (p) phone.set(p, c);
    const ig = normInstagram(c.instagram);
    if (ig) instagram.set(ig, c);
    const em = String(c.email || '').trim().toLowerCase();
    if (em) email.set(em, c);
  }
  return { phone, instagram, email };
}

function extractFields(row: Record<string, string>, mapping: Record<string, string>) {
  const out: Record<string, string> = {};
  for (const [header, target] of Object.entries(mapping || {})) {
    if (!MAPPABLE.includes(target)) continue;
    const v = (row[header] ?? '').trim();
    if (v && !out[target]) out[target] = v;
  }
  return out;
}

async function processRows(b: any, integ: any, rawRows: Record<string, unknown>[]) {
  const result = { created: 0, duplicates: 0, errors: 0, skipped: 0, remaining: 0, error_messages: [] as string[] };
  const mapping = integ.mapping || {};
  const keyCol = integ.unique_key_column || '';

  const existing = await b.entities.SheetRecord.filter({ integration_id: integ.id }, '-created_date', 5000, 0, ['row_key']);
  const seen = new Set<string>(existing.map((r: any) => r.row_key));

  const pending: { row: Record<string, string>; key: string }[] = [];
  for (const raw of rawRows) {
    const row: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw || {})) {
      const header = String(k).trim();
      if (header) row[header] = String(v ?? '').trim();
    }
    if (!Object.values(row).some((v) => v !== '')) continue;
    const key = keyCol && row[keyCol] ? row[keyCol] : await hashRow(row);
    if (seen.has(key)) { result.skipped++; continue; }
    seen.add(key);
    pending.push({ row, key });
  }
  if (pending.length === 0) return result;

  const batch = pending.slice(0, MAX_NEW_ROWS_PER_RUN);
  result.remaining = pending.length - batch.length;

  const target = await getTriageTarget(b, integ.clinic_id);
  const index = await buildContactIndex(b, integ.clinic_id);
  const source = integ.default_source || integ.name;

  for (const { row, key } of batch) {
    try {
      // Reconfere logo antes de gravar: push e pull podem se cruzar.
      const again = await b.entities.SheetRecord.filter({ integration_id: integ.id, row_key: key }, '-created_date', 1, 0, ['id']);
      if (again.length > 0) { result.skipped++; continue; }

      const f = extractFields(row, mapping);
      const phoneDigits = normPhone(f.phone);
      const ig = normInstagram(f.instagram);
      const email = String(f.email || '').trim().toLowerCase();
      const submittedIso = parseDateTime(f.submitted_at);
      const when = submittedIso ? new Date(submittedIso) : new Date();

      const match =
        (phoneDigits && index.phone.get(phoneDigits)) ||
        (ig && index.instagram.get(ig)) ||
        (email && index.email.get(email)) ||
        null;

      if (match) {
        const entry = {
          event: `Novo preenchimento recebido via integração "${integ.name}"`,
          date: new Date().toISOString(),
          details: 'O lead já existia no CRM — nenhum cadastro novo foi criado.',
          user_id: null,
          user_name: 'Integração',
        };
        match.history = [...(match.history || []), entry];
        await b.entities.Contact.update(match.id, { history: match.history });
        await b.entities.SheetRecord.create({
          integration_id: integ.id, clinic_id: integ.clinic_id, row_key: key,
          submitted_at: submittedIso || undefined, data: row, contact_id: match.id, sync_status: 'duplicate',
        });
        result.duplicates++;
        continue;
      }

      const name = f.name || (ig ? humanizeHandle(ig) : '') || (email ? email.split('@')[0] : '') || 'Lead sem nome';
      const payload: Record<string, unknown> = {
        clinic_id: integ.clinic_id,
        name,
        type: 'lead',
        pipeline_id: target.pipeline_id,
        stage_id: target.stage_id,
        source,
        entered_date: spDateStr(when),
        status: 'active',
        tags: [],
        custom_fields: {},
        history: [{
          event: `Lead recebido via integração "${integ.name}"`,
          date: new Date().toISOString(),
          details: `Entrou na Triagem. Origem: ${source}`,
          user_id: null,
          user_name: 'Integração',
        }],
      };
      if (phoneDigits) payload.phone = formatPhoneBR(phoneDigits);
      if (ig) payload.instagram = ig;
      if (email) payload.email = email;

      const created = await b.entities.Contact.create(payload);
      if (phoneDigits) index.phone.set(phoneDigits, created);
      if (ig) index.instagram.set(ig, created);
      if (email) index.email.set(email, created);

      await b.entities.SheetRecord.create({
        integration_id: integ.id, clinic_id: integ.clinic_id, row_key: key,
        submitted_at: submittedIso || undefined, data: row, contact_id: created.id, sync_status: 'created',
      });
      result.created++;
    } catch (e) {
      result.errors++;
      if (result.error_messages.length < 3) result.error_messages.push(String((e as Error)?.message || e));
    }
  }
  return result;
}

async function finishRun(b: any, integ: any, result: any, extra: Record<string, unknown> = {}) {
  await b.entities.SheetIntegration.update(integ.id, {
    last_sync_at: new Date().toISOString(),
    last_sync_status: result.errors > 0 && result.created === 0 && result.duplicates === 0 ? 'error' : 'ok',
    last_error: result.error_messages?.join(' | ') || '',
    created_count: (integ.created_count || 0) + result.created,
    duplicate_count: (integ.duplicate_count || 0) + result.duplicates,
    error_count: result.errors,
    ...extra,
  });
}

async function pullIntegration(b: any, integ: any) {
  try {
    const { headers, records } = await fetchSheet(integ.sheet_id, integ.gid);
    const result = await processRows(b, integ, records);
    await finishRun(b, integ, result, { headers });
    return result;
  } catch (e) {
    if (e instanceof SheetError) {
      await b.entities.SheetIntegration.update(integ.id, {
        last_sync_at: new Date().toISOString(),
        last_sync_status: e.code === 'private' ? 'private' : 'error',
        last_error: e.message,
      });
    }
    throw e;
  }
}

// ---------- autenticação ----------

async function currentUser(base44: any) {
  try { return await base44.auth.me(); } catch (_e) { return null; }
}

function canAccessClinic(user: any, clinicId: string) {
  if (!user) return false;
  if (user.role === 'master') return true;
  const ids = user.clinic_ids || user.data?.clinic_ids || [];
  return ids.includes(clinicId);
}

async function findByToken(b: any, token: unknown) {
  if (!token || typeof token !== 'string' || token.length < 16) return null;
  const list = await b.entities.SheetIntegration.filter({ webhook_token: token });
  return list[0] || null;
}

// ---------- handler ----------

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const b = base44.asServiceRole;
    const body = await req.json().catch(() => ({}));
    const action = body.action || 'pull_all';

    if (action === 'ping') {
      const integ = await findByToken(b, body.token);
      if (!integ) return Response.json({ error: 'Token inválido.' }, { status: 403 });
      return Response.json({ ok: true, integration: integ.name });
    }

    if (action === 'push') {
      const integ = await findByToken(b, body.token);
      if (!integ) return Response.json({ error: 'Token inválido.' }, { status: 403 });
      if (integ.status !== 'active') return Response.json({ ok: true, paused: true });
      const rows = Array.isArray(body.rows) ? body.rows.slice(0, 200) : [];
      const result = await processRows(b, integ, rows);
      await finishRun(b, integ, result);
      return Response.json({ ok: true, ...result });
    }

    // Disparo agendado (sem usuário): confere todas as integrações ativas com leitura por link.
    if (action === 'pull_all') {
      const list = await b.entities.SheetIntegration.filter({ status: 'active' });
      const summary: Record<string, unknown>[] = [];
      for (const integ of list) {
        if (integ.method === 'push') continue;
        const last = integ.last_sync_at ? new Date(integ.last_sync_at).getTime() : 0;
        if (Date.now() - last < SCHEDULED_THROTTLE_MS) continue;
        try {
          const r = await pullIntegration(b, integ);
          summary.push({ id: integ.id, created: r.created, duplicates: r.duplicates, errors: r.errors });
        } catch (e) {
          summary.push({ id: integ.id, error: (e as Error).message });
        }
      }
      return Response.json({ ok: true, checked: summary.length, summary });
    }

    // A partir daqui é a tela do sistema: exige usuário logado.
    const user = await currentUser(base44);
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    if (action === 'preview') {
      const m = String(body.sheet_url || '').match(/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
      if (!m) return Response.json({ ok: false, error: 'invalid_url' });
      const gidMatch = String(body.sheet_url).match(/[#&?]gid=(\d+)/);
      try {
        const { headers, records } = await fetchSheet(m[1], gidMatch?.[1]);
        return Response.json({
          ok: true, sheet_id: m[1], gid: gidMatch?.[1] || '0',
          headers, total: records.length, sample: records.slice(0, 5),
          rows_for_analysis: records.slice(0, 200),
        });
      } catch (e) {
        if (e instanceof SheetError) return Response.json({ ok: false, error: e.code, message: e.message });
        throw e;
      }
    }

    if (action === 'pull') {
      const integ = body.integration_id ? await b.entities.SheetIntegration.get(body.integration_id) : null;
      if (!integ) return Response.json({ error: 'Integração não encontrada.' }, { status: 404 });
      if (!canAccessClinic(user, integ.clinic_id)) return Response.json({ error: 'Forbidden' }, { status: 403 });
      try {
        const result = await pullIntegration(b, integ);
        return Response.json({ ok: true, ...result });
      } catch (e) {
        if (e instanceof SheetError) return Response.json({ ok: false, error: e.code, message: e.message });
        throw e;
      }
    }

    return Response.json({ error: `Ação desconhecida: ${action}` }, { status: 400 });
  } catch (error) {
    console.error('sheetSync error:', error);
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
