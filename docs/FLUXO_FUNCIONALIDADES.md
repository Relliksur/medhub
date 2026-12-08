# Fluxo comercial: o que o sistema antigo fazia e onde isso vive agora

Revisão feita em 2026-11-25, depois de o layout por fluxo (Social → Atendimento → Vendas → Pós-vendas) ir para o ar.
Legenda: **feito** = já funciona no layout novo · **mantido** = continua na tela antiga, agora com caminho novo · **pendente** = falta construir · **pergunta** = depende de decisão.

## Quadro Kanban (antes: CRM & Vendas)

| Antes | Agora | Situação |
|---|---|---|
| Criar lead pelo card de cada etapa ("Adicionar lead") | Botão "Adicionar" no pé de cada coluna, já com a etapa escolhida | feito |
| Botão "Novo lead" | "Novo lead/perfil/oportunidade/cliente" no topo de cada módulo (entra na 1ª etapa, dá para trocar) | feito |
| Criar, renomear e excluir etapa | Menu da coluna (renomear, nova etapa depois desta, excluir as criadas) e "+ Nova etapa" no fim do quadro | feito |
| Cor da etapa | Cada etapa tem cor própria (automática) | feito; escolher a cor: pendente |
| Reordenar etapas arrastando | A etapa nova é criada "depois de" outra; arrastar a coluna não existe | pendente |
| Excluir etapa de fábrica | Só renomear: elas ligam o quadro às regras (cadência, SDR, passagem entre fases) | decisão de projeto |
| Filtro por responsável | Botão "Filtros" (responsável = closer da ficha) | feito |
| Atribuir um membro da equipe como responsável pela ficha | Não existe campo para isso nas fichas do fluxo | pergunta |
| Visões Quadro, Lista e Dashboard | Quadro, Lista, Hoje e Métricas | feito |
| Buscar | Um campo de busca por módulo | feito |
| Arrastar a ficha entre funis | Arrastar entre etapas; a passagem para a fase seguinte pergunta e leva a mesma ficha | feito |
| Vários funis por empresa | Cada módulo é um funil; funis livres continuam em /crm | pergunta |
| Importar planilha | Só em /crm (grava contatos do CRM, não as fichas do fluxo) | pendente |
| Tarefas padrão, "Aplicar tarefas padrão", Minhas tarefas | /tasks continua; as fichas do fluxo usam "próxima ação" (uma por ficha) | pergunta |
| Campos personalizados do lead | Aparecem só no CRM antigo e em Configurações; a ficha do fluxo ainda não os mostra | pendente |
| Qualidade ouro/prata/bronze, tags | Nota (A–D) do SDR e origem como etiqueta; tags não existem na ficha do fluxo | pendente |

## Prospecção (antes: uma tela com 10 abas)

| Antes | Agora | Situação |
|---|---|---|
| Hoje | Visão "Hoje" de cada módulo | feito |
| Funil e leads | Quadro e Lista do Social/Atendimento | feito |
| Ligações, Diário, Agenda, SDR · JP, Metas e taxas, Mensagens, Verificação, Âncoras e mentorados | Menu "⋯" do Social e do Atendimento ("Ferramentas da prospecção" etc.) | mantido |
| Setup da prospecção | "Configurar o módulo" no "⋯" e em Configurações › Fluxo comercial | mantido |
| Registrar toque, mensagens padrão, passar ao SDR, fila de ligações | Ficha da pessoa (aba Social) | mantido |

## Ficha da pessoa

Uma pessoa = uma ficha, com abas por módulo contratado: Visão geral, Social, Atendimento (contexto da ligação e roteiro), Vendas (negociação e valores) e Pós-vendas (prontuário por data, relatório para baixar). Anexos de exames dependem do armazenamento de arquivos (R2), que tem custo próprio: **pendente, com aviso de custo antes**.

## Menu e administração

| Antes | Agora |
|---|---|
| Dashboard | Início (ainda o painel antigo) |
| Pacientes, CRM & Vendas, Prospecção | Social, Atendimento, Vendas, Pós-vendas |
| Atendimento (caixa de conversas) | Conversas |
| Agenda | Agenda |
| Prontuário | Aba Pós-vendas da ficha; a tela antiga fica em Configurações › Clínica e outras áreas |
| Marketing, Financeiro, Automações, Agentes de IA, Integrações, Equipe, Billing, Lixeira, Configurações, Formulários, Tarefas, Análises | Bolinha do usuário (Configurações, Equipe, Integrações, Plano e pagamentos, Financeiro, Lixeira) e página Configurações, que lista todas |
| Seletor de empresa | Menu lateral; no celular, dentro da bolinha do usuário |

## Limitações conhecidas

- O quadro carrega até 5.000 fichas por empresa de uma vez (como a tela antiga da Prospecção). Para uso diário, o próximo passo é carregar por coluna no servidor.
- Quem tem papel de usuário não vê os botões de etapa nem Configurações, mas a regra do servidor para atualizar a empresa (herdada do sistema antigo) permite a qualquer membro da holding. Restringir a administradores precisa de uma trava nova em `api/src/guards.ts`.
- O Início ainda é o painel antigo, e as notificações do topo foram retiradas por não terem função.
