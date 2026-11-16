// Padrões do módulo Prospecção: configuração inicial de uma empresa e biblioteca de mensagens.
// Vêm das skills prospeccao-medicos-instagram / -conversas / -ativacao e sdr-whatsapp-medicos.
// Tudo aqui é só ponto de partida: cada empresa edita o seu na tela (Configuração e Mensagens).
// "/" (com espaços) separa as mensagens que saem em balões separados.

export const DEFAULT_CONFIG = {
  company: {
    display_name: '',
    voice: 'Rubens, da equipe do Dr. Adriano Scaff', // quem assina as mensagens do SDR
    persona: 'Dr. Adriano Scaff',                     // voz do Instagram (primeira pessoa)
    signature: '',
    timezone: 'America/Sao_Paulo',
  },
  accounts: [
    { key: 'dr_adrianoscaff', label: '@dr_adrianoscaff', handle: 'dr_adrianoscaff' },
  ],
  goals: {
    ativ: { meta: 80 },
    resp: { meta: 20, ideal: 0.25 },
    pre: { meta: 8, ideal: 0.4 },
    sdr: { meta: 6, ideal: 0.75 },
    sql: { meta: 2, ideal: 0.45 },
    closer: { meta: 1, ideal: 0.5 },
  },
  sequence: {
    days: { ativacao: 1, 'fu-ativacao-1': 2, 'fu-ativacao-2': 1, mapeamento: 1, 'fu-mapeamento-1': 2, 'fu-mapeamento-2': 1, direcionamento: 1, 'fu-direcionamento-1': 2 },
    follow_infinito_days: 30,
  },
  sdr: {
    enabled: true,
    cadence_touches: 12,
    cadence_days: 14,
    // faixas de faturamento mensal (R$ mil): quem atende e se conta como MQL
    bands: [
      { id: 'ate30', label: 'Até R$30 mil', min: 0, max: 30, mql: false, usable: false, closer: '' },
      { id: '30-70', label: 'R$30–70 mil', min: 30, max: 70, mql: false, usable: true, closer: 'Rubens' },
      { id: '70+', label: 'Acima de R$70 mil', min: 70, max: null, mql: true, usable: true, closer: 'Dr. Adriano' },
    ],
    closers: ['Rubens', 'Dr. Adriano'],
    attendance_goal: [0.5, 0.7], // comparecimento esperado (50–70%)
  },
  calls: {
    blocks: [{ id: '9h', label: '9h–9h30', time: '09:00' }, { id: '13h', label: '13h–13h30', time: '13:00' }, { id: '17h', label: '17h–17h30', time: '17:00' }],
    limit_per_block: 6,
    rest_days: [1, 1, 1, 2, 3, 5], // respiro entre tentativas sem atender
    max_attempts: 6,                // a 6ª sem atender pausa o lead (follow infinito)
    business_days: [1, 2, 3, 4, 5],
  },
  agenda: {
    owners: [{ key: 'rubens', label: 'Rubens', also: ['arco'] }, { key: 'adriano', label: 'Dr. Adriano', also: [] }, { key: 'arco', label: 'ARCO', also: [] }], // "also": agendas que bloqueiam este dono
  },
  integrations: {
    log_whatsapp_replies: true, // resposta de WhatsApp de um lead do Funil vira toque "Ele respondeu"
    webhooks: [],               // [{ id, name, url, events:[], enabled }]
  },
  setup: { step: 0, done: false },
};

const T = (code, group, name, body, o = {}) => ({ code, kind: 'msg', group, channel: 'instagram', name, body, ...o });

export const TEMPLATE_GROUPS = [
  { id: 'ativacao', nome: 'Ativação', hint: 'Primeira mensagem para um lead novo' },
  { id: 'mapeamento', nome: 'Mapeamento', hint: 'Entender o cenário antes de direcionar' },
  { id: 'direcionamento', nome: 'Direcionamento', hint: 'Pedir o WhatsApp' },
  { id: 'whatsapp', nome: 'WhatsApp passado', hint: 'Depois que ele passou o número' },
  { id: 'anuncio', nome: 'Resposta de anúncio', hint: 'Quem respondeu a um anúncio' },
  { id: 'followup', nome: 'Follow-ups', hint: 'Quando ele não respondeu' },
  { id: 'situacao', nome: 'Situações', hint: 'Mensagem cortada, já tem acompanhamento, sem consultório…' },
  { id: 'objecao', nome: 'Objeções', hint: 'Acolher, normalizar, devolver' },
  { id: 'sdr', nome: 'SDR · WhatsApp', hint: 'Mensagens do SDR depois da ligação' },
  { id: 'roteiro', nome: 'Roteiros de ligação', hint: 'Passo a passo da ligação' },
];

