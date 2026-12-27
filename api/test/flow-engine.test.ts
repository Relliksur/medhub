// Fluxo comercial (Social → Atendimento → Vendas → Pós-vendas): onde a ficha aparece e o que grava ao mover (src/lib/flow.js).
import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore: módulos do site (JS) usados só para testar regras puras
import * as F from "../../src/lib/flow.js";
// @ts-ignore
import { humanize, readDiary } from "../../src/lib/diary.js";
// @ts-ignore
import { resolveConfig } from "../../src/lib/prospect.js";

const cfg = resolveConfig(null);
const HOJE = "2026-11-16";
const ALL = { social: true, atendimento: true, vendas: true, pos: true };

test("Social: fases do Instagram caem na coluna certa; follow-ups ficam na etapa; não lead some", () => {
  const at = (phase: string) => F.placement({ phase }, ALL, HOJE);
  assert.deepEqual(at("encontrado"), { module: "social", col: "mapeados" });
  assert.deepEqual(at("fu-ativacao-2"), { module: "social", col: "ativacao" });
  assert.deepEqual(at("fu-direcionamento-1"), { module: "social", col: "direcionamento" });
  assert.deepEqual(at("whatsapp"), { module: "social", col: "ganho" });
  assert.deepEqual(at("bloqueado"), { module: "social", col: "descartado" });
  assert.equal(at("nao-lead"), null);
  assert.equal(at("duplicado"), null);
});

test("SDR: o módulo vem da etapa; follow e perdido seguem quem já foi à reunião", () => {
  const at = (sdr_stage: string, extra = {}) => F.placement({ phase: "sdr", sdr_stage, ...extra }, ALL, HOJE);
  assert.deepEqual(at("novo"), { module: "atendimento", col: "novo" });
  assert.deepEqual(at("ligacao-marcada"), { module: "atendimento", col: "ligacao" });
  assert.deepEqual(at("compareceu"), { module: "vendas", col: "posreuniao" });
  assert.deepEqual(at("venda"), { module: "pos", col: "onboarding" });
  assert.deepEqual(at("follow-infinito"), { module: "atendimento", col: "follow" });
  assert.deepEqual(at("follow-infinito", { sdr_meeting_date: "2026-11-10" }), { module: "vendas", col: "follow" }); // reunião já passou
  assert.deepEqual(at("follow-infinito", { sdr_meeting_date: "2026-11-10", sdr_extra: { flow_module: "atendimento" } }), { module: "atendimento", col: "follow" });
  assert.deepEqual(at("desqualificado"), { module: "atendimento", col: "perdido" });
  assert.equal(F.placement({ phase: "sdr", sdr_stage: "estranha" }, ALL, HOJE), null);
  assert.deepEqual(F.placement({ phase: "sdr" }, ALL, HOJE), { module: "atendimento", col: "novo" }); // sem etapa = novo
});

test("módulo de vendas desligado: compareceu e adiante viram 'ganho' do Atendimento", () => {
  const lic = { ...ALL, vendas: false };
  assert.deepEqual(F.placement({ phase: "sdr", sdr_stage: "negociacao" }, lic, HOJE), { module: "atendimento", col: "ganho" });
  assert.deepEqual(F.placement({ phase: "sdr", sdr_stage: "perdido", sdr_meeting_date: "2026-11-01" }, lic, HOJE), { module: "atendimento", col: "perdido" });
});

test("licença: só o que for explicitamente false desliga", () => {
  assert.deepEqual(F.licenseOf(null), ALL);
  assert.deepEqual(F.licenseOf({ settings: { modules: { "Fluxo Vendas": false, Dashboard: false } } }), { ...ALL, vendas: false });
});

