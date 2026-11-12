// Banco e Graph API simulada, compartilhados pelos testes da função `meta`.
// Dois modos (variável META_TEST_DB):
//   (padrão) mock: banco em memória, rápido, igual ao que os testes sempre usaram;
//   real     : DataService + SQLite com as migrações reais (valida a camada nova: validação,
//              enums, consultas, JSON). Os MESMOS testes rodam nos dois modos.
import { NodeDb } from "../d1-node.ts";
import { serviceClient } from "../../src/meta/service-client.ts";
import { decodeRow } from "../../src/data.ts";
import { META } from "../../src/meta.ts";
import { makeIdentity } from "./identity.ts";
// ---------- banco em memória ----------
export function makeDb(): any {
  if (process.env.META_TEST_DB === 'real') return makeRealDb();
  return makeMockDb();
}

function makeMockDb() {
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
  const entities: any = new Proxy({}, { get: (_t, p: string) => entity(p) });
  return { entities, tables, integrations: { Core: {
    async UploadPrivateFile() { return { file_uri: 'private/x/file' }; },
    async CreateFileSignedUrl({ file_uri }: any) { return { signed_url: `https://signed/${file_uri}` }; },
  } } };
}

// ---------- Graph API simulada ----------
export type Call = { method: string; url: URL; headers: Record<string, string>; body: any };
export let calls: Call[] = [];
let routes: Array<{ match: (c: Call) => boolean; reply: () => { status?: number; body: unknown } }> = [];
export const realFetch = globalThis.fetch;
export function installFetch() {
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
export function resetRoutes() { routes = []; }
export const route = (method: string, pathPart: string, body: unknown, status = 200) =>
  routes.push({ match: (c) => c.method === method && c.url.pathname.includes(pathPart), reply: () => ({ status, body }) });

export async function seedClinic(db: any) {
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


// ---------- modo real ----------
function makeRealDb() {
  const ndb = new NodeDb();
  // preserve: os testes definem id/created_date à mão (só o papel de importação pode, em produção)
  const svc: any = serviceClient(ndb, undefined, { preserve: true });
  const ident = makeIdentity(svc);
  const tables = new Proxy({} as Record<string, any[]>, {
    // leitura síncrona (node:sqlite é síncrono): cada acesso devolve um retrato atual da tabela
    get: (_t, name: string) => {
      if (!(name in META)) return undefined;
      return (ndb.raw.prepare(`SELECT * FROM "${name}" ORDER BY rowid`).all() as any[]).map((r) => ident.track(name, decodeRow(name, r)));
    },
  });
  return {
    entities: ident.entities,
    tables,
    raw: ndb.raw,
    integrations: { Core: {
      async UploadPrivateFile() { return { file_uri: 'private/x/file' }; },
      async CreateFileSignedUrl({ file_uri }: any) { return { signed_url: `https://signed/${file_uri}` }; },
    } },
  };
}

// ---------- helpers que funcionam nos dois modos ----------
export async function clearTable(db: any, name: string) {
  if (db.raw) db.raw.prepare(`DELETE FROM "${name}"`).run(); else db.tables[name].length = 0;
}
export async function patchRow(db: any, name: string, index: number, patch: Record<string, unknown>) {
  const row = db.tables[name][index];
  await db.entities[name].update(row.id, patch);
}
export async function seedRow(db: any, name: string, row: Record<string, unknown>) {
  if (db.raw) {
    const cols = Object.keys(row);
    const now = new Date().toISOString();
    const vals = cols.map((c) => (typeof row[c] === 'object' && row[c] !== null ? JSON.stringify(row[c]) : row[c]));
    db.raw.prepare(`INSERT INTO "${name}" (id, created_date, updated_date, ${cols.map((c) => '"' + c + '"').join(',')}) VALUES (?, ?, ?, ${cols.map(() => '?').join(',')})`)
      .run(row.id ?? name + '_seed', now, now, ...(vals as any[]));
  } else {
    (db.tables[name] ||= []).push({ ...row });
  }
}

// Altera campos de um registro que o teste segura: no simulado muda o objeto; no real grava no
// banco (created_date/updated_date só por SQL, pois a API não deixa o cliente defini-los).
export async function setFields(db: any, name: string, obj: any, patch: Record<string, unknown>) {
  if (!db.raw) { Object.assign(obj, patch); return; }
  const sys = ['created_date', 'updated_date'];
  const normal: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(patch)) {
    if (sys.includes(key)) db.raw.prepare('UPDATE "' + name + '" SET "' + key + '" = ? WHERE id = ?').run(val as any, obj.id);
    else normal[key] = val;
  }
  if (Object.keys(normal).length) await db.entities[name].update(obj.id, normal);
  Object.assign(obj, patch);
}
