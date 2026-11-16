// Fila de ligações, diário de envios e agenda (src/lib/calls.js): regras da skill do SDR.
import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore: módulo do site (JS) usado só para testar regras puras
import * as C from "../../src/lib/calls.js";
// @ts-ignore
import { resolveConfig } from "../../src/lib/prospect.js";

const calls = resolveConfig(null).calls;
const owners = resolveConfig(null).agenda.owners;

test("telefone: com e sem o 9 e com/sem 55 são o mesmo número", () => {
  assert.ok(C.samePhone("+55 54 99644-5385", "555496445385"));
  assert.ok(C.samePhone("5554996445385", "(54) 9644-5385"));
  assert.ok(!C.samePhone("5554996445385", "5554996445386"));
  assert.equal(C.last8("123"), "");
});

test("dias úteis pulam o fim de semana", () => {
  assert.equal(C.nextBusinessDay("2026-11-14"), "2026-11-16"); // sábado → segunda
  assert.equal(C.nextBusinessDay("2026-11-16"), "2026-11-16");
});

test("respiros 1·1·1·2·3·5 e pausa na 6ª tentativa sem atender", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 9].map((n) => C.restAfter(n, calls)), [1, 1, 1, 2, 3, 5, 5]);
  const load = new Map();
  let item: any = { attempts: 0, blocks: [] };
  const seen: any[] = [];
  for (let i = 0; i < 5; i++) {
    const r = C.afterNoAnswer(item, { date: "2026-11-16", block: "9h" }, calls, load);
    assert.equal(r.paused, false);
    item = { ...item, ...r.patch }; seen.push([r.patch.attempts, r.patch.next_block]);
  }
  assert.equal(item.attempts, 5);
  assert.equal(item.blocks.length, 5);
  const r6 = C.afterNoAnswer(item, { date: "2026-11-20", block: "17h" }, calls, load);
  assert.equal(r6.paused, true);
  assert.equal(r6.patch.status, "pausado");
  assert.equal(r6.patch.next_date, null);
});

test("não atendeu: vai para OUTRO bloco, no próximo dia útil depois do respiro", () => {
  const r = C.afterNoAnswer({ attempts: 0 }, { date: "2026-11-20", block: "9h" }, calls, new Map()); // sexta
  assert.equal(r.patch.next_date, "2026-11-23", "sexta + 1 dia = sábado → segunda");
  assert.equal(r.patch.next_block, "13h");
});

test("limite por bloco empurra o excedente para o próximo bloco/dia", () => {
  const load = new Map();
  const slots = Array.from({ length: 20 }, () => C.pickSlot(load, "2026-11-16", "9h", calls));
  assert.deepEqual(slots.slice(0, 6).map((s: any) => s.block), Array(6).fill("9h"));
  assert.deepEqual(slots.slice(6, 12).map((s: any) => s.block), Array(6).fill("13h"));
  assert.deepEqual(slots.slice(12, 18).map((s: any) => s.block), Array(6).fill("17h"));
  assert.deepEqual(slots[18], { date: "2026-11-17", block: "9h" });
  const sat = C.pickSlot(new Map(), "2026-11-14", "17h", calls);
  assert.deepEqual(sat, { date: "2026-11-16", block: "17h" });
});

test("atendeu: desfecho define se sai da fila ou volta com data", () => {
  const ag = C.afterAnswer({ attempts: 3 }, { date: "2026-11-16", block: "9h", outcome: "agendou" }, calls);
  assert.equal(ag.patch.status, "saiu");
  const rt = C.afterAnswer({ attempts: 3 }, { date: "2026-11-16", block: "9h", outcome: "retorno", nextDate: "2026-11-18", nextBlock: "13h" }, calls);
  assert.deepEqual([rt.patch.status, rt.patch.attempts, rt.patch.next_date, rt.patch.next_block], ["ativo", 0, "2026-11-18", "13h"]);
  assert.throws(() => C.afterAnswer({}, { date: "x", block: "9h", outcome: "retorno" }, calls), /próximo contato/);
  assert.throws(() => C.afterAnswer({}, { date: "x", block: "9h", outcome: "xx" }, calls), /inválido/);
  assert.equal(C.stageAfterOutcome("agendou", "novo"), "agendado");
  assert.equal(C.stageAfterOutcome("sem-interesse", "novo"), "perdido");
});

