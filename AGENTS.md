# AGENTS.md

## Contexto

MedHub: CRM/atendimento para clínicas. O sistema em produção ainda roda na **Base44**; este
repositório contém a versão nova para o **Cloudflare** (Workers + D1 + R2). Estado, decisões e
pendências: `docs/MIGRACAO_CLOUDFLARE.md` (leia antes de mexer).

## Arquivos-chave

- `src/` — site React. `src/api/client.js` é o cliente da API (mesma interface do antigo SDK:
  `base44.entities.X.filter(...)`; o objeto `base44` ainda se chama assim por compatibilidade).
- `api/src/` — servidor. `rls.ts` (permissões), `data.ts` (CRUD), `auth.ts` (login), `guards.ts`
  (travas de vínculo), `meta/` (WhatsApp/Instagram/Messenger, automações, planilhas), `scheduled.ts`.
- `api/migrations/` — esquema do D1. **A 0001 já está aplicada no banco real: nunca editar.** Mudança
  de esquema = migração nova, escrita à mão. `api/src/generated/entities.json` vem de `base44/entities`
  (`npm run gen:schema`; só grava SQL com `--write-sql`).
- `base44/` — legado (esquemas das entidades e funções antigas), mantido até a virada.

## Regras de trabalho

- **Custo importa**: o D1 cobra por linha lida/escrita e o R2 por operação. Antes de criar qualquer
  recurso pago (bucket R2, KV, Durable Object, fila), avise o custo. Rode `npm run audit:sql` ao
  mexer em consultas. Não crie índices à toa (cada um custa uma escrita por linha).
- **Segurança falha fechado**: regra de acesso desconhecida = negado. Nunca confie em dado vindo do
  navegador para papel, holding ou clínicas (são calculados no servidor).
- Testes: `cd api && npm test` precisa passar nos dois modos de banco. Teste todos os papéis
  (master, admin, usuário comum) ao mexer em permissões.
- Segredos nunca entram no repositório: `api/.dev.vars` e `wrangler secret put`.
- Para criar arquivos longos use a ferramenta de escrita de arquivos; heredocs de shell com aspas,
  crases e `\n` quebram.
