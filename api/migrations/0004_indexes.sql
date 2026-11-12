-- Índices por CUSTO (o D1 cobra por linha lida/escrita). Escolhidos a partir de
-- `npm run audit:sql`, que lista as consultas do sistema que varrem uma tabela inteira.
-- Cada índice a mais custa uma escrita extra por linha inserida: só entram os que cortam
-- leituras repetidas (a cada requisição ou a cada 5 minutos).

-- Acesso do usuário (roda em TODA requisição autenticada): vínculos por user_id OU e-mail.
-- A expressão é a mesma da consulta; sem ela o OR varre a tabela inteira.
CREATE INDEX IF NOT EXISTS "idx_ClinicMember_email_norm" ON "ClinicMember" (lower(trim("email")));

-- Agendador (a cada 5 min): execuções esperando/rodando, automações ativas, modelos em análise.
CREATE INDEX IF NOT EXISTS "idx_AutomationRun_status_next" ON "AutomationRun" ("status", "next_run_at");
CREATE INDEX IF NOT EXISTS "idx_Automation_enabled" ON "Automation" ("enabled");
CREATE INDEX IF NOT EXISTS "idx_MessageTemplate_status" ON "MessageTemplate" ("status");

-- Telas que listam "as N mais recentes" sem ler tudo: conversa → mensagens, empresa → conversas e contatos.
CREATE INDEX IF NOT EXISTS "idx_Message_conv_created" ON "Message" ("conversation_id", "created_date");
CREATE INDEX IF NOT EXISTS "idx_Conversation_clinic_last" ON "Conversation" ("clinic_id", "last_message_at");
CREATE INDEX IF NOT EXISTS "idx_Contact_clinic_created" ON "Contact" ("clinic_id", "created_date");
