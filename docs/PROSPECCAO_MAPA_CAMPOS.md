# Prospecção — mapa de campos do Funil (artefato) para o MedHub

Fonte: artefato **Funil de Prospecção Médica** (banco com ~2.800 documentos) + documentação do sistema
(`Wpzt5jxsE42Htxzh2tA6YY`) + as skills `prospeccao-medicos-instagram`, `prospeccao-conversas`,
`prospeccao-ativacao` e `sdr-whatsapp-medicos`. Dados exportados em 16/11/2026: 2.659 leads, 3.851 toques,
25 âncoras, 58 mentorados, 35 itens de fila, 12 ligações, 27 eventos de agenda, 4 diários.

## Decisões de modelo

1. **O Funil vira módulo "Prospecção" do MedHub**, usando o mesmo motor de dados (RLS por clínica, polling,
   cliente `base44.entities.X`). Cada unidade de negócio é uma "clínica": **Med Mentory** (contas
   @dr_adrianoscaff e @medmentory_mls) e **Bonevie Academy** (@bonevie.academy, Pós-Graduação). Os ids das
   duas vêm da Base44, então os contatos importados de lá continuam apontando para a clínica certa.
2. **Lead de prospecção ≠ contato do CRM.** `ProspectLead` guarda o médico em abordagem (Instagram + SDR no
   mesmo registro, como no Funil). `Contact` continua sendo o card do CRM/Atendimento (o WhatsApp da Meta cria
   `Contact` sozinho). O vínculo é `ProspectLead.contact_id`, preenchido na importação por Instagram/telefone
   (83 + 9 coincidências com a Base44) e criado pela tela quando o lead passa do SDR para o CRM.
3. **Toques viram tabela própria** (`ProspectTouch`). No Funil eram uma lista dentro do lead (3.851 itens, crescia
   sem parar e podia sobrescrever histórico). Metas e taxas são contagens dessa tabela por tipo/data/conta.
4. **O id do lead é preservado** (o id do documento do Funil: @handle, `dm-…` ou `wa-55…`), então nenhuma
   referência se perde e reimportar não duplica.
5. **Campos que o Funil usava para consultar viram colunas** (fase, etapa SDR, score, próxima data, reunião);
   o resto (formulário, qualificação, etiquetas) fica em JSON.
6. **Aprovação é um estado** (`proposto → aprovado → enviado|pulado|falhou-celular|…`), como no Diário.
   O envio continua assistido (copiar texto, abrir wa.me / perfil): a API oficial da Meta só entra quando houver
   conta e templates elegíveis (a documentação lista isso como última etapa).

## Entidades novas (todas com `clinic_id`, regra de acesso igual às demais)

| Entidade | Vem de | Qtde | O que guarda |
|---|---|---|---|
| `ProspectLead` | coleção `leads` | 2.659 | médico em abordagem (Instagram + SDR) |
| `ProspectTouch` | `leads[].toques[]` | 3.851 | cada contato/ação (mensagem, ligação, resposta, reunião…) |
| `ProspectAnchor` | `ancoras` | 25 | fontes de garimpo (mentorados, hashtags, termos) |
| `ProspectMentee` | `mentorados` | 58 | mentorados/ex-mentorados (lista "não abordar") |
| `CallQueueItem` | `fila` | 35 | fila de ligações, roteiro e follow |
| `CallLog` | `ligacoes` | 12 | ligação registrada (atendeu/não, desfecho, follow) |
| `AgendaEvent` | `agenda` | 27 | espelho das 3 agendas + propostas de mudança |
| `DayLog` | `diario`, `diarioSocial` | 4 | estado do dia (envios aprovados, blocos, pendências) |

Ficam para a etapa seguinte (dados já exportados): `jp/base` (linhas do Report, ~190), `jp/ajustes`,
`jp/processo` (regras/log), `verificacoes` (equipe) e a **biblioteca de templates** (hoje só nas skills).

## `ProspectLead` — campo a campo

