// Mensagens padrão e configuração por empresa (src/lib/prospect-templates.js, prospect-defaults.js).
import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore: módulos do site (JS) usados só para testar regras puras
import { bubbles, fillTemplate, hasBlockingIssue, lintMessage, missingDefaults, personalize, saudacao } from "../../src/lib/prospect-templates.js";
// @ts-ignore
import { DEFAULT_CONFIG, DEFAULT_TEMPLATES, TEMPLATE_GROUPS } from "../../src/lib/prospect-defaults.js";
// @ts-ignore
import { bandOf, kpisOf, nextStep, resolveConfig, accountsMap } from "../../src/lib/prospect.js";

test("saudação pela hora", () => {
  assert.deepEqual([saudacao(8), saudacao(13), saudacao(21)], ["Bom dia", "Boa tarde", "Boa noite"]);
});

test("preenche variáveis conhecidas e devolve o que falta", () => {
  const r = fillTemplate("[Saudação], [Nome]! / Como estão os atendimentos aí em [cidade]? / Gostei de [gancho].", { nome: "Ana", cidade: "Recife", hora: 9 });
  assert.equal(r.text, "Bom dia, Ana! / Como estão os atendimentos aí em Recife? / Gostei de [gancho].");
  assert.deepEqual(r.missing, ["gancho"]);
  assert.equal(fillTemplate("Como estão os atendimentos aí em [cidade]?", { nome: "Ana" }).text, "Como estão os atendimentos por aí?");
});

test("balões: cada ' / ' é uma mensagem; links com barra não quebram", () => {
  assert.deepEqual(bubbles("Oi / tudo bem? / wa.me/5511"), ["Oi", "tudo bem?", "wa.me/5511"]);
});

test("regras de cópia das skills", () => {
  const lvl = (t: string, ctx = {}) => lintMessage(t, ctx).map((i: any) => i.level + ":" + i.msg.slice(0, 12));
  assert.ok(lintMessage("Oi !", {}).some((i: any) => /espaço antes/.test(i.msg)));
  assert.ok(hasBlockingIssue(lintMessage("O valor é R$ 500", {})), "preço bloqueia");
  assert.ok(hasBlockingIssue(lintMessage("Pela falta de retorno vamos ceder sua vaga", {})), "culpa bloqueia");
  assert.ok(lintMessage("Oi, Dra. [Nome]", { channel: "instagram" }).some((i: any) => /primeiro nome/.test(i.msg)));
  assert.ok(lintMessage("Oi Ana, tudo bem?", { group: "ativacao" }).length === 0);
  assert.ok(lintMessage("Oi Ana.", { group: "ativacao" }).some((i: any) => /pergunta/.test(i.msg)));
  assert.ok(lintMessage("Oi / [Nome]?", { group: "direcionamento" }).some((i: any) => /WhatsApp/.test(i.msg)));
  assert.equal(lvl("", {}).length, 1);
});

test("a biblioteca padrão não viola as próprias regras (nada que bloqueie) e tem códigos únicos", () => {
  const codes = DEFAULT_TEMPLATES.map((t: any) => t.code);
  assert.equal(new Set(codes).size, codes.length);
  const groups = new Set(TEMPLATE_GROUPS.map((g: any) => g.id));
  for (const t of DEFAULT_TEMPLATES) {
    assert.ok(groups.has(t.group), `${t.code}: grupo ${t.group}`);
    if (t.kind === "msg") {
      assert.ok(!hasBlockingIssue(lintMessage(t.body, { group: t.group, channel: t.channel })), `${t.code} bloqueado`);
    } else {
      assert.ok(t.sections.length >= 1, `${t.code} sem seções`);
    }
  }
  assert.ok(DEFAULT_TEMPLATES.length >= 45);
});

test("personalizar troca os nomes da biblioteca padrão", () => {
  assert.equal(personalize("o Rubens, da minha equipe, falou com o Dr. Adriano", { sdr: "Laura", doctor: "Paulo Lima" }), "o Laura, da minha equipe, falou com o Dr. Paulo");
  assert.equal(personalize("Rubens", {}), "Rubens");
});

test("só falta o que a empresa ainda não tem", () => {
  const miss = missingDefaults(DEFAULT_TEMPLATES, [{ code: "AT1" }, { code: "M1" }]);
  assert.equal(miss.length, DEFAULT_TEMPLATES.length - 2);
  assert.ok(!miss.some((t: any) => t.code === "AT1"));
});

test("configuração: padrões preenchem o que faltar; metas, prazos e contas da empresa valem", () => {
  const cfg = resolveConfig({ accounts: [{ key: "bonevie.academy", label: "@bonevie.academy" }], goals: { ativ: { meta: 40 } }, sequence: { days: { ativacao: 3 }, follow_infinito_days: 10 } });
  assert.deepEqual(accountsMap(cfg), { "bonevie.academy": "@bonevie.academy" });
  const k = kpisOf(cfg);
  assert.equal(k.find((x: any) => x.key === "ativ").meta, 40);
  assert.equal(k.find((x: any) => x.key === "resp").meta, 20, "o que não foi alterado mantém o padrão");
  const s = nextStep({ phase: "ativacao", last_out_date: "2026-11-10", last_speaker: "us" }, "2026-11-16", cfg);
  assert.equal(s.due, "2026-11-13", "prazo da empresa (3 dias)");
  const inf = nextStep({ phase: "follow-infinito", last_out_date: "2026-11-10", last_speaker: "us" }, "2026-11-16", cfg);
  assert.equal(inf.due, "2026-11-20");
  assert.equal(resolveConfig(null).calls.limit_per_block, 6);
  assert.equal(DEFAULT_CONFIG.calls.rest_days.join(""), "111235");
});

test("faixa de faturamento define quem conduz e se é MQL", () => {
  const cfg = resolveConfig(null);
  assert.deepEqual([bandOf(cfg, 20)?.id, bandOf(cfg, 30)?.id, bandOf(cfg, 69.9)?.id, bandOf(cfg, 70)?.id, bandOf(cfg, 500)?.id], ["ate30", "30-70", "30-70", "70+", "70+"]);
  assert.equal(bandOf(cfg, 80)?.mql, true);
  assert.equal(bandOf(cfg, "abc"), null);
});