test("passar para a próxima fase: ganho do Social cria a ficha no Atendimento; mesma coluna não faz nada", () => {
  const lead = { id: "a", phase: "direcionamento" };
  const r = F.movePatch(lead, "social", "ganho", ALL, HOJE);
  assert.equal(r.handoff, "atendimento");
  assert.deepEqual(r.patch, { phase: "sdr", sdr_stage: "novo", sdr_origin: "social-selling", sdr_entry_date: HOJE });
  assert.equal(F.movePatch(lead, "social", "direcionamento", ALL, HOJE), null);
  // Atendimento desligado: fica como ganho do Social (fase whatsapp), sem passagem
  const off = F.movePatch(lead, "social", "ganho", { ...ALL, atendimento: false }, HOJE);
  assert.deepEqual(off, { patch: { phase: "whatsapp" }, handoff: null });
});

test("Atendimento → Vendas grava compareceu, data da reunião e a marca do módulo", () => {
  const lead = { id: "b", phase: "sdr", sdr_stage: "agendado", sdr_extra: { outro: 1 } };
  const r = F.movePatch(lead, "atendimento", "ganho", ALL, HOJE);
  assert.equal(r.handoff, "vendas");
  assert.equal(r.patch.sdr_stage, "compareceu");
  assert.equal(r.patch.sdr_meeting_date, HOJE);
  assert.deepEqual(r.patch.sdr_extra, { outro: 1, flow_module: "vendas" });
  const fi = F.movePatch(lead, "atendimento", "follow", ALL, HOJE);
  assert.deepEqual(fi.patch.sdr_extra, { outro: 1, flow_module: "atendimento" }); // não migra para Vendas sem ter ido à reunião
});

test("Vendas: ganho passa a MESMA ficha para Pós-vendas (onboarding); lá só muda a etapa do pós", () => {
  const lead = { id: "c", phase: "sdr", sdr_stage: "contrato", sdr_extra: { x: 1 } };
  const r = F.movePatch(lead, "vendas", "ganho", ALL, HOJE);
  assert.equal(r.patch.sdr_stage, "venda");
  assert.equal(r.handoff, "pos");
  assert.deepEqual(r.patch.sdr_extra, { x: 1, flow_module: "pos", pos_col: "onboarding" });
  // depois da venda a ficha aparece em Pós-vendas, na etapa guardada
  assert.deepEqual(F.placement({ phase: "sdr", sdr_stage: "venda", sdr_extra: r.patch.sdr_extra }, ALL, HOJE), { module: "pos", col: "onboarding" });
  assert.deepEqual(F.placement({ phase: "sdr", sdr_stage: "venda", sdr_extra: { pos_col: "risco" } }, ALL, HOJE), { module: "pos", col: "risco" });
  assert.deepEqual(F.placement({ phase: "sdr", sdr_stage: "venda", sdr_extra: { pos_col: "inventada" } }, ALL, HOJE), { module: "pos", col: "onboarding" });
  const mv = F.movePatch({ id: "c", phase: "sdr", sdr_stage: "venda", sdr_extra: { pos_col: "onboarding" } }, "pos", "risco", ALL, HOJE);
  assert.deepEqual(mv, { patch: { phase: "sdr", sdr_stage: "venda", sdr_extra: { flow_module: "pos", pos_col: "risco" } }, handoff: null });
  assert.equal(F.movePatch({ id: "c", phase: "sdr", sdr_stage: "venda", sdr_extra: { pos_col: "risco" } }, "pos", "risco", ALL, HOJE), null);
  // Pós-vendas desligado: a venda fica como ganho de Vendas e nada é criado
  const off = { ...ALL, pos: false };
  assert.equal(F.movePatch(lead, "vendas", "ganho", off, HOJE).handoff, null);
  assert.deepEqual(F.placement({ phase: "sdr", sdr_stage: "venda" }, off, HOJE), { module: "vendas", col: "ganho" });
});

