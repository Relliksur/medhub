// Travas além do RLS herdado da Base44.
//
// Motivo (achado na análise do sistema atual): o RLS de ClinicMember permite que QUALQUER
// usuário crie/altere uma linha com o próprio user_id ou e-mail — inclusive apontando para
// OUTRA holding/clínica — e o front depois copia esses vínculos para user.clinic_ids
// (updateMe). Na prática, qualquer usuário logado podia dar a si mesmo acesso a qualquer
// clínica. Aqui o vínculo só vale se:
//   - a organização pertence mesmo à holding informada; e
//   - quem escreve é admin da holding / master, OU
//   - é o dono da holding criando o próprio vínculo (onboarding), OU
//   - é o convidado vinculando a própria linha (só user_id e status=active).
import type { Db } from "./db.ts";
import type { Actor } from "./actor.ts";
import type { Op } from "./rls.ts";
import { forbidden } from "./errors.ts";

type Rec = Record<string, unknown>;

export interface GuardCtx {
  db: Db;
  actor: Actor;
  entity: string;
  op: Op;
  existing?: Rec; // estado atual (update/delete)
  next?: Rec; // estado resultante (create/update)
}

const norm = (s: unknown) => (typeof s === "string" ? s.trim().toLowerCase() : "");

export async function runGuard(c: GuardCtx): Promise<void> {
  if (c.actor.service) return;
  const user = c.actor.user;
  if (!user) throw forbidden();
  if (user.role === "master") return;
  if (c.entity === "ClinicMember") return guardClinicMember(c, user);
}

async function guardClinicMember(c: GuardCtx, user: NonNullable<Actor["user"]>): Promise<void> {
  if (c.op === "delete") return; // o RLS já restringe a admin da holding / master
  const row = c.next!;

  // 1) a organização precisa pertencer à holding informada
  const org = row.organization_id
    ? await c.db.prepare(`SELECT holding_id FROM "Organization" WHERE id = ?`).bind(row.organization_id).first<{ holding_id: string | null }>()
    : null;
  if (!org || !org.holding_id || org.holding_id !== row.holding_id) {
    throw forbidden("A organização não pertence à holding informada");
  }

  // 2) admin da própria holding
  const myHolding = user.data.holding_id;
  if (user.role === "admin" && myHolding && row.holding_id === myHolding) return;

  // 3) caminhos "próprio vínculo"
  const isSelf = (r: Rec) => r.user_id === user.id || (norm(r.email) !== "" && norm(r.email) === norm(user.email));
  if (!isSelf(row)) throw forbidden();

  if (c.op === "create") {
    // onboarding: só o dono (master_user_id) da holding cria o próprio vínculo
    const h = await c.db.prepare(`SELECT master_user_id FROM "Holding" WHERE id = ?`).bind(row.holding_id).first<{ master_user_id: string | null }>();
    if (h && h.master_user_id === user.id) return;
    throw forbidden("Só o dono da holding pode criar o próprio vínculo");
  }

  // update: o convidado só pode vincular a própria linha
  const ex = c.existing!;
  if (!isSelf(ex)) throw forbidden();
  if (ex.user_id && ex.user_id !== user.id) throw forbidden("Vínculo já pertence a outro usuário");
  const fields = new Set([...Object.keys(ex), ...Object.keys(row)]);
  for (const f of fields) {
    if (["id", "created_date", "updated_date", "created_by"].includes(f)) continue;
    if (JSON.stringify(ex[f] ?? null) === JSON.stringify(row[f] ?? null)) continue;
    const ok = (f === "user_id" && row.user_id === user.id) || (f === "status" && row.status === "active");
    if (!ok) throw forbidden(`Você não pode alterar "${f}" do próprio vínculo`);
  }
}
