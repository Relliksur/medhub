// Fila do dia e faxina (src/lib/fila.js). Pessoas fictícias.
import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore: módulos do site (JS) usados só para testar regras puras
import * as F from "../../src/lib/fila.js";
// @ts-ignore
import { antes } from "../../src/lib/acoes.js";

const H = "2026-12-29";
const sdr = (id: string, sdr_stage: string, x = {}) => ({ id, phase: "sdr", sdr_stage, ...x }) as any;
const leads = [
  sdr("hoje", "agendado", { sdr_meeting_date: H }),
  sdr("semres", "agendado", { sdr_meeting_date: "2026-11-20" }),
  sdr("fechar", "contrato", { sdr_next_date: "2026-11-25" }),
  sdr("resp", "conversando", { sdr_last_speaker: "lead", sdr_last_speech_date: "2026-12-28", sdr_score: "B" }),
  sdr("respA", "conversando", { sdr_last_speaker: "lead", sdr_last_speech_date: "2026-12-20", sdr_score: "A" }),
  sdr("novo", "novo", { sdr_entry_date: "2026-12-27" }),
  sdr("cad", "cadencia", { sdr_next_date: "2026-12-29" }),
  sdr("futuro", "cadencia", { sdr_next_date: "2027-01-10" }),
  sdr("velho", "novo", { sdr_entry_date: "2026-11-01" }),
  sdr("esfriou", "conversando", { sdr_next_date: "2026-11-30" }),
  sdr("parou", "cadencia", { sdr_next_date: "2026-11-30" }),
  sdr("esqueci", "conversando", { sdr_last_speaker: "lead", sdr_last_speech_date: "2026-11-30" }),
  { id: "ig", phase: "ativacao", last_speaker: "us", last_out_date: "2026-12-20" } as any,
  { id: "igvelho", phase: "ativacao", last_speaker: "us", last_out_date: "2026-10-20" } as any,
  { id: "fora", phase: "descartado", last_speaker: "lead", last_in_date: "2026-12-28" } as any,
];
const ids = (l: any[]) => l.map((r) => r.lead.id);

test("ordem do dia: reunião, resultado, fechar, responder (melhor nota antes), novo, cadência, Instagram", () => {
  const r = F.filaDoDia(leads, { hoje: H });
  assert.deepEqual(ids(r.fila), ["hoje", "semres", "fechar", "respA", "resp", "novo", "cad", "ig"]);
  assert.deepEqual(ids(r.parados).sort(), ["esfriou", "esqueci", "igvelho", "parou", "velho"]);
  assert.equal(r.fila[1].atraso, 39);
});

test("cota do dia: o resto espera, mas reunião entra sempre", () => {
  const r = F.filaDoDia(leads, { hoje: H, limite: 3 });
  assert.equal(r.fila.length, 3); assert.equal(r.depois.length, 5);
  assert.deepEqual(ids(F.filaDoDia(leads, { hoje: H, limite: 0 }).fila), ["hoje", "semres"]);
});

test("faxina: cada parado em um grupo só; ninguém fica de fora", () => {
  const g = Object.fromEntries(F.faxina(leads, { hoje: H }).map((x: any) => [x.id, ids(x.linhas)]));
  assert.deepEqual(g, { reunioes: ["semres"], vendas: ["fechar"], responder: ["esqueci"], conversas: ["esfriou"], novos: ["velho"], cadencia: ["parou"], instagram: ["igvelho"] });
});

test("espalhar: no máximo N por dia útil, contando o que já estava marcado", () => {
  const d = F.espalhar(5, H, 2, { "2026-12-30": 1 });
  assert.deepEqual(d, ["2026-12-30", "2026-12-31", "2026-12-31", "2027-01-04", "2027-01-04"]);
  assert.equal(F.espalhar(3, H, 0).length, 3, "zero por dia não trava");
  assert.equal(F.cargaDe(leads, H)["2027-01-10"], 1);
});

test("lote: depois de gravar ninguém continua parado, e a volta devolve tudo", () => {
  const casos: [string, string][] = [["responder", "espalhar"], ["conversas", "espalhar"], ["novos", "espalhar"], ["cadencia", "follow"], ["instagram", "follow"], ["responder", "perdeu"], ["instagram", "espalhar"], ["cadencia", "closer"]];
  for (const [id, acao] of casos) {
    const linhas = F.faxina(leads, { hoje: H }).find((x: any) => x.id === id).linhas;
    const r = F.lote(linhas, acao, { hoje: H, grupo: id, closer: "Rafael" });
    assert.equal(r.grava.length, linhas.length);
    const novo = leads.map((l) => ({ ...l, ...(r.grava.find((x: any) => x.id === l.id) || {}) }));
    const sobrou = ids(F.faxina(novo, { hoje: H }).find((x: any) => x.id === id).linhas);
    assert.equal(sobrou.length, acao === "closer" ? linhas.length : 0, `${id}/${acao}`);
    if (acao === "espalhar") { assert.ok(!ids(F.filaDoDia(novo, { hoje: H }).fila).includes(linhas[0].lead.id)); assert.ok(ids(F.filaDoDia(novo, { hoje: r.ate }).fila).includes(linhas[linhas.length - 1].lead.id), `${id} volta no dia`); }
    for (const v of r.volta) { const l = leads.find((x) => x.id === v.id); assert.deepEqual(v, { id: v.id, ...antes(l, Object.fromEntries(Object.entries(v).filter(([k]) => k !== "id"))) }); }
  }
});