test("clientes antigos importados (ProspectMentee) também aparecem em Pós-vendas, pela situação", () => {
  assert.equal(F.menteeCol({ status: "mentorado/ex-mentorado" }), "acompanhamento");
  assert.equal(F.menteeCol({ status: "risco" }), "risco");
  assert.deepEqual(F.movePatch({ id: "m", status: "onboarding" }, "pos", "risco", ALL, HOJE, "mentee"), { patch: { status: "risco" }, handoff: null });
  assert.equal(F.movePatch({ id: "m", status: "risco" }, "pos", "risco", ALL, HOJE, "mentee"), null);
  const items = F.moduleItems("pos", { leads: [{ id: "v", phase: "sdr", sdr_stage: "venda", name: "Vera" }], mentees: [{ id: "m", name: "Mia", status: "risco" }], lic: ALL, cfg, hoje: HOJE });
  assert.deepEqual(items.map((i: any) => [i.id, i.kind, i.col]).sort(), [["m", "mentee", "risco"], ["v", "lead", "onboarding"]]);
});

test("nomes das etapas editáveis por empresa; vazio volta ao padrão", () => {
  const mods = F.resolveModules({ settings: { flow: { stage_names: { social: { mapeados: "Garimpo", icp: "  " } } } } });
  assert.equal(mods.social.byCol.mapeados.nome, "Garimpo");
  assert.equal(mods.social.byCol.icp.nome, "ICP validado");
  assert.equal(mods.atendimento.byCol.novo.nome, "Novo contato");
  assert.equal(F.resolveModules(null).pos.columns.length, 6);
});

test("cartões: filtros, atraso e funil por coluna", () => {
  const leads = [
    { id: "1", phase: "encontrado", name: "Ana", specialty: "Dor", city: "Natal" },
    { id: "2", phase: "ativacao", name: "Bruno", specialty: "Ortopedia", last_out_date: "2026-11-10", last_speaker: "us" },
    { id: "3", phase: "mapeamento", name: "Carla", specialty: "Dor", last_out_date: "2026-11-15", last_speaker: "us" },
    { id: "4", phase: "sdr", sdr_stage: "novo", name: "Diego" },
  ];
  const items = F.moduleItems("social", { leads, lic: ALL, cfg, hoje: HOJE });
  assert.equal(items.length, 3); // o lead do SDR é do Atendimento
  const bruno = items.find((i: any) => i.id === "2");
  assert.ok(bruno.next.days < 0 && F.isLate(bruno));
  assert.equal(F.dueText(bruno.next).startsWith("Atrasada"), true);
  assert.equal(F.applyFilters(items, { ...F.EMPTY_FILTERS, spec: "Dor" }).length, 2);
  assert.equal(F.applyFilters(items, { ...F.EMPTY_FILTERS, late: true }).map((i: any) => i.id).join(), "2");
  assert.equal(F.applyFilters(items, { ...F.EMPTY_FILTERS, q: "carl" }).length, 1);
  const fun = F.funnel(items, "social");
  assert.equal(fun.find((x: any) => x.col.id === "ativacao").n, 1);
  assert.equal(F.moduleItems("atendimento", { leads, lic: ALL, cfg, hoje: HOJE }).length, 1);
  assert.match(F.toCsv(items), /^"Nome";/);
});