const S = (t, x) => ({ t, x });

export const DEFAULT_TEMPLATES = [
  // ---- Ativação ----
  T('AT1', 'ativacao', 'Mentorado em comum', 'Oi [Nome], vi que você e [o Matheus Luis] estão conectados. / [Ele é um dos meus mentorados] que mais vem escalando o consultório. / Como estão os atendimentos aí em [cidade]?', { phase: 'ativacao', notes: 'Quando um mentorado aparece em "Seguido por" ou na lista dele.' }),
  T('AT2', 'ativacao', 'Seguidor novo', 'Oi [Nome], tudo bem? / Fico feliz que o conteúdo tenha chegado até você. / Como estão os atendimentos aí em [cidade]?', { phase: 'ativacao', notes: 'Seguidor novo. Alternar com a AT2b para medir qual responde mais.' }),
  T('AT2b', 'ativacao', 'Boas-vindas pessoais (em teste)', '[Saudação], [Nome], tudo bem? / Seja [bem-vindo/bem-vinda] por aqui! Costumo olhar o perfil de alguns novos seguidores, acabei chegando no seu e resolvi vir pessoalmente te dar as boas-vindas. / Dei uma olhada no seu perfil. / Você é [nicho em palavras simples + um recorte do perfil], isso mesmo?', { phase: 'ativacao', notes: 'Última parte é uma pergunta de confirmação montada só com o que está na bio/destaques.' }),
  T('AT3', 'ativacao', 'Seguidor antigo', 'Oi [Nome]! Vi que você me segue há um tempo e a gente nunca conversou. / Gostei muito [do gancho]. / Como estão os atendimentos aí em [cidade]?', { phase: 'ativacao' }),
  T('AT4', 'ativacao', 'Curtiu um post', 'Oi [Nome]! Vi que curtiu o vídeo sobre [assunto]. / Fez sentido pra sua realidade aí em [cidade]?', { phase: 'ativacao' }),
  T('AT5', 'ativacao', 'Comentou', 'Oi [Nome], vi seu comentário sobre [assunto]. / O que mais te chamou atenção nesse ponto?', { phase: 'ativacao' }),
  T('AT6', 'ativacao', 'Viu os stories', 'Oi [Nome], tudo bem? / Vi que está acompanhando por aqui. Como estão os atendimentos aí em [cidade]?', { phase: 'ativacao' }),
  T('AT7', 'ativacao', 'Elogio ao perfil (sem vínculo)', '[Saudação], [Nome], tudo bem? / Aqui é o Adriano Scaff, neurocirurgião. / [Gancho em uma frase, sem técnica.] / Como estão os atendimentos aí em [cidade]?', { phase: 'ativacao', notes: 'Busca por termo ou sugestão do Instagram.' }),
  T('AT8', 'ativacao', 'Elogio com Ribeirão (qualquer cidade)', '[Saudação], [Nome], tudo bem? / Aqui é o Adriano Scaff, neurocirurgião. / [Gancho em uma frase, sem técnica.] / Recebo aqui em Ribeirão muitos pacientes aí de [cidade]. Como estão os atendimentos por aí?', { phase: 'ativacao' }),
  T('REAT', 'ativacao', 'Reativação (base antiga, +30 dias)', 'Oi [Nome], tudo bem? Faz tempo que a gente não se fala. / [Elogio sem técnica de um post recente.] / Como estão os atendimentos aí em [cidade]?', { phase: 'ativacao', notes: 'Só médico validado, mais de 30 dias sem mensagem. Se ele já respondeu algo, acrescente "Lembro que você comentou que (…)".' }),

  // ---- Mapeamento ----
  T('M1', 'mapeamento', 'O porquê da pergunta', '[Saudação], [Nome]! / Pergunto no sentido da agenda, porque tenho ajudado colegas a transicionar 100% pro particular com uma rotina mais leve, cuidando melhor do paciente. / Hoje seu fluxo é maior de particular ou você ainda atende convênio?', { phase: 'mapeamento' }),
  T('M2', 'mapeamento', 'Origem dos pacientes', 'Que bom, [Nome]! / Hoje você capta mais pacientes pelo Instagram, convênio ou indicações?', { phase: 'mapeamento' }),
  T('M3', 'mapeamento', 'Validar + particular × convênio', '[Validação curta do que ele disse]. / Você tem caminhado pra atender mais particular ou o fluxo maior ainda está nos convênios?', { phase: 'mapeamento' }),
  T('M4', 'mapeamento', 'Nicho', '[Validação]. / No seu caso, [pergunta específica do modelo de trabalho dele]?', { phase: 'mapeamento' }),
  T('M5', 'mapeamento', 'Aprofundar (resposta curta)', '[Saudação], [Nome]! / [Validação curta e natural do que ele disse]. / Aqui tenho pegado muito caso de [procedimento], [paciente típico em palavras simples]. Você faz esse aí também?', { phase: 'mapeamento', notes: 'Resposta sem abertura ("faço sim", "tudo certo"): mapear mais, uma pergunta por mensagem. Nunca direcionar ainda.' }),

  // ---- Direcionamento ----
  T('D1', 'direcionamento', 'Direcionamento curto', '[Frase validando o que ele contou, com as palavras dele]. / Podemos bater um papo sobre isso? / Se fizer sentido, me passa seu WhatsApp que peço pro Rubens, da minha equipe, acertar um horário nas nossas agendas.', { phase: 'direcionamento', notes: 'Só quando houver abertura real: uma dor, dificuldade, interesse ou pergunta dele.' }),
  T('D1b', 'direcionamento', 'Direcionamento (lead avançado)', '[Validação]. / Tenho ajudado colegas como você que já estão mais avançados a aumentar a receita com uma rotina mais leve, podemos bater um papo sobre isso? / Se fizer sentido, me passa seu WhatsApp que peço pro Rubens, da minha equipe, acertar um horário nas nossas agendas.', { phase: 'direcionamento' }),
  T('D2', 'direcionamento', 'Direcionamento longo (ele se abriu muito)', '[Nome], isso que você tá me falando é exatamente o que eu vivi uns tempos atrás, e a maioria dos médicos que eu acompanho tem a mesma queixa. / Encontrei uma forma de atender 2 a 3 pacientes por dia e fechar planos de acompanhamento toda semana, e ainda cuido melhor de cada caso. / Podemos bater um papo essa semana pra eu entender melhor o seu cenário? / Se fizer sentido, me passa seu WhatsApp que peço pro Rubens, da minha equipe, encontrar um horário nas nossas agendas.', { phase: 'direcionamento' }),

  // ---- WhatsApp ----
  T('W1', 'whatsapp', 'Recebi o número', 'Obrigado, [Nome]! / Vou pedir pro Rubens, da minha equipe, te chamar pra acertarmos um horário nas nossas agendas.', { phase: 'whatsapp', notes: 'Se foi a secretária: "Vou pedir pro Rubens chamar o Dr. [Nome]…".' }),
  T('S1', 'whatsapp', 'Passou o número e não responde o SDR', 'Obrigado, [Nome]! / O Rubens, da minha equipe, falou que já te chamou e está tentando contato aí pra acertarmos um horário nas nossas agendas. / Veja se consegue dar uma atenção pra ele.', { phase: 'whatsapp' }),
  T('S2', 'whatsapp', 'Pediu para chamar depois', 'Combinado, [Nome]! O Rubens passou aqui que falaremos [dia combinado]. Até lá!', { phase: 'whatsapp' }),

  // ---- Anúncio ----
  T('A1', 'anuncio', 'Resposta de anúncio (só a pergunta automática)', '[Saudação], [Nome]! Tudo bem? / Aqui é o Adriano Scaff, neurocirurgião. / Sobre o agendamento: hoje o que mais trava aí é atrair pacientes particulares ou converter quem já te procura em consulta marcada?', { phase: 'ativacao', notes: 'Só depois de validar que é médico dentro do perfil ideal.' }),
  T('A2', 'anuncio', 'Anúncio: perguntou de mentoria / convênio→particular', '[Saudação], [Nome]! / [Ofereço sim. / Tem caminho sim.] / Me conta: hoje sua agenda é mais de particular ou de convênio, e onde você sente que trava?', { phase: 'ativacao' }),

  // ---- Follow-ups ----
  T('F1', 'followup', 'Follow de ativação', '[Nome], vi seu post sobre [tema, sem técnica], muito bom! / Como estão os atendimentos aí em [cidade]?', { phase: 'fu-ativacao-1', notes: 'Nunca repita o elogio já enviado.' }),
  T('F2', 'followup', 'Follow de mapeamento', '[Nome], fiquei curioso: hoje a captação aí vem mais de indicação, convênio ou do Instagram?', { phase: 'fu-mapeamento-1' }),
  T('F3', 'followup', 'Follow de direcionamento', '[Nome], conseguiu ver minha mensagem? / Podemos bater um papo? / Se fizer sentido, me passa seu WhatsApp que o Rubens te chama por lá.', { phase: 'fu-direcionamento-1' }),
  T('F4', 'followup', 'Retomada (quente parado)', 'Oi, [Nome], tudo bem? / Fiquei pensando no que você comentou sobre [o que ele disse]. / [Pergunta nova ligada a isso]?', { phase: 'mapeamento' }),
  T('F5', 'followup', 'Reativação (morno/frio)', 'Oi [Nome], tudo bem? Faz tempo que a gente não se fala. / [Se ele já respondeu: Lembro que você comentou que (…).] / Como estão os atendimentos aí em [cidade]?', { phase: 'follow-infinito' }),
  T('F6', 'followup', 'Follow infinito (convite)', '[Nome], vamos fazer um encontro online com colegas sobre planos de acompanhamento em [data]. Quer que eu te mande o convite?', { phase: 'follow-infinito', notes: 'A cada ~30 dias, alternando com o follow social (curtir, reagir, comentar).' }),
  T('F7', 'followup', 'Retomando a pergunta dele', '[Saudação], [Nome]! / Fiquei devendo uma resposta mais direta sobre a sua pergunta. / Isso depende muito do cenário de cada consultório, por isso prefiro entender o seu antes. / Podemos bater um papo? / Se fizer sentido, me passa seu WhatsApp que peço pro Rubens, da minha equipe, acertar um horário nas nossas agendas.', { phase: 'direcionamento' }),

  // ---- Situações ----
  T('X1', 'situacao', 'Mensagem cortada ("." )', '[Nome], acho que sua mensagem chegou cortada. / Como estão os atendimentos aí em [cidade]?', {}),
  T('X2', 'situacao', 'Resposta automática da clínica', '[Nome], caiu na mensagem automática da clínica. / Queria falar com você mesmo: como estão os atendimentos aí em [cidade]?', { notes: 'Uma vez. Se repetir, follow infinito.' }),
  T('X3', 'situacao', 'Já faz acompanhamento', 'Que ótimo, [Nome]! / Acompanhamento é justamente o caminho que mais tem dado resultado pros colegas. / Sucesso aí em [cidade], fico à disposição.', { phase: 'follow-infinito' }),
  T('X4', 'situacao', 'Disse não / já faz outra mentoria', 'Tranquilo, [Nome], obrigado pelo retorno! / Fico à disposição.', { phase: 'follow-infinito' }),
  T('X5', 'situacao', 'Pediu tempo', 'Faz todo sentido, [Nome]. / Estruturar o consultório também é um processo. / Fico à disposição quando sentir que é o momento.', { phase: 'follow-infinito' }),
  T('X6', 'situacao', 'Concorrente respondeu', '[Resposta cordial curta]. / Sucesso aí em [cidade]!', { phase: 'descartado' }),
  T('X7', 'situacao', 'Sem clínica / só plantão / residente', 'Entendo perfeitamente, [Nome]. / Quando o consultório estiver rodando, podemos bater um papo.', { phase: 'descartado' }),

  // ---- Objeções ----
  T('O1', 'objecao', '"Só conhecendo"', 'Faz todo sentido, [Nome]. A maioria dos médicos que eu acompanho começou assim. A conversa serve justamente pra você entender o modelo antes de qualquer decisão.', {}),
  T('O2', 'objecao', '"Já fiz mentoria/marketing"', 'Isso é bem comum, [Nome]. Muitas vezes faltou um modelo que encaixasse na sua especialidade e no seu ticket. É isso que a gente olha junto.', {}),
  T('O3', 'objecao', '"Sem tempo"', 'Entendo, [Nome], e é por isso que vale a conversa: o objetivo é você atender menos horas. O Rubens encaixa no melhor horário pra você.', {}),
  T('O4', 'objecao', '"Quanto custa?"', 'Isso o Rubens te explica depois do diagnóstico, [Nome]. Antes, o importante é ver se o modelo faz sentido pro seu consultório. Se não fizer, eu mesmo te digo.', { notes: 'Nunca passar valor, condição ou indício de preço por mensagem.' }),
  T('O5', 'objecao', '"Já tenho agência"', 'Ótimo, [Nome], isso ajuda. O que a gente faz é outra camada: modelo de atendimento e oferta, com planos de acompanhamento. Uma coisa potencializa a outra.', {}),
  T('O6', 'objecao', '"Manda por aqui / e-mail"', 'Posso te adiantar o principal, [Nome], mas cada consultório tem um cenário. Numa conversa rápida o Rubens te mostra o que se aplica ao seu caso.', {}),
  T('O7', 'objecao', '"Não tenho interesse"', 'Tranquilo, [Nome], obrigado pelo retorno! / Fico à disposição.', { phase: 'follow-infinito' }),

  // ---- SDR · WhatsApp (modelos iniciais: ajuste ao seu texto aprovado) ----
  T('SDR1', 'sdr', 'Depois de ligação não atendida', 'Oi, Dr(a). [Nome]! Aqui é o [Rubens], da equipe do Dr. Adriano Scaff. / Tentei te ligar agora há pouco. / Quando fica melhor pra gente falar 2 minutinhos?', { channel: 'whatsapp', notes: 'Sai depois do bloco de ligações, só para quem não atendeu e não escreveu depois. Modelo inicial.' }),
  T('SDR2', 'sdr', 'Confirmação da conversa', 'Oi, Dr(a). [Nome]! Combinado, falamos [dia] às [hora]. / Qualquer imprevisto me avisa por aqui.', { channel: 'whatsapp', notes: 'Horário sugerido só vira conversa marcada com o "ok" dele. Modelo inicial.' }),
  T('SDR3', 'sdr', 'Retomada leve (follow infinito)', 'Oi, Dr(a). [Nome], tudo bem? / Passando pra saber como andam as coisas por aí e se faz sentido retomarmos nossa conversa.', { channel: 'whatsapp', notes: 'Sem culpa, sem pressão, sem cobrar retorno. Modelo inicial.' }),

  // ---- Roteiros de ligação ----
  {
    code: 'R-JP', kind: 'roteiro', group: 'roteiro', channel: 'ligacao', name: 'Lead do formulário (JP)', body: '', phase: '',
    notes: 'Abertura → contexto do formulário → SPIN + ITP → pontuação → agendamento. Ligar antes de marcar qualquer reunião.',
    sections: [
      S('Abertura', 'Oi, Dr(a). [Nome], aqui é o [Rubens], da equipe do Dr. Adriano Scaff. **Te pego num bom momento?** Prometo 2 minutos.'),
      S('Contexto do formulário', 'Use as palavras do próprio formulário: objetivo, dificuldade, faturamento.\n- Não pergunte de novo o que ele já respondeu.\n- Marque as lacunas para o SPIN.'),
      S('SPIN + ITP', '- **Situação:** como é hoje a agenda, convênio × particular.\n- **Problema:** onde trava.\n- **Implicação:** o que isso custa em tempo e receita.\n- **Necessidade:** o que mudaria se resolvesse.'),
      S('Pontuação', 'Faixa de faturamento, decisor, urgência. Defina quem conduz a conversa (faixa até R$70 mil: Rubens; acima: Dr. Adriano).'),
      S('Agendamento', 'Proponha 2 horários **depois de conferir as agendas**. Só vira reunião com o "ok" dele. Sem preço por telefone ou mensagem.'),
    ],
  },
  {
    code: 'R-POS', kind: 'roteiro', group: 'roteiro', channel: 'ligacao', name: 'Pós-reunião (decisão)', body: '', phase: '',
    notes: 'Quem fez a reunião e não fechou nem disse não vai para o follow infinito.',
    sections: [
      S('Retomar a dor', 'Volte ao que ele disse na reunião, com as palavras dele.'),
      S('Destravar a decisão', '- Qual dúvida ficou?\n- Quem mais participa da decisão?\n- Um segundo papo com o Dr. Adriano ajuda?'),
    ],
  },
  {
    code: 'R-REM', kind: 'roteiro', group: 'roteiro', channel: 'ligacao', name: 'Remarcação', body: '', phase: '',
    sections: [S('Remarcar', 'Sem culpa. Ofereça novo horário e confirme com um "ok" por mensagem.')],
  },
].map((t, i) => ({ position: i + 1, active: true, builtin: true, sections: [], notes: '', phase: '', ...t }));
