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
| 3 Autenticação | Feita (local, 60 testes; login real verificado no runtime do Cloudflare). **Falta**: publicar o Worker, definir segredos, chave do Resend e credenciais do Google |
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

## Autenticação (fase 3)

Módulo próprio, pequeno e testado (`src/auth.ts`, `src/auth-routes.ts`, `src/google.ts`, `src/crypto.ts`):

- **Cadastro**: e-mail + senha → código de 6 dígitos por e-mail (10 min, 5 tentativas). Nada é gravado antes de o código ser confirmado.
- **Login**: e-mail/senha; **2º fator por e-mail** opcional (`MFA_POLICY=required`), vale também para o Google.
- **Google**: fluxo OAuth com PKCE + state + nonce; o id_token é verificado (assinatura RS256, emissor, público, validade, e-mail verificado).
- **Esqueci a senha / convite**: link de uso único (1 h / 7 dias). O convite reaproveita a tela de redefinir senha que já existe no front. Redefinir derruba todas as sessões.
- **Sessão**: cookie `medhub_session` `HttpOnly` + `SameSite=Lax` (+ `Secure` em https); no banco só o SHA-256 do token. O token nunca aparece em corpo de resposta nem fica acessível ao JavaScript da página.
- **CSRF**: exige JSON, confere `Origin`/`Sec-Fetch-Site`.
- **Senhas**: PBKDF2-SHA256 100.000 iterações (máximo do Workers) + sal por senha + **pepper** (segredo do servidor, fora do banco). É mais fraco que Argon2/scrypt; o pepper compensa em caso de vazamento do banco. Hash antigo é regravado no login se o custo mudar.
- **Anti-abuso**: limite por e-mail (8/15 min) e por IP (60/15 min) no login, por e-mail e IP nos envios de e-mail; sem enumeração de contas (respostas iguais para e-mail existente ou não; tempo equalizado com hash fictício).
- **Papéis**: cadastro por conta própria = `user`. Convite só por admin/master e nunca concede `master`. O papel só é definido para conta NOVA.

Variáveis (`wrangler.jsonc`): `APP_URL`, `MFA_POLICY`, `ALLOW_SIGNUP`. Segredos (`wrangler secret put`): `AUTH_PEPPER` (aleatório, ≥ 24 caracteres), `RESEND_API_KEY`, `MAIL_FROM` (variável), `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.
Sem `AUTH_PEPPER` o servidor recusa tudo (falha fechado).

### Para publicar (ainda NÃO feito)
1. Aplicar as migrações 0002 e 0003 no D1 real.
2. Gerar e gravar o `AUTH_PEPPER`; configurar Resend e Google.
3. Publicar o Worker e conferir o **tempo de CPU** do login (PBKDF2). O plano gratuito limita a 10 ms de CPU por requisição; se estourar, será preciso o plano Workers Paid (US$ 5/mês).

### Custo e eficiência
- D1: login/cadastro fazem poucas escritas; `last_seen` da sessão só é gravado a cada 10 min; um cron diário limpa o que venceu.
- Nenhum recurso novo foi criado na conta (R2 está habilitado, mas **sem buckets**).
- Resend: plano gratuito cobre uso pequeno (confirmar limites vigentes antes de contratar).

## Próximo passo (fase 4)
Portar as funções `meta` (WhatsApp/Instagram/Messenger + automações) e `sheetSync`, trocar os 4 workflows por Cron Triggers, arquivos no R2 (só então criar o bucket) e criptografar os tokens dos canais.
