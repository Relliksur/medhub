// Área SDR, JP, verificação da equipe e horários livres (src/lib/sdr.js e calls.js).
import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore: módulos do site (JS) usados só para testar regras puras
import * as S from "../../src/lib/sdr.js";
// @ts-ignore
import { freeSlots } from "../../src/lib/calls.js";
// @ts-ignore
import { resolveConfig } from "../../src/lib/prospect.js";

const cfg = resolveConfig(null);
const HOJE = "2026-11-16"; // segunda

test("faixa de faturamento: pega o primeiro número do texto", () => {
  assert.equal(S.parseRevenueK("50–70"), 50);
  assert.equal(S.parseRevenueK("R$ 70 mil+"), 70);
  assert.equal(S.parseRevenueK("120.000"), 120);
  assert.ok(S.parseRevenueK("até 30") < 30);
  assert.equal(S.parseRevenueK("não informou"), null);
  assert.equal(S.parseRevenueK(undefined), null);
});

test("próximo passo do SDR: ele falou por último vence tudo; reunião passada pede comparecimento", () => {
  assert.equal(S.sdrNext({ sdr_stage: "venda" }, HOJE), null);
  assert.equal(S.sdrNext({ sdr_stage: "perdido", sdr_last_speaker: "lead" }, HOJE), null);
  assert.equal(S.sdrNext({ sdr_stage: "cadencia", sdr_last_speaker: "lead", sdr_last_speech_date: "2026-11-15", sdr_next_date: "2026-11-30" }, HOJE).kind, "resp");
  assert.equal(S.sdrNext({ sdr_stage: "agendado", sdr_meeting_date: "2026-11-10" }, HOJE).kind, "reuniao");
  assert.equal(S.sdrNext({ sdr_stage: "agendado", sdr_meeting_date: "2026-11-20" }, HOJE), null);
  assert.equal(S.sdrNext({ sdr_stage: "agendado", sdr_meeting_date: HOJE }, HOJE).kind, "reuniao");
  assert.equal(S.sdrNext({ sdr_stage: "novo", sdr_entry_date: "2026-11-14" }, HOJE).kind, "novo");
  assert.equal(S.sdrNext({ sdr_stage: "cadencia", sdr_next_date: "2026-11-17" }, HOJE), null, "ainda não venceu");
  assert.equal(S.sdrNext({ sdr_stage: "cadencia", sdr_next_date: "2026-11-15", sdr_next_action: "L1" }, HOJE).action, "L1");
  assert.equal(S.sdrNext({ sdr_stage: "follow-infinito", sdr_last_speech_date: "2026-10-10" }, HOJE).kind, "fi");
});

test("JP: agendados × parciais, faixas, MQL e comparecimento só sobre reuniões vencidas", () => {
  const leads = [
    { sdr_origin: "jp-completo-as", sdr_stage: "compareceu", sdr_meeting_date: "2026-11-10", sdr_form: { fatura: "70–100" } },
    { sdr_origin: "jp-completo-rt", sdr_stage: "no-show", sdr_meeting_date: "2026-11-11", sdr_form: { fatura: "R$ 50 mil" } },
    { sdr_origin: "jp-completo-rt", sdr_stage: "agendado", sdr_meeting_date: "2026-11-25", sdr_form: { faturamento: "40" } },
    { sdr_origin: "jp-parcial", sdr_stage: "novo", sdr_form: { fatura: "até 30" } },
    { sdr_origin: "jp-parcial", sdr_stage: "conversando", sdr_form: {} },
    { sdr_origin: "social-selling", sdr_stage: "novo" },
  ];
  const m = S.jpMetrics(leads, cfg, HOJE);
  assert.equal(m.total, 5);
  assert.deepEqual([m.agendados, m.parciais], [3, 2]);
  assert.deepEqual(m.bands, { ate30: 1, "30-70": 2, "70+": 1 });
  assert.equal(m.semFaixa, 1);
  assert.equal(m.mql, 1);
  assert.equal(m.aproveitaveis, 2);
  assert.deepEqual([m.reunioes, m.vencidas, m.compareceram, m.noShow], [3, 2, 1, 1]);
  assert.equal(m.comparecimento, 0.5);
  assert.equal(m.contatados, 4);
  assert.equal(m.responderam, 4);
});

