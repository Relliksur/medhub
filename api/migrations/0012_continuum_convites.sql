-- Continuum: quem conduz o onboarding (facilitador) monta o plano junto e passa para o médico por convite.
-- O papel só é dado no banco: ninguém vira facilitador pela tela.
ALTER TABLE "continuum_user" ADD COLUMN "role" TEXT NOT NULL DEFAULT 'medico';
-- Depois do convite aceito, o plano é do médico e o facilitador continua com acesso.
ALTER TABLE "continuum_plan" ADD COLUMN "mentor_id" TEXT;
CREATE INDEX IF NOT EXISTS "idx_continuum_plan_mentor" ON "continuum_plan" ("mentor_id");

-- Um convite por plano. Só o hash do link fica gravado.
CREATE TABLE IF NOT EXISTS "continuum_invite" (
  "plan_id" TEXT PRIMARY KEY,
  "token_hash" TEXT NOT NULL,
  "from_id" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "created_at" INTEGER NOT NULL,
  "expires_at" INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_continuum_invite_hash" ON "continuum_invite" ("token_hash");
