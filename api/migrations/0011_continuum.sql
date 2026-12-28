-- Canvas Continuum: sistema à parte de planos de acompanhamento, no mesmo banco do CRM.
-- As contas NÃO são as do CRM: médico do Continuum não vira "User", não entra em holding nem
-- enxerga nada do CRM. Toda leitura e escrita de plano filtra por user_id (api/src/continuum/).

CREATE TABLE IF NOT EXISTS "continuum_user" (
  "id" TEXT PRIMARY KEY,
  "email" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "specialty" TEXT NOT NULL DEFAULT '',
  "password_hash" TEXT NOT NULL,
  "config" TEXT NOT NULL DEFAULT '{}',   -- consulta, hora, imp, taxa, parcelas, desc
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_continuum_user_email" ON "continuum_user" ("email");

-- O id é o SHA-256 do token do cookie: um vazamento do banco não dá sessão.
CREATE TABLE IF NOT EXISTS "continuum_session" (
  "id" TEXT PRIMARY KEY,
  "user_id" TEXT NOT NULL,
  "created_at" INTEGER NOT NULL,
  "expires_at" INTEGER NOT NULL,
  "last_seen_at" INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_continuum_session_user" ON "continuum_session" ("user_id");
CREATE INDEX IF NOT EXISTS "idx_continuum_session_expires" ON "continuum_session" ("expires_at");

-- Links de redefinição de senha. Só o hash, um por conta.
CREATE TABLE IF NOT EXISTS "continuum_reset" (
  "user_id" TEXT PRIMARY KEY,
  "token_hash" TEXT NOT NULL,
  "expires_at" INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_continuum_reset_hash" ON "continuum_reset" ("token_hash");

CREATE TABLE IF NOT EXISTS "continuum_plan" (
  "id" TEXT PRIMARY KEY,
  "user_id" TEXT NOT NULL,
  "name" TEXT NOT NULL DEFAULT '',
  "data" TEXT NOT NULL,                  -- plano completo (JSON, formato de src/continuum/engine/plano.js)
  "rev" INTEGER NOT NULL DEFAULT 1,      -- sobe a cada gravação: evita uma aba apagar a outra
  "done" INTEGER NOT NULL DEFAULT 0,     -- blocos concluídos (0 a 7)
  "score" INTEGER NOT NULL DEFAULT 0,    -- nota do Raio-X
  "price" REAL NOT NULL DEFAULT 0,       -- valor-alvo
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_continuum_plan_user" ON "continuum_plan" ("user_id");

-- Fotografias do plano ("Salvar versão"): mostram a evolução da nota.
CREATE TABLE IF NOT EXISTS "continuum_version" (
  "plan_id" TEXT NOT NULL,
  "number" INTEGER NOT NULL,
  "label" TEXT NOT NULL DEFAULT '',
  "score" INTEGER NOT NULL,
  "price" REAL NOT NULL,
  "data" TEXT NOT NULL,
  "created_at" INTEGER NOT NULL,
  PRIMARY KEY ("plan_id", "number")
);
