// Criação do usuário dono do sistema (master) num banco VAZIO, sem e-mail e sem senha no chat.
//
// Em vez de gravar uma senha, grava um "link de primeiro acesso" de uso único (o mesmo mecanismo
// do convite): a pessoa abre o link e escolhe a própria senha. No banco fica só o hash do link.
// Rodar de novo para o mesmo e-mail NÃO duplica o usuário: invalida o link anterior e emite outro.
import { randomToken, sha256Hex } from "./crypto.ts";
import { newId } from "./data.ts";

const DAY = 24 * 60 * 60 * 1000;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface OwnerBootstrap {
  email: string;
  token: string; // mostrar UMA vez a quem pediu; não é guardado
  sql: string[];
}

const q = (v: string | number) => (typeof v === "number" ? String(v) : `'${v.replace(/'/g, "''")}'`);

export async function ownerBootstrap(emailRaw: string, opts: { now?: number; displayName?: string } = {}): Promise<OwnerBootstrap> {
  const email = String(emailRaw ?? "").trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 254) throw new Error("E-mail inválido");
  const now = opts.now ?? Date.now();
  const iso = new Date(now).toISOString();
  const token = randomToken(32);
  const hash = await sha256Hex(token);
  const name = opts.displayName?.trim() || null;
  const byEmail = `(SELECT id FROM "User" WHERE lower(email) = ${q(email)} LIMIT 1)`;
  const sql = [
    // cria o usuário master (se já existir com esse e-mail, só garante o papel master e não desativado)
    `INSERT INTO "User" (id, created_date, updated_date, email, role${name ? ", display_name, full_name" : ""}) SELECT ${q(newId())}, ${q(iso)}, ${q(iso)}, ${q(email)}, 'master'${name ? `, ${q(name)}, ${q(name)}` : ""} WHERE NOT EXISTS (SELECT 1 FROM "User" WHERE lower(email) = ${q(email)});`,
    `UPDATE "User" SET role = 'master', disabled = 0, updated_date = ${q(iso)} WHERE lower(email) = ${q(email)};`,
    // só um link válido por vez
    `UPDATE auth_code SET consumed_at = ${now} WHERE purpose IN ('reset','invite') AND user_id = ${byEmail} AND consumed_at IS NULL;`,
    `INSERT INTO auth_code (id, purpose, email, user_id, code_hash, max_attempts, expires_at, created_at) VALUES (${q(newId())}, 'invite', ${q(email)}, ${byEmail}, ${q(hash)}, 1, ${now + 7 * DAY}, ${now});`,
  ];
  return { email, token, sql };
}
