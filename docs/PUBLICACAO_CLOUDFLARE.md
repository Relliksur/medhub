# Publicar o MedHub no Cloudflare: passo a passo e custo de cada item

Objetivo: um link que abra de qualquer aparelho. Nada abaixo foi feito ainda; cada passo que gasta
dinheiro, grava em banco real ou expõe dados só acontece depois do seu "pode".

Preços conferidos na documentação da Cloudflare (páginas atualizadas entre set e nov/2026) e nas páginas
do Resend. Valores em dólar, cobrados no seu cartão (somam câmbio e IOF).

## Resumo do custo

| Cenário | Custo |
|---|---|
| **Mínimo recomendado** (Workers Paid + domínio próprio) | **US$ 5/mês + cerca de US$ 10/ano** (~US$ 5,85/mês) |
| **Só para testar** (plano gratuito + endereço `*.workers.dev`) | **US$ 0**, com o risco do login falhar por limite de CPU (ver passo 2) |
| Se precisar de mais e-mails (mais de 100/dia ou 3.000/mês) | + US$ 20/mês (Resend Pro) |
| Telefonia (Twilio), WhatsApp/Meta | cobrados por eles, por uso; não entram aqui |

## Passo a passo

| # | Passo | Quem faz | Custo | Obrigatório? |
|---|---|---|---|---|
| 1 | Decidir o endereço (domínio próprio ou `workers.dev`) | você | — | sim |
| 2 | Plano **Workers Paid** na conta Cloudflare | você (pagamento) | US$ 5/mês | quase certo (ver abaixo) |
| 3 | Teto de gasto e alerta de custo | você (painel) ou eu | US$ 0 | recomendado |
| 4 | Comprar o domínio no Cloudflare Registrar e ligar ao Worker | você compra, eu ligo | ~US$ 9–11/ano (.com/.dev/.app) | recomendado |
| 5 | Conta no **Resend** + verificar o domínio + chave de API | você | US$ 0 (plano Free) | só para convidar usuários e "esqueci a senha" |
| 6 | Login com Google (credenciais OAuth) | você | US$ 0 | opcional |
| 7 | Gerar e gravar os segredos (`AUTH_PEPPER`, `SECRETS_KEY`) | eu; você guarda cópia | US$ 0 | sim |
| 8 | Aplicar migrações 0002–0008 no banco real (D1) | eu | US$ 0 | sim |
| 9 | Publicar o Worker + site | eu | US$ 0 (incluso no plano) | sim |
| 10 | Criar o dono (`bootstrap-owner --remote`): link de primeiro acesso | eu gero, você usa | US$ 0 | sim |
| 11 | Importar seus leads da Prospecção para o banco real | eu | US$ 0 (incluso) | opcional |
| 12 | Medir CPU e custo real nos primeiros dias | eu | — | sim |
| 13 | Depois: Meta, Google Sheets, Twilio, R2 (uploads) | juntos | ver abaixo | quando for usar |

### 1. Endereço
- `medhub-api.<sua-conta>.workers.dev`: grátis e imediato, mas a Cloudflare trata esse endereço como site
  "pessoal/hobby, não crítico". Serve para testar.
- Domínio próprio (ex.: `app.seudominio.com`): é o certo para uso diário.
- **Decida antes de configurar Meta, Google e Resend.** As URLs de retorno (webhook da Meta, login do Google,
  remetente do e-mail) ficam presas ao endereço; trocar depois obriga a refazer todas.

### 2. Workers Paid (US$ 5/mês)
- Inclui 10 milhões de requisições, 30 milhões de ms de CPU, D1 com 25 bilhões de leituras e 50 milhões de
  escritas por mês, 5 GB de banco. Arquivos do site (HTML/JS) são grátis e ilimitados. Sem taxa de saída.
- Por que quase certo: o login faz hash de senha (PBKDF2, ~80 ms de relógio) e o plano gratuito limita
  **10 ms de CPU por requisição**. Pode dar erro no login.
- Alternativa sem custo: publicar no gratuito, testar o login e só assinar se falhar. Cobrança do Paid é
  mensal com mínimo de US$ 5; dá para cancelar depois.
- No gratuito o D1 também falha ao passar de 5 milhões de leituras ou 100 mil escritas por dia.

### 3. Teto de gasto
- A Cloudflare permite limitar o gasto do Workers acima do incluído (bloqueia novas execuções ao atingir o
  valor; não conta a assinatura) e mandar alerta por e-mail. Recomendo alerta; o teto pode derrubar o site
  inteiro se estourar, então use um valor folgado.

### 4. Domínio
- Cloudflare Registrar vende "ao custo", sem margem: exemplos da própria API: .com US$ 8,57, .dev US$ 10,11,
  .app US$ 11,00 por ano (preço real é mostrado antes de comprar).
- `.com.br` não é vendido pelo Cloudflare (a confirmar); se quiser `.br`, o registro é no Registro.br (preço
  em reais, à parte) e a gente só aponta o DNS para a Cloudflare.
- Eu ligo o domínio ao Worker (`custom_domain`); DNS e certificado HTTPS são automáticos e gratuitos.

### 5. E-mail (opcional; três caminhos)
- **Não configurar agora (US$ 0, nenhuma conta nova):** o dono entra pelo link de primeiro acesso + senha.
  Só ficam de fora convidar pessoas por e-mail e "esqueci a senha".
