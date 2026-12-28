// A conversa: um passo por tela, de 1 a 4 campos (especificação, seção 8).
// Campo: { c: caminho, r: rótulo, tipo, ph: placeholder, un: unidade, opc: opcional }
//   ta texto longo · t texto curto · n número · range · sel · especiais: nicho, pilha, parceiros, dinheiro, custos
const ta = (c, r, ph, x = {}) => ({ c, r, tipo: 'ta', ph, ...x });
const t = (c, r, ph, x = {}) => ({ c, r, tipo: 't', ph, ...x });
const n = (c, r, ph, un, x = {}) => ({ c, r, tipo: 'n', ph, un, ...x });

export const PASSOS = {
  paciente: [
    { id: 'perfil', t: 'Quem é o seu paciente?', diz: 'Vamos começar por quem você trata melhor que os outros. Descreva uma pessoa, não um público.', f: [ta('paciente.perfil', 'Perfil e condição', 'Idade, condição, momento de vida')] },
    { id: 'diferencial', t: 'Em que você é melhor que os outros?', diz: 'Pense nos casos que chegam até você depois de passar por outros médicos.', f: [ta('paciente.patologias', 'As 3 patologias e o seu diferencial', 'O que chega para você depois que outros tentaram e não resolveram?')] },
    { id: 'nicho', t: 'Esse público sustenta um plano?', diz: 'Quatro critérios rápidos. Um bom público marca os quatro.', f: [{ c: 'paciente.nicho', tipo: 'nicho' }] },
    { id: 'dor', t: 'Qual é a dor, e o desejo por trás dela?', diz: 'A queixa é o que ele conta na recepção. O desejo é o que ele quer voltar a viver.', f: [ta('problema.queixa', 'Queixa principal', 'Como ele descreve o problema'), ta('paciente.desejo', 'O desejo, numa frase', 'Voltar a correr, viajar, brincar com os netos')] },
    { id: 'peso', t: 'Quanto isso pesa hoje?', diz: 'Números simples, do seu paciente típico. Eles viram o ponto de partida da melhora.', f: [n('problema.score', 'Nota hoje', '7', 'de 0 a 10'), n('problema.gastoMes', 'Já gasta por mês com o problema', '900', 'R$'), ta('problema.impacto', 'Impacto na rotina', 'O que ele deixou de fazer')] },
    { id: 'tentou', t: 'O que já tentou, e o que custa não tratar?', diz: 'O plano precisa mostrar por que desta vez é diferente.', f: [ta('problema.tentou', 'O que já tentou', 'Tratamentos, remédios, outros médicos'), ta('problema.custo', 'Custo de não tratar', 'O que piora e o que ele perde'), n('problema.perdaMes', 'Perde por mês sem resolver', '600', 'R$', { ajuda: 'Faltas, renda, o que deixa de fazer' })] },
    { id: 'segundo', t: 'Existe um objetivo secundário?', diz: 'Só se fizer sentido. Pode pular.', opc: true, f: [ta('paciente.objetivo2', 'Objetivo secundário', 'Ex.: emagrecer junto com tratar o joelho')] },
    { id: 'agenda', t: 'Quem já está na sua agenda?', diz: 'É para essas pessoas que dá para oferecer o plano já.', opc: true, f: [n('paciente.agendaSemana', 'Pacientes com esse perfil por semana', '5', 'por semana'), ta('paciente.onde', 'Observações', 'De onde eles vêm hoje')] },
  ],
  plano: [
    { id: 'meta', t: 'Qual é a meta, e em quanto tempo?', diz: 'Meta com número e prazo. Nunca cura, nunca garantia.', f: [n('jornada.meses', 'Duração do plano', '4', 'meses'), n('promessa.prazo', 'Prazo da meta', '16', 'semanas'), ta('promessa.resultado', 'A meta, mensurável', 'De X para Y em tantas semanas')] },
    { id: 'nome', t: 'Dê um nome à sua metodologia', diz: 'O nome diz o resultado e para quem é.', f: [t('promessa.nome', 'Nome da metodologia', 'Resultado + público'), ta('promessa.frase', 'A promessa numa frase, como você fala', 'Em X semanas, o nosso objetivo é...'), ta('promessa.secretaria', 'Como a secretária apresenta', 'Aqui no consultório existe uma metodologia chamada...')] },
    { id: 'jornada', t: 'Desenhe a jornada', diz: 'Quantas vezes vocês se veem, e o que muda em cada fase.', f: [n('jornada.consultas', 'Nº de consultas', '5', 'consultas'), t('jornada.intervalo', 'Em que semanas', 'Semanas 0, 2, 6, 10 e 16'), ta('jornada.fases', 'Fases, uma por linha', 'Nome: objetivo')] },
    { id: 'vitoria', t: 'Qual é a primeira vitória?', diz: 'A melhora que ele sente entre a semana 2 e a 4. É ela que segura o paciente.', f: [ta('jornada.micro', 'Primeira vitória', 'Na semana 3: dormir a noite inteira'), ta('jornada.preop', 'Pré e pós-operatório, se houver cirurgia', 'Só se fizer parte do plano', { opc: true })] },
    { id: 'obstaculos', t: 'Cada obstáculo vira um item do plano', diz: 'O que impede o paciente de chegar à meta? Para cada obstáculo, escreva o que você coloca no plano para resolver. Corte o que custa caro e quase não muda o resultado.', f: [{ c: 'pilha.itens', tipo: 'pilha' }] },
    { id: 'garantia', t: 'Garantia e diferenciais', diz: 'A garantia é do processo: o que você faz se ele seguir o combinado e não melhorar.', f: [ta('pilha.garantia', 'Garantia de processo', 'Se fizer os check-ins e não melhorar até a semana 8...', { processo: true }), ta('pilha.bonus', 'Bônus e diferenciais', 'O que ele recebe a mais', { opc: true })] },
  ],
  conexao: [
    { id: 'apresenta', t: 'Quem apresenta o plano, e quando?', diz: 'Você recomenda. O investimento pode ficar com você ou com a sua equipe.', f: [{ c: 'ciclo.fecha', r: 'Quem conduz o investimento', tipo: 'sel', op: [['medico', 'O próprio médico'], ['dupla', 'O médico recomenda e a secretária conduz']] }, t('ciclo.sec', 'Nome da secretária', 'Laura', { se: (p) => p.ciclo.fecha === 'dupla' }), ta('ciclo.quem', 'Quem apresenta e em que momento', 'Na primeira consulta, depois do exame')] },
    { id: 'caminhos', t: 'Os dois caminhos', diz: 'Como fica se ele seguir com consultas soltas, e como fica com o plano.', f: [ta('conexao.caminhos', 'Caminho 1 (atendimento comum) e caminho 2 (o plano)', 'Caminho 1: ...')] },
    { id: 'analogias', t: 'As analogias que você usa', diz: 'Uma boa comparação faz o paciente entender em dez segundos. Fale de caminho e de meta, nunca de garantia de chegada.', f: [ta('conexao.analogias', 'Sua analogia', '“É como um personal trainer...”', { banco: true })] },
    { id: 'renovacao', t: 'Renovação e indicação', diz: 'O cuidado continua depois da última consulta.', f: [ta('ciclo.renovacao', 'Próxima fase ou renovação', 'O que você propõe, e quando'), ta('ciclo.indicacao', 'Depoimento e indicação', 'Quando e como você pede')] },
  ],
  receita: [
    { id: 'faixa', t: 'A faixa de investimento', diz: 'Mexa nos controles e veja o valor mudar. Você fala primeiro o valor-alvo. Para baixar o valor, tire um item do plano: nunca dê desconto no mesmo plano.', f: [{ c: 'calc.mult', r: 'Margem do caso simples sobre o custo', tipo: 'range', min: 1, max: 4, passo: 0.1, fmt: 'x' }, { c: 'calc.alvoPct', r: 'Valor-alvo acima do caso simples', tipo: 'range', min: 0, max: 50, passo: 5, fmt: '%' }, { c: 'dinheiro', tipo: 'dinheiro' }] },
    { id: 'pagamento', t: 'Condições de pagamento', diz: 'A taxa da maquininha já entra na parcela.', nota: 'Taxas variam por operadora. Confirme com a sua e com o seu contador.', f: [n('calc.parcelas', 'Parcelas no cartão', '12', 'vezes'), n('calc.taxa', 'Taxa da maquininha', '12', '%'), n('calc.desc', 'Desconto à vista', '10', '%'), ta('invest.pagamento', 'Formas de pagamento', 'Cartão, à vista, entrada')] },
    { id: 'contrato', t: 'Contrato e primeiros pacientes', diz: 'Combine antes o que acontece se alguém desistir, e o que vale para conhecidos.', nota: 'Contrato com regras de desistência, interrupção e reembolso, revisado por advogado. Nota fiscal: o padrão é uma nota com o valor total; outra forma, só com orientação do contador.', f: [ta('invest.contrato', 'Contrato e nota fiscal', 'O que está escrito no contrato'), ta('invest.primeiros', 'Regra dos primeiros pacientes e conhecidos', 'Valor cheio ou nada; condição especial só com contrapartida')] },
  ],
  entregas: [
    { id: 'entrega', t: 'O que você entrega', diz: 'Tudo o que o paciente recebe de você durante o plano.', f: [ta('entregas.procedimentos', 'Consultas, procedimentos e exames', '5 consultas; 1 procedimento, se indicado; reavaliações')] },
    { id: 'entre', t: 'Entre as consultas', diz: 'Três perguntas, menos de 5 minutos para o paciente. A secretária organiza e você vê só os alertas. Check-in não é consulta: o que for clínico vai para o prontuário.', f: [t('entre.canal', 'Canal', 'WhatsApp do consultório'), t('entre.quando', 'Dia e horário', 'Toda sexta, até 10h'), ta('entre.quem', 'Quem opera o check-in', 'Quem recebe e quem responde'), ta('entre.regra', 'Regras do check-in', 'O que é perguntado e o que não cabe ali')] },
    { id: 'medir', t: 'Como o paciente vê que está melhorando', diz: 'Escolha de 1 a 3 medidas e repita sempre nas mesmas semanas.', f: [ta('metricas.scores', 'Escores e quando medir', 'Dor 0 a 10 nas semanas 0, 8 e 16'), ta('metricas.alertas', 'Sinais de alerta', 'Não respondeu o check-in...'), ta('metricas.acao', 'O que fazer quando um alerta acender', 'Ligação em até 48h')] },
  ],
  parceiros: [
    { id: 'parceiros', t: 'Quem entrega com você?', diz: 'Quem recebe pacientes de você não gasta para captá-los: negocie um valor especial por sessão. Se ninguém entrega com você, siga em frente.', f: [{ c: 'parceiros', tipo: 'parceiros' }] },
    { id: 'pagaparceiros', t: 'Como você paga os parceiros', diz: 'Não prometa ao paciente um número fixo de sessões: a evolução é que define.', f: [ta('parcPag', 'Forma de pagamento', 'Valor especial por sessão, pago no fim do mês contra nota')] },
  ],
  custos: [
    { id: 'tempo', t: 'O valor do seu tempo', diz: 'Já trouxe os valores da sua conta. Ajuste se este plano for diferente.', f: [n('calc.consulta', 'Sua consulta avulsa', '500', 'R$'), n('calc.hora', 'Sua hora', '500', 'R$'), n('calc.minCheck', 'Tempo por check-in semanal', '10', 'minutos')] },
    { id: 'insumos', t: 'Insumos e impostos', diz: 'O que sai do bolso em cada paciente. Se não souber agora, deixe uma estimativa e volte depois.', f: [n('calc.insumos', 'Insumos e procedimentos', '0', 'R$'), n('calc.extras', 'Kit, brindes e exames incluídos', '0', 'R$'), n('calc.imp', 'Impostos sobre o valor', '8', '%')] },
    { id: 'sobra', t: 'Quanto sobra para você', diz: 'Este é o plano em dinheiro, por paciente.', nota: 'O que sobra já inclui o pagamento do seu tempo. Impostos e taxas são estimativas: confira com o seu contador.', f: [{ c: 'custos', tipo: 'custos' }] },
  ],
};
export const totalPassos = Object.values(PASSOS).reduce((s, x) => s + x.length, 0);
export const indiceDoPasso = (bloco, id) => Math.max(0, PASSOS[bloco].findIndex((s) => s.id === id));
