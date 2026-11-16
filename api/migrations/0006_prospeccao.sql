-- Entidades do módulo Prospecção. GERADO por scripts/gen-schema.mjs (--migration/--only); depois de aplicada, não edite.

CREATE TABLE IF NOT EXISTS "ProspectLead" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "clinic_id" TEXT,
  "handle" TEXT,
  "name" TEXT,
  "full_name" TEXT,
  "specialty" TEXT,
  "area" TEXT,
  "city" TEXT,
  "phase" TEXT,
  "icp" TEXT,
  "source_type" TEXT,
  "source_detail" TEXT,
  "approach" TEXT,
  "accounts" TEXT,
  "validated_at" TEXT,
  "whatsapp" TEXT,
  "notes" TEXT,
  "next_action" TEXT,
  "next_date" TEXT,
  "last_interaction" TEXT,
  "stopped_at" TEXT,
  "dm_title" TEXT,
  "evidence" TEXT,
  "followers" REAL,
  "hooks" TEXT,
  "proposed_message" TEXT,
  "ex_student" INTEGER,
  "mentee_note" TEXT,
  "duplicate_of" TEXT,
  "reason" TEXT,
  "ig_informed" TEXT,
  "contact_id" TEXT,
  "last_out_date" TEXT,
  "last_in_date" TEXT,
  "touch_count" REAL,
  "last_speaker" TEXT,
  "sdr_stage" TEXT,
  "sdr_origin" TEXT,
  "sdr_score" TEXT,
  "sdr_closer" TEXT,
  "sdr_product" TEXT,
  "sdr_phone" TEXT,
  "sdr_entry_date" TEXT,
  "sdr_cadence_start" TEXT,
  "sdr_step" REAL,
  "sdr_waiting" INTEGER,
  "sdr_next_action" TEXT,
  "sdr_next_date" TEXT,
  "sdr_last_speaker" TEXT,
  "sdr_last_speech_date" TEXT,
  "sdr_meeting_date" TEXT,
  "sdr_meeting" TEXT,
  "sdr_form" TEXT,
  "sdr_qualification" TEXT,
  "sdr_labels" TEXT,
  "sdr_notes" TEXT,
  "sdr_extra" TEXT
);
CREATE INDEX IF NOT EXISTS "idx_ProspectLead_created" ON "ProspectLead" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_ProspectLead_clinic_id" ON "ProspectLead" ("clinic_id");
CREATE INDEX IF NOT EXISTS "idx_ProspectLead_contact_id" ON "ProspectLead" ("contact_id");

CREATE TABLE IF NOT EXISTS "ProspectTouch" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "clinic_id" TEXT,
  "lead_id" TEXT,
  "type" TEXT,
  "date" TEXT,
  "time" TEXT,
  "channel" TEXT,
  "account" TEXT,
  "text" TEXT,
  "by_who" TEXT,
  "by_label" TEXT
);
CREATE INDEX IF NOT EXISTS "idx_ProspectTouch_created" ON "ProspectTouch" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_ProspectTouch_clinic_id" ON "ProspectTouch" ("clinic_id");
CREATE INDEX IF NOT EXISTS "idx_ProspectTouch_lead_id" ON "ProspectTouch" ("lead_id");

CREATE TABLE IF NOT EXISTS "ProspectAnchor" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "clinic_id" TEXT,
  "source" TEXT,
  "kind" TEXT,
  "last_dig" TEXT,
  "progress" TEXT,
  "leads_generated" REAL,
  "notes" TEXT,
  "gender" TEXT,
  "cite_name" TEXT
);
CREATE INDEX IF NOT EXISTS "idx_ProspectAnchor_created" ON "ProspectAnchor" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_ProspectAnchor_clinic_id" ON "ProspectAnchor" ("clinic_id");

CREATE TABLE IF NOT EXISTS "ProspectMentee" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "clinic_id" TEXT,
  "name" TEXT,
  "product" TEXT,
  "instagram" TEXT,
  "specialty" TEXT,
  "source" TEXT,
  "status" TEXT,
  "notes" TEXT
);
CREATE INDEX IF NOT EXISTS "idx_ProspectMentee_created" ON "ProspectMentee" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_ProspectMentee_clinic_id" ON "ProspectMentee" ("clinic_id");

CREATE TABLE IF NOT EXISTS "CallQueueItem" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "clinic_id" TEXT,
  "lead_id" TEXT,
  "name" TEXT,
  "wa" TEXT,
  "tel" TEXT,
  "origin" TEXT,
  "closer" TEXT,
  "priority" REAL,
  "status" TEXT,
  "reason" TEXT,
  "next_date" TEXT,
  "next_block" TEXT,
  "attempts" REAL,
  "blocks" TEXT,
  "last" TEXT,
  "position" REAL,
  "info" TEXT,
  "msg" TEXT,
  "script" TEXT
);
CREATE INDEX IF NOT EXISTS "idx_CallQueueItem_created" ON "CallQueueItem" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_CallQueueItem_clinic_id" ON "CallQueueItem" ("clinic_id");
CREATE INDEX IF NOT EXISTS "idx_CallQueueItem_lead_id" ON "CallQueueItem" ("lead_id");

CREATE TABLE IF NOT EXISTS "CallLog" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "clinic_id" TEXT,
  "queue_key" TEXT,
  "name" TEXT,
  "wa" TEXT,
  "origin" TEXT,
  "date" TEXT,
  "time" TEXT,
  "block" TEXT,
  "channel" TEXT,
  "result" TEXT,
  "outcome" TEXT,
  "note" TEXT,
  "follow_pending" INTEGER,
  "follow_sent" INTEGER,
  "follow_sent_at" TEXT,
  "by_who" TEXT
);
CREATE INDEX IF NOT EXISTS "idx_CallLog_created" ON "CallLog" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_CallLog_clinic_id" ON "CallLog" ("clinic_id");

CREATE TABLE IF NOT EXISTS "AgendaEvent" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "clinic_id" TEXT,
  "date" TEXT,
  "time" TEXT,
  "end_time" TEXT,
  "owner" TEXT,
  "kind" TEXT,
  "title" TEXT,
  "status" TEXT,
  "lead_id" TEXT,
  "proposal" TEXT,
  "notes" TEXT,
  "event_origin" TEXT,
  "synced_at" TEXT
);
CREATE INDEX IF NOT EXISTS "idx_AgendaEvent_created" ON "AgendaEvent" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_AgendaEvent_clinic_id" ON "AgendaEvent" ("clinic_id");
CREATE INDEX IF NOT EXISTS "idx_AgendaEvent_lead_id" ON "AgendaEvent" ("lead_id");

CREATE TABLE IF NOT EXISTS "DayLog" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "clinic_id" TEXT,
  "day" TEXT,
  "kind" TEXT,
  "title" TEXT,
  "payload" TEXT
);
CREATE INDEX IF NOT EXISTS "idx_DayLog_created" ON "DayLog" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_DayLog_clinic_id" ON "DayLog" ("clinic_id");
