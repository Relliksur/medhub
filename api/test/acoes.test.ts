// O que cada acontecimento grava na ficha (src/lib/acoes.js). Pessoas fictícias.
import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore: módulos do site (JS) usados só para testar regras puras
import * as A from "../../src/lib/acoes.js";
// @ts-ignore
import { sdrNext } from "../../src/lib/sdr.js";
// @ts-ignore
import { nextStep } from "../../src/lib/prospect.js";
import { summarize } from "../src/prospect-hooks.ts";

const H = "2026-12-29"; // terça
const sdr = (x = {}) => ({ id: "l1", full_name: "Lívia Gonçalves", phase: "sdr", sdr_stage: "conversando", sdr_phone: "5511999990002", ...x }) as any;
const ig = (x = {}) => ({ id: "l2", name: "Bruno", handle: "drbruno", phase: "ativacao", last_out_date: "2026-12-20", last_speaker: "us", ...x }) as any;
/** Grava como o servidor gravaria: a alteração e, se houve conversa, o resumo dos toques. */
const grava = (l: any, a: any, hoje = H) => {
  const e = A.efeito({ ...a, lead: l }, hoje); const d = { ...l, ...e.patch };
  return e.toque ? { ...d, ...summarize(d, [{ type: e.toque.type, channel: e.toque.channel, date: hoje, time: "10:00" }]) } : d;
};

test("dias úteis pulam fim de semana e feriado nacional", () => {
  assert.equal(A.uteis("2026-12-31", 1), "2027-01-04"); // 1º/1 é feriado e cai na sexta
  assert.equal(A.uteis(H, 1), "2026-12-30");
  assert.equal(A.diaUtil("2026-12-25"), "2026-12-28");
  assert.equal(A.diaUtil(H), H);
});

test("resultado da reunião: etapa, valor, data de voltar e compromisso encerrado", () => {
  const l = sdr({ sdr_stage: "agendado", sdr_meeting_date: "2026-12-28", sdr_meeting: { hora: "15:00" }, sdr_extra: { origem: "x", deal: { payment: "pix" } } });
  const v = A.efeito({ tipo: "compareceu", lead: l, resultado: "negociacao", produto: "Mentoria", valor: "25000" }, H);
  assert.equal(v.patch.sdr_stage, "negociacao"); assert.equal(v.patch.sdr_next_date, "2026-12-31"); assert.equal(v.patch.sdr_meeting_date, "2026-12-28");
  assert.deepEqual(v.patch.sdr_extra.deal, { payment: "pix", value: 25000, status: "Em negociação" }); assert.equal(v.patch.sdr_extra.origem, "x", "não apaga o que já havia");
  assert.equal(v.fecha.status, "realizado"); assert.equal(v.resumo, "Veio: vai pensar, Mentoria, R$ 25.000, voltar 31/12/26");
  const f = A.efeito({ tipo: "compareceu", lead: l, resultado: "fechou" }, H);
  assert.equal(f.patch.sdr_stage, "venda"); assert.equal(f.patch.sdr_next_date, null); assert.equal(f.patch.sdr_extra.pos_col, "onboarding"); assert.equal(f.patch.sdr_extra.deal.signed_at, H);
  const n = A.efeito({ tipo: "compareceu", lead: l, resultado: "nao-quis", texto: "caro" }, H);
  assert.equal(n.patch.sdr_stage, "perdido"); assert.match(n.toque.text, /não quis. caro/);
  const x = A.efeito({ tipo: "faltou", lead: l }, H);
  assert.deepEqual([x.patch.sdr_stage, x.patch.sdr_next_date, x.fecha.status], ["no-show", "2026-12-30", "no-show"]);
});

