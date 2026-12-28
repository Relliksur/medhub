// Repertório por tema clínico. Serve só de ponto de partida para as sugestões do motor: quem
// decide o conteúdo clínico é o médico, e toda sugestão pode ser editada ou ignorada.
// medida: o que se mede; nota = a medida é uma nota de 0 a 10 que deve cair.
const FASES = [['Diagnóstico', 'entender o caso e medir o ponto de partida'], ['Tratamento', 'começar o que resolve primeiro'], ['Reforço', 'firmar o resultado na rotina'], ['Autonomia', 'plano de manutenção e próxima fase']];
const OBST = [
  ['Esquece remédio e orientações', 'Check-in semanal e lembrete da secretária'],
  ['Não sabe o que fazer entre as consultas', 'Guia da semana, simples, no WhatsApp da clínica'],
  ['Desanima quando demora a ver resultado', 'Primeira vitória combinada e evolução mostrada em cada consulta'],
  ['Falta tempo para exames e agenda', 'Exames e retornos organizados pela clínica'],
];

const DOR = {
  medida: 'dor', nota: true,
  impacto: ['Dorme mal', 'Falta ao trabalho', 'Parou a atividade física', 'Depende de remédio', 'Irritação em casa', 'Deixou de viajar'],
  tentou: ['Fisioterapia', 'Anti-inflamatório', 'Idas ao pronto-socorro', 'Outros médicos', 'Acupuntura', 'Repouso'],
  custo: ['Mais remédio', 'Perda de função', 'Afastamento do trabalho', 'Risco de tratamento mais invasivo'],
};

