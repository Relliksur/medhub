-- Entidades do módulo Prospecção. GERADO por scripts/gen-schema.mjs (--migration/--only); depois de aplicada, não edite.

CREATE TABLE IF NOT EXISTS "ProspectConfig" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "clinic_id" TEXT,
  "company" TEXT,
  "accounts" TEXT,
  "goals" TEXT,
  "sequence" TEXT,
  "sdr" TEXT,
  "calls" TEXT,
  "agenda" TEXT,
  "integrations" TEXT,
  "setup" TEXT
);
CREATE INDEX IF NOT EXISTS "idx_ProspectConfig_created" ON "ProspectConfig" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_ProspectConfig_clinic_id" ON "ProspectConfig" ("clinic_id");

CREATE TABLE IF NOT EXISTS "ProspectTemplate" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "clinic_id" TEXT,
  "code" TEXT,
  "kind" TEXT,
  "group" TEXT,
  "channel" TEXT,
  "name" TEXT,
  "body" TEXT,
  "sections" TEXT,
  "phase" TEXT,
  "position" REAL,
  "active" INTEGER,
  "notes" TEXT,
  "builtin" INTEGER
);
CREATE INDEX IF NOT EXISTS "idx_ProspectTemplate_created" ON "ProspectTemplate" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_ProspectTemplate_clinic_id" ON "ProspectTemplate" ("clinic_id");

CREATE TABLE IF NOT EXISTS "VoipAccount" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "clinic_id" TEXT,
  "provider" TEXT,
  "name" TEXT,
  "from_number" TEXT,
  "agent_phone" TEXT,
  "account_sid" TEXT,
  "public_key" TEXT,
  "status" TEXT,
  "record_calls" INTEGER,
  "last_event_at" TEXT,
  "last_error" TEXT
);
CREATE INDEX IF NOT EXISTS "idx_VoipAccount_created" ON "VoipAccount" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_VoipAccount_clinic_id" ON "VoipAccount" ("clinic_id");

-- Índices (uma configuração por empresa; biblioteca por empresa/grupo; webhook do VOIP pela chave pública)
CREATE UNIQUE INDEX IF NOT EXISTS idx_ProspectConfig_clinic ON "ProspectConfig" (clinic_id);
CREATE INDEX IF NOT EXISTS idx_ProspectTemplate_clinic_group ON "ProspectTemplate" (clinic_id, "group", position);
CREATE UNIQUE INDEX IF NOT EXISTS idx_VoipAccount_key ON "VoipAccount" (public_key) WHERE public_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_VoipAccount_clinic ON "VoipAccount" (clinic_id);

-- Ligações vindas do VOIP: id da chamada (evita duplicar), duração, gravação, sentido e lead
ALTER TABLE "CallLog" ADD COLUMN "external_id" TEXT;
ALTER TABLE "CallLog" ADD COLUMN "duration" REAL;
ALTER TABLE "CallLog" ADD COLUMN "recording_url" TEXT;
ALTER TABLE "CallLog" ADD COLUMN "direction" TEXT;
ALTER TABLE "CallLog" ADD COLUMN "lead_id" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_CallLog_external ON "CallLog" (clinic_id, external_id) WHERE external_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_CallLog_clinic_date ON "CallLog" (clinic_id, date);
