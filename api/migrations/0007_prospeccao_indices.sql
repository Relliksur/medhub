-- Índices do módulo Prospecção: só o que as telas consultam com frequência (cada índice custa uma escrita por linha).
-- Fila "Hoje": leads por fase/etapa e por próxima data; metas e taxas: toques por tipo e data.
CREATE INDEX IF NOT EXISTS "idx_ProspectLead_handle" ON "ProspectLead" ("handle");
CREATE INDEX IF NOT EXISTS "idx_ProspectLead_phase" ON "ProspectLead" ("clinic_id", "phase");
CREATE INDEX IF NOT EXISTS "idx_ProspectLead_sdr" ON "ProspectLead" ("clinic_id", "sdr_stage");
CREATE INDEX IF NOT EXISTS "idx_ProspectLead_next" ON "ProspectLead" ("next_date");
CREATE INDEX IF NOT EXISTS "idx_ProspectTouch_type_date" ON "ProspectTouch" ("clinic_id", "type", "date");
CREATE INDEX IF NOT EXISTS "idx_CallQueueItem_next" ON "CallQueueItem" ("clinic_id", "status", "next_date");
CREATE INDEX IF NOT EXISTS "idx_AgendaEvent_date" ON "AgendaEvent" ("clinic_id", "date");
CREATE INDEX IF NOT EXISTS "idx_DayLog_day" ON "DayLog" ("clinic_id", "kind", "day");

CREATE INDEX IF NOT EXISTS "idx_ProspectLead_updated" ON "ProspectLead" ("updated_date");
CREATE INDEX IF NOT EXISTS "idx_ProspectTouch_lead_date" ON "ProspectTouch" ("lead_id", "date");
