-- "Tempo real" por consulta leve (POST /api/entities/:nome/changes): busca só o que mudou
-- desde o último instante. Sem estes índices cada consulta leria a tabela inteira.
-- Só nas 3 entidades que as telas acompanham ao vivo (Atendimento e permissões).
CREATE INDEX IF NOT EXISTS "idx_Conversation_updated" ON "Conversation" ("updated_date");
CREATE INDEX IF NOT EXISTS "idx_Message_updated" ON "Message" ("updated_date");
CREATE INDEX IF NOT EXISTS "idx_Role_updated" ON "Role" ("updated_date");
