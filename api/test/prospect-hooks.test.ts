import { test } from "node:test";
import assert from "node:assert/strict";
import { setup, ID } from "./fixtures.ts";
import { speakerOf, summarize } from "../src/prospect-hooks.ts";

test("holding: usuário comum só vê a própria empresa; admin da holding vê todas; outra holding não vê nada", async () => {
  const { svc, actors, S } = await setup();
  await svc.create(S, "ProspectLead", { clinic_id: ID.A, handle: "da.a" });
  await svc.create(S, "ProspectLead", { clinic_id: ID.B, handle: "da.b" });
  const see = async (u: string) => (await svc.list(actors[u], "ProspectLead", {})).map((l) => l.handle).sort();
  assert.deepEqual(await see(ID.userA), ["da.a"]);
  assert.deepEqual(await see(ID.userB), ["da.b"]);
  assert.deepEqual(await see(ID.admin), ["da.a", "da.b"]);
  assert.deepEqual(await see(ID.master), ["da.a", "da.b"]);
  assert.deepEqual(await see(ID.outsider), []);
  assert.deepEqual(await see(ID.nobody), []);
});

test("holding: o carimbo vem da clínica e o valor enviado pelo cliente é ignorado", async () => {
  const { svc, actors } = await setup();
  const l = await svc.create(actors[ID.userA], "ProspectLead", { clinic_id: ID.A, handle: "x", holding_id: ID.H2 });
  assert.equal(l.holding_id, ID.H1);
  const u = await svc.update(actors[ID.userA], "ProspectLead", l.id as string, { holding_id: ID.H2, city: "Recife" });
  assert.equal(u.holding_id, ID.H1);
  assert.equal(u.city, "Recife");
  const m = await svc.update(actors[ID.master], "ProspectLead", l.id as string, { clinic_id: ID.C });
  assert.equal(m.holding_id, ID.H2);
  await assert.rejects(svc.create(actors[ID.userA], "ProspectLead", { clinic_id: ID.C, holding_id: ID.H1 }));
  await assert.rejects(svc.create(actors[ID.outsider], "ProspectLead", { clinic_id: ID.A, holding_id: ID.H2 }));
});

test("lead: fase nunca fica vazia e o vocabulário é padronizado", async () => {
  const { svc, actors } = await setup();
  const u = actors[ID.userA];
  const ref = await svc.create(u, "ProspectLead", { clinic_id: ID.A, full_name: "Indicado", sdr_stage: "novo", sdr_phone: "+55 (11) 99999-0000", sdr_last_speaker: "nós" });
  assert.equal(ref.phase, "sdr");
  assert.equal(ref.sdr_phone, "5511999990000");
  assert.equal(ref.sdr_last_speaker, "us");
  const ig = await svc.create(u, "ProspectLead", { clinic_id: ID.A, handle: "https://www.instagram.com/Dr.Fulano/?hl=pt" });
  assert.equal(ig.phase, "encontrado");
  assert.equal(ig.handle, "dr.fulano");
  const w = await svc.create(u, "ProspectLead", { clinic_id: ID.A, handle: "w", phase: "whatsapp" });
  assert.equal((await svc.update(u, "ProspectLead", w.id as string, { sdr_stage: "cadencia" })).phase, "sdr");
  assert.equal((await svc.update(u, "ProspectLead", w.id as string, { city: "SP" })).phase, "sdr");
  assert.equal((await svc.update(u, "ProspectLead", w.id as string, { phase: "descartado", sdr_stage: "perdido" })).phase, "descartado");
  assert.equal(speakerOf("nós (só resposta automática dela)"), "us");
  assert.equal(speakerOf("Só vou poder após dia 8"), "lead");
  assert.equal(speakerOf("nossa, que legal"), "us" /* limite conhecido: começa com "nossa" */);
});

test("toque: aceita o @ no lugar do id, recusa lead inexistente e atualiza o resumo do lead", async () => {
  const { svc, actors, db } = await setup();
  const u = actors[ID.userA];
  const l = await svc.create(u, "ProspectLead", { clinic_id: ID.A, handle: "dr.x", phase: "ativacao" });
  const get = () => svc.get(u, "ProspectLead", l.id as string);
  const t = await svc.create(u, "ProspectTouch", { clinic_id: ID.A, lead_id: "@Dr.X", type: "msg-ativacao", date: "2026-12-20", time: "10:00" });
  assert.equal(t.lead_id, l.id);
  assert.equal(t.holding_id, ID.H1);
  let f = await get();
  assert.deepEqual([f.last_out_date, f.last_speaker, f.touch_count], ["2026-12-20", "us", 1]);
  await svc.bulkCreate(u, "ProspectTouch", [
    { clinic_id: ID.A, lead_id: l.id, type: "resposta-lead", date: "2026-12-20", time: "11:00" },
    { clinic_id: ID.A, lead_id: l.id, type: "curtiu-post", date: "2026-12-21" },
  ]);
  f = await get();
  assert.deepEqual([f.last_in_date, f.last_speaker, f.touch_count, f.last_interaction], ["2026-12-20", "lead", 3, "2026-12-21"]);
  // toque antigo lançado depois não faz o resumo voltar
  await svc.create(u, "ProspectTouch", { clinic_id: ID.A, lead_id: l.id, type: "msg-followup", date: "2026-12-01" });
  f = await get();
  assert.deepEqual([f.last_out_date, f.last_speaker], ["2026-12-20", "lead"]);
  // WhatsApp mexe só no resumo do SDR
  await svc.create(u, "ProspectTouch", { clinic_id: ID.A, lead_id: l.id, type: "wa-followup", channel: "whatsapp", date: "2026-12-22" });
  f = await get();
  assert.deepEqual([f.last_out_date, f.sdr_last_speaker, f.sdr_last_speech_date], ["2026-12-20", "us", "2026-12-22"]);
  await assert.rejects(svc.create(u, "ProspectTouch", { clinic_id: ID.A, lead_id: "naoexiste", type: "nota", date: "2026-12-20" }), /não existe/);
  // o @ de outra holding não é encontrado
  await svc.create(actors[ID.outsider], "ProspectLead", { clinic_id: ID.C, handle: "de.fora" });
  await assert.rejects(svc.create(u, "ProspectTouch", { clinic_id: ID.A, lead_id: "de.fora", type: "nota" }), /não existe/);
  assert.equal((db.raw.prepare(`SELECT COUNT(*) n FROM "ProspectTouch"`).get() as { n: number }).n, 5);
});

test("resumo: datas mais novas já gravadas na ficha são mantidas", () => {
  const s = summarize({ last_out_date: "2026-12-10", last_speaker: "us" }, [{ type: "resposta-lead", date: "2026-12-05" }]);
  assert.equal(s.last_out_date, "2026-12-10");
  assert.equal(s.last_in_date, "2026-12-05");
  assert.equal(s.last_speaker, undefined);
});
