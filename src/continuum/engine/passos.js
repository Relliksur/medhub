// A conversa: perguntas abertas e bem específicas, uma tela por assunto. A pessoa responde com as
// palavras dela e o motor organiza (nucleo e itens, em motor.js) para o roteiro e o documento.
// Decisão do dono: nada de listas de opções para somar embaixo da resposta, porque atrapalham escrever.
// Quem trava abre um exemplo de resposta (`ex`, montado em engine/repertorio.js).
// Só entra aqui o que define o PRODUTO. Técnica de consulta e fechamento é do roteiro.
// Passo: `t` e `diz` podem ser função do plano, para a pergunta falar da patologia escolhida.
// Campo: { c: caminho, r: rótulo, tipo, ph: placeholder, un: unidade, opc: opcional, ex: tem exemplo }
//   ta texto longo · t texto curto · n número · especiais: pats, retrato, nicho, cuidado, parceiros, procs, custos, preco, dinheiro
import { patDe } from './plano.js';
const ta = (c, r, ph, x = {}) => ({ c, r, tipo: 'ta', ph, ...x });
const t = (c, r, ph, x = {}) => ({ c, r, tipo: 't', ph, ...x });
const n = (c, r, ph, un, x = {}) => ({ c, r, tipo: 'n', ph, un, ...x });
const EX = { ex: true };
const S = { simples: true };
const isso = (p) => patDe(p) || 'esse problema';
const meses = (p) => { const m = p.jornada.meses || '6'; return `${m} ${m === '1' ? 'mês' : 'meses'}`; };
export const texto = (v, p) => (typeof v === 'function' ? v(p) : v);