| Campo no Funil | Campo no MedHub | Observação |
|---|---|---|
| (id do documento) | `id` | preservado |
| handle | `handle` | sem `@`; vazio nos `dm-…` |
| nome / nomeCompleto | `name` / `full_name` | |
| especialidade / area | `specialty` / `area` | `area` = grupo (Dor e ortopedia, Cardiologia…) |
| cidade | `city` | |
| fase | `phase` | fases do Instagram (ver abaixo) |
| icp | `icp` | |
| origemTipo / origemDetalhe | `source_type` / `source_detail` | |
| abordagem | `approach` | |
| contas[] | `accounts` (JSON) | vazio = @dr_adrianoscaff |
| validadoEm | `validated_at` | regra: validação vale uma vez |
| whatsapp | `whatsapp` | sempre `wa.me/55DDDNUMERO` |
| notas | `notes` | |
| proximaAcao / proximaData | `next_action` / `next_date` | |
| ultimaInteracao / parouEm | `last_interaction` / `stopped_at` | |
| dmTitulo | `dm_title` | nome mostrado no direct, quando não há @ |
| evidencia / ganchos | `evidence` / `hooks` | |
| seguidores | `followers` | |
| mensagemProposta | `proposed_message` | texto guardado p/ perfil privado |
| exAluno / mentorado | `ex_student` / `mentee_note` | bloqueia abordagem |
| duplicadoDe | `duplicate_of` | |
| motivo | `reason` | |
| igInformado | `ig_informed` | |
| criadoEm / atualizadoEm | `created_date` / `updated_date` | preservados |
| — | `contact_id` | vínculo com o CRM |
| sdr.etapa | `sdr_stage` | novo, cadencia, conversando, ligacao-marcada, agendado, compareceu, negociacao, contrato, venda, no-show, follow-infinito, perdido, desqualificado |
| sdr.origem | `sdr_origin` | jp-parcial, jp-completo-as/rt, vsl, referido, social-selling, webinario |
| sdr.score | `sdr_score` | A/B/C/D/sem dados |
| sdr.closer / sdr.produto | `sdr_closer` / `sdr_product` | até R$70 mil → Rubens; acima → Dr. Adriano |
| sdr.telefone | `sdr_phone` | dígitos |
| sdr.entradaData / cadenciaInicio / passo | `sdr_entry_date` / `sdr_cadence_start` / `sdr_step` | cadência de 12 toques em 14 dias |
| sdr.aguardandoResposta | `sdr_waiting` | |
| sdr.proximaAcao / proximaData | `sdr_next_action` / `sdr_next_date` | |
| sdr.ultimaFala / ultimaFalaData | `sdr_last_speaker` / `sdr_last_speech_date` | quem falou por último |
| sdr.reuniao {data,hora,closer,produto,status,grupo} | `sdr_meeting` (JSON) + `sdr_meeting_date` | data separada p/ filtrar |
| sdr.form | `sdr_form` (JSON) | respostas do formulário JP |
| sdr.qualificacao | `sdr_qualification` (JSON) | SPIN/ITP, decisor, frase ITP |
| sdr.etiquetas | `sdr_labels` (JSON) | etiquetas do WhatsApp Business |
| sdr.notas / notas_sdr | `sdr_notes` | |
| sdr.nomeWhatsapp, mapeadoEm, contatoSalvo, fiAngulos, motivoDesq, naoMql, whatsappAtivo, msg | `sdr_extra` (JSON) | raros; sem coluna própria |

**Fases do Instagram (`phase`)**: encontrado → validado → ativacao → fu-ativacao-1 → fu-ativacao-2 → mapeamento →
fu-mapeamento-1 → fu-mapeamento-2 → direcionamento → fu-direcionamento-1 → follow-infinito. Saídas: whatsapp,
sdr, descartado, bloqueado, nao-lead, duplicado. Prazos: +1, +2, +1, +1, +2, +1, +1, +2 dias.

Distribuição real hoje: follow-infinito 1.472 · ativação 654 · mapeamento 108 · sdr 101 · não lead 85 ·
bloqueado 51 · fu-ativação-1 45 · descartado 43 · direcionamento 32 · whatsapp 30 · demais 38.

## `ProspectTouch` — campo a campo