export const TEMAS = [
  { id: 'protese', t: 'Prótese e artrose', kw: /protese|artroplast|artrose|quadril/, ...DOR,
    perfil: ['Pacientes de 60 a 80 anos com artrose avançada e indicação de prótese.', 'Adultos acima de 55 anos com artrose, dor para andar e medo de operar.'],
    queixa: ['Dor para andar e subir escada.', 'Dor que acorda à noite e limita sair de casa.'],
    desejo: ['Andar sem dor', 'Viajar de novo', 'Brincar com os netos'], custo: ['Perda de músculo', 'Risco de queda', 'Cirurgia mais difícil lá na frente', 'Perda de independência'],
    nomes: ['Programa Andar de Novo', 'Método Passo Firme', 'Programa Vida em Movimento'],
    fases: [['Preparo', 'fortalecer, nutrir e tirar dúvidas'], ['Cirurgia', 'procedimento com a equipe alinhada'], ['Recuperação', 'andar com apoio e controlar a dor'], ['Autonomia', 'voltar à rotina e planejar a manutenção']],
    micro: 'Na semana 2 depois da cirurgia: levantar e andar com apoio.',
    obst: [['Medo da cirurgia', 'Consulta explicativa com o passo a passo e a família junto'], ['Medo de ficar sem ajuda em casa', 'Guia da casa preparada e contato da equipe na primeira semana'], ['Não sabe fazer os exercícios', 'Fisioterapeuta parceiro desde antes da cirurgia'], ['Chega fraco à cirurgia', 'Preparo com nutrição e condicionamento']],
    parceiros: [['Fisioterapeuta', 4], ['Nutricionista', 0.5]], escores: 'Dor 0 a 10, WOMAC e tempo de caminhada', proc: 'avaliação pré-operatória; cirurgia, se indicada; acompanhamento do pós-operatório' },
  { id: 'joelho', t: 'Joelho e esporte', kw: /joelho|ligament|menisc|esportist|corred|corrida|ombro|tornozelo|atleta/, ...DOR,
    perfil: ['Esportistas de 25 a 50 anos (corrida, beach tennis, futebol) com lesão no joelho.', 'Adultos ativos com dor no joelho há mais de 6 semanas que pararam de treinar.'],
    queixa: ['Dor ao correr e ao descer escada.', 'O joelho incha e falha depois do treino.'],
    desejo: ['Voltar a correr', 'Jogar com os amigos', 'Treinar sem medo'], tentou: ['Gelo e repouso', 'Fisioterapia', 'Anti-inflamatório', 'Voltou cedo e machucou de novo'],
    custo: ['Lesão que volta', 'Perda de condicionamento', 'Desgaste da articulação', 'Ficar longe do esporte'],
    nomes: ['Programa Retorno ao Movimento', 'Método De Volta ao Jogo', 'Programa Joelho Forte'],
    fases: [['Diagnóstico', 'exame, imagem se preciso e metas'], ['Tratamento', 'tirar a dor e recuperar o movimento'], ['Reforço', 'força e controle'], ['Retorno ao esporte', 'volta em etapas, com critérios']],
    micro: 'Na semana 3: caminhar sem dor.',
    obst: [['Quer voltar antes da hora', 'Critérios claros de retorno, medidos em cada fase'], ['Medo de machucar de novo', 'Testes de força e volta em etapas'], ['Não sabe que treino pode fazer', 'Treino adaptado com fisioterapeuta esportivo'], ['Falta de tempo', 'Exercícios curtos em vídeo para fazer em casa']],
    parceiros: [['Fisioterapeuta esportivo', 3], ['Nutricionista', 0.7]], escores: 'Dor 0 a 10, força e escore do joelho (IKDC ou Lysholm)', proc: 'avaliação com testes de força; procedimento, se indicado' },
  { id: 'fibro', t: 'Fibromialgia', kw: /fibromialg|dor difusa/, ...DOR,
    perfil: ['Adultos com fibromialgia, dor difusa e sono ruim, que já passaram por vários médicos.'], queixa: ['Dor no corpo todo e cansaço ao acordar.'],
    desejo: ['Dormir bem', 'Ter dias sem dor', 'Voltar a trabalhar com energia'], custo: ['Mais remédio', 'Isolamento', 'Afastamento do trabalho', 'Humor em queda'],
    nomes: ['Programa Corpo Sem Dor', 'Método Dias Leves', 'Programa Viver Melhor com Fibro'],
    fases: [['Diagnóstico', 'mapear dor, sono e humor'], ['Alívio', 'ajustar remédio e sono'], ['Reeducação', 'movimento em dose certa'], ['Autonomia', 'plano para as crises e manutenção']],
    micro: 'Na semana 3: dormir 6 horas seguidas.',
    obst: [['Não acredita que alguém vai entender', 'Primeira consulta longa e um canal direto com a equipe'], ['Exercício piora no começo', 'Progressão leve com fisioterapeuta parceiro'], ['Sono ruim derruba o tratamento', 'Rotina de sono acompanhada no check-in'], ['Crise faz desistir', 'Plano de crise por escrito']],
    parceiros: [['Fisioterapeuta', 2], ['Psicólogo', 1.5]], escores: 'Dor 0 a 10, sono 0 a 10 e FIQR', proc: 'ajuste de medicação; reavaliação de dor, sono e humor' },
  { id: 'cefaleia', t: 'Cefaleia e enxaqueca', kw: /cefaleia|enxaqueca|dor de cabeca|migranea/, ...DOR, medida: 'crise', nota: false,
    perfil: ['Adultos com enxaqueca crônica, várias crises por mês, que vivem de analgésico.'], queixa: ['Crises de dor de cabeça toda semana, com enjoo e luz incomodando.'],
    desejo: ['Viver sem medo da próxima crise', 'Trabalhar sem interrupção', 'Largar o analgésico de todo dia'], custo: ['Dor por excesso de analgésico', 'Dias de trabalho perdidos', 'Crises mais frequentes'],
    metas: ['Meta: reduzir as crises pela metade em {sem} semanas.', 'Meta: cair de 12 para 5 dias de dor por mês em {sem} semanas.'], prom: 'reduzir suas crises pela metade',
    nomes: ['Programa Cabeça Leve', 'Método Dias Claros', 'Programa Menos Crises'],
    fases: [['Diário de dor', 'mapear crises e gatilhos'], ['Tratamento', 'tirar o excesso de analgésico e tratar a crise'], ['Prevenção', 'reduzir a frequência'], ['Autonomia', 'plano de crise e manutenção']],
    micro: 'Na semana 4: a primeira semana sem crise forte.',
    obst: [['Vive de analgésico', 'Plano de retirada acompanhado semana a semana'], ['Não sabe o que dispara a crise', 'Diário de dor de 1 minuto no check-in'], ['Crise fora do horário', 'Plano de crise por escrito'], ['Desiste do preventivo cedo', 'Aviso do prazo certo e reavaliação marcada']],
    parceiros: [['Fisioterapeuta', 1.5]], escores: 'Dias de dor por mês, MIDAS ou HIT-6', proc: 'diário de dor; bloqueios ou toxina, se indicados' },
  { id: 'coluna', t: 'Dor na coluna', kw: /coluna|lomba|cervical|hernia|ciatic|dorsal/, ...DOR,
    perfil: ['Adultos de 40 a 65 anos com lombalgia ou cervicalgia há mais de 3 meses, ativos no trabalho, que já fizeram fisioterapia.', 'Pessoas de 30 a 55 anos com hérnia e dor irradiada, que querem evitar cirurgia.'],
    queixa: ['Dor lombar que piora ao ficar sentado e acorda à noite.', 'Dor no pescoço que desce para o braço.'],
    desejo: ['Voltar a treinar', 'Dormir a noite inteira sem dor', 'Trabalhar sem travar'],
    nomes: ['Programa Coluna em Movimento', 'Método Coluna Livre', 'Programa Costas Sem Dor'],
    fases: [['Diagnóstico', 'consulta, exames, nota de dor e função'], ['Alívio', 'procedimento se indicado e analgesia ajustada'], ['Reforço', 'fisioterapia e exercícios guiados'], ['Autonomia', 'plano de manutenção e próxima fase']],
    micro: 'Na semana 3: dormir a noite inteira sem acordar de dor.',
    obst: [['Medo do procedimento', 'Consulta explicativa com vídeo do passo a passo'], ['Não sabe que exercício pode fazer', 'Sessões com fisioterapeuta parceiro e protocolo em vídeo'], ['Esquece remédio e exercício', 'Check-in semanal e lembrete da secretária'], ['Crise de dor fora do horário', 'Canal de intercorrência com regra clara de uso']],
    parceiros: [['Fisioterapeuta', 2], ['Nutricionista', 0.5]], escores: 'Dor 0 a 10, sono 0 a 10 e Oswestry', proc: 'procedimento guiado, se indicado; reavaliação de dor e função' },
  { id: 'emag', t: 'Emagrecimento', kw: /emagrec|obesidad|perder peso|sobrepeso|massa magra|glp|nutrolog/, medida: 'peso', nota: false,
    perfil: ['Mulheres de 40 a 60 anos querendo emagrecer, muitas com uma lesão atrapalhando o treino.', 'Adultos com obesidade e pressão ou glicose alteradas que já perderam peso e recuperaram.'],
    queixa: ['Ganho de peso, cansaço e roupa que não serve mais.'], desejo: ['Perder peso sem perder músculo', 'Voltar a se sentir bem', 'Ter disposição'],
    impacto: ['Cansaço', 'Autoestima baixa', 'Dor nas articulações', 'Dorme mal', 'Evita fotos e eventos'], tentou: ['Dietas da moda', 'Remédio por conta própria', 'Academia', 'Nutricionista avulso'], custo: ['Diabetes e pressão alta', 'Efeito sanfona', 'Perda de massa magra', 'Mais dor no joelho e na coluna'],
    metas: ['Meta: perder 10 kg preservando massa magra em {sem} semanas.', 'Meta: reduzir 10% do peso preservando massa magra em {sem} semanas.'], prom: 'reduzir seu peso preservando a massa magra',
    nomes: ['Programa Leveza', 'Método Corpo em Equilíbrio', 'Programa Peso Novo'],
    fases: [['Avaliação', 'exames e composição corporal'], ['Adaptação', 'rotina, alimentação e medicação, se indicada'], ['Perda', 'peso cai com massa magra protegida'], ['Manutenção', 'manter o peso e a rotina']],
    micro: 'Na semana 3: os primeiros 2 kg e mais disposição.',
    obst: [['Já tentou e engordou de novo', 'Fase de manutenção incluída desde o começo'], ['Medo de perder músculo', 'Bioimpedância e treino de força acompanhados'], ['Fim de semana desanda', 'Check-in na sexta com um combinado para o fim de semana'], ['Efeitos da medicação', 'Canal direto e ajuste de dose']],
    parceiros: [['Nutricionista', 1], ['Educador físico', 2]], escores: 'Peso, circunferência e composição corporal', proc: 'bioimpedância; exames; ajuste de medicação, se indicada' },
  { id: 'diabetes', t: 'Diabetes e metabolismo', kw: /diabet|glic|metabol|hipertens|pressao alta|colesterol|endocrin|cardio/, medida: 'glicada', nota: false,
    perfil: ['Adultos de 45 a 70 anos com diabetes tipo 2 fora da meta, em uso de vários remédios.', 'Adultos com pressão e glicose alteradas que querem evitar complicações.'],
    queixa: ['Exames alterados, cansaço e medo de complicação.'], desejo: ['Ter mais energia', 'Reduzir remédios com segurança', 'Ver os filhos crescerem com saúde'],
    impacto: ['Cansaço', 'Medo de complicação', 'Muitos remédios', 'Idas ao pronto-socorro'], tentou: ['Dieta por conta própria', 'Consultas só para renovar receita', 'Trocar de remédio'], custo: ['Perda de visão e função dos rins', 'Infarto e AVC', 'Mais remédios', 'Internação'],
    metas: ['Meta: glicada de 9 para 7 em {sem} semanas.', 'Meta: pressão e glicose dentro do alvo em {sem} semanas.'], prom: 'colocar seus exames dentro do alvo',
    nomes: ['Programa Metabolismo em Dia', 'Método Alvo Certo', 'Programa Vida com Energia'],
    fases: [['Diagnóstico', 'exames e risco'], ['Ajuste', 'medicação e alimentação'], ['Controle', 'chegar aos alvos'], ['Autonomia', 'manter os alvos com menos esforço']],
    micro: 'Na semana 4: glicemia de jejum melhor e mais disposição.',
    obst: [['Não sente nada e abandona', 'Gráfico dos exames mostrado em cada consulta'], ['Confunde os remédios', 'Tabela simples de horários e lembrete'], ['Alimentação da família', 'Consulta com nutricionista e a família junto'], ['Medo de hipoglicemia', 'Plano por escrito e canal direto']],
    parceiros: [['Nutricionista', 1], ['Educador físico', 1]], escores: 'Hemoglobina glicada, pressão e peso', proc: 'exames; ajuste de medicação; avaliação de risco cardiovascular' },
  { id: 'mente', t: 'Ansiedade, humor e sono', kw: /ansied|depress|psiqui|burnout|insonia|tdah|panico/, medida: 'ansiedade', nota: true,
    perfil: ['Adultos de 25 a 50 anos com ansiedade e sono ruim, que seguem trabalhando no limite.'], queixa: ['Mente acelerada, aperto no peito e sono picado.'],
    desejo: ['Dormir bem', 'Voltar a ter prazer nas coisas', 'Trabalhar com a cabeça tranquila'], impacto: ['Dorme mal', 'Brigas em casa', 'Rendimento caiu', 'Evita sair', 'Vive cansado'], tentou: ['Remédio sem acompanhamento', 'Terapia interrompida', 'Chás e aplicativos'], custo: ['Afastamento do trabalho', 'Desgaste nas relações', 'Piora do quadro', 'Mais remédio'],
    nomes: ['Programa Mente em Paz', 'Método Dias Leves', 'Programa Sono e Equilíbrio'],
    fases: [['Diagnóstico', 'avaliação e escalas'], ['Estabilização', 'sono e medicação ajustados'], ['Reconstrução', 'rotina e terapia'], ['Autonomia', 'prevenção de recaída']],
    micro: 'Na semana 3: dormir melhor em pelo menos 4 noites da semana.',
    obst: [['Medo de remédio', 'Conversa clara sobre efeitos e prazo'], ['Some quando melhora', 'Check-in semanal e retornos já marcados'], ['Efeitos no começo', 'Contato da equipe nas duas primeiras semanas'], ['Vergonha de pedir ajuda', 'Canal reservado com a equipe']],
    parceiros: [['Psicólogo', 4]], escores: 'GAD-7, PHQ-9 e sono 0 a 10', proc: 'ajuste de medicação; reavaliação com escalas' },
  { id: 'menopausa', t: 'Menopausa e saúde da mulher', kw: /menopaus|fogacho|climater|gineco|hormon|endometri|pelvi/, medida: 'sintomas', nota: true,
    perfil: ['Mulheres de 45 a 58 anos com fogachos, sono ruim e queda de energia.'], queixa: ['Calorões, sono ruim e irritação.'],
    desejo: ['Voltar a se reconhecer', 'Dormir bem', 'Ter energia e vontade'], impacto: ['Dorme mal', 'Irritação', 'Queda da libido', 'Ganho de peso', 'Rendimento caiu'], tentou: ['Suplementos', 'Hormônio sem acompanhamento', 'Ouviu que é normal da idade'], custo: ['Perda de massa óssea', 'Mais risco cardiovascular', 'Desgaste na relação', 'Sono cada vez pior'],
    nomes: ['Programa Nova Fase', 'Método Plena', 'Programa Bem na Menopausa'],
    fases: [['Diagnóstico', 'exames, sintomas e riscos'], ['Ajuste', 'tratamento individualizado'], ['Equilíbrio', 'sono, treino e alimentação'], ['Autonomia', 'manutenção e exames em dia']],
    micro: 'Na semana 4: menos calorões e noites melhores.',
    obst: [['Medo de hormônio', 'Conversa sobre riscos e benefícios do caso dela'], ['Rotina cheia', 'Exames e retornos organizados pela clínica'], ['Sintomas demoram a ceder', 'Diário de sintomas no check-in'], ['Família não entende', 'Material curto para compartilhar em casa']],
    parceiros: [['Nutricionista', 0.7], ['Educador físico', 1]], escores: 'Escala de sintomas (MRS), sono 0 a 10 e exames', proc: 'exames; ajuste do tratamento; reavaliação de sintomas' },
  { id: 'pele', t: 'Pele e estética', kw: /pele|acne|melasma|dermat|psoria|cabelo|capilar|alopec|estetic|rejuven/, medida: 'incômodo com a pele', nota: true,
    perfil: ['Mulheres de 28 a 50 anos com melasma, que já usaram vários cremes sem resultado estável.', 'Adultos com acne persistente que marcam a pele e evitam fotos.'],
    queixa: ['Manchas que voltam depois de cada tratamento.'], desejo: ['Sair sem maquiagem', 'Se olhar no espelho com tranquilidade'], impacto: ['Autoestima baixa', 'Evita fotos', 'Gasta com produtos que não resolvem'], tentou: ['Cremes por conta própria', 'Procedimentos avulsos', 'Clínicas de estética'], custo: ['Manchas mais profundas', 'Cicatriz', 'Gasto que se repete'],
    nomes: ['Programa Pele em Equilíbrio', 'Método Pele Calma', 'Programa Pele Uniforme'],
    fases: [['Diagnóstico', 'fotos padronizadas e rotina'], ['Preparo', 'acalmar e proteger a pele'], ['Tratamento', 'procedimentos em sequência'], ['Manutenção', 'manter o resultado']],
    micro: 'Na semana 4: pele menos irritada e rotina fácil de seguir.',
    obst: [['Rotina complicada', 'Rotina de 3 passos, manhã e noite'], ['Quer resultado imediato', 'Fotos padronizadas comparadas em cada consulta'], ['Sol', 'Lembrete e orientação de fotoproteção'], ['Troca produto por conta própria', 'Canal para perguntar antes de comprar']],
    parceiros: [['Esteticista ou enfermeira', 1]], escores: 'Fotos padronizadas, nota de incômodo e escala da doença (MASI, DLQI)', proc: 'procedimentos em sequência, conforme indicação; fotos padronizadas' },
];

