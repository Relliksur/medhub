# medhub-api (Cloudflare Worker)

API do MedHub que substitui o backend da Base44. **Status: fase 0 (somente local).**
Nenhum recurso foi criado na conta Cloudflare; os IDs em `wrangler.jsonc` são marcadores.

## Comandos (dentro de `api/`)
```bash
npm install
npm run gen:schema          # regenera migrations/0001_init.sql e src/generated/entities.json
npm run db:migrate:local    # aplica o esquema num D1 simulado (.wrangler/)
npm run dev                 # sobe o Worker em http://127.0.0.1:8787  (GET /api/health)
npm run typecheck
```

## Estrutura
- `scripts/gen-schema.mjs` — converte `base44/entities/*.jsonc` em SQL do D1 + metadados (campos e regras RLS originais).
- `migrations/` — esquema do D1 (gerado).
- `src/generated/entities.json` — metadados usados pelo motor de dados e pela camada de permissões (fase 2).
- `src/index.ts` — app Hono; hoje só `GET /api/health`.

## Convenções do esquema
`id` TEXT · datas em ISO-8601 (TEXT) · boolean 0/1 · array/object em JSON (TEXT) ·
colunas `id, created_date, updated_date, created_by` em toda tabela (como na Base44).

## Fase 2 — API de dados (local)
- `src/rls.ts` (regras), `src/query.ts` (consultas), `src/data.ts` (CRUD), `src/guards.ts`, `src/access.ts`, `src/routes.ts`.
- `npm test` roda 27 testes (`node:test` + `node:sqlite`, mesmas migrações do D1). Detalhes e decisões: `../docs/MIGRACAO_CLOUDFLARE.md`.
- Fase 3 (login) feita: ver `../docs/MIGRACAO_CLOUDFLARE.md`. Sem cookie de sessão, toda rota de dados responde 401.