| Funil (`toques[]`) | MedHub | Observação |
|---|---|---|
| (índice na lista) | `id` | `<lead>-<n>` estável: reimportar não duplica |
| (lead pai) | `lead_id` | |
| tipo | `type` | catálogo de 30 tipos (abaixo) |
| data / hora | `date` / `time` | `AAAA-MM-DD` / `HH:MM` |
| canal | `channel` | whatsapp, report, chat, telefone, meet |
| conta | `account` | vazio = @dr_adrianoscaff |
| texto | `text` | |
| por | `by_who` | normalizado: `claude`, `rubens`, `equipe`, `lead`, `sistema` (o original fica em `by_label`) |

Tipos que alimentam as metas: `msg-ativacao` (ativações), `resposta-lead` (respostas), `whatsapp-recebido`
(pré-agendamentos), `sdr-atendeu`, `sql`, `call-closer`. Os demais (seguiu, curtiu-*, msg-*, lig-*, wa-*, no-show,
reagendado, contrato…) são histórico e fila.

## Demais entidades

- **ProspectAnchor** (`ancoras`): fonte→`source`, tipo→`kind` (mentorado, termo…), ultimaGarimpagem→`last_dig`,
  progresso→`progress`, notas→`notes`, genero→`gender`, nomeCitar→`cite_name`, leadsGerados→`leads_generated`.
- **ProspectMentee** (`mentorados`): nome→`name`, produto→`product` (MED MENTORY / MED BLACK), instagram,
  especialidade→`specialty`, fonte→`source`, status, notas.
- **CallQueueItem** (`fila`): leadId→`lead_id`, wa, origem→`origin` (jp/bonevie/ss/webinario), closer,
  prioridade→`priority` (1 = MQL), status (ativo/pausado/saiu), proxData/proxBloco→`next_date`/`next_block`
  (9h/13h/17h), tentativas→`attempts`, blocos→`blocks`, ultimo→`last`, ordem→`position`, info, msg, roteiro→`script`.
- **CallLog** (`ligacoes`): key→`queue_key`, data/hora/bloco/canal, resultado→`result`, desfecho→`outcome`,
  nota, followPendente/followEnviado→`follow_pending`/`follow_sent`, por→`by_who`.
- **AgendaEvent** (`agenda`): data/hora/fim→`date`/`time`/`end_time`, dono→`owner` (rubens/adriano/arco),
  tipo→`kind`, titulo→`title`, status, leadId→`lead_id`, proposta→`proposal`, origemEvento→`event_origin`.
  Compromissos pessoais ficam só como "Ocupado".
- **DayLog** (`diario`/`diarioSocial`): data→`day`, `kind` (sdr|social), conteúdo inteiro em `payload` (JSON):
  checkpoint, envios{}, agendamentos{}, blocos{}, aguardandoRubens{}, recados[], feito[].

## O que NÃO migra (e por quê)

- `ProspectLead.sdr.msg` e rascunhos soltos: vão em `sdr_extra` (mantidos), não viram mensagem aprovada.
- Estado de tela (localStorage, marcos `_marcoSeg`, `_zerar_*`): viram `DayLog` por conta quando a tela existir.
- Etiquetas do WhatsApp e agenda pessoal: continuam fora do sistema até haver integração.

## Funcionalidades que o módulo precisa manter (ordem da própria documentação)

1. **Hoje** (por conta e SDR): responder agora · próximo passo vencido · fila de ativação · passou o WhatsApp ·
   follow-up infinito pronto · ligações por bloco.
2. **Funil e leads**: filtros, busca, ficha com linha do tempo de toques, registrar toque, validar/descartar,
   marcar mentorado, mesclar duplicado.
3. **Metas e taxas** (80/20/8/6/2/1 por conta e dia; taxas ideais 25%/40%/75%/45%/50%).
4. **Ligações**: fila 9h/13h/17h, roteiro, registrar atendeu/não, respiros 1·1·1·2·3·5, 6ª tentativa = pausa.
5. **Agenda** com conflitos; **Diário** com aprovação de envios; **Âncoras/Mentorados**; **Biblioteca** de templates.
6. **Regras de negócio** (ligação antes da reunião, sem preço por mensagem, perdido só com "não" explícito,
   closer pela faixa, mentorado nunca é abordado) aplicadas como validações das telas.