test("etapas personalizadas: aparecem depois da âncora e a ficha continua na etapa do motor", () => {
  const settings = { flow: { custom_stages: { social: [{ id: "x1", nome: "Quente", anchor: "ativacao" }, { id: "x2", nome: "Muito quente", anchor: "x1" }] } } };
  const mods = F.resolveModules({ settings });
  assert.deepEqual(mods.social.columns.map((c: any) => c.id).slice(0, 6), ["mapeados", "icp", "ativacao", "x1", "x2", "mapeamento"]);
  assert.equal(mods.social.byCol.x2.anchor, "ativacao"); // a etapa do motor é sempre uma de fábrica
  const lead = { id: "a", phase: "fu-ativacao-1" };
  const r = F.movePatch(lead, "social", "x2", ALL, HOJE, "lead", mods);
  assert.deepEqual(r, { patch: { sdr_extra: { flow_col: "x2" } }, handoff: null }); // fase do motor intacta
  const moved = { ...lead, ...r.patch };
  assert.deepEqual(F.placement(moved, ALL, HOJE, mods), { module: "social", col: "x2" });
  assert.deepEqual(F.placement(moved, ALL, HOJE, null), { module: "social", col: "ativacao" }); // sem a configuração, volta para a etapa de fábrica
  // sair da etapa personalizada limpa a marca; mudar de etapa de fábrica também
  assert.deepEqual(F.movePatch(moved, "social", "ativacao", ALL, HOJE, "lead", mods).patch, { sdr_extra: {} });
  assert.deepEqual(F.movePatch(moved, "social", "mapeamento", ALL, HOJE, "lead", mods).patch, { phase: "mapeamento", sdr_extra: {} });
  // a marca só vale enquanto a ficha está na etapa-âncora
  assert.deepEqual(F.placement({ phase: "mapeamento", sdr_extra: { flow_col: "x1" } }, ALL, HOJE, mods), { module: "social", col: "mapeamento" });
  // etapa removida da configuração: a ficha volta para a âncora
  assert.deepEqual(F.placement(moved, ALL, HOJE, F.resolveModules(null)), { module: "social", col: "ativacao" });
  // âncora inválida cai na última etapa aberta
  assert.equal(F.resolveModules({ settings: { flow: { custom_stages: { vendas: [{ id: "y", nome: "Z", anchor: "nada" }] } } } }).vendas.byCol.y.anchor, "contrato");
});

test("criar ficha direto numa coluna: grava a etapa; colunas de ganho e laterais não aceitam", () => {
  const mods = F.resolveModules({ settings: { flow: { custom_stages: { atendimento: [{ id: "x9", nome: "Aguardando", anchor: "conversando" }] } } } });
  assert.deepEqual(F.createPatch("social", "icp", ALL, HOJE, mods), { phase: "validado", validated_at: HOJE });
  assert.deepEqual(F.createPatch("atendimento", "cadencia", ALL, HOJE, mods), { phase: "sdr", sdr_stage: "cadencia", sdr_entry_date: HOJE });
  assert.deepEqual(F.createPatch("atendimento", "x9", ALL, HOJE, mods), { phase: "sdr", sdr_stage: "conversando", sdr_extra: { flow_col: "x9" }, sdr_entry_date: HOJE });
  const v = F.createPatch("vendas", "negociacao", ALL, HOJE, mods);
  assert.equal(v.sdr_stage, "negociacao");
  assert.equal(v.sdr_extra.flow_module, "vendas");
  const p = F.createPatch("pos", "risco", ALL, HOJE, mods);
  assert.deepEqual(p.sdr_extra, { flow_module: "pos", pos_col: "risco" });
  assert.equal(F.createPatch("social", "ganho", ALL, HOJE, mods), null);
  assert.equal(F.createPatch("social", "follow", ALL, HOJE, mods), null);
  assert.equal(F.createPatch("atendimento", "inexistente", ALL, HOJE, mods), null);
});

test("Pós-vendas com etapa personalizada: ficha e cliente antigo usam o id da etapa", () => {
  const mods = F.resolveModules({ settings: { flow: { custom_stages: { pos: [{ id: "xp", nome: "Reunião trimestral", anchor: "acompanhamento" }] } } } });
  assert.equal(F.menteeCol({ status: "xp" }, mods), "xp");
  assert.equal(F.menteeCol({ status: "xp" }, null), "acompanhamento");
  const r = F.movePatch({ id: "v", phase: "sdr", sdr_stage: "venda" }, "pos", "xp", ALL, HOJE, "lead", mods);
  assert.equal(r.patch.sdr_extra.pos_col, "xp");
  assert.deepEqual(F.placement({ phase: "sdr", sdr_stage: "venda", sdr_extra: { pos_col: "xp" } }, ALL, HOJE, mods), { module: "pos", col: "xp" });
  const it = F.moduleItems("pos", { leads: [{ id: "v", phase: "sdr", sdr_stage: "venda", sdr_extra: { pos_col: "xp" } }], mentees: [], lic: ALL, cfg, hoje: HOJE, mods })[0];
  assert.equal(it.ck, "open");
});