test("fila do bloco: MQL primeiro, só ativos e vencidos", () => {
  const q = [
    { id: "a", status: "ativo", next_date: "2026-11-16", next_block: "9h", priority: 2, position: 1 },
    { id: "b", status: "ativo", next_date: "2026-11-16", next_block: "9h", priority: 1, position: 2 },
    { id: "c", status: "pausado", next_date: "2026-11-16", next_block: "9h", priority: 1 },
    { id: "d", status: "ativo", next_date: "2026-11-17", next_block: "9h", priority: 1 },
    { id: "e", status: "ativo", next_date: "2026-11-10", next_block: "13h", priority: 3 },
  ];
  assert.deepEqual(C.dueItems(q, "2026-11-16", "9h").map((x: any) => x.id), ["b", "a"]);
  assert.deepEqual(C.dueItems(q, "2026-11-16").map((x: any) => x.id), ["b", "a", "e"]);
});

test("resultado de chamada do VOIP: atendida só se durou o mínimo", () => {
  assert.equal(C.callResult({ status: "completed", duration: 62 }), "atendeu");
  assert.equal(C.callResult({ status: "completed", duration: 2 }), "nao-atendeu");
  assert.equal(C.callResult({ status: "no-answer", duration: 0 }), "nao-atendeu");
  assert.equal(C.callResult({ status: "busy" }), "nao-atendeu");
});

test("envios: nada vira 'enviado' sem aprovação; falha do celular volta para aprovação", () => {
  assert.equal(C.canMoveSend("proposto", "aprovado"), true);
  assert.equal(C.canMoveSend("proposto", "enviado"), false);
  assert.equal(C.canMoveSend("aprovado", "enviado"), true);
  assert.equal(C.canMoveSend("enviado", "aprovado"), false);
  assert.equal(C.canMoveSend("falhou-celular", "enviado-pelo-celular"), true);
  const sorted = C.sortSends([["a", { status: "enviado", previsto: "08:00" }], ["b", { status: "proposto", previsto: "10:00" }], ["c", { status: "falhou-celular", previsto: "12:00" }], ["d", { status: "proposto", previsto: "09:00" }]]);
  assert.deepEqual(sorted.map(([k]: any) => k), ["c", "d", "b", "a"]);
  assert.deepEqual(C.sendBubbles("Oi / tudo bem?"), ["Oi", "tudo bem?"]);
});

test("agenda: conflito no mesmo dono; ARCO bloqueia o Rubens; ligação e cancelados não contam", () => {
  const ev = [
    { id: "1", date: "2026-11-17", time: "20:00", end_time: "22:00", owner: "arco", kind: "interno", status: "confirmado" },
    { id: "2", date: "2026-11-17", time: "10:00", end_time: "11:00", owner: "rubens", kind: "reuniao", status: "confirmado" },
    { id: "3", date: "2026-11-17", time: "10:30", end_time: "11:30", owner: "rubens", kind: "reuniao", status: "cancelado" },
  ];
  const cand = { id: "n", date: "2026-11-17", time: "21:00", end_time: "21:30", owner: "rubens", kind: "reuniao" };
  assert.deepEqual(C.agendaConflicts(ev, cand, owners).map((e: any) => e.id), ["1"]);
  assert.deepEqual(C.agendaConflicts(ev, { ...cand, owner: "adriano" }, owners), [], "ARCO não bloqueia o Dr. Adriano");
  assert.deepEqual(C.agendaConflicts(ev, { id: "m", date: "2026-11-17", time: "10:45", owner: "rubens", kind: "reuniao" }, owners).map((e: any) => e.id), ["2"]);
  assert.equal(C.allConflicts([...ev, { id: "4", date: "2026-11-17", time: "10:30", end_time: "10:45", owner: "rubens", kind: "reuniao", status: "pendente" }], owners).length, 1);
});
