import { test } from "node:test";
import assert from "node:assert/strict";
import { NodeDb } from "./d1-node.ts";
import { DataService } from "../src/data.ts";
import { loadRlsUser } from "../src/access.ts";
import { runImport } from "../src/importer.ts";
import { clinicOf, convertFunil, convertLead, normalizeBy } from "../src/funil-import.ts";

const CL = { medmentory: "orgMED", bonevie: "orgBON" };
const NOW = "2026-11-16T10:00:00.000Z";
const noLink = { byIg: new Map<string, string>(), byPhone: new Map<string, string>() };

const lead = (over: Record<string, unknown> = {}) => ({
  id: "dr.exemplo", handle: "@Dr.Exemplo", nome: "Ana", nomeCompleto: "Ana Exemplo", fase: "ativacao", origemTipo: "termo", contas: ["dr_adrianoscaff"],
  criadoEm: "2026-10-01", atualizadoEm: "2026-10-05", cidade: null, seguidores: 1200, exAluno: false,
  toques: [
    { tipo: "seguiu", data: "2026-10-01", conta: "dr_adrianoscaff", por: "Claude" },
    { tipo: "msg-ativacao", data: "2026-10-02", hora: "09:10", texto: "Oi Ana", por: "equipe (medmentory_mls)", conta: "medmentory_mls" },
    { data: "2026-10-03" }, // sem tipo: ignorado
    { tipo: "resposta-lead", data: "2026-10-04", texto: "Oi!", por: "lead" },
  ],
  ...over,
});

test("autor do toque é normalizado, mantendo o original em by_label", () => {
  assert.equal(normalizeBy("Claude (aprovado pelo Rubens)"), "claude");
  assert.equal(normalizeBy("equipe (medmentory_mls)"), "equipe");
  assert.equal(normalizeBy("Rubens"), "rubens");
  assert.equal(normalizeBy("Dr. Adriano/equipe"), "dr-adriano");
  assert.equal(normalizeBy("lead"), "lead");
  assert.equal(normalizeBy("Palmerindo"), "outro");
  assert.equal(normalizeBy(""), undefined);
});

test("unidade do lead: só Bonevie ou Pós vai para a Bonevie; o resto é Med Mentory", () => {
  assert.equal(clinicOf({ contas: ["bonevie.academy"] }, CL), "orgBON");
  assert.equal(clinicOf({ contas: ["dr_adrianoscaff"] }, CL), "orgMED");
  assert.equal(clinicOf({ contas: ["bonevie.academy", "medmentory_mls"] }, CL), "orgMED");
  assert.equal(clinicOf({ sdr: { produto: "pos-graduacao" } }, CL), "orgBON");
  assert.equal(clinicOf({}, CL), "orgMED");
});

test("lead: campos mapeados, datas preservadas, toques com id estável e sem toque inválido", () => {
  const r = convertLead(lead() as any, { clinics: CL, now: NOW }, noLink);
  assert.equal(r.lead.id, "dr.exemplo");
  assert.equal(r.lead.handle, "dr.exemplo");
  assert.equal(r.lead.created_date, "2026-10-01T12:00:00.000Z");
  assert.equal(r.lead.phase, "ativacao");
  assert.equal(r.lead.followers, 1200);
  assert.equal(r.lead.ex_student, false);
  assert.ok(!("city" in r.lead), "null não vira coluna");
  assert.deepEqual(r.touches.map((t) => t.id), ["dr.exemplo~0001", "dr.exemplo~0002", "dr.exemplo~0004"]);
  const t2 = r.touches[1];
  assert.equal(t2.by_who, "equipe");
  assert.equal(t2.by_label, "equipe (medmentory_mls)");
  assert.equal(t2.time, "09:10");
  assert.equal(t2.account, "medmentory_mls");
});