test("marcar reunião cria o compromisso e cancela o que estava aberto", () => {
  const e = A.efeito({ tipo: "reuniao", lead: sdr(), data: "2027-01-04", hora: "15:00", closer: "Rafael" }, H);
  assert.deepEqual([e.patch.sdr_stage, e.patch.sdr_meeting_date, e.patch.sdr_closer], ["agendado", "2027-01-04", "Rafael"]);
  assert.deepEqual(e.evento, { date: "2027-01-04", time: "15:00", owner: "Rafael", kind: "reuniao", title: "Reunião com Lívia Gonçalves", status: "pendente" });
  assert.deepEqual(e.fecha, { status: "reagendado", todos: true });
  assert.equal(sdrNext({ ...sdr(), ...e.patch }, H), null, "sai da fila até o dia");
  assert.equal(sdrNext({ ...sdr(), ...e.patch }, "2027-01-05").kind, "reuniao");
});

test("quem só estava no Instagram entra no atendimento quando há ligação ou reunião", () => {
  const e = A.efeito({ tipo: "nao-atendeu", lead: ig({ whatsapp: "5511999990003" }) }, H);
  assert.deepEqual([e.patch.phase, e.patch.sdr_stage, e.patch.sdr_origin, e.patch.sdr_next_date], ["sdr", "cadencia", "social-selling", "2026-12-30"]);
  const m = A.efeito({ tipo: "falei", lead: ig() }, H);
  assert.deepEqual([m.toque.channel, m.toque.type, m.patch.phase], ["instagram", "msg-followup", "fu-ativacao-1"]);
  assert.equal(A.efeito({ tipo: "perdeu", lead: ig() }, H).patch.phase, "descartado");
});

test("toda ação de andamento tira a pessoa da fila de hoje e a traz de volta no dia", () => {
  for (const tipo of ["falei", "nao-atendeu", "atendeu", "remarcar", "respondeu"]) {
    const d = grava(sdr({ sdr_last_speaker: "lead", sdr_last_speech_date: "2026-12-28", sdr_next_date: "2026-12-20" }), { tipo, data: "2027-01-05" });
    assert.equal(sdrNext(d, H), null, `${tipo}: sai de hoje`); assert.equal(sdrNext(d, "2027-01-04"), null, tipo);
    assert.equal(sdrNext(d, "2027-01-05")?.due, "2027-01-05", `${tipo}: volta no dia`);
  }
  for (const tipo of ["falei", "remarcar", "respondeu"]) {
    const d = grava(ig({ last_speaker: "lead", last_in_date: "2026-12-28" }), { tipo, data: "2027-01-05" });
    assert.ok(nextStep(d, H).due > H, tipo); assert.equal(nextStep(d, "2027-01-05").due, "2027-01-05", tipo);
  }
  assert.equal(sdrNext(grava(sdr(), { tipo: "respondeu" }), H).kind, "resp", "respondeu sem data fica na frente da fila");
});

test("o combinado perde a validade se a pessoa falar de novo ou se alguém remarcar por fora", () => {
  const d = grava(sdr(), { tipo: "remarcar", data: "2027-01-20" });
  assert.equal(A.adiado(d).ate, "2027-01-20");
  assert.equal(A.adiado({ ...d, sdr_last_speaker: "lead", sdr_last_speech_date: "2026-12-30" }), null);
  assert.equal(sdrNext({ ...d, sdr_last_speaker: "lead", sdr_last_speech_date: "2026-12-30" }, "2026-12-30").kind, "resp");
  assert.equal(A.adiado({ ...d, sdr_next_date: "2027-02-01" }), null);
  const i = grava(ig(), { tipo: "remarcar", data: "2027-01-05" });
  assert.equal(A.adiado({ ...i, last_speaker: "us", last_out_date: "2027-01-05" }), null, "já falamos no dia combinado");
});

test("desfazer: antes() devolve cada campo como estava, inclusive os vazios", () => {
  const l = sdr({ sdr_extra: { a: 1 } });
  for (const tipo of Object.keys(A.TIPOS).filter((t) => t !== "novo")) {
    const e = A.efeito({ tipo, lead: l, data: "2027-01-05", hora: "10:00", resultado: "contrato", valor: 10, texto: "oi" }, H);
    const v = { ...l, ...e.patch, ...A.antes(l, e.patch) };
    for (const k of Object.keys(v)) assert.deepEqual(v[k] ?? null, l[k] ?? null, `${tipo}.${k}`);
    assert.ok(e.resumo, tipo);
  }
});
