# Atendimento, várias contas e automações

Documento técnico e operacional da integração com a Meta (WhatsApp, Messenger, Instagram Direct) e do motor de automações do MedHub. Complementa `src/components/integrations/MetaWizard.jsx` (passo a passo de conexão).

## 1. Visão geral

Tudo roda em uma única função de backend, `base44/functions/meta/`:

| Arquivo | Papel |
|---|---|
| `entry.ts` | Porta de entrada: webhook da Meta (GET verificação, POST assinado) e ações da tela (JSON). Confere permissões. |
| `core.ts` | Conversa com a Graph API e com o banco: receber/enviar mensagens, contatos, conexão de contas. |
| `lib.ts` | Funções puras: assinatura HMAC, parsers dos webhooks, janela de 24 h, montagem dos envios. |
| `engine.ts` | **Motor de automações**: eventos, execuções (`AutomationRun`), passos, esperas, varreduras. |
| `autolib.ts` | Funções puras das automações: variáveis, horários, filtros, validações, modelos do WhatsApp. |
| `templates.ts` | Mensagens salvas e modelos oficiais do WhatsApp: salvar, enviar à Meta, sincronizar, excluir. |
| `automations.ts` | Gravação/validação das automações e pré-visualização com um lead real. |

Workflows agendados (em `base44/workflows/`): **Manutenção Meta** (a cada hora: confere tokens, renova o do Instagram) e **Automações** (a cada 5 min: retoma esperas e varre leads novos, conversas paradas e agendamentos).

## 2. Várias contas

- Cada empresa (clínica) tem **um app da Meta** e **quantos canais quiser**: vários números de WhatsApp, várias Páginas, vários Instagrams. Cada canal é uma linha em `MessagingChannel`.
- Instagram: cada conta tem o próprio token (passo 6 do assistente: gerar token da conta → conectar; repita por conta). Reconectar a mesma conta atualiza o canal; não duplica.
- **A mesma conta não pode estar em duas empresas** (a Meta entrega o webhook por conta; o sistema não saberia para qual empresa mandar). Contas diferentes em empresas diferentes funcionam.
- Cada canal tem um **apelido** (Integrações → lápis). Ele aparece no Atendimento, no lead e nos filtros das automações.
- **Origem do lead:** ao criar o lead por mensagem, gravamos `source_channel_id` e `source_channel_label` (ex.: “Instagram · Projeto B”) e o `@` do cliente (`instagram`). Se o lead já existia sem origem, a primeira conta por onde falou vira a origem. A origem **não muda** quando a pessoa fala por outra conta.
- A mesma pessoa falando com duas contas da empresa gera **duas conversas e um só lead** (Instagram é casado pelo `@`; WhatsApp pelo telefone, com ou sem o 9º dígito).
- Onde aparece: cartão do Kanban (ícone + conta), card do lead → “Canais de contato” (cada conversa: conta, cliente, última mensagem, abrir conversa), Atendimento (filtro por conta, “via conta” em cada conversa, cabeçalho “Atendido por … · Cliente: …”).

## 3. Automações

### Como funciona
1. Algo acontece (gatilho). O motor cria uma **execução** (`AutomationRun`) por contato e roda os passos em ordem.
2. `wait` pausa a execução (`status: waiting`, `next_run_at`). O workflow “Automações” retoma a cada 5 min, então a precisão de uma espera é de até ~5 min.
3. Cada passo grava uma linha no registro da execução (aba **Execuções** e card do lead → Automações).
4. Uma execução nunca roda duas vezes para o mesmo evento (`trigger_key` única por automação).