test("ficha nova pode nascer em qualquer coluna aberta, inclusive a primeira", async () => {
  const { MODULES, MODULE_ORDER, createPatch, placement } = F;
  for (const m of MODULE_ORDER) for (const c of MODULES[m].columns.filter((x: any) => x.kind === "open")) {
    const patch = createPatch(m, c.id, {}, "2026-12-23");
    assert.ok(patch, `${m}/${c.id}`);
    assert.deepEqual(placement({ ...patch }, {}, "2026-12-23"), { module: m, col: c.id });
  }
});

test("ficha sem fase ou com fase antiga continua visível no quadro", async () => {
  const { placement } = F;
  assert.deepEqual(placement({ phase: null, sdr_stage: "novo" }, {}), { module: "atendimento", col: "novo" });
  assert.deepEqual(placement({ phase: "whatsapp", sdr_stage: "conversando" }, {}), { module: "atendimento", col: "conversando" });
  assert.deepEqual(placement({ phase: null }, {}), { module: "social", col: "mapeados" });
  assert.deepEqual(placement({ phase: "reativacao" }, {}), { module: "social", col: "ativacao" });
});

test("filas do Início: responder, follow, primeiro contato e reunião sem desfecho", async () => {
  const { workQueues } = F;
  const hoje = "2026-12-23";
  const q = workQueues([
    { id: "a", phase: "mapeamento", last_out_date: "2026-12-20", last_in_date: "2026-12-22", last_speaker: "lead" },
    { id: "b", phase: "ativacao", last_out_date: "2026-12-20", last_speaker: "us" },
    { id: "c", phase: null, sdr_stage: "novo", sdr_entry_date: "2026-12-22" },
    { id: "d", phase: "sdr", sdr_stage: "agendado", sdr_meeting_date: "2026-12-20" },
    { id: "e", phase: "sdr", sdr_stage: "agendado", sdr_meeting_date: "2026-12-23" },
    { id: "f", phase: "descartado", last_speaker: "lead" },
    { id: "g", phase: "sdr", sdr_stage: "conversando", sdr_last_speaker: "lead", sdr_last_speech_date: "2026-12-23" },
  ], { hoje });
  const ids = (k: string) => (q as any)[k].map((x: any) => x.lead.id);
  assert.deepEqual(ids("responder"), ["g", "a"]);
  assert.deepEqual(ids("follow"), ["b"]);
  assert.deepEqual(ids("novos"), ["c"]);
  assert.deepEqual(ids("desfecho"), ["d"]);
});

test("diário das conversas vira blocos legíveis na ordem do dia", async () => {
  assert.equal(humanize("check0831"), "Verificação das 08:31");
  const r = readDiary({ data: "2026-12-23", fechamento: { hora: "18:40", ligacoes: "3" }, check0931: { hora: "09:32", leads: "nada de lead" }, lote: { hora: "08:40", semWhatsApp: ["A", "B"] }, envios: { x: { nome: "Dr. X", texto: "Oi / tudo bem?", status: "enviado" } } });
  assert.deepEqual(r.entries.map((e: any) => [e.key, e.quiet]), [["lote", false], ["check0931", true], ["fechamento", false]]);
  assert.equal(r.entries[0].lines[0].text, "A · B");
  assert.equal(r.messages[0].name, "Dr. X");
  assert.deepEqual(readDiary("texto solto"), { messages: [], entries: [] });
});