export const PASSOS = {
  patologia: [
    { id: 'patologia', t: 'Quais patologias este plano vai tratar?', diz: 'De uma a quatro, que você trata do mesmo jeito. Se o tratamento muda muito de uma para outra, faça um plano para cada.', f: [{ c: 'pats', tipo: 'pats' }] },
    { id: 'diferencial', t: (p) => `Por que alguém com ${isso(p)} deveria tratar com você?`, diz: 'Conte o que você faz nesses casos que os outros não fazem: como avalia, como trata, como acompanha.', f: [ta('paciente.patologias', 'O que você faz de diferente', 'Escreva como contaria para um colega', EX)] },
  ],
  paciente: [
    { id: 'quem', t: 'Quem é esse paciente?', diz: 'Descreva como se ele tivesse acabado de sair do seu consultório: a idade, no que trabalha, como é a família, em que momento da vida está.', f: [ta('paciente.quem', 'O paciente típico', 'Mulheres de 40 a 60 anos, que...', EX)] },
    { id: 'problema', t: 'O que ele fala quando senta na sua frente?', diz: 'Com as palavras dele, não com o diagnóstico. E há quanto tempo ele vive com isso.', f: [ta('problema.queixa', 'O problema, na voz do paciente', 'Doutor, eu...', EX), t('problema.tempo', 'Há quanto tempo ele convive com isso', '5 anos')] },
    { id: 'tentou', t: 'O que ele já tentou, e por que continua com o problema?', diz: 'Remédio, fisioterapia, outros médicos, o que fez por conta própria. E o que faltou: onde o tratamento comum ou o convênio costuma falhar nesses casos.', f: [ta('problema.tentou', 'O que já tentou', 'Já fez...', EX), ta('problema.porque', 'Por que não resolveu', 'O que faltou, onde o convênio falha', EX)] },
    { id: 'vida', t: (p) => `O que ${isso(p)} ${p.pats.filter((x) => x.trim()).length > 1 ? 'impedem' : 'impede'} ele de fazer, e o que mais dói nisso?`, diz: 'Primeiro o que ele parou de viver. Depois a dor que não é do corpo: o medo, a vergonha, a culpa. Quem quer emagrecer pode sofrer por não usar a roupa que gosta ou por não conseguir engravidar.', f: [ta('problema.deixou', 'O que ele deixou de fazer', 'Jogar bola, viajar, pegar o filho no colo', EX), ta('problema.dor', 'O que mais dói nele, além do corpo', 'O que ele conta com vergonha, ou só no fim da consulta', EX)] },
    { id: 'desejo', t: 'Se o problema sumisse amanhã, o que ele faria primeiro?', diz: 'É isso que ele compra. O trato com o paciente nasce desta resposta.', f: [ta('paciente.desejo', 'O que ele quer voltar a viver', 'Voltar a jogar bola no domingo', EX)] },
    { id: 'retrato', t: 'Este é o seu paciente', diz: 'Montei com as suas respostas. Confira se é ele mesmo, e se esse público sustenta um plano.', f: [{ c: 'retrato', tipo: 'retrato' }, { c: 'paciente.nicho', tipo: 'nicho' }] },
  ],
  plano: [
    { id: 'duracao', t: 'Quanto tempo dura este plano?', diz: 'Um plano de cada vez. Se você quer ter um de 3 e um de 6 meses, monte primeiro um deles. No fim, um botão cria o outro com as sessões já ajustadas.', f: [{ c: 'jornada.meses', tipo: 'duracao' }] },
    { id: 'procs', t: (p) => `Quais procedimentos são indicados para ${isso(p)}?`, diz: 'Os que você pode incluir neste plano, e o que espera de cada um. Se não houver nenhum, siga em frente.', f: [{ c: 'procs', tipo: 'cuidado' }] },
    { id: 'profissionais', t: 'Quais profissionais ajudam esse paciente a melhorar?', diz: 'Fisioterapia, nutrição, psicologia, educação física. Diga o resultado que você espera de cada um. As sessões e o valor ficam no bloco Parceiros.', f: [{ c: 'parceiros', tipo: 'cuidado' }, ta('trat.casa', 'E o que o próprio paciente precisa fazer em casa?', 'Exercício, sono, alimentação, medicação', { ...EX, opc: true })] },
    { id: 'casos', t: 'Como você reconhece um caso simples e um caso complexo?', diz: 'O complexo pede mais sessões, mais procedimento e mais de você. É essa diferença que vai definir a sua faixa de valor.', f: [ta('trat.simples', 'O caso simples', 'Como ele chega, e o que costuma bastar', EX), ta('trat.complexo', 'O caso complexo', 'O que faz você pensar: esse vai dar trabalho', EX)] },
    { id: 'explicacao', t: 'Como você explica esse tratamento para o paciente?', diz: 'Primeiro o que está por trás do problema. O Protocolo Vida Sem Dor, do Dr. Adriano, por exemplo, trata 8 causas da dor. Depois, como você resolve, sem termo técnico.', f: [ta('promessa.causas', 'O que causa ou mantém o problema, de 3 a 8 coisas', 'Sono, alimentação, parte mecânica', EX), ta('promessa.como', 'Como você resolve', 'Primeiro a gente... depois...', S), ta('conexao.analogias', 'Uma comparação que faz ele entender', 'É como o alarme de uma casa que ficou sensível demais...', { ...S, banco: true, opc: true })] },
    { id: 'caminho', t: 'Qual é o caminho, do primeiro dia até ele ficar bem?', diz: 'Primeiro a gente faz isso, depois aquilo. Sem semana marcada, porque cada paciente tem o seu tempo.', f: [ta('jornada.fases', 'As etapas, uma por linha', 'Acalmar: tirar o que mais incomoda'), ta('jornada.micro', 'O que ele sente melhorar primeiro', 'Dormir a noite inteira')] },
    { id: 'promessa', t: 'Como o plano se chama, e qual é o trato com o paciente?', diz: 'O nome é o que ele repete em casa. O trato é a sua promessa, sobre a vida dele: “quando você pegar o seu neto no colo, sem dor, me manda uma foto”. Sem número, sem prazo e sem garantia.', f: [t('promessa.nome', 'Nome do plano', 'Resultado + público'), ta('promessa.frase', 'O trato, como você fala', 'Quando você..., vai me mandar uma foto. Temos um trato?', S)] },
  ],
  entregas: [
    { id: 'canal', t: 'Como o paciente fala com você entre as consultas?', diz: 'É aqui que ele sente que pode contar com você. O canal, o horário em que tem gente respondendo, e como você diz isso para ele.', f: [t('entre.canal', 'Por onde', 'WhatsApp do consultório'), t('entre.horario', 'Dias e horários em que a equipe responde', 'Segunda a sexta, das 8h às 18h'), ta('entre.conte', 'Como você diz que ele pode contar com você', 'Nesses meses, você pode contar comigo para...', S)] },
    { id: 'checkin', t: 'Como funciona o check-in da semana?', diz: 'Normalmente é a secretária que procura o paciente. Defina o dia, o que ela pergunta e como a resposta chega até você.', f: [t('entre.quem', 'Quem faz', 'A secretária'), t('entre.quando', 'Dia e horário', 'Toda sexta, até 10h'), ta('entre.regra', 'O que ela pergunta', 'Como está a dor, o sono, se seguiu o combinado'), ta('entre.leva', 'O que ela leva para você, e como você responde', 'Resume os áudios e passa só o que mudou; você responde por áudio')] },
    { id: 'crise', t: 'E se der uma crise fora do horário?', diz: 'Escreva como você fala para o paciente. As quatro respostas viram a sua fala no roteiro e na folha dele. Deixe claro que mensagem não é atendimento de emergência.', f: [ta('crise.avisa', 'O que ele faz na hora', 'Manda mensagem no WhatsApp do consultório', S), ta('crise.responde', 'Quem responde, e em quanto tempo', 'A equipe te responde em até...', S), ta('crise.ps', 'Quando ir direto ao pronto-socorro', 'Se for forte demais ou diferente...', S), ta('crise.depois', 'O que acontece no dia seguinte', 'Eu falo com você e, se precisar, antecipo o retorno', S)] },
  ],
  parceiros: [
    { id: 'equipe', t: (p) => `Quantas sessões entram no plano de ${meses(p)}?`, diz: (p) => `Para cada profissional: quantas sessões em ${meses(p)} no caso simples, quantas no complexo, e quanto você paga por sessão. Pode ser estimativa. Quem recebe pacientes de você não gasta para captá-los: negocie.`, f: [{ c: 'parceiros', tipo: 'parceiros' }, ta('parcPag', 'Como você paga', 'No fim do mês, contra nota, pelas sessões feitas', { opc: true })] },
  ],
  custos: [
    { id: 'seutempo', t: (p) => `Quanto do seu tempo entra em ${meses(p)}?`, diz: 'O seu honorário também é custo do plano: ele é pago antes do lucro. O número de consultas é só para esta conta. Para o paciente, são quantas ele precisar.', f: [n('jornada.consultas', 'Consultas no caso simples', '6', 'consultas'), n('jornada.consultasC', 'Consultas no caso complexo', '9', 'consultas'), n('calc.consulta', 'Quanto vale a sua consulta', '500', 'R$'), n('calc.hora', 'Quanto vale a sua hora', '500', 'R$'), n('calc.minCheck', 'Seu tempo por check-in da semana', '3', 'minutos')] },
    { id: 'insumos', t: 'Quanto custam os procedimentos?', diz: 'Já trouxe os que você colocou no Plano. Quantos em cada caso, e quanto você gasta de material em cada um.', f: [{ c: 'procs', tipo: 'procs' }] },
    { id: 'outros', t: 'O que mais sai do bolso?', diz: 'Hospital, medicação, locomoção, material, exame, anestesista. Some uma linha para cada custo, por paciente.', f: [{ c: 'custos', tipo: 'custos' }, n('calc.imp', 'Impostos sobre o valor', '8', '%')] },
  ],
  receita: [
    { id: 'preco', t: (p) => `Quanto vai custar o plano de ${meses(p)}?`, diz: 'Escolha a margem. Ela e o custo definem o valor do plano. É o seu lucro depois de pagar tudo, inclusive o seu honorário, e a gordura para quando um caso complica.', f: [{ c: 'preco', tipo: 'preco' }] },
    { id: 'pagamento', t: 'Como o paciente paga?', diz: 'A taxa da maquininha já entra na parcela, então o parcelado não diminui o que você recebe.', nota: 'Taxas variam por operadora. Confirme com a sua e com o seu contador.', f: [n('calc.parcelas', 'Parcelas no cartão', '12', 'vezes'), n('calc.taxa', 'Taxa da maquininha', '12', '%'), n('calc.desc', 'Desconto à vista', '10', '%'), { c: 'dinheiro', tipo: 'dinheiro' }] },
  ],
};
export const totalPassos = Object.values(PASSOS).reduce((s, x) => s + x.length, 0);
export const indiceDoPasso = (bloco, id) => Math.max(0, PASSOS[bloco].findIndex((s) => s.id === id));