- **Cloudflare Email Service (recomendado quando houver domínio):** mesma conta, sem serviço novo. Enviar para
  qualquer destinatário exige Workers Paid (que já é o passo 2); inclui 3.000 e-mails/mês, depois US$ 0,35 por
  mil. O domínio precisa estar no DNS da Cloudflare (passo 4). Está em beta. Exige um remetente pequeno novo
  no código (a fazer, ~1 arquivo).
- **Resend:** serviço externo, conta própria; o código já está pronto.
- **Seu Gmail:** possível via Gmail API ou SMTP com senha de app (limite de ~500/dia, remetente = seu Gmail,
  não precisa de domínio). Exige código novo e tem armadilha: no modo de teste do Google o acesso expira em
  7 dias. Só vale se você não quiser comprar domínio.

Detalhes do Resend:
- Plano **Free: US$ 0, 3.000 e-mails/mês, limite de 100/dia**, 1 domínio. Sobra para convites, código de
  verificação e "esqueci a senha" de uma equipe pequena. Pro: US$ 20/mês (50 mil e-mails, sem limite diário).
- Para enviar com o seu remetente é preciso verificar o domínio (3 registros DNS, ~5 minutos).
- Sem Resend o sistema funciona: o dono entra pelo link de primeiro acesso e a senha. O que não funciona é
  convidar gente por e-mail e recuperar senha.

### 6. Google (opcional)
- Credenciais OAuth no Google Cloud: grátis. Exige tela de consentimento e o endereço final do passo 1.

### 7 a 10. Publicação (eu faço)
- 7: gero `AUTH_PEPPER` e `SECRETS_KEY` aleatórios e gravo como segredos do Worker. **Você guarda uma cópia
  em gerenciador de senhas**: sem elas ninguém consegue logar nem ler os tokens dos canais, e não dá para
  recuperar. Elas vão para um arquivo local fora do git (que você copia para o gerenciador e apaga), não
  para o chat nem para o repositório.
- 8: migração 0001 já está no banco real; aplico 0002 a 0008 (só estrutura, sem dados).
- 9: `wrangler deploy` sobe a API e o site no mesmo Worker. Sem custo extra.
- 10: crio o dono `rubenscorteztrindade@gmail.com` (master) e imprimo o link de primeiro acesso de uso único.
- Cadastro público fica fechado (`ALLOW_SIGNUP=false`). `MFA_POLICY=required` só depois do Resend funcionar.

### 11. Importar os leads
- 7.254 linhas (2.659 leads, 3.851 toques, 501 contatos da Base44, 58 mentorados etc.), cerca de 4 MB de SQL.
- Contando índices, algo em torno de 30–45 mil escritas: dentro do gratuito (100 mil/dia) e irrelevante no Paid
  (50 milhões/mês). Custo: US$ 0. Os dados ficam só no seu banco D1, visíveis só ao dono.
- É dado pessoal (médicos, telefones, Instagram): LGPD vale. Só entra com a sua confirmação.

### 12. Quanto vai custar de verdade (estimativa)
Uso de uma equipe pequena (~10 pessoas, ~40 mil requisições/dia):
- Requisições: ~1,2 milhão/mês de 10 milhões incluídos.
- CPU: ~6 milhões de ms de 30 milhões incluídos.
- D1: o maior volume é leitura de lista (leads ≈ 2,7 mil linhas), ~3 bilhões de 25 bilhões incluídos.
- Agendador de 5 em 5 min: ~8,6 mil execuções/mês, barato.
- **Conclusão: nada além dos US$ 5 fixos.** Depois de uma semana eu leio o painel e confirmo. Otimizações já
  mapeadas (cache de leituras, dividir o pacote de 1,5 MB, fechar o `audit:sql`) reduzem ainda mais.

### 13. Itens posteriores
- **R2 (anexos/mídia)**: só quando houver upload. 10 GB de armazenamento grátis; acima disso US$ 0,015/GB/mês;
  sem taxa de saída; 1 milhão de gravações e 10 milhões de leituras grátis por mês. Aviso o custo antes.
- **Meta (WhatsApp/Instagram/Messenger)**: re-registrar o webhook no endereço novo; a API tem custos próprios
  por conversa/modelo de mensagem, definidos pela Meta.
- **Google Sheets**: atualizar o script de cada planilha para o endereço novo.
- **Twilio ou central VOIP**: conta, número e minutos cobrados por eles; o MedHub não cria nada sozinho.

## Riscos e como voltar atrás
- A Base44 continua oficial; o novo sistema roda em paralelo até você decidir a virada.
- `npx wrangler rollback` volta o Worker à versão anterior em segundos.
- O D1 mantém histórico de restauração (Time Travel); antes de importar eu exporto um backup local.
- Desligar tudo: apagar o Worker e o D1 zera a cobrança variável; o plano Paid cancela no painel.
- Perder `AUTH_PEPPER`/`SECRETS_KEY` = perder logins e tokens dos canais (daí a cópia no passo 7).

## O que eu preciso de você, em ordem
1. Domínio próprio ou `workers.dev` por enquanto?
2. Autorizar/assinar o Workers Paid (ou testar primeiro no gratuito).
3. Conta Resend (se for convidar gente agora).
4. "Pode publicar" e, separado, "pode importar os leads".