test("SDR é achatado em colunas e o resto fica em JSON", () => {
  const d = lead({ id: "wa-5511999990001", handle: undefined, sdr: {
    etapa: "cadencia", origem: "jp-parcial", score: "A", closer: "Rubens", telefone: "(11) 99999-0001", passo: 3, aguardandoResposta: true,
    reuniao: { data: "2026-11-20", hora: "19:30", closer: "Rubens" }, form: { fatura: "70-100" }, qualificacao: { decisor: "sozinho" },
    etiquetas: ["JP Parcial"], nomeWhatsapp: "Dr Teste", msg: "texto solto",
  } });
  const { lead: l } = convertLead(d as any, { clinics: CL, now: NOW }, noLink);
  assert.equal(l.sdr_stage, "cadencia");
  assert.equal(l.sdr_phone, "11999990001");
  assert.equal(l.sdr_step, 3);
  assert.equal(l.sdr_waiting, true);
  assert.equal(l.sdr_meeting_date, "2026-11-20");
  assert.deepEqual(l.sdr_meeting, { data: "2026-11-20", hora: "19:30", closer: "Rubens" });
  assert.deepEqual(l.sdr_form, { fatura: "70-100" });
  assert.deepEqual(l.sdr_extra, { nomeWhatsapp: "Dr Teste", msg: "texto solto" });
});

test("liga o lead ao contato do CRM pelo Instagram e pelo telefone", () => {
  const out = convertFunil({ leads: [lead({ id: "a" }), lead({ id: "wa-5511988887777", handle: undefined, whatsapp: "wa.me/5511988887777" }), lead({ id: "c", handle: "outro" })] as any },
    { clinics: CL, now: NOW, contacts: [{ id: "K1", instagram: "https://www.instagram.com/Dr.Exemplo/" }, { id: "K2", phone: "+55 (11) 98888-7777" }] });
  const L = out.find((x) => x.entity === "ProspectLead")!.records;
  assert.equal(L.find((x) => x.id === "a")!.contact_id, "K1");
  assert.equal(L.find((x) => x.id === "wa-5511988887777")!.contact_id, "K2");
  assert.equal(L.find((x) => x.id === "c")!.contact_id, undefined);
});

test("fila/agenda acham o lead mesmo com o telefone escrito de outro jeito (sem o 9)", () => {
  const out = convertFunil({
    leads: [lead({ id: "wa-555496445385", handle: undefined }), lead({ id: "x" })] as any,
    fila: [{ id: "wa-5554996445385", leadId: "wa-5554996445385", nome: "N", prioridade: 1 }, { id: "x", leadId: "x" }],
    agenda: [{ id: "g1", data: "2026-11-05", leadId: "wa-5554996445385", hora: "10:00" }],
  } as any, { clinics: CL, now: NOW });
  assert.equal(out.find((x) => x.entity === "CallQueueItem")!.records[0].lead_id, "wa-555496445385");
  assert.equal(out.find((x) => x.entity === "AgendaEvent")!.records[0].lead_id, "wa-555496445385");
});