test("estágios: contagem ignora estágio desconhecido", () => {
  const c = S.stageCounts([{ sdr_stage: "novo" }, { sdr_stage: "novo" }, { sdr_stage: "venda" }, { sdr_stage: "xx" }, {}]);
  assert.deepEqual([c.novo, c.venda], [2, 1]);
});

test("verificação da equipe: ativações por dia, respostas sem retorno, duplicidade e desvios de cópia", () => {
  const touches = [
    { lead_id: "a", type: "msg-ativacao", date: "2026-11-13", by_who: "equipe", account: "medmentory_mls", text: "Oi Ana! / Como estão os atendimentos?" },
    { lead_id: "b", type: "msg-ativacao", date: "2026-11-13", by_who: "equipe", account: "medmentory_mls", text: "Oi Bia ! Gostei do perfil." },
    { lead_id: "c", type: "msg-ativacao", date: "2026-11-16", by_who: "equipe", account: "medmentory_mls", text: "Oi Caio, tudo bem? / Como estão os atendimentos?" },
    { lead_id: "d", type: "msg-ativacao", date: "2026-11-16", by_who: "rubens", account: "dr_adrianoscaff", text: "Oi Dani?" },
    { lead_id: "a", type: "resposta-lead", date: "2026-11-14", account: "medmentory_mls" },
    { lead_id: "c", type: "whatsapp-recebido", date: "2026-11-16", account: "medmentory_mls" },
    { lead_id: "e", type: "msg-ativacao", date: "2026-11-01", by_who: "equipe", account: "medmentory_mls", text: "fora da janela" },
  ];
  const leads = [
    { id: "a", last_speaker: "lead", last_in_date: "2026-11-12", accounts: ["medmentory_mls"] },
    { id: "x", last_speaker: "lead", last_in_date: "2026-11-16", accounts: ["medmentory_mls"] },
    { id: "y", last_speaker: "us", last_in_date: "2026-11-01", accounts: ["medmentory_mls"] },
    { id: "z", accounts: ["dr_adrianoscaff", "medmentory_mls"] },
    { id: "w", last_speaker: "lead", last_in_date: "2026-11-02", accounts: ["dr_adrianoscaff"] },
    { id: "old", last_speaker: "lead", last_in_date: "2026-11-03", accounts: ["medmentory_mls"] }, // antes da janela: não entra
  ];
  const r = S.verifyTeam({ touches, leads, from: "2026-11-10", to: "2026-11-16", account: "medmentory_mls", defaultAccount: "dr_adrianoscaff", now: "2026-11-16" });
  assert.deepEqual(r.perDay["2026-11-13"], { ativ: 2, resp: 0, wpp: 0, follow: 0 });
  assert.deepEqual([r.totals.ativ, r.totals.resp, r.totals.wpp], [3, 1, 1], "só a conta pedida, só a janela");
  assert.deepEqual(r.unanswered.map((x: any) => x.lead_id), ["a"], "resposta de 12/11 ficou sem retorno; a de hoje e de outra conta não contam");
  assert.deepEqual(r.duplicates, ["z"]);
  assert.equal(r.deviations.length, 1);
  assert.equal(r.deviations[0].lead_id, "b");
  assert.ok(r.deviations[0].issues.some((m: string) => /espaço antes/.test(m)));
});

test("horários livres: ARCO bloqueia o Rubens e não o Dr. Adriano; só dia útil", () => {
  const owners = cfg.agenda.owners;
  const ev = [
    { id: "1", date: "2026-11-16", time: "09:00", end_time: "12:00", owner: "arco", kind: "interno", status: "confirmado" },
    { id: "2", date: "2026-11-16", time: "14:00", end_time: "15:00", owner: "rubens", kind: "reuniao", status: "confirmado" },
  ];
  const r = freeSlots(ev, "rubens", owners, { from: "2026-11-14", days: 1 });
  assert.equal(r[0].date, "2026-11-16", "sábado pula para segunda");
  assert.equal(r[0].time, "12:00");
  assert.ok(!r.some((s: any) => s.time === "14:00" || s.time === "14:30"));
  const a = freeSlots(ev, "adriano", owners, { from: "2026-11-16", days: 1 });
  assert.equal(a[0].time, "09:00");
  assert.equal(a.length, 18);
});