export const GERAL = { id: 'geral', t: 'Geral', medida: 'sintoma principal', nota: true,
  perfil: ['Adultos de 35 a 60 anos com [condição] há mais de 3 meses, que já tentaram outros tratamentos.'], queixa: [], desejo: ['Voltar à rotina', 'Dormir bem', 'Ter energia', 'Voltar a trabalhar sem limitação'],
  impacto: DOR.impacto, tentou: ['Outros médicos', 'Remédio por conta própria', 'Consultas avulsas', 'Tratamento interrompido'], custo: ['Piora do quadro', 'Mais remédio', 'Afastamento do trabalho', 'Tratamento mais invasivo'],
  nomes: ['Programa Vida em Movimento', 'Método Cuidado Contínuo', 'Programa De Volta à Rotina'], fases: FASES, micro: 'Na semana 3: a primeira melhora que o paciente sente no dia a dia.', obst: OBST,
  parceiros: [['Nutricionista', 0.7], ['Fisioterapeuta', 2]], escores: 'Nota do sintoma principal (0 a 10), sono e uma escala da especialidade', proc: 'exames necessários; reavaliação com nota do sintoma' };

const limpo = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// Descobre o tema pelo modelo escolhido ou pelo que a pessoa já escreveu (o que ela escreveu manda).
export function temaDe(p) {
  for (const parte of [p.paciente.perfil, `${p.paciente.patologias} ${p.problema.queixa}`]) {
    const txt = limpo(parte);
    const achou = TEMAS.map((t) => [t, txt.match(new RegExp(t.kw.source, 'g'))?.length ?? 0]).filter((x) => x[1]).sort((a, b) => b[1] - a[1] || (b[0].id === p.modelo) - (a[0].id === p.modelo))[0];
    if (achou) return achou[0];
  }
  return TEMAS.find((t) => t.id === p.modelo) ?? TEMAS.find((t) => t.kw.test(limpo(p.meta.esp))) ?? GERAL;
}