test("importação completa: valida, é repetível e o SQL recria tudo", async () => {
  const input = convertFunil({
    leads: [lead({ id: "a" }), lead({ id: "b", handle: "b", contas: ["bonevie.academy"] })] as any,
    ancoras: [{ id: "ancora1", fonte: "@alguem", tipo: "mentorado", progresso: "linha 40" }],
    mentorados: [{ id: "m1", nome: "Fulano", produto: "MED MENTORY", instagram: "@fulano", especialidade: "Dor", fonte: "lista", status: "mentorado/ex-mentorado" }],
    ligacoes: [{ id: "l1", key: "wa-1", nome: "N", data: "2026-11-11", hora: "08:45", bloco: "9h", resultado: "nao-atendeu", followPendente: true, followEnviado: false }],
    diario: [{ id: "2026-11-12", data: "2026-11-12", titulo: "Diário", envios: { e1: { status: "enviado" } }, feito: [] }],
    diarioSocial: [{ id: "2026-11-13", data: "2026-11-13", titulo: "Social", contas: {} }],
  } as any, { clinics: CL, now: NOW });
  const orgs = [{ entity: "Holding", records: [{ id: "H", name: "Grupo" }] }, { entity: "Organization", records: [{ id: "orgMED", name: "Med Mentory", holding_id: "H", created_date: NOW, updated_date: NOW }, { id: "orgBON", name: "Bonevie Academy", holding_id: "H", created_date: NOW, updated_date: NOW }] }];
  const rep = await runImport([...orgs, ...input]);
  assert.equal(rep.rejected.length, 0, JSON.stringify(rep.rejected));
  assert.equal(rep.imported.ProspectLead, 2);
  assert.equal(rep.imported.ProspectTouch, 6);
  assert.equal(rep.imported.DayLog, 2);

  const db = new NodeDb();
  db.raw.exec(rep.sql);
  db.raw.exec(rep.sql); // repetir não duplica
  const n = (t: string) => (db.raw.prepare(`SELECT count(*) c FROM "${t}"`).get() as any).c;
  assert.equal(n("ProspectLead"), 2);
  assert.equal(n("ProspectTouch"), 6);
  const day = db.raw.prepare(`SELECT day, kind, payload FROM "DayLog" WHERE kind = 'social'`).get() as any;
  assert.equal(day.day, "2026-11-13");
  assert.ok(!("data" in JSON.parse(day.payload)) && !("titulo" in JSON.parse(day.payload)));
  const fila = db.raw.prepare(`SELECT follow_pending, follow_sent FROM "CallLog"`).get() as any;
  assert.deepEqual([fila.follow_pending, fila.follow_sent], [1, 0]);
});

test("acesso: usuário de uma unidade não enxerga os leads da outra; master enxerga as duas", async () => {
  const rep = await runImport([
    { entity: "Holding", records: [{ id: "H", name: "Grupo" }] },
    { entity: "Organization", records: [{ id: "orgMED", name: "Med Mentory", holding_id: "H" }, { id: "orgBON", name: "Bonevie Academy", holding_id: "H" }] },
    ...convertFunil({ leads: [lead({ id: "a" }), lead({ id: "b", contas: ["bonevie.academy"] })] as any }, { clinics: CL, now: NOW }),
    { entity: "User", records: [{ id: "uMed", email: "med@x.com", role: "user" }, { id: "uMaster", email: "m@x.com", role: "master" }] },
    { entity: "ClinicMember", records: [{ id: "cm1", email: "med@x.com", user_id: "uMed", holding_id: "H", organization_id: "orgMED", role: "user", status: "active" }] },
  ]);
  assert.equal(rep.rejected.length, 0, JSON.stringify(rep.rejected));
  const db = new NodeDb();
  db.raw.exec(rep.sql);
  const svc = new DataService(db);
  const med = await loadRlsUser(db, "uMed");
  const master = await loadRlsUser(db, "uMaster");
  const ids = async (u: any, e: string) => (await svc.list({ user: u }, e, {})).map((r: any) => r.id).sort();
  assert.deepEqual(await ids(med, "ProspectLead"), ["a"]);
  assert.deepEqual(await ids(master, "ProspectLead"), ["a", "b"]);
  assert.equal((await ids(med, "ProspectTouch")).length, 3, "toques só do lead da própria unidade");
  await assert.rejects(svc.create({ user: med }, "ProspectLead", { clinic_id: "orgBON", name: "x" }), (e: any) => e.status === 403);
});

test("resumo dos toques no lead: última mensagem nossa, última resposta e quantidade", () => {
  const { lead: l } = convertLead(lead() as any, { clinics: CL, now: NOW }, noLink);
  assert.equal(l.last_out_date, "2026-10-02");
  assert.equal(l.last_in_date, "2026-10-04");
  assert.equal(l.touch_count, 3);
  assert.equal(l.last_speaker, "lead"); // a resposta veio depois da nossa mensagem
  const { lead: vazio } = convertLead(lead({ toques: [] }) as any, { clinics: CL, now: NOW }, noLink);
  assert.ok(!("last_out_date" in vazio) && !("touch_count" in vazio));
});