### Gatilhos
| Gatilho | Quando dispara | Latência |
|---|---|---|
| Chegou uma mensagem | Primeira do cliente (por canal), qualquer uma, ou com palavra-chave (sem maiúsculas/acentos) | Segundos (dentro do webhook) |
| Lead novo | Lead criado por mensagem (na hora) ou por formulário/planilha/cadastro manual (varredura). Só vale para leads criados **depois** de ativar a automação | Segundos / até 5 min |
| Conversa parada | Cliente sem responder há N min (follow-up) ou equipe sem responder o cliente há N min (alerta). Ignora conversas paradas há mais de X h | Até 5 min |
| Agendamento se aproxima | N dias antes em horário fixo, ou N horas antes. Só agendamentos “agendado/confirmado”. Remarcar refaz o lembrete | Até 5 min |
| Lead muda de etapa / Tarefa padrão concluída | O navegador avisa o servidor (`automation_event`) | Segundos |

### Passos
Enviar mensagem · Esperar · Criar tarefa · Mover de etapa (conclui tarefas da etapa que saiu, cria as da nova, encadeia `stage_change` até 3 níveis) · Definir responsável · Adicionar tag.

### Filtros (“Só quando…”)
Contas (uma ou várias), origem do lead, funil, tag, horário (dentro/fora do expediente, fuso de Brasília).

### Regras de segurança
Parar se o cliente responder · Parar se a equipe assumir · Uma vez por contato · Intervalo mínimo (h) · Horário de envio (fora dele o passo espera abrir) · Em caso de erro: parar ou seguir.

### Falhas
- Erros temporários da Meta (rede, limite de taxa): 3 novas tentativas (5, 15, 60 min).
- Janela fechada ou limite por usuário (131049): o passo é **ignorado** (não falha o fluxo) e fica no registro.
- Outros erros (ex.: 131026, número fora do WhatsApp): o fluxo para (ou segue, se configurado).
- Limite por rodada: até 40 envios a cada 5 min; o excedente espera a rodada seguinte.
- A automação nunca responde a si mesma: em “conversa parada” ela ignora conversas cuja última mensagem foi ela mesma.

### Variáveis
`{{nome}} {{primeiro_nome}} {{telefone}} {{instagram}} {{clinica}} {{responsavel}} {{etapa}} {{canal}} {{conta}} {{data_consulta}} {{hora_consulta}} {{profissional}}`. Alguns têm texto padrão (`primeiro_nome` → “cliente”). Variável sem valor e sem padrão faz o passo falhar com a lista do que falta (evita enviar “Olá ,”).

### Migração
Regras do formato antigo (uma tarefa ou mudança de etapa) são convertidas automaticamente em passos na primeira execução do motor, sem mudar o comportamento. O disparo que antes rodava no navegador agora roda no servidor.

## 4. Mensagens e aprovação

- **Texto livre**: pronto na hora. Só pode ser enviado **dentro da janela** (24 h após a última mensagem do cliente. A janela de 7 dias do Messenger/Instagram é exclusiva de atendimento humano e **não** é usada pelas automações). Limite de 1000 caracteres.
- **Modelo oficial do WhatsApp**: precisa de aprovação da Meta. É o único que pode iniciar conversa ou responder depois de 24 h.

### Fluxo de aprovação
1. Criar o modelo (rascunho): nome, categoria (Utilidade/Marketing), idioma, cabeçalho/rodapé/botões opcionais, texto com variáveis e exemplos.
2. “Enviar para aprovação” → `POST /{waba}/message_templates` com `parameter_format: named` (variáveis `{{primeiro_nome}}` vão como parâmetros nomeados, com exemplos). O nome na Meta é `slug_xxxxxx` (sufixo evita colisão ao reenviar).
3. A Meta analisa em até 24 h. O status chega pelo webhook `message_template_status_update` e também é conferido a cada 10 min enquanto houver modelo em análise e pelo botão **Atualizar status**.
4. Aprovado → pode ser usado. Reprovado → motivo na tela; ajuste e reenvie. Pausado/desativado pela Meta → não envia.
5. **Depois de enviado, o texto fica travado** (a Meta analisou aquele texto). Para mudar: Duplicar e enviar a cópia.

