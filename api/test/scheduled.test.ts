import { test } from "node:test";
import assert from "node:assert/strict";
import { NodeDb } from "./d1-node.ts";
import { automationsHaveWork, runTasks, scheduledPlan, type Runners, type Task } from "../src/scheduled.ts";
import { serviceClient } from "../src/meta/service-client.ts";
import { handleReminders, runReminders } from "../src/meta/reminders.ts";

const at = (h: number, m: number) => new Date(Date.UTC(2026, 10, 12, h, m));

test("plano do agendador: o que roda em cada horário (UTC)", () => {
  assert.deepEqual(scheduledPlan(at(3, 5)), ["automations"]);
  assert.deepEqual(scheduledPlan(at(3, 10)), ["automations"]);
  assert.deepEqual(scheduledPlan(at(3, 15)), ["automations", "sheets"]); // a cada 15 min
  assert.deepEqual(scheduledPlan(at(3, 30)), ["automations", "sheets"]);
  assert.deepEqual(scheduledPlan(at(3, 0)), ["automations", "sheets", "maintenance"]); // a cada hora
  assert.deepEqual(scheduledPlan(at(11, 0)), ["automations", "sheets", "maintenance", "reminders"]); // 08:00 em Brasília
  assert.deepEqual(scheduledPlan(at(5, 15)), ["automations", "sheets", "cleanup"]);
  // ao longo de um dia: lembretes 1x, limpeza 1x, manutenção 24x, planilhas 96x, automações 288x
  const count: Record<string, number> = {};
  for (let h = 0; h < 24; h++) for (let m = 0; m < 60; m += 5) for (const t of scheduledPlan(at(h, m))) count[t] = (count[t] ?? 0) + 1;
  assert.deepEqual(count, { automations: 288, sheets: 96, maintenance: 24, reminders: 1, cleanup: 1 });
});

test("cada tarefa é isolada: uma que falha não impede as outras; automações só rodam se houver trabalho", async () => {
  const ran: string[] = [];
  const mk = (over: Partial<Runners> = {}): Runners => ({
    hasWork: async () => true,
    automations: async () => { ran.push("automations"); },
    sheets: async () => { ran.push("sheets"); throw new Error("planilha fora do ar"); },
    maintenance: async () => { ran.push("maintenance"); },
    reminders: async () => { ran.push("reminders"); },
    cleanup: async () => { ran.push("cleanup"); },
    ...over,
  });
  const all: Task[] = ["automations", "sheets", "maintenance", "reminders", "cleanup"];
  const orig = console.error;
  console.error = () => {};
  try {
    const out = await runTasks(all, mk());
    assert.deepEqual(ran, all);
    assert.deepEqual(out, { automations: "ok", sheets: "erro", maintenance: "ok", reminders: "ok", cleanup: "ok" });
    ran.length = 0;
    const idle = await runTasks(["automations", "maintenance"], mk({ hasWork: async () => false }));
    assert.deepEqual(ran, ["maintenance"]); // economiza a varredura do banco
    assert.deepEqual(idle, { automations: "sem trabalho", maintenance: "ok" });
  } finally { console.error = orig; }
});

test("automationsHaveWork: só é verdadeiro com automação ativa, execução pendente ou modelo em análise", async () => {
  const db = new NodeDb();
  const b: any = serviceClient(db);
  assert.equal(await automationsHaveWork(db), false);
  const auto = await b.entities.Automation.create({ clinic_id: "C1", name: "A", trigger_type: "new_lead", enabled: false });
  assert.equal(await automationsHaveWork(db), false); // desativada
  await b.entities.Automation.update(auto.id, { enabled: true });
  assert.equal(await automationsHaveWork(db), true);
  await b.entities.Automation.update(auto.id, { enabled: false });
  await b.entities.AutomationRun.create({ clinic_id: "C1", automation_id: auto.id, trigger_key: "k1", status: "waiting" });
  assert.equal(await automationsHaveWork(db), true);
  await b.entities.AutomationRun.deleteMany({ status: "waiting" });
  assert.equal(await automationsHaveWork(db), false);
  await b.entities.MessageTemplate.create({ clinic_id: "C1", name: "t", kind: "whatsapp", body: "Olá", status: "pending" });
  assert.equal(await automationsHaveWork(db), true);
});

test("lembretes: cria a tarefa uma única vez por consulta e ignora regras do motor novo", async () => {
  const db = new NodeDb();
  const b: any = serviceClient(db);
  const day = new Date(Date.now() + 86400_000).toISOString().split("T")[0];
  await b.entities.Automation.create({ clinic_id: "C1", name: "Lembrete", trigger_type: "appointment_approaching", enabled: true, trigger_config: { days_before: 1 }, action_config: { task_title: "Confirmar consulta" } });
  await b.entities.Automation.create({ clinic_id: "C1", name: "Novo motor", trigger_type: "appointment_approaching", enabled: true, steps: [{ type: "send_text" }] });
  await b.entities.Appointment.create({ clinic_id: "C1", patient_id: "P1", patient_name: "Ana", date: day, start_time: "10:00", status: "scheduled", doctor_id: "D1" });
  await b.entities.Appointment.create({ clinic_id: "C1", patient_id: "P2", date: day, start_time: "11:00", status: "cancelled" });
  const r1 = await runReminders(b);
  assert.deepEqual(r1, { ok: true, tasks_created: 1, automations_checked: 1 });
  const r2 = await runReminders(b); // segunda execução do dia: nada novo
  assert.equal(r2.tasks_created, 0);
  const tasks = await b.entities.Task.filter({});
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].title, "Confirmar consulta");
  assert.equal(tasks[0].assignee_id, "D1");
});

test("lembretes sob demanda: precisa de login; admin só das próprias empresas; usuário comum não", async () => {
  const db = new NodeDb();
  const b: any = serviceClient(db);
  const ctx = (user: any) => ({ asServiceRole: b, appUrl: "https://x", auth: { me: async () => { if (!user) throw new Error("401"); return user; } } });
  const req = (body: any) => new Request("https://x/api/functions/checkAppointmentReminders", { method: "POST", body: JSON.stringify(body) });
  assert.equal((await handleReminders(req({}), ctx(null))).status, 401);
  assert.equal((await handleReminders(req({}), ctx({ role: "user", clinic_ids: ["C1"] }))).status, 403);
  assert.equal((await handleReminders(req({ clinic_id: "C2" }), ctx({ role: "admin", clinic_ids: ["C1"] }))).status, 403); // outra empresa
  assert.equal((await handleReminders(req({}), ctx({ role: "admin", clinic_ids: ["C1"] }))).status, 403); // sem informar empresa
  assert.equal((await handleReminders(req({ clinic_id: "C1" }), ctx({ role: "admin", clinic_ids: ["C1"] }))).status, 200);
  assert.equal((await handleReminders(req({}), ctx({ role: "master" }))).status, 200);
});
