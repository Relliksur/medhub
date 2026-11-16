# Fase 6 — importar os dados da Base44 para o D1

Estado: o **importador está pronto e testado**; o que falta é o export real. O conector MCP da
Base44 saiu da sessão, então os dados precisam vir por uma destas vias:

1. reconectar o conector (a ferramenta lê as entidades direto), ou
2. exportar pelo painel da Base44 (Dashboard → Data → cada entidade → Export, CSV ou JSON).

## Como usar

1. Coloque um arquivo por entidade numa pasta **fora do git** (`export-base44/` já está no
   `.gitignore`; os dados têm pacientes e mensagens). Nomes: `Contact.json`, `Message.csv`, `User.json`...
   Aceita lista pura ou `{ "data": [...] }`. No CSV, arrays/objetos vão como JSON dentro da célula.
2. Gere o SQL (a mesma `SECRETS_KEY` que o Worker vai usar, se houver `ChannelSecret`):
   ```bash
   cd api
   SECRETS_KEY=<a chave> node scripts/import-base44.mjs ../export-base44 --out import-out
   ```
   Nada é gravado no banco. Saem `import-out/import-0001.sql`… e `import-report.json`.
3. Leia o relatório (rejeitadas, campos ignorados, usuários fundidos, URLs de arquivos).
4. Teste no banco local (`wrangler d1 migrations apply medhub-db --local` e depois
   `wrangler d1 execute medhub-db --local --file import-out/import-0001.sql`) e abra o site com
   `npm run demo`-like para conferir.
5. Só então no D1 real: migrações 0002–0005 primeiro, depois os arquivos `.sql` em ordem.

## O que o importador faz

- **Preserva** `id`, `created_date`, `updated_date`, `created_by` (os vínculos entre entidades usam esses ids).
- Passa pelas **mesmas validações da API** (enum, obrigatório, tipo). Linha inválida vai para o
  relatório de rejeitadas e as outras seguem.
- `INSERT OR IGNORE`: rodar duas vezes não duplica.
- **User**: e-mail em minúsculas e sem espaços; e-mails repetidos (só mudam maiúsculas) são fundidos
  no registro mais antigo, mantendo o papel mais alto, e o `user_id` de `ClinicMember` é remapeado.
  (O índice único `lower(email)` quebraria a importação sem isso.)
- **ChannelSecret**: tokens em texto simples são cifrados (AES-GCM, `SECRETS_KEY`) antes de virar
  SQL — o arquivo gerado nunca contém o token. Sem `SECRETS_KEY`, a linha é rejeitada. Linhas
  `lock` (trava do agendador) são descartadas.
- Campos do export que não existem no esquema são ignorados e listados.
- Conta quantos campos têm URL de arquivo hospedado na Base44 (`Message.media`, `logo_url`...).
  **Ainda não copia** os arquivos: isso depende do bucket R2 (custo — pedir aprovação antes).

## O que NÃO migra

- **Senhas**: a Base44 não as entrega. Cada pessoa usa "Esqueci a senha" (e-mail) ou o Google.
  Isso exige Resend configurado — ver pendências.
- Sessões e códigos de login.

## Verificação feita (sem dados reais)

9 testes (`api/test/importer.test.ts`, no `npm test`): CSV com aspas/quebras, fusão de usuários,
remapeamento, repetibilidade, cifra e decifra do token (chave errada e AAD errado falham), RLS depois
de importar, rejeição só da linha ruim. 3 defeitos plantados (sem remapear, sem cifrar, sem
`OR IGNORE`) foram pegos. O SQL gerado também foi aplicado no D1 local do workerd.
