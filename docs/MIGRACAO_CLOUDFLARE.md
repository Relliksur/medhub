# Migração Base44 → Cloudflare

Estado, decisões e pontos a conferir. Plano completo de fases: ver conversa de planejamento
(fases 0–8). Código novo em `api/` (Worker Hono + D1). O front e as funções da Base44 seguem
intactos até a virada.

## Estado atual

| Fase | Situação |
|---|---|
| 0 Preparação | Feita. Git iniciado, tag `baseline-base44` = código exatamente como veio da Base44 |
| 1 Base | D1 `medhub-db` (ENAM, id `12e2bbc6-…`) criado, 29 tabelas + 117 índices aplicados (migração 0001). R2 habilitado na conta, **sem nenhum bucket** (custo). Domínio ainda não definido. Migrações 0002-0004 existem só localmente até a publicação |
| 2 API de dados | Feita (local, 27 testes). Todas as rotas respondem 401 até existir login |
| 3 Autenticação | Feita (local, 60 testes; login real verificado no runtime do Cloudflare). **Falta**: publicar o Worker, definir segredos, chave do Resend e credenciais do Google |
| 4 Funções e agendados | Feita (local: 192 execuções de teste + ponta a ponta no workerd). Falta publicar e testar com Meta/Google/Resend reais — ver "Pendências que dependem de você" no fim |
| 5 Front | Feita (local): site sem Base44, servido pelo Worker; verificado no navegador. Ver "Fase 5" |
| 6 Dados | **DISPENSADA (decisão de 2026-11-16): o sistema novo começa do zero**, só com o dono (`rubenscorteztrindade@gmail.com`, papel master). Cadastro público fechado (`ALLOW_SIGNUP=false`); outros usuários entram por convite. O importador (`docs/FASE6_IMPORTACAO.md`) fica pronto caso um dia queira trazer dados da Base44 |
| Prospecção | **Módulo novo (2026-11-16)**: Funil de Prospecção Médica trazido para o sistema. Modelo e mapa de campos em `docs/PROSPECCAO_MAPA_CAMPOS.md`; 2.659 leads + 3.851 toques + fila/ligações/agenda/diário importados (`api/scripts/import-prospeccao.mjs`); telas Hoje, Funil e leads, Metas e taxas, Âncoras e mentorados, **Ligações, Diário (aprovação de envios), Agenda (conflitos), SDR·JP, Mensagens e Verificação da equipe**; **assistente de setup por empresa**, VOIP (Twilio/webhook) e webhooks de saída (`docs/PROSPECCAO_SETUP_VOIP_API.md`; migração 0008, só local). Faltam: dados do JP/verificações do artefato e testes reais com Twilio/central |
| 7–8 | Não iniciadas |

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

## Fase 4 — funções, agendador e segredos

**Portado** (`api/src/meta/`): `meta` (WhatsApp, Instagram, Messenger, automações, modelos), `sheetSync`
(Google Sheets) e `checkAppointmentReminders`. O código de negócio é o mesmo; só as bordas mudaram:
as funções recebem um contexto `{asServiceRole, auth.me, appUrl}` (antes vinha do SDK da Base44) e
`asServiceRole` agora é o `DataService` em papel de serviço (`service-client.ts`).

**Endereços** (mantidos para não quebrar webhooks e scripts já configurados):
`/functions/meta` (webhook da Meta), `/functions/sheetSync` (scripts do Google Sheets),
`/api/functions/:nome` (chamadas da tela) e `/api/media` (arquivos por link assinado).

**Agendador único** (`src/scheduled.ts`): um Cron Trigger de 5 em 5 min no lugar dos 4 workflows.
Automações a cada 5 min (só se houver trabalho), planilhas a cada 15, manutenção Meta a cada hora,
lembretes às 08:00 de Brasília (11:00 UTC), limpeza do login às 05:15 UTC.

