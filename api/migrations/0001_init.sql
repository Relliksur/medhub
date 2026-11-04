-- GERADO por api/scripts/gen-schema.mjs a partir de base44/entities/*.jsonc
-- Não edite à mão: altere a entidade e gere de novo (ou crie uma migração nova).
-- Convenções: id TEXT; datas em ISO-8601 (TEXT); boolean 0/1; array/object em JSON (TEXT).

CREATE TABLE IF NOT EXISTS "AIAgent" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "clinic_id" TEXT,
  "name" TEXT,
  "description" TEXT,
  "channels" TEXT,
  "status" TEXT DEFAULT 'active',
  "knowledge_base" TEXT,
  "conversations" REAL DEFAULT 0,
  "resolution" REAL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS "idx_AIAgent_created" ON "AIAgent" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_AIAgent_clinic_id" ON "AIAgent" ("clinic_id");

CREATE TABLE IF NOT EXISTS "Appointment" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "clinic_id" TEXT,
  "patient_id" TEXT,
  "patient_name" TEXT,
  "doctor_id" TEXT,
  "doctor_name" TEXT,
  "date" TEXT,
  "start_time" TEXT,
  "duration" REAL DEFAULT 30,
  "type" TEXT DEFAULT 'consultation',
  "status" TEXT DEFAULT 'scheduled',
  "notes" TEXT
);
CREATE INDEX IF NOT EXISTS "idx_Appointment_created" ON "Appointment" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_Appointment_clinic_id" ON "Appointment" ("clinic_id");
CREATE INDEX IF NOT EXISTS "idx_Appointment_patient_id" ON "Appointment" ("patient_id");
CREATE INDEX IF NOT EXISTS "idx_Appointment_doctor_id" ON "Appointment" ("doctor_id");

CREATE TABLE IF NOT EXISTS "Automation" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "clinic_id" TEXT,
  "name" TEXT,
  "trigger_type" TEXT,
  "trigger_config" TEXT,
  "action_type" TEXT DEFAULT 'create_task',
  "action_config" TEXT,
  "enabled" INTEGER DEFAULT 1,
  "runs" REAL DEFAULT 0,
  "description" TEXT,
  "filters" TEXT,
  "steps" TEXT,
  "settings" TEXT,
  "activated_at" TEXT,
  "last_run_at" TEXT,
  "version" REAL DEFAULT 2
);
CREATE INDEX IF NOT EXISTS "idx_Automation_created" ON "Automation" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_Automation_clinic_id" ON "Automation" ("clinic_id");

CREATE TABLE IF NOT EXISTS "AutomationRun" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "clinic_id" TEXT,
  "automation_id" TEXT,
  "automation_name" TEXT,
  "contact_id" TEXT,
  "contact_name" TEXT,
  "conversation_id" TEXT,
  "channel_id" TEXT,
  "trigger_type" TEXT,
  "trigger_key" TEXT,
  "status" TEXT DEFAULT 'running',
  "step_index" REAL DEFAULT 0,
  "attempts" REAL DEFAULT 0,
  "next_run_at" TEXT,
  "started_at" TEXT,
  "finished_at" TEXT,
  "claimed_at" TEXT,
  "context" TEXT,
  "log" TEXT,
  "error" TEXT
);
CREATE INDEX IF NOT EXISTS "idx_AutomationRun_created" ON "AutomationRun" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_AutomationRun_clinic_id" ON "AutomationRun" ("clinic_id");
CREATE INDEX IF NOT EXISTS "idx_AutomationRun_automation_id" ON "AutomationRun" ("automation_id");
CREATE INDEX IF NOT EXISTS "idx_AutomationRun_contact_id" ON "AutomationRun" ("contact_id");
CREATE INDEX IF NOT EXISTS "idx_AutomationRun_conversation_id" ON "AutomationRun" ("conversation_id");
CREATE INDEX IF NOT EXISTS "idx_AutomationRun_channel_id" ON "AutomationRun" ("channel_id");

CREATE TABLE IF NOT EXISTS "Campaign" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "clinic_id" TEXT,
  "name" TEXT,
  "channel" TEXT,
  "status" TEXT DEFAULT 'draft',
  "segment_id" TEXT,
  "template_id" TEXT,
  "message" TEXT,
  "sent_count" REAL DEFAULT 0,
  "open_count" REAL DEFAULT 0,
  "click_count" REAL DEFAULT 0,
  "start_date" TEXT
);
CREATE INDEX IF NOT EXISTS "idx_Campaign_created" ON "Campaign" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_Campaign_clinic_id" ON "Campaign" ("clinic_id");
CREATE INDEX IF NOT EXISTS "idx_Campaign_segment_id" ON "Campaign" ("segment_id");
CREATE INDEX IF NOT EXISTS "idx_Campaign_template_id" ON "Campaign" ("template_id");

CREATE TABLE IF NOT EXISTS "ChannelSecret" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "clinic_id" TEXT,
  "owner_type" TEXT,
  "owner_id" TEXT,
  "kind" TEXT,
  "value" TEXT,
  "expires_at" TEXT
);
CREATE INDEX IF NOT EXISTS "idx_ChannelSecret_created" ON "ChannelSecret" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_ChannelSecret_clinic_id" ON "ChannelSecret" ("clinic_id");
CREATE INDEX IF NOT EXISTS "idx_ChannelSecret_owner_id" ON "ChannelSecret" ("owner_id");

CREATE TABLE IF NOT EXISTS "ClinicMember" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "email" TEXT,
  "user_id" TEXT,
  "holding_id" TEXT,
  "organization_id" TEXT,
  "role" TEXT DEFAULT 'user',
  "custom_role_id" TEXT,
  "status" TEXT DEFAULT 'invited'
);
CREATE INDEX IF NOT EXISTS "idx_ClinicMember_created" ON "ClinicMember" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_ClinicMember_email" ON "ClinicMember" ("email");
CREATE INDEX IF NOT EXISTS "idx_ClinicMember_user_id" ON "ClinicMember" ("user_id");
CREATE INDEX IF NOT EXISTS "idx_ClinicMember_holding_id" ON "ClinicMember" ("holding_id");
CREATE INDEX IF NOT EXISTS "idx_ClinicMember_organization_id" ON "ClinicMember" ("organization_id");
CREATE INDEX IF NOT EXISTS "idx_ClinicMember_custom_role_id" ON "ClinicMember" ("custom_role_id");

CREATE TABLE IF NOT EXISTS "Contact" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "clinic_id" TEXT,
  "name" TEXT,
  "phone" TEXT,
  "instagram" TEXT,
  "email" TEXT,
  "type" TEXT DEFAULT 'lead',
  "quality" TEXT DEFAULT 'bronze',
  "tags" TEXT,
  "source" TEXT,
  "pipeline_id" TEXT,
  "stage_id" TEXT,
  "owner_id" TEXT,
  "custom_fields" TEXT,
  "birth_date" TEXT,
  "notes" TEXT,
  "last_contact" TEXT,
  "entered_date" TEXT,
  "history" TEXT,
  "status" TEXT DEFAULT 'active',
  "deleted_at" TEXT,
  "source_channel_id" TEXT,
  "source_channel_label" TEXT,
  "opted_out" INTEGER DEFAULT 0,
  "opted_out_at" TEXT
);
CREATE INDEX IF NOT EXISTS "idx_Contact_created" ON "Contact" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_Contact_clinic_id" ON "Contact" ("clinic_id");
CREATE INDEX IF NOT EXISTS "idx_Contact_email" ON "Contact" ("email");
CREATE INDEX IF NOT EXISTS "idx_Contact_pipeline_id" ON "Contact" ("pipeline_id");
CREATE INDEX IF NOT EXISTS "idx_Contact_stage_id" ON "Contact" ("stage_id");
CREATE INDEX IF NOT EXISTS "idx_Contact_owner_id" ON "Contact" ("owner_id");
CREATE INDEX IF NOT EXISTS "idx_Contact_source_channel_id" ON "Contact" ("source_channel_id");

CREATE TABLE IF NOT EXISTS "Conversation" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "clinic_id" TEXT,
  "channel_id" TEXT,
  "channel_type" TEXT,
  "contact_id" TEXT,
  "external_user_id" TEXT,
  "display_name" TEXT,
  "username" TEXT,
  "last_message_at" TEXT,
  "last_message_preview" TEXT,
  "last_inbound_at" TEXT,
  "last_direction" TEXT,
  "unread_count" REAL DEFAULT 0,
  "assigned_to" TEXT,
  "status" TEXT DEFAULT 'open'
);
CREATE INDEX IF NOT EXISTS "idx_Conversation_created" ON "Conversation" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_Conversation_clinic_id" ON "Conversation" ("clinic_id");
CREATE INDEX IF NOT EXISTS "idx_Conversation_channel_id" ON "Conversation" ("channel_id");
CREATE INDEX IF NOT EXISTS "idx_Conversation_contact_id" ON "Conversation" ("contact_id");
CREATE INDEX IF NOT EXISTS "idx_Conversation_external_user_id" ON "Conversation" ("external_user_id");

CREATE TABLE IF NOT EXISTS "CustomFieldDefinition" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "holding_id" TEXT,
  "entity_type" TEXT,
  "field_name" TEXT,
  "field_label" TEXT,
  "field_type" TEXT,
  "options" TEXT,
  "required" INTEGER DEFAULT 0,
  "show_on_card" INTEGER DEFAULT 0,
  "order" REAL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS "idx_CustomFieldDefinition_created" ON "CustomFieldDefinition" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_CustomFieldDefinition_holding_id" ON "CustomFieldDefinition" ("holding_id");

CREATE TABLE IF NOT EXISTS "Holding" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "name" TEXT,
  "master_user_id" TEXT,
  "customization" TEXT,
  "status" TEXT DEFAULT 'active'
);
CREATE INDEX IF NOT EXISTS "idx_Holding_created" ON "Holding" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_Holding_master_user_id" ON "Holding" ("master_user_id");

CREATE TABLE IF NOT EXISTS "Invoice" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "clinic_id" TEXT,
  "patient_id" TEXT,
  "patient_name" TEXT,
  "number" TEXT,
  "amount" REAL,
  "issue_date" TEXT,
  "due_date" TEXT,
  "status" TEXT DEFAULT 'draft',
  "items" TEXT,
  "notes" TEXT
);
CREATE INDEX IF NOT EXISTS "idx_Invoice_created" ON "Invoice" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_Invoice_clinic_id" ON "Invoice" ("clinic_id");
CREATE INDEX IF NOT EXISTS "idx_Invoice_patient_id" ON "Invoice" ("patient_id");

CREATE TABLE IF NOT EXISTS "MedicalRecord" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "clinic_id" TEXT,
  "patient_id" TEXT,
  "patient_name" TEXT,
  "doctor_id" TEXT,
  "doctor_name" TEXT,
  "appointment_id" TEXT,
  "date" TEXT,
  "chief_complaint" TEXT,
  "history" TEXT,
  "physical_exam" TEXT,
  "diagnosis" TEXT,
  "treatment_plan" TEXT,
  "prescription" TEXT,
  "notes" TEXT
);
CREATE INDEX IF NOT EXISTS "idx_MedicalRecord_created" ON "MedicalRecord" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_MedicalRecord_clinic_id" ON "MedicalRecord" ("clinic_id");
CREATE INDEX IF NOT EXISTS "idx_MedicalRecord_patient_id" ON "MedicalRecord" ("patient_id");
CREATE INDEX IF NOT EXISTS "idx_MedicalRecord_doctor_id" ON "MedicalRecord" ("doctor_id");
CREATE INDEX IF NOT EXISTS "idx_MedicalRecord_appointment_id" ON "MedicalRecord" ("appointment_id");

CREATE TABLE IF NOT EXISTS "Message" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "clinic_id" TEXT,
  "contact_id" TEXT,
  "contact_name" TEXT,
  "channel" TEXT,
  "direction" TEXT,
  "body" TEXT,
  "timestamp" TEXT,
  "status" TEXT DEFAULT 'sent',
  "conversation_id" TEXT,
  "channel_id" TEXT,
  "external_id" TEXT,
  "msg_type" TEXT DEFAULT 'text',
  "media" TEXT,
  "error" TEXT,
  "sender_id" TEXT,
  "sender_name" TEXT,
  "automation_id" TEXT,
  "automation_name" TEXT
);
CREATE INDEX IF NOT EXISTS "idx_Message_created" ON "Message" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_Message_clinic_id" ON "Message" ("clinic_id");
CREATE INDEX IF NOT EXISTS "idx_Message_contact_id" ON "Message" ("contact_id");
CREATE INDEX IF NOT EXISTS "idx_Message_conversation_id" ON "Message" ("conversation_id");
CREATE INDEX IF NOT EXISTS "idx_Message_channel_id" ON "Message" ("channel_id");
CREATE INDEX IF NOT EXISTS "idx_Message_external_id" ON "Message" ("external_id");
CREATE INDEX IF NOT EXISTS "idx_Message_sender_id" ON "Message" ("sender_id");
CREATE INDEX IF NOT EXISTS "idx_Message_automation_id" ON "Message" ("automation_id");

CREATE TABLE IF NOT EXISTS "MessageTemplate" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "clinic_id" TEXT,
  "name" TEXT,
  "description" TEXT,
  "kind" TEXT DEFAULT 'text',
  "body" TEXT,
  "header_text" TEXT,
  "footer" TEXT,
  "buttons" TEXT,
  "samples" TEXT,
  "category" TEXT DEFAULT 'utility',
  "language" TEXT DEFAULT 'pt_BR',
  "channel_id" TEXT,
  "waba_id" TEXT,
  "wa_name" TEXT,
  "meta_template_id" TEXT,
  "status" TEXT DEFAULT 'draft',
  "rejection_reason" TEXT,
  "quality" TEXT,
  "submitted_at" TEXT,
  "status_updated_at" TEXT,
  "last_synced_at" TEXT
);
CREATE INDEX IF NOT EXISTS "idx_MessageTemplate_created" ON "MessageTemplate" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_MessageTemplate_clinic_id" ON "MessageTemplate" ("clinic_id");
CREATE INDEX IF NOT EXISTS "idx_MessageTemplate_channel_id" ON "MessageTemplate" ("channel_id");
CREATE INDEX IF NOT EXISTS "idx_MessageTemplate_waba_id" ON "MessageTemplate" ("waba_id");
CREATE INDEX IF NOT EXISTS "idx_MessageTemplate_meta_template_id" ON "MessageTemplate" ("meta_template_id");

CREATE TABLE IF NOT EXISTS "MessagingChannel" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "clinic_id" TEXT,
  "meta_app_id" TEXT,
  "type" TEXT,
  "name" TEXT,
  "external_id" TEXT,
  "waba_id" TEXT,
  "page_id" TEXT,
  "display_phone" TEXT,
  "username" TEXT,
  "status" TEXT DEFAULT 'connected',
  "last_error" TEXT,
  "token_expires_at" TEXT,
  "last_inbound_at" TEXT,
  "alt_external_id" TEXT,
  "profile_picture" TEXT,
  "label" TEXT
);
CREATE INDEX IF NOT EXISTS "idx_MessagingChannel_created" ON "MessagingChannel" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_MessagingChannel_clinic_id" ON "MessagingChannel" ("clinic_id");
CREATE INDEX IF NOT EXISTS "idx_MessagingChannel_meta_app_id" ON "MessagingChannel" ("meta_app_id");
CREATE INDEX IF NOT EXISTS "idx_MessagingChannel_external_id" ON "MessagingChannel" ("external_id");
CREATE INDEX IF NOT EXISTS "idx_MessagingChannel_waba_id" ON "MessagingChannel" ("waba_id");
CREATE INDEX IF NOT EXISTS "idx_MessagingChannel_page_id" ON "MessagingChannel" ("page_id");
CREATE INDEX IF NOT EXISTS "idx_MessagingChannel_alt_external_id" ON "MessagingChannel" ("alt_external_id");

CREATE TABLE IF NOT EXISTS "MetaApp" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "clinic_id" TEXT,
  "app_id" TEXT,
  "app_name" TEXT,
  "verify_token" TEXT,
  "public_key" TEXT,
  "status" TEXT DEFAULT 'draft',
  "last_error" TEXT,
  "webhook_subscribed" INTEGER,
  "business_id" TEXT,
  "last_maintenance_at" TEXT,
  "token_info" TEXT,
  "last_webhook_at" TEXT
);
CREATE INDEX IF NOT EXISTS "idx_MetaApp_created" ON "MetaApp" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_MetaApp_clinic_id" ON "MetaApp" ("clinic_id");
CREATE INDEX IF NOT EXISTS "idx_MetaApp_app_id" ON "MetaApp" ("app_id");
CREATE INDEX IF NOT EXISTS "idx_MetaApp_business_id" ON "MetaApp" ("business_id");

CREATE TABLE IF NOT EXISTS "Organization" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "name" TEXT,
  "holding_id" TEXT,
  "status" TEXT DEFAULT 'onboarding',
  "onboarding_data" TEXT,
  "settings" TEXT,
  "logo_url" TEXT
);
CREATE INDEX IF NOT EXISTS "idx_Organization_created" ON "Organization" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_Organization_holding_id" ON "Organization" ("holding_id");

CREATE TABLE IF NOT EXISTS "Pipeline" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "clinic_id" TEXT,
  "name" TEXT,
  "type" TEXT DEFAULT 'sales',
  "is_default" INTEGER DEFAULT 0,
  "order" REAL DEFAULT 0,
  "holding_id" TEXT,
  "is_triage" INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS "idx_Pipeline_created" ON "Pipeline" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_Pipeline_clinic_id" ON "Pipeline" ("clinic_id");
CREATE INDEX IF NOT EXISTS "idx_Pipeline_holding_id" ON "Pipeline" ("holding_id");

CREATE TABLE IF NOT EXISTS "PipelineStage" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "pipeline_id" TEXT,
  "clinic_id" TEXT,
  "name" TEXT,
  "order" REAL DEFAULT 0,
  "color" TEXT DEFAULT '#6366f1',
  "required_fields" TEXT,
  "holding_id" TEXT
);
CREATE INDEX IF NOT EXISTS "idx_PipelineStage_created" ON "PipelineStage" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_PipelineStage_pipeline_id" ON "PipelineStage" ("pipeline_id");
CREATE INDEX IF NOT EXISTS "idx_PipelineStage_clinic_id" ON "PipelineStage" ("clinic_id");
CREATE INDEX IF NOT EXISTS "idx_PipelineStage_holding_id" ON "PipelineStage" ("holding_id");

CREATE TABLE IF NOT EXISTS "Role" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "clinic_id" TEXT,
  "name" TEXT,
  "is_custom" INTEGER DEFAULT 1,
  "permissions" TEXT,
  "description" TEXT
);
CREATE INDEX IF NOT EXISTS "idx_Role_created" ON "Role" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_Role_clinic_id" ON "Role" ("clinic_id");

CREATE TABLE IF NOT EXISTS "Segment" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "clinic_id" TEXT,
  "name" TEXT,
  "description" TEXT,
  "filters" TEXT,
  "contact_count" REAL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS "idx_Segment_created" ON "Segment" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_Segment_clinic_id" ON "Segment" ("clinic_id");

CREATE TABLE IF NOT EXISTS "SheetIntegration" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "clinic_id" TEXT,
  "name" TEXT,
  "sheet_url" TEXT,
  "sheet_id" TEXT,
  "gid" TEXT,
  "method" TEXT DEFAULT 'push_pull',
  "status" TEXT DEFAULT 'active',
  "mapping" TEXT,
  "headers" TEXT,
  "unique_key_column" TEXT,
  "default_source" TEXT,
  "webhook_token" TEXT,
  "last_sync_at" TEXT,
  "last_sync_status" TEXT,
  "last_error" TEXT,
  "created_count" REAL DEFAULT 0,
  "duplicate_count" REAL DEFAULT 0,
  "error_count" REAL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS "idx_SheetIntegration_created" ON "SheetIntegration" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_SheetIntegration_clinic_id" ON "SheetIntegration" ("clinic_id");
CREATE INDEX IF NOT EXISTS "idx_SheetIntegration_sheet_id" ON "SheetIntegration" ("sheet_id");

CREATE TABLE IF NOT EXISTS "SheetRecord" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "integration_id" TEXT,
  "clinic_id" TEXT,
  "row_key" TEXT,
  "submitted_at" TEXT,
  "data" TEXT,
  "contact_id" TEXT,
  "sync_status" TEXT DEFAULT 'created',
  "error" TEXT
);
CREATE INDEX IF NOT EXISTS "idx_SheetRecord_created" ON "SheetRecord" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_SheetRecord_integration_id" ON "SheetRecord" ("integration_id");
CREATE INDEX IF NOT EXISTS "idx_SheetRecord_clinic_id" ON "SheetRecord" ("clinic_id");
CREATE INDEX IF NOT EXISTS "idx_SheetRecord_contact_id" ON "SheetRecord" ("contact_id");

CREATE TABLE IF NOT EXISTS "Task" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "clinic_id" TEXT,
  "lead_id" TEXT,
  "patient_id" TEXT,
  "title" TEXT,
  "description" TEXT,
  "due_date" TEXT,
  "status" TEXT DEFAULT 'pending',
  "priority" TEXT DEFAULT 'medium',
  "assignee_id" TEXT,
  "completed_by_id" TEXT,
  "completed_by_name" TEXT,
  "template_id" TEXT,
  "stage_id" TEXT
);
CREATE INDEX IF NOT EXISTS "idx_Task_created" ON "Task" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_Task_clinic_id" ON "Task" ("clinic_id");
CREATE INDEX IF NOT EXISTS "idx_Task_lead_id" ON "Task" ("lead_id");
CREATE INDEX IF NOT EXISTS "idx_Task_patient_id" ON "Task" ("patient_id");
CREATE INDEX IF NOT EXISTS "idx_Task_assignee_id" ON "Task" ("assignee_id");
CREATE INDEX IF NOT EXISTS "idx_Task_completed_by_id" ON "Task" ("completed_by_id");
CREATE INDEX IF NOT EXISTS "idx_Task_template_id" ON "Task" ("template_id");
CREATE INDEX IF NOT EXISTS "idx_Task_stage_id" ON "Task" ("stage_id");

CREATE TABLE IF NOT EXISTS "TaskTemplate" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "pipeline_id" TEXT,
  "stage_id" TEXT,
  "clinic_id" TEXT,
  "title" TEXT,
  "description" TEXT,
  "priority" TEXT DEFAULT 'medium',
  "due_offset_days" REAL DEFAULT 0,
  "assignee_id" TEXT,
  "holding_id" TEXT
);
CREATE INDEX IF NOT EXISTS "idx_TaskTemplate_created" ON "TaskTemplate" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_TaskTemplate_pipeline_id" ON "TaskTemplate" ("pipeline_id");
CREATE INDEX IF NOT EXISTS "idx_TaskTemplate_stage_id" ON "TaskTemplate" ("stage_id");
CREATE INDEX IF NOT EXISTS "idx_TaskTemplate_clinic_id" ON "TaskTemplate" ("clinic_id");
CREATE INDEX IF NOT EXISTS "idx_TaskTemplate_assignee_id" ON "TaskTemplate" ("assignee_id");
CREATE INDEX IF NOT EXISTS "idx_TaskTemplate_holding_id" ON "TaskTemplate" ("holding_id");

CREATE TABLE IF NOT EXISTS "Template" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "clinic_id" TEXT,
  "name" TEXT,
  "channel" TEXT,
  "category" TEXT DEFAULT 'campaign',
  "subject" TEXT,
  "description" TEXT,
  "body" TEXT,
  "variables" TEXT
);
CREATE INDEX IF NOT EXISTS "idx_Template_created" ON "Template" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_Template_clinic_id" ON "Template" ("clinic_id");

CREATE TABLE IF NOT EXISTS "Transaction" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "clinic_id" TEXT,
  "patient_id" TEXT,
  "patient_name" TEXT,
  "type" TEXT,
  "category" TEXT,
  "description" TEXT,
  "amount" REAL,
  "date" TEXT,
  "payment_method" TEXT,
  "status" TEXT DEFAULT 'pending'
);
CREATE INDEX IF NOT EXISTS "idx_Transaction_created" ON "Transaction" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_Transaction_clinic_id" ON "Transaction" ("clinic_id");
CREATE INDEX IF NOT EXISTS "idx_Transaction_patient_id" ON "Transaction" ("patient_id");

CREATE TABLE IF NOT EXISTS "User" (
  "id" TEXT PRIMARY KEY,
  "created_date" TEXT NOT NULL,
  "updated_date" TEXT NOT NULL,
  "created_by" TEXT,
  "email" TEXT,
  "full_name" TEXT,
  "disabled" INTEGER,
  "role" TEXT,
  "holding_id" TEXT,
  "clinic_ids" TEXT
);
CREATE INDEX IF NOT EXISTS "idx_User_created" ON "User" ("created_date");
CREATE INDEX IF NOT EXISTS "idx_User_email" ON "User" ("email");
CREATE INDEX IF NOT EXISTS "idx_User_holding_id" ON "User" ("holding_id");
