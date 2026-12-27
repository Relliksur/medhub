import { test } from "node:test";
import assert from "node:assert/strict";
import { setup, ID } from "./fixtures.ts";
import { createApp } from "../src/routes.ts";
import type { Actor } from "../src/actor.ts";

async function app() {
  const s = await setup();
  const api = createApp<object>({
    db: () => s.db,
    // só para teste: "x-test-user" escolhe o ator. Em produção quem autentica é a fase 3.
    authenticate: async (c) => s.actors[c.req.header("x-test-user") ?? ""] as Actor | null ?? null,
  });
  const call = (path: string, body: unknown, user?: string, headers: Record<string, string> = {}) =>
    api.request(path, {
      method: "POST",
      headers: { "content-type": "application/json", ...(user ? { "x-test-user": user } : {}), ...headers },
      body: JSON.stringify(body),
    });
  return { api, call, ...s };
}

test("sem login: 401 em qualquer rota de dados", async () => {
  const { call } = await app();
  assert.equal((await call("/api/entities/Contact/list", {})).status, 401);
  assert.equal((await call("/api/entities/Contact/create", { data: { name: "x" } })).status, 401);
  assert.equal((await call("/api/entities/Contact/list", {}, "uInexistente")).status, 401);
});

test("saúde do serviço é pública e confere as 41 tabelas", async () => {
  const { api } = await app();
  const r = await api.request("/api/health");
  assert.deepEqual(await r.json(), { ok: true, service: "rubro-crm-api", entities: 41, missing: [] });
});

test("operações do SDK via HTTP respeitam o RLS", async () => {
  const { call } = await app();
  const list = (await (await call("/api/entities/Contact/filter", { query: { clinic_id: ID.A }, sort: "name" }, ID.userA)).json()) as any[];
  assert.deepEqual(list.map((c: any) => c.name), ["Ana", "Bia"]);
  const created = await call("/api/entities/Contact/create", { data: { name: "Via HTTP", clinic_id: ID.A } }, ID.userA);
  assert.equal(created.status, 200);
  const denied = await call("/api/entities/Contact/create", { data: { name: "Invasor", clinic_id: ID.C } }, ID.userA);
  assert.equal(denied.status, 403);
  assert.deepEqual(await denied.json(), { error: "forbidden", message: "Acesso negado" });
  const id = ((await created.json()) as any).id;
  const got = await call("/api/entities/Contact/get", { id }, ID.userA);
  assert.equal(((await got.json()) as any).name, "Via HTTP");
  assert.equal((await call("/api/entities/Contact/get", { id }, ID.outsider)).status, 404);
  const upd = (await (await call("/api/entities/Contact/update", { id, data: { notes: "ok" } }, ID.userA)).json()) as any;
  assert.equal(upd.notes, "ok");
  assert.deepEqual(await (await call("/api/entities/Contact/delete", { id }, ID.userA)).json(), { deleted: 1 });
});

test("entrada inválida: tipo de conteúdo, JSON, operação, entidade e consulta", async () => {
  const { api, call } = await app();
  const form = await api.request("/api/entities/Contact/list", { method: "POST", headers: { "x-test-user": ID.master, "content-type": "application/x-www-form-urlencoded" }, body: "a=1" });
  assert.equal(form.status, 415);
  const bad = await api.request("/api/entities/Contact/list", { method: "POST", headers: { "x-test-user": ID.master, "content-type": "application/json" }, body: "{oops" });
  assert.equal(bad.status, 400);
  assert.equal((await call("/api/entities/Contact/explodir", {}, ID.master)).status, 404);
  assert.equal((await call("/api/entities/Nada/list", {}, ID.master)).status, 404);
  assert.equal((await call("/api/entities/Contact/list", { query: { campo: 1 } }, ID.master)).status, 400);
  assert.equal((await call("/api/entities/Contact/list", [1, 2], ID.master)).status, 400);
  assert.equal((await api.request("/api/entities/Contact/list")).status, 404); // GET não existe
});

test("o cliente não consegue virar 'serviço': cabeçalhos e corpo não elevam privilégio", async () => {
  const { call } = await app();
  const sneaky = { service: true, actor: { service: true }, user: { role: "master" } };
  const r = await call("/api/entities/ChannelSecret/list", { ...sneaky }, ID.userA, { "x-service": "1", "x-user-role": "master" });
  assert.deepEqual(await r.json(), []);
  const c = await call("/api/entities/Automation/create", { data: { clinic_id: ID.A, name: "x", trigger_type: "new_lead" }, ...sneaky }, ID.userA);
  assert.equal(c.status, 403);
});
