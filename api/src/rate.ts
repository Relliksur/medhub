// Limite de tentativas (força bruta, envio de e-mails). Contador atômico em uma única instrução;
// conta também as tentativas bloqueadas.
import type { Db } from "./db.ts";
import { RateLimitError } from "./errors.ts";

export async function hitRate(db: Db, now: number, key: string, max: number, windowMs: number): Promise<void> {
  const row = await db
    .prepare(
      `INSERT INTO auth_rate (key, count, reset_at) VALUES (?, 1, ?)
         ON CONFLICT(key) DO UPDATE SET
           count = CASE WHEN reset_at <= ? THEN 1 ELSE count + 1 END,
           reset_at = CASE WHEN reset_at <= ? THEN ? ELSE reset_at END
         RETURNING count, reset_at`,
    )
    .bind(key, now + windowMs, now, now, now + windowMs)
    .first<{ count: number; reset_at: number }>();
  if (row && row.count > max) throw new RateLimitError(Math.max(1, Math.ceil((row.reset_at - now) / 1000)));
}
