# Prospecção: setup por empresa, mensagens, telefonia (VOIP) e APIs

Complementa `PROSPECCAO_MAPA_CAMPOS.md`. Tudo aqui vale **por empresa** (cada empresa = uma `Organization`).

## 1. Assistente de setup (`/setup`, só master e admin da empresa)

Nove passos, cada um grava só o seu bloco em `ProspectConfig` (uma linha por empresa; o que faltar usa o padrão):

| Passo | Bloco | O que define |
|---|---|---|
| Empresa | `company` | nome de exibição, voz do SDR, voz do Instagram, fuso. Dá para criar empresa nova (master) e **copiar de outra empresa** (config + mensagens; não copia telefonia nem webhooks) |
| Contas do Instagram | `accounts` | os @ da empresa (a meta diária vale por conta) |
| Prospecção | `goals`, `sequence` | metas 80/20/8/6/2/1 e taxas ideais, dias entre toques, intervalo do follow infinito |
| SDR | `sdr` | faixas de faturamento (MQL, aproveitável, quem conduz), cadência, comparecimento esperado |
| Ligações e agendas | `calls`, `agenda` | blocos (9h/13h/17h), limite por bloco (6), respiros (1·1·1·2·3·5), pausa na 6ª, dias úteis, donos das agendas e quem bloqueia quem (ARCO bloqueia o Rubens) |
| Telefonia | `VoipAccount` | ver seção 3 |
| Mensagens padrão | `ProspectTemplate` | carrega a biblioteca das skills trocando os nomes (SDR e médico) |
| Automações e APIs | `integrations` | registro automático de WhatsApp, webhooks de saída |
| Revisão | `setup` | conferência e conclusão |

Os padrões ficam em `src/lib/prospect-defaults.js`. As telas leem a configuração por `useProspectConfig`.

## 2. Biblioteca de mensagens (Prospecção → Mensagens)

- `ProspectTemplate`: `code` (AT1, M2…), `kind` (`msg` ou `roteiro`), `group`, `channel` (instagram/whatsapp/ligacao),
  `body` (`" / "` separa os balões), `sections` (roteiro: `[{t, x}]`), `phase`, `active`, `notes`.
- Criar, editar, duplicar, ativar/desativar, excluir, **restaurar o texto padrão**, copiar para outra empresa.
- Variáveis: `[Nome]`, `[cidade]`, `[Saudação]` (pela hora do envio), `[especialidade]`, `[Rubens]`. Outros colchetes
  (`[gancho]`) ficam para preencher e o sistema avisa.
- **Regras de cópia** (`src/lib/prospect-templates.js`, avisam ao salvar e ao registrar toque): sem preço/condição por
  mensagem (bloqueia), sem cobrança/culpa (bloqueia), sem espaço antes do "!", primeiro nome no Instagram, terminar
  com pergunta (ativação/mapeamento/follow), direcionamento pede o WhatsApp.
- Na ficha do lead: "Usar mensagem padrão" já preenche com o nome/cidade do lead.

## 3. Telefonia (VOIP)

Três modos, sem custo obrigatório:

1. **Só telefone** (padrão): o botão "Ligar" abre o discador do aparelho (`tel:`); o resultado é registrado pelos
   botões ✓ atendeu / ✕ não atendeu.
2. **Twilio** (ligar pelo sistema): o telefone do atendente toca e, ao atender, a chamada é completada ao lead
   (TwiML gerado pelo Worker). Resultado, duração e gravação (opcional, exige aviso na ligação, LGPD) voltam sozinhos.
   O Auth Token fica **cifrado** em `ChannelSecret` e nunca volta ao navegador. Custo: conta e número do Twilio são
   da empresa (cobrança deles); o MedHub não cria nada.
3. **Outra central (webhook)**: qualquer central que envie um `POST` JSON ao fim da ligação para
   `/functions/voip?k=<chave>`, assinado com HMAC-SHA256 do corpo (cabeçalho `X-RubroCRM-Signature: sha256=…`).

Cada ligação recebida pelo webhook: cria `CallLog` (idempotente por id da chamada), sobe a tentativa e reagenda com
respiro quando não atendeu (a 6ª pausa e manda o lead ao follow infinito), registra o toque no lead
(`lig-tentativa`/`sdr-atendeu`) e dispara os webhooks de saída. Atendida fica "sem desfecho" até a pessoa registrar
na tela (agendou / retorno / conversou / sem interesse / desqualificado).

Código: `api/src/meta/prospect.ts`; regras puras compartilhadas com o site: `src/lib/calls.js`.

## 4. Automações e APIs

- **WhatsApp → Funil**: resposta de um lead (pelo telefone) vira o toque "Ele respondeu" e o lead entra em
  "Responder agora". Liga/desliga no setup.
- **Webhooks de saída** (até 10 por empresa): `call.ended`, `touch.created`, `lead.phase_changed`, `lead.replied`,
  `meeting.scheduled`. Só `https` público (sem IP, localhost, porta fora de 443, usuário:senha). Cada envio vai
  assinado com um segredo próprio (mostrado uma vez; só vale webhook criado por administrador: linha acrescentada
  direto na configuração não recebe nada).
- Mensagens automáticas por etapa continuam em Automações; canais Meta em Integrações.

## 5. Novas telas da Prospecção

Ligações (fila por bloco, ficha, roteiro, follow pendente, desfecho com agendamento e conferência de agenda) ·
Diário (checkpoint, blocos, **envios com aprovação**: proposto → aprovado → enviado | pulado | falhou-celular,
aguardando decisão, feito) · Agenda (3 agendas, conflitos, propostas, horários livres) · SDR · JP (hoje, funil por
estágio, taxas e faixas) · Mensagens · Verificação da equipe (conta, janela desde a última verificação, ativações
por dia × meta, respostas sem retorno, abordagem em duas contas, desvios de cópia, registro da verificação).

## 6. O que ainda depende de decisão ou conta externa

- Twilio ou central real (credenciais/webhook) e teste de ligação de verdade.
- Envio automático pelo WhatsApp/Instagram: hoje o diário **aprova e registra**; quem manda é a pessoa
  (copiar/abrir no WhatsApp). A API oficial da Meta só entra com conta e templates elegíveis.
- Dados do JP (`jp/base`, `ajustes`, `processo`) e `verificacoes`/`diarioSocial` ainda não exportados do artefato.
