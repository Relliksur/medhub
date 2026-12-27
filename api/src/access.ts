// Calcula, NO SERVIDOR, a holding e as clínicas que o usuário pode acessar.
//
// Na Base44 o front copiava esses valores para o próprio usuário (updateMe). Aqui o cliente
// não consegue gravá-los: eles saem dos vínculos (ClinicMember) criados por admins da holding
// (ou pelo dono da holding no onboarding) — ver guards.ts — e são recalculados a cada sessão.
// A lógica espelha ClinicContext.loadClinicData do front atual.
import type { Db } from "./db.ts";
import type { RlsUser } from "./rls.ts";

type Rec = Record<string, unknown>;

export interface Access {
  holding_id: string | null;
  clinic_ids: string[];
  /** papel efetivo: quem tem um vínculo de administrador na holding é administrador dela */
  role: string;
}

const norm = (s: unknown) => (typeof s === "string" ? s.trim().toLowerCase() : "");

function parseIds(v: unknown): string[] {
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === "string");
  if (typeof v === "string" && v) {
    try {
      const j = JSON.parse(v);
      return Array.isArray(j) ? j.filter((x): x is string => typeof x === "string") : [];
    } catch { return []; }
  }
  return [];
}

export async function deriveAccess(db: Db, user: { id: string; email: string; role?: string | null; holding_id?: string | null; clinic_ids?: unknown }): Promise<Access> {
  const cachedHolding = (user.holding_id as string | null | undefined) ?? null;
  // master enxerga tudo pelo papel; mantemos o que já está gravado
  const own = user.role || "user";
  if (own === "master") return { holding_id: cachedHolding, clinic_ids: parseIds(user.clinic_ids), role: own };

  const { results: members } = await db
    .prepare(`SELECT holding_id, organization_id, role, updated_date, created_date FROM "ClinicMember" WHERE user_id = ? OR lower(trim(email)) = ?`)
    .bind(user.id, norm(user.email))
    .all<Rec>();

  if (members.length > 0) {
    let holding = cachedHolding;
    if (!holding || !members.some((m) => m.holding_id === holding)) {
      const recent = [...members].sort((a, b) =>
        String(b.updated_date ?? b.created_date ?? "").localeCompare(String(a.updated_date ?? a.created_date ?? "")))[0];
      holding = (recent.holding_id as string | null) ?? holding;
    }
    // o papel do vínculo só é gravado por administrador da holding, pelo dono dela ou pelo master (guards.ts)
    const mine = members.filter((m) => m.holding_id === holding);
    const role = mine.some((m) => m.role === "admin") ? "admin" : own;
    const ids = [...new Set(mine.map((m) => m.organization_id as string).filter(Boolean))];
    return { holding_id: holding, clinic_ids: ids, role };
  }

  // sem vínculos ainda (onboarding): vale a holding da qual a pessoa é dona
  const owned = await db
    .prepare(`SELECT id FROM "Holding" WHERE master_user_id = ? ORDER BY created_date DESC LIMIT 1`)
    .bind(user.id)
    .first<{ id: string }>();
  return { holding_id: owned?.id ?? null, clinic_ids: [], role: own };
}

export function toRlsUser(row: Rec, access: Access): RlsUser {
  return {
    id: String(row.id),
    email: String(row.email ?? "").trim().toLowerCase(),
    role: access.role,
    data: {
      clinic_ids: access.clinic_ids,
      holding_id: access.holding_id,
      display_name: row.display_name as string | undefined,
      phone: row.phone as string | undefined,
    },
  };
}

// Carrega o usuário, recalcula o acesso, atualiza o cache na linha se mudou e devolve o
// usuário no formato usado pelo RLS. Retorna null se não existe ou está desativado.
export async function loadRlsUser(db: Db, userId: string): Promise<RlsUser | null> {
  const row = await db.prepare(`SELECT * FROM "User" WHERE id = ?`).bind(userId).first<Rec>();
  if (!row || row.disabled === 1) return null;
  const access = await deriveAccess(db, {
    id: String(row.id),
    email: String(row.email ?? ""),
    role: row.role as string | null,
    holding_id: row.holding_id as string | null,
    clinic_ids: row.clinic_ids,
  });
  const storedIds = parseIds(row.clinic_ids);
  const changed =
    (row.holding_id ?? null) !== access.holding_id ||
    storedIds.length !== access.clinic_ids.length ||
    storedIds.some((id) => !access.clinic_ids.includes(id));
  if (changed) {
    await db
      .prepare(`UPDATE "User" SET holding_id = ?, clinic_ids = ?, updated_date = ? WHERE id = ?`)
      .bind(access.holding_id, JSON.stringify(access.clinic_ids), new Date().toISOString(), row.id)
      .run();
  }
  return toRlsUser(row, access);
}
