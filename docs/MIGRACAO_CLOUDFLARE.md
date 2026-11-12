# Migração Base44 → Cloudflare

Estado, decisões e pontos a conferir. Plano completo de fases: ver conversa de planejamento
(fases 0–8). Código novo em `api/` (Worker Hono + D1). O front e as funções da Base44 seguem
intactos até a virada.

## Estado atual

| Fase | Situação |
|---|---|
| 0 Preparação | Feita. Git iniciado, tag `baseline-base44` = código exatamente como veio da Base44 |
| 1 Base | D1 `medhub-db` (ENAM, id `12e2bbc6-…`) criado, 29 tabelas + 117 índices aplicados. **R2 pendente** (usuário precisa ativar no painel). Domínio ainda não definido |
| 2 API de dados | Feita (local, 27 testes). Todas as rotas respondem 401 até existir login |
| 3 Autenticação | Não iniciada |
| 4–8 | Não iniciadas |

Nada em produção mudou: o sistema na Base44 continua sendo o oficial.

## Como funciona a API de dados

- `POST /api/entities/:Entidade/:operacao` com as mesmas operações do SDK
  (`list`, `filter`, `get`, `create`, `update`, `delete`, `bulkCreate`, `bulkUpdate`,
  `updateMany`, `deleteMany`).
- **RLS**: as regras de `base44/entities/*.jsonc` foram portadas (`src/rls.ts`). Cada regra
  é avaliada de duas formas — em SQL (leituras/listas) e em memória (create/update/delete) —
  e um teste prova que dão sempre o mesmo resultado (3504 combinações).
- **Falha fechado**: regra desconhecida, campo inexistente ou valor vazio ⇒ negado.
- **404 em vez de 403** quando o usuário não pode nem ler o registro (não revela existência).
- Update é checado no registro antigo **e** no resultado (não dá para mover um registro para
  uma clínica alheia).
- Papel de serviço (`SERVICE`) ignora RLS e é usado só por código do servidor (automações,
  cron, importação). Nunca vem da requisição.
- Consultas aceitam `$eq $ne $gt $gte $lt $lte $in $nin $exists $regex $or $and $nor`.
  `$regex` só em formas simples (`^texto$`, prefixo, sufixo, "contém"); o resto é recusado
  com 400 (D1 não tem REGEXP).

## Desvios deliberados em relação à Base44 (segurança)

1. **Vínculos de clínica auto-atribuíveis (buraco no sistema atual).** O RLS de `ClinicMember`
   deixa qualquer usuário criar/alterar uma linha com o próprio `user_id`/e-mail apontando
   para **qualquer** holding/clínica, e o front copia isso para `user.clinic_ids` via
   `updateMe`. Na prática qualquer usuário logado podia dar a si mesmo acesso a qualquer
   clínica. Agora (`src/guards.ts`): a organização tem de pertencer à holding; só admin da
   holding/master criam vínculos; o dono da holding cria o próprio vínculo (onboarding); o
   convidado só consegue preencher `user_id` + `status=active` da própria linha.
2. **`clinic_ids` e `holding_id` são calculados no servidor** (`src/access.ts`) a cada sessão,
   a partir dos vínculos. O `updateMe` novo aceitará só nome e telefone.
3. **E-mail do vínculo normalizado** (sem espaços, minúsculo) para o convite casar com o login.
4. **`User`** (sem RLS na Base44): leitura = o próprio, mesma holding ou master; nenhuma
   escrita pelo cliente.
5. `deleteMany` exige uma consulta (não apaga a tabela inteira por engano).

> Consequência: o front atual, quando for apontado para a API nova, deve parar de chamar
> `updateMe({clinic_ids, holding_id})` (será ignorado de qualquer forma).

## A conferir na homologação (comparar Base44 × API nova)

- Ordenação padrão quando não há `sort` (usamos `-created_date`) e limite padrão 50 / máx. 5000.
- Formato exato de retorno de `delete`, `updateMany`, `deleteMany` (hoje `{deleted}`/`{updated}`).
- Campos extras enviados pelo front que não existem no esquema são **ignorados** (Base44 pode
  guardá-los); se algum for necessário, entra no esquema.
- Validação de enum/obrigatórios: aplicada como a Base44; se o front atual depender de algo
  mais frouxo, aparecerá como 422.
- Papel (`User.role`) de quem se cadastra sozinho: o RLS depende dele (admin da holding).
  Importar os papéis reais dos usuários na migração de dados.

## Próximo passo (fase 3 — autenticação)

Login e-mail/senha, Google, código por e-mail (OTP), MFA, redefinição de senha, convites e
sessão em cookie `HttpOnly`/`SameSite`. Senhas da Base44 **não** migram: primeiro acesso por
Google ou "esqueci a senha".