### Problemas do sistema atual que a migração corrigiu
1. `meta` aceitava as ações `automation_tick` e `maintenance` **sem login** (qualquer um com a URL).
   Agora só o agendador interno as executa.
2. O navegador escolhia a URL do webhook registrada na Meta (`origin`). Agora é fixa (`APP_URL`).
3. App Secret e tokens da Meta ficavam em **texto simples** no banco. Agora AES-256-GCM
   (`src/meta/secrets.ts`), amarrados ao dono do segredo, com a chave `SECRETS_KEY` fora do banco.
4. O esquema de `ChannelSecret` não aceitava os valores que o agendador gravava (`system`/`lock`);
   a trava do motor de automações falharia. Corrigido.
5. `checkAppointmentReminders` deixava qualquer admin rodar para qualquer empresa. Agora só as suas.

### Como foi testado
- 58 testes portados da Base44 rodam em **dois modos**: banco simulado e banco real
  (`DataService` + SQLite com as migrações). Isso provou a compatibilidade da camada nova; os
  ajustes necessários foram só em dados de teste inválidos (campos obrigatórios) e no esquema do lock.
- `npm test` roda tudo (192 execuções); `npm run e2e:local` sobe o Worker no **workerd** e confere
  login, cookie, webhook assinado, cifra, RLS, CSRF, mídia e o gatilho agendado (19 verificações).
- `npm run audit:sql` lista consultas que leem a tabela inteira (custo no D1).

### Custo e desempenho
- Índices da migração 0004 só onde há leitura repetida: acesso do usuário (toda requisição),
  agendador (5 em 5 min) e listas "mais recentes". Cada índice custa uma escrita a mais por linha.
- O agendador faz **1 consulta barata** quando não há automações/execuções/modelos pendentes.
- Mídia usa R2 **apenas** se existir o binding `MEDIA`; sem bucket nada é gravado e nada é cobrado.
- **Plano Workers**: o login (PBKDF2, cerca de 80 ms de relógio) e o motor de envio provavelmente
  excedem os 10 ms de CPU do plano gratuito. O plano Workers Paid (US$ 5/mês) deve ser necessário;
  medir o tempo de CPU real após a publicação antes de decidir.

## Pendências que dependem de você (não bloqueiam o desenvolvimento)

Nada disso foi feito; nenhuma é urgente para a próxima fase.

1. **Decisão de plano**: aceitar o Workers Paid (US$ 5/mês) ou testar primeiro no gratuito e medir.
2. **Chaves**: conta no Resend (e-mails) e credenciais OAuth do Google (login). Domínio do app.
3. **Publicar o Worker** (eu faço, com sua autorização): aplicar migrações 0002-0004 no D1 real, gerar
   e gravar os segredos (`AUTH_PEPPER`, `SECRETS_KEY`), subir o Worker em `workers.dev`, medir CPU.
   Guarde uma cópia de `AUTH_PEPPER` e `SECRETS_KEY` em local seguro: sem elas, senhas e tokens
   dos canais não podem ser recuperados.
4. **R2** (só quando chegarmos nos uploads): criar o bucket `medhub-files` (privado) e ligar o
   binding `MEDIA`. Custo: gratuito até 10 GB e 1M/10M operações por mês; sem taxa de saída.
5. **Testes com a Meta de verdade** (precisam de contas/números reais): clicar em "Configurar
   webhook" para registrar a URL nova, enviar e receber mensagem em WhatsApp, Instagram e Messenger,
   aprovar um modelo do WhatsApp e rodar uma automação ao vivo.
6. **Google Sheets**: o script colado em cada planilha usa a URL antiga; cada um precisa ser
   atualizado para `/functions/sheetSync` do endereço novo.
7. **Login com Google e e-mail reais**: testar cadastro com código, "esqueci a senha" e convite.
8. **Comparação lado a lado** (fase 7): ordenação padrão sem `sort`, limite padrão de 50 e formato
   das respostas de `delete/updateMany/deleteMany`.

