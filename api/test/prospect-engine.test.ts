// Motor da sequência do módulo Prospecção (src/lib/prospect.js): regras vindas do Funil e das skills.
import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore: módulo do site (JS) usado só para testar as regras puras
import { FINAL_PHASES, KPIS, SEQ, addDays, isBlockedLead, kpiCounts, nextStep, phaseAfter } from "../../src/lib/prospect.js";

const HOJE = "2026-11-16";
const L = (o: Record<string, unknown>) => ({ id: "x", ...o });

test("sequência: prazos oficiais (+1, +2, +1, +1, +2, +1, +1, +2 dias) a partir da ÚLTIMA mensagem nossa", () => {
  const dias = ["ativacao", "fu-ativacao-1", "fu-ativacao-2", "mapeamento", "fu-mapeamento-1", "fu-mapeamento-2", "direcionamento", "fu-direcionamento-1"].map((p) => SEQ[p].dias);
  assert.deepEqual(dias, [1, 2, 1, 1, 2, 1, 1, 2]);
  const s = nextStep(L({ phase: "ativacao", last_out_date: "2026-11-10", last_speaker: "us" }), HOJE);
  assert.deepEqual([s.kind, s.due], ["fu", "2026-11-11"]);
  const s2 = nextStep(L({ phase: "fu-ativacao-1", last_out_date: "2026-11-10", last_speaker: "us" }), HOJE);
  assert.equal(s2.due, "2026-11-12");
});

test("ele falou por último → Responder agora (interrompe o relógio), mesmo no mesmo dia", () => {
  const s = nextStep(L({ phase: "mapeamento", last_out_date: "2026-11-15", last_in_date: "2026-11-15", last_speaker: "lead" }), HOJE);
  assert.deepEqual([s.kind, s.due], ["resp", "2026-11-15"]);
  // nós respondemos depois: volta para o relógio do follow
  const s2 = nextStep(L({ phase: "mapeamento", last_out_date: "2026-11-15", last_in_date: "2026-11-15", last_speaker: "us" }), HOJE);
  assert.equal(s2.kind, "fu");
});

test("fases de saída não têm próximo passo; WhatsApp vai para o SDR; validado entra na fila", () => {
  for (const p of [...FINAL_PHASES, "sdr"]) assert.equal(nextStep(L({ phase: p, last_out_date: "2026-11-01" }), HOJE), null, p);
  assert.equal(nextStep(L({ phase: "whatsapp" }), HOJE).kind, "wpp");
  assert.deepEqual(nextStep(L({ phase: "validado" }), HOJE), { kind: "fila", action: "Enviar ativação", due: HOJE });
  assert.equal(nextStep(L({ phase: "ativacao" }), HOJE), null, "sem nenhuma mensagem registrada não há prazo");
});

test("follow-up infinito volta a cada 30 dias", () => {
  const s = nextStep(L({ phase: "follow-infinito", last_out_date: "2026-10-01", last_speaker: "us" }), HOJE);
  assert.deepEqual([s.kind, s.due], ["inf", "2026-10-31"]);
});

test("a fase é a última etapa enviada", () => {
  assert.equal(phaseAfter("validado", "msg-ativacao"), "ativacao");
  assert.equal(phaseAfter("ativacao", "msg-followup"), "fu-ativacao-1");
  assert.equal(phaseAfter("fu-ativacao-2", "msg-mapeamento"), "mapeamento");
  assert.equal(phaseAfter("mapeamento", "msg-followup"), "fu-mapeamento-1");
  assert.equal(phaseAfter("fu-direcionamento-1", "msg-followup"), "follow-infinito");
  assert.equal(phaseAfter("direcionamento", "whatsapp-recebido"), "whatsapp");
  assert.equal(phaseAfter("ativacao", "resposta-lead"), "ativacao");
  assert.equal(phaseAfter("mapeamento", "msg-ativacao"), "mapeamento", "reativar não volta uma fase já avançada");
});

test("mentorado e ex-aluno nunca são abordados", () => {
  const handles = new Set(["dr.mentorado"]);
  assert.equal(isBlockedLead(L({ handle: "Dr.Mentorado" }), handles), true);
  assert.equal(isBlockedLead(L({ ex_student: true }), handles), true);
  assert.equal(isBlockedLead(L({ mentee_note: "mesmo nome" }), handles), true);
  assert.equal(isBlockedLead(L({ handle: "outro" }), handles), false);
});

test("metas: 80/20/8/6/2/1 por conta e dia; contagem por tipo e por conta", () => {
  assert.deepEqual(KPIS.map((k: any) => k.meta), [80, 20, 8, 6, 2, 1]);
  assert.deepEqual(KPIS.map((k: any) => k.ideal ?? null), [null, 0.25, 0.4, 0.75, 0.45, 0.5]);
  const t = [
    { type: "msg-ativacao", account: "dr_adrianoscaff" }, { type: "msg-ativacao", account: "medmentory_mls" }, { type: "msg-ativacao" },
    { type: "resposta-lead", account: "medmentory_mls" }, { type: "whatsapp-recebido" }, { type: "seguiu" },
  ];
  assert.deepEqual(kpiCounts(t, ""), { ativ: 3, resp: 1, pre: 1, sdr: 0, sql: 0, closer: 0 });
  assert.equal(kpiCounts(t, "medmentory_mls").ativ, 1);
  assert.equal(kpiCounts(t, "dr_adrianoscaff").ativ, 2, "toque sem conta = @dr_adrianoscaff");
});

test("datas: somar dias atravessa o mês", () => {
  assert.equal(addDays("2026-11-29", 3), "2026-12-02");
});
