-- Dados de prospecção passam a pertencer à HOLDING (empresa-mãe), não à clínica/filial.
-- clinic_id continua existindo só como etiqueta de organização/filtro de visualização;
-- quem controla leitura e escrita agora é holding_id (ver base44/entities/*.jsonc, RLS).
-- Backfill: holding_id = Organization.holding_id da clínica já gravada em cada linha.

ALTER TABLE "ProspectLead" ADD COLUMN "holding_id" TEXT;
ALTER TABLE "ProspectTouch" ADD COLUMN "holding_id" TEXT;
ALTER TABLE "ProspectAnchor" ADD COLUMN "holding_id" TEXT;
ALTER TABLE "ProspectMentee" ADD COLUMN "holding_id" TEXT;
ALTER TABLE "CallQueueItem" ADD COLUMN "holding_id" TEXT;
ALTER TABLE "CallLog" ADD COLUMN "holding_id" TEXT;
ALTER TABLE "OpsNote" ADD COLUMN "holding_id" TEXT;

CREATE INDEX IF NOT EXISTS "idx_ProspectLead_holding_id" ON "ProspectLead" ("holding_id");
CREATE INDEX IF NOT EXISTS "idx_ProspectTouch_holding_id" ON "ProspectTouch" ("holding_id");
CREATE INDEX IF NOT EXISTS "idx_ProspectAnchor_holding_id" ON "ProspectAnchor" ("holding_id");
CREATE INDEX IF NOT EXISTS "idx_ProspectMentee_holding_id" ON "ProspectMentee" ("holding_id");
CREATE INDEX IF NOT EXISTS "idx_CallQueueItem_holding_id" ON "CallQueueItem" ("holding_id");
CREATE INDEX IF NOT EXISTS "idx_CallLog_holding_id" ON "CallLog" ("holding_id");
CREATE INDEX IF NOT EXISTS "idx_OpsNote_holding_id" ON "OpsNote" ("holding_id");

UPDATE "ProspectLead" SET "holding_id" = (SELECT "holding_id" FROM "Organization" WHERE "Organization"."id" = "ProspectLead"."clinic_id") WHERE "holding_id" IS NULL;
UPDATE "ProspectTouch" SET "holding_id" = (SELECT "holding_id" FROM "Organization" WHERE "Organization"."id" = "ProspectTouch"."clinic_id") WHERE "holding_id" IS NULL;
UPDATE "ProspectAnchor" SET "holding_id" = (SELECT "holding_id" FROM "Organization" WHERE "Organization"."id" = "ProspectAnchor"."clinic_id") WHERE "holding_id" IS NULL;
UPDATE "ProspectMentee" SET "holding_id" = (SELECT "holding_id" FROM "Organization" WHERE "Organization"."id" = "ProspectMentee"."clinic_id") WHERE "holding_id" IS NULL;
UPDATE "CallQueueItem" SET "holding_id" = (SELECT "holding_id" FROM "Organization" WHERE "Organization"."id" = "CallQueueItem"."clinic_id") WHERE "holding_id" IS NULL;
UPDATE "CallLog" SET "holding_id" = (SELECT "holding_id" FROM "Organization" WHERE "Organization"."id" = "CallLog"."clinic_id") WHERE "holding_id" IS NULL;
UPDATE "OpsNote" SET "holding_id" = (SELECT "holding_id" FROM "Organization" WHERE "Organization"."id" = "OpsNote"."clinic_id") WHERE "holding_id" IS NULL;
