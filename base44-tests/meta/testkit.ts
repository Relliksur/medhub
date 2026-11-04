// Banco em memória e Graph API simulada, compartilhados pelos testes da função `meta`.
// ---------- banco em memória ----------
export function makeDb() {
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

