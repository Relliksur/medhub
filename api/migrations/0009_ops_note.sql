-- OpsNote: banco de documentos genérico (coleção + doc_id + versão), equivalente ao
-- Funil/ArtifactData usado pelas skills de prospecção, para dados que não têm tabela fixa
-- (trava de uso, notas jp/*, diário operacional, respostas do Instagram, conferências).
-- GERADO por scripts/gen-schema.mjs (--migration/--only); depois de aplicada, não edite.

CREATE TABLE IF NOT EXISTS "OpsNote" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "clinic_id" TEXT,
  "collection" TEXT,
  "doc_id" TEXT,
  "data" TEXT,
  "version" REAL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS "idx_OpsNote_created" ON "OpsNote" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_OpsNote_clinic_id" ON "OpsNote" ("clinic_id");
CREATE INDEX IF NOT EXISTS "idx_OpsNote_doc_id" ON "OpsNote" ("doc_id");
CREATE INDEX IF NOT EXISTS "idx_OpsNote_collection" ON "OpsNote" ("collection", "doc_id");
