// Agendador único. Substitui os 4 "workflows" da Base44 por UM Cron Trigger de 5 em 5 minutos
// (a conta Cloudflare limita a quantidade de cron triggers, e uma invocação só custa menos).
// O horário de cada tarefa é decidido aqui, em UTC (o Brasil não tem horário de verão desde 2019):
//   automações ......... a cada 5 min   (só se houver trabalho: poupa leituras do banco)
//   planilhas .......... a cada 15 min  (era */15)
//   manutenção Meta .... a cada hora, minuto 0
//   lembretes .......... 11:00 UTC = 08:00 em Brasília
//   limpeza do login ... 05:15 UTC
import type { Db } from "./db.ts";
import * as core from "./meta/core.ts";
import * as engine from "./meta/engine.ts";
import { handleSheetSync } from "./meta/sheetsync.ts";
import { runReminders } from "./meta/reminders.ts";
import type { Env } from "./wiring.ts";
import { authFor, configFor, continuumFor, serviceFor } from "./wiring.ts";

export type Task = "automations" | "sheets" | "maintenance" | "reminders" | "cleanup";

export function scheduledPlan(when: Date): Task[] {
  const min = when.getUTCMinutes();
  const hour = when.getUTCHours();
  const t: Task[] = ["automations"];
  if (min % 15 === 0) t.push("sheets");
  if (min === 0) t.push("maintenance");
  if (hour === 11 && min === 0) t.push("reminders");
  if (hour === 5 && min === 15) t.push("cleanup");
  return t;
}

// Existe algo para o motor de automações fazer? (1 consulta barata em vez de varrer tudo.)
export async function automationsHaveWork(db: Db): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT
         EXISTS(SELECT 1 FROM "Automation" WHERE enabled = 1) AS a,
         EXISTS(SELECT 1 FROM "AutomationRun" WHERE status IN ('waiting','running')) AS r,
         EXISTS(SELECT 1 FROM "MessageTemplate" WHERE status = 'pending') AS t`,
    )
    .first<{ a: number; r: number; t: number }>();
  return !!row && (row.a === 1 || row.r === 1 || row.t === 1);
}

export interface Runners {
  hasWork: () => Promise<boolean>;
  automations: () => Promise<unknown>;
  sheets: () => Promise<unknown>;
  maintenance: () => Promise<unknown>;
  reminders: () => Promise<unknown>;
  cleanup: () => Promise<unknown>;
}

// Cada tarefa é isolada: uma que falha não impede as outras.
export async function runTasks(tasks: Task[], r: Runners): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const t of tasks) {
    try {
      if (t === "automations" && !(await r.hasWork())) { out[t] = "sem trabalho"; continue; }
      await r[t]();
      out[t] = "ok";
    } catch (e) {
      out[t] = "erro";
      console.error(`agendador: ${t} falhou:`, (e as Error)?.message);
    }
  }
  return out;
}

export async function runScheduled(ev: ScheduledController, env: Env): Promise<void> {
  const b = serviceFor(env);
  const db = env.DB as unknown as Db;
  const origin = configFor(env).appUrl;
  const ctx = { asServiceRole: b, appUrl: origin, auth: { me: async () => { throw new Error("401"); } } };
  const out = await runTasks(scheduledPlan(new Date(ev.scheduledTime)), {
    hasWork: () => automationsHaveWork(db),
    automations: () => engine.tick(b),
    sheets: () => handleSheetSync(new Request(`${origin}/functions/sheetSync`, { method: "POST", body: JSON.stringify({ action: "pull_all" }) }), ctx),
    maintenance: () => core.maintenance(b),
    reminders: () => runReminders(b),
    cleanup: async () => { await authFor(env).cleanup(); await continuumFor(env).cleanup(); },
  });
  if (Object.values(out).includes("erro")) console.error("agendador:", JSON.stringify(out));
}