## Fase 5 — o site

**O que mudou no front** (`src/`): o SDK da Base44 saiu. `src/api/client.js` oferece a mesma
interface (`base44.entities.X.filter`, `base44.auth.me`, `base44.functions.invoke`...), então as
mais de 140 chamadas das telas não mudaram. O arquivo `base44Client.js` foi mantido só para reexportar.
Removidos: plugin do Vite, `app-params.js`, `authMfa.js` e a página de consentimento OAuth (eram da Base44).

- **Login**: cookie de sessão (o JavaScript não enxerga o token). Tela de login ganhou o passo do código
  do 2º fator e só mostra "Continuar com Google" se o servidor tiver o Google configurado.
- **Acesso**: o navegador não grava mais `clinic_ids`/`holding_id` (`ClinicContext` e onboarding).
  Depois de criar a clínica, `reload()` busca o usuário de novo e o servidor devolve o acesso novo.
- **Sem sessão**: as rotas protegidas vão para `/login?returnTo=...` (o login agora é do próprio app;
  o redirecionamento antigo para a Base44 virou laço infinito e foi removido).
- **Tempo real** (`subscribe`): sem Durable Objects. O navegador pergunta ao servidor "o que mudou
  desde X" (`POST /api/entities/:nome/changes`, só linhas que o usuário pode ler). Espaço de 4 s no
  Atendimento (cresce até 12 s quando nada muda; volta a 4 s com novidade), 60 s a 3 min nas
  permissões; pausa com a aba escondida; uma consulta por entidade, não por ouvinte. Exclusões não
  chegam por aqui (as telas já recarregam a lista a cada 30 s).
  Custo: cerca de 5 a 15 consultas por minuto por usuário com o Atendimento aberto, cada uma lê
  poucas linhas por índice (`updated_date`, migração 0005).
- **Arquivos** (`UploadFile`): `POST /api/upload` guarda no R2 e devolve link assinado de 24 h
  (a Meta baixa o arquivo por ele). Limite 16 MB, exige usuário com clínica. **Sem bucket responde 503.**
  Tipos que podem rodar código (html, svg...) são servidos como download e isolados (CSP sandbox).
- **Hospedagem**: o Worker serve `dist/` (`assets` no `wrangler.jsonc`, SPA com fallback). Arquivos
  estáticos não contam como requisição paga. Só `/api/*` e `/functions/*` executam código.

### Como foi verificado
- Navegador real (painel do Claude) contra o Worker local com dados fictícios: login, as 19 páginas
  renderizam sem erro, conversa nova do WhatsApp aparece sozinha (≈8 s), abrir conversa marca como lida,
  criar lead pela interface grava no banco, nenhuma chamada à API falhou.
- Os 3 papéis testados no navegador: master, admin e usuário. Usuário comum: tentar se dar acesso a
  outra clínica = 403, configurar a Meta = 403; segredos dos canais voltam vazios para todos.
- 9 testes do cliente (inclui o tempo real com relógio simulado) e 4 do endpoint de mudanças.

### Observações para a comparação lado a lado (fase 7)
- O site faz muitas chamadas por página (cerca de 8 por troca de tela; várias repetidas). Na Base44
  isso era invisível; aqui cada uma é uma requisição. Dentro do plano pago cabe com folga
  (10 milhões/mês incluídos), mas é a melhor oportunidade de economia: cache no react-query.
- O pacote JavaScript tem 1,5 MB (409 KB comprimido): funciona, mas dá para dividir por página.
- Membros de uma holding enxergam o nome de todas as clínicas dela (igual à Base44; o front filtra).
- Ordenação padrão sem `sort`: usamos `-created_date` (mais novo primeiro). A tela escolhe a
  primeira clínica da lista, que por isso pode ser a mais nova. Confirmar com a Base44.
