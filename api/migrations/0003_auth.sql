-- Autenticação própria (fase 3). Nada aqui é lido pelo cliente: são tabelas internas da API.

-- Senhas. A linha só existe depois que o e-mail foi comprovado (código por e-mail ou link).
CREATE TABLE IF NOT EXISTS "auth_credential" (
  "user_id" TEXT PRIMARY KEY,
  "password_hash" TEXT NOT NULL,
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL
);

-- Sessões. O id é o SHA-256 do token que vai no cookie: um vazamento do banco não dá sessão.
CREATE TABLE IF NOT EXISTS "auth_session" (
  "id" TEXT PRIMARY KEY,
  "user_id" TEXT NOT NULL,
  "created_at" INTEGER NOT NULL,
  "expires_at" INTEGER NOT NULL,
  "last_seen_at" INTEGER NOT NULL,
  "mfa_pending" INTEGER NOT NULL DEFAULT 0,
  "ip" TEXT,
  "user_agent" TEXT
);
CREATE INDEX IF NOT EXISTS "idx_auth_session_user" ON "auth_session" ("user_id");
CREATE INDEX IF NOT EXISTS "idx_auth_session_expires" ON "auth_session" ("expires_at");

-- Códigos e links de uso único: cadastro, 2º fator, redefinição de senha, convite e
-- estado do login com Google. Só o hash fica gravado.
CREATE TABLE IF NOT EXISTS "auth_code" (
  "id" TEXT PRIMARY KEY,
  "purpose" TEXT NOT NULL,          -- signup | login_mfa | reset | invite | oauth
  "email" TEXT,
  "user_id" TEXT,
  "code_hash" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "max_attempts" INTEGER NOT NULL DEFAULT 5,
  "expires_at" INTEGER NOT NULL,
  "consumed_at" INTEGER,
  "created_at" INTEGER NOT NULL,
  "meta" TEXT
);
CREATE INDEX IF NOT EXISTS "idx_auth_code_email" ON "auth_code" ("email", "purpose");
CREATE INDEX IF NOT EXISTS "idx_auth_code_hash" ON "auth_code" ("code_hash");
CREATE INDEX IF NOT EXISTS "idx_auth_code_user" ON "auth_code" ("user_id", "purpose");

-- Contas ligadas a provedores externos (Google).
CREATE TABLE IF NOT EXISTS "auth_identity" (
  "provider" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "email" TEXT,
  "created_at" INTEGER NOT NULL,
  PRIMARY KEY ("provider", "subject")
);
CREATE INDEX IF NOT EXISTS "idx_auth_identity_user" ON "auth_identity" ("user_id");

-- Limite de tentativas (força bruta, envio de e-mails).
CREATE TABLE IF NOT EXISTS "auth_rate" (
  "key" TEXT PRIMARY KEY,
  "count" INTEGER NOT NULL,
  "reset_at" INTEGER NOT NULL
);

-- Um e-mail = um usuário (sem diferenciar maiúsculas).
-- ATENÇÃO na importação da Base44: e-mails duplicados precisam ser resolvidos antes.
CREATE UNIQUE INDEX IF NOT EXISTS "idx_User_email_ci" ON "User" (lower("email"));