### Regras da Meta validadas no editor
Texto ≤ 1024 · cabeçalho ≤ 60 e no máximo 1 variável · rodapé ≤ 60 · botões ≤ 25 caracteres (até 3 resposta rápida, 2 link, 1 ligação; respostas rápidas agrupadas) · não começar nem terminar o texto com variável · sem variáveis coladas · sem 3+ quebras de linha / 5+ espaços · nome só minúsculas, números e `_` (gerado) · máx. 100 modelos criados por hora por conta.

### Pontos de atenção (Meta)
- Contas novas enviam a **no máximo 250 contatos distintos por 24 h** fora da janela (sobe com verificação do negócio e boa qualidade). O limite é do portfólio, compartilhado entre números.
- **Marketing**: não é entregue a números dos EUA (+1) e há limite de mensagens de marketing por pessoa (erro 131049: esperar 24 h; o sistema não reenvia). Ofereça um botão “Parar de receber”.
- **Qualidade**: feedback negativo pausa/desativa modelos. Use só com quem tem relação com a empresa.
- A ordem de entrega de várias mensagens seguidas não é garantida; por isso o fluxo usa esperas entre mensagens.
- Modelos inativos por 12 meses são arquivados pela Meta.

### Opt-out
Mensagem curta do cliente começando com “parar”, “sair”, “stop”, “descadastrar”, “não quero (mais) receber”, “cancelar inscrição/mensagens” (ou o botão “Parar de receber”): marca o contato (`opted_out`), interrompe execuções em andamento e **nenhuma automação envia mais** a ele. A equipe vê o aviso no card do lead e pode reativar (“Voltou a aceitar”). Não enviamos confirmação automática.

## 5. Permissões e segurança

- Ver automações/mensagens/execuções: leitura direta, só da própria empresa (RLS). Criar/editar/excluir: **somente pela função**, que exige o módulo **Automações** (criar/editar/excluir) — master, admin da empresa ou função personalizada com a permissão. `Automation`, `MessageTemplate` e `AutomationRun` têm escrita **bloqueada** para o navegador.
- Eventos do CRM (`automation_event`): qualquer membro da empresa, só da própria empresa.
- Apelido de conta e conexões: administradores.
- `automation_tick` e `maintenance` não exigem login (são disparados pelo workflow) e só processam o que está vencido; o tick tem trava de 60 s.
- Tokens e segredos continuam em `ChannelSecret` (sem leitura pelo navegador).
- Limite conhecido: `Message` ainda aceita criação pelo navegador (herdado do módulo antigo).

## 6. Depois de publicar

1. **Reexecute “Configurar webhook automaticamente”** (Integrações → assistente → passo 5) para assinar o campo `message_template_status_update`. Sem isso o status dos modelos só atualiza pelo botão/varredura (a cada 10 min), sem prejuízo.
2. Confirme em Workflows que **Automações** (a cada 5 min) está ativo.
3. Teste com uma empresa de teste: ative “Boas-vindas”, mande uma mensagem de outro celular; crie um modelo de lembrete, envie à Meta e acompanhe o status; crie um agendamento para amanhã e veja o lembrete.
4. Instagram/Messenger só entregam mensagens de pessoas com função no app até o “Acesso Avançado”.

## 7. Limitações atuais

- Precisão de esperas e varreduras: ~5 min. Mensagens recebidas disparam na hora.
- Mídia no cabeçalho de modelos (imagem/vídeo/documento), carrossel e variável em botão de link não são suportados (só texto).
- Instagram/Messenger não permitem iniciar conversa: o cliente precisa escrever primeiro.
- Aniversário e “lead sem contato há X dias” não existem como gatilho ainda.
- Respostas enviadas pelo celular do WhatsApp Business não aparecem no Atendimento (a Meta não envia esse eco no WhatsApp; Messenger/Instagram enviam).
- Fuso fixo: Brasília (UTC−3).
