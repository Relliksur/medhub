import { test } from "node:test";
import assert from "node:assert/strict";
import { setup, ID } from "./fixtures.ts";
import { createApp } from "../src/routes.ts";
import type { Actor } from "../src/actor.ts";

const iso = (ms: number) => new Date(ms).toISOString();

async function seedConversations() {
  const t = await setup();
  const base = Date.now() - 60_000;
  // 3 conversas na clínica A (userA), 1 na B, 1 na C, com datas de atualização conhecidas
  const rows: [string, string, number][] = [["a1", ID.A, 10], ["a2", ID.A, 20], ["a3", ID.A, 30], ["b1", ID.B, 15], ["c1", ID.C, 25]];
  for (const [id, clinic, off] of rows) {
    await t.svc.create(t.S, "Conversation", { id, clinic_id: clinic, channel_id: "CH", channel_type: "whatsapp", external_user_id: id, updated_date: iso(base + off * 1000), created_date: iso(base + off * 1000 - 5000) }, { preserve: true });
  }
  return { ...t, base };
}

test("changes: a primeira chamada só devolve o relógio; depois, só o que mudou e que o usuário pode ler", async () => {
  const { svc, actors, base } = await seedConversations();
  const a = actors[ID.userA];
  const first = await svc.changes(a, "Conversation", {});
  assert.deepEqual(first.events, []);
  assert.match(first.next, /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/);

  const r = await svc.changes(a, "Conversation", { since: iso(base + 17_000) });
  assert.deepEqual(r.events.map((e: any) => e.id), ["a2", "a3"]); // a1 é mais antiga; b1 e c1 são de outras clínicas
  assert.ok(r.events.every((e: any) => (e.data as any).clinic_id === ID.A));
  assert.deepEqual(r.events.map((e: any) => e.type), ["update", "create"]); // a2 nasceu antes do "since"; a3 depois
  const novo = await svc.changes(a, "Conversation", { since: iso(base + 25_000) });
  assert.deepEqual(novo.events.map((e: any) => e.id), ["a3"]);

  // cada papel enxerga só o seu
  assert.deepEqual((await svc.changes(actors[ID.master], "Conversation", { since: iso(base) })).events.map((e: any) => e.id), ["a1", "b1", "a2", "c1", "a3"]); // em ordem de atualização
  assert.deepEqual((await svc.changes(actors[ID.outsider], "Conversation", { since: iso(base) })).events.map((e: any) => e.id), ["c1"]);
  assert.deepEqual((await svc.changes(actors[ID.nobody], "Conversation", { since: iso(base) })).events, []);
});

test("changes: limite com continuação, since inválido e entidades sem leitura", async () => {
  const { svc, actors, base } = await seedConversations();
  const m = actors[ID.master];
  const p1 = await svc.changes(m, "Conversation", { since: iso(base), limit: 2 });
  assert.deepEqual(p1.events.map((e: any) => e.id), ["a1", "b1"]);
  assert.equal(p1.next, iso(base + 15_000)); // continua de onde parou (não perde nada, não repete além do overlap)
  const p2 = await svc.changes(m, "Conversation", { since: p1.next, limit: 2 });
  assert.deepEqual(p2.events.map((e: any) => e.id), ["a2", "c1"]);
  // since malformado vira "primeira chamada" (nada de injeção, nada de erro)
  for (const bad of ["ontem", "2026-01-01", "' OR 1=1 --", 123, null, {}]) {
    const r = await svc.changes(m, "Conversation", { since: bad });
    assert.deepEqual(r.events, []);
  }
  // segredos e entidades fechadas ao cliente continuam fechados
  await svc.create(SERVICE_ACTOR, "ChannelSecret", { clinic_id: ID.A, owner_type: "app", owner_id: "A", kind: "app_secret", value: "x" });
  assert.deepEqual((await svc.changes(m, "ChannelSecret", { since: iso(base) })).events, []);
  await assert.rejects(() => svc.changes(m, "NaoExiste", { since: iso(base) }));
  await assert.rejects(() => svc.changes({ user: null }, "Conversation", { since: iso(base) }));
});

import { SERVICE } from "../src/actor.ts";
const SERVICE_ACTOR = SERVICE;

test("changes por HTTP: exige login e respeita o RLS", async () => {
  const { db, actors, base } = await seedConversations();
  const api = createApp<object>({ db: () => db, authenticate: async (c) => (actors[c.req.header("x-test-user") ?? ""] as Actor | undefined) ?? null });
  const call = (user: string | undefined, body: unknown) =>
    api.request("http://x/api/entities/Conversation/changes", { method: "POST", headers: { "content-type": "application/json", ...(user ? { "x-test-user": user } : {}) }, body: JSON.stringify(body) });
  assert.equal((await call(undefined, { since: iso(base) })).status, 401);
  const r = (await (await call(ID.userA, { since: iso(base) })).json()) as any;
  assert.deepEqual(r.events.map((e: any) => e.id), ["a1", "a2", "a3"]);
  assert.match(r.next, /Z$/);
});

test("changes é barato: usa o índice de updated_date (sem varrer a tabela)", async () => {
  const { db } = await seedConversations();
  const plan = db.raw
    .prepare(`EXPLAIN QUERY PLAN SELECT * FROM "Conversation" WHERE "updated_date" > ? AND ("clinic_id" IN (SELECT value FROM json_each(?))) ORDER BY "updated_date" ASC, rowid ASC LIMIT ? OFFSET ?`)
    .all("2026-01-01T00:00:00.000Z", "[]", 100, 0) as any[];
  const text = plan.map((p) => p.detail).join(" | ");
  assert.match(text, /USING INDEX idx_Conversation_(updated|clinic_id|clinic_last)/, text);
  assert.ok(!/^SCAN Conversation$/m.test(plan.map((p) => p.detail).join("\n")), text);
});
