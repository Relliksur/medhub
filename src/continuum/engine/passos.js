// A conversa: perguntas abertas e bem específicas, uma tela por assunto. A pessoa responde com as
// palavras dela e o motor organiza (nucleo e itens, em motor.js) para o roteiro e o documento.
// Decisão do dono: nada de listas de opções para somar embaixo da resposta, porque atrapalham escrever.
// Escolha só para fato (quem decide, onde atende). Quem trava abre um exemplo (engine/repertorio.js).
// Nenhuma resposta é pedida duas vezes: se já foi dita, o sistema reaproveita. Antes de somar uma
// pergunta, confira se ela não repete outra. Só entra aqui o que define o PRODUTO; técnica é do roteiro.
// Passo: `t` e `diz` podem ser função do plano, para a pergunta falar da patologia e da família.
// Campo: { c: caminho, r: rótulo (ou função), tipo, ph, un: unidade, opc: opcional, ex: tem exemplo, se: só aparece se }
//   ta texto longo · t texto curto · n número · escolha · listas e controles próprios (partes/Campos.jsx)
import { atendeEmCasa, daFamilia, ONDE, patDe, pega, tem } from './plano.js';
const ta = (c, r, ph, x = {}) => ({ c, r, tipo: 'ta', ph, ...x });
const t = (c, r, ph, x = {}) => ({ c, r, tipo: 't', ph, ...x });
const n = (c, r, ph, un, x = {}) => ({ c, r, tipo: 'n', ph, un, ...x });
const EX = { ex: true };
const S = { simples: true };
const isso = (p) => patDe(p) || 'esse problema';
const meses = (p) => { const m = p.jornada.meses || '6'; return `${m} ${m === '1' ? 'mês' : 'meses'}`; };
// paciente ou família: a mesma pergunta, para quem ouve e decide
const F = (fam, pac) => (p) => (daFamilia(p) ? fam : pac);
// resposta de uma pergunta que saiu: continua à vista para quem já tinha escrito
const antigo = (c, r) => ta(c, r, '', { opc: true, se: (p) => tem(pega(p, c)) });
export const texto = (v, p) => (typeof v === 'function' ? v(p) : v);

export const PASSOS = {
  patologia: [
    { id: 'patologia', t: 'O que este plano vai tratar?', diz: 'De uma a quatro patologias que você trata do mesmo jeito. Também pode ser um momento, como a recuperação depois de uma cirurgia ou de uma internação.', f: [
      { c: 'pats', tipo: 'pats' },
      { c: 'paciente.decide', r: 'Quem ouve a explicação e decide?', tipo: 'escolha', op: [['paciente', 'O próprio paciente'], ['familia', 'A família']] },
      { c: 'paciente.onde', r: 'Onde você atende?', tipo: 'escolha', varias: true, op: ONDE }] },
    { id: 'historia', t: 'Conte de um paciente que ficou muito bem com você.', diz: 'Sem o nome dele. Como chegou, o que você fez e como ele está hoje. É da história que sai o seu diferencial, melhor do que de qualquer pergunta direta.', f: [
      ta('paciente.historia', 'A história', 'Ele chegou...', EX),
      ta('paciente.patologias', 'O que você fez por ele que outro médico não faria', 'O que você avalia, faz ou acompanha que os outros pulam', EX)] },
  ],
  paciente: [
    { id: 'quem', t: 'Quem é esse paciente, e o que você ouve na primeira conversa?', diz: F('Descreva o paciente e quem decide por ele. Depois, o que a família fala, com as palavras dela.', 'Descreva como se ele tivesse acabado de sair da sua sala: idade, trabalho, família. Depois, o que ele fala, com as palavras dele e não com o diagnóstico.'), f: [
      ta('paciente.quem', 'O paciente típico', 'Mulheres de 40 a 60 anos, que...', EX),
      ta('problema.queixa', F('O que a família fala', 'O que ele fala'), 'Doutor, eu...', EX),
      t('problema.tempo', 'Há quanto tempo isso acontece', '5 anos'),
      { c: 'paciente.nicho', r: 'Esse público sustenta um plano?', tipo: 'nicho' }] },
    { id: 'tentou', t: F('O que a família já tentou, e o que faltou?', 'O que ele já tentou, e o que faltou?'), diz: 'Remédio, outros médicos, pronto-socorro, o que fizeram por conta própria. E onde isso falhou.', f: [
      ta('problema.tentou', 'O que já tentou', 'Já fez...', EX),
      ta('problema.porque', 'O que faltou', 'Onde o tratamento comum ou o convênio falha', EX)] },
    { id: 'vida', t: (p) => (daFamilia(p) ? 'O que mudou na vida dessa família, e o que ela mais quer agora?' : `O que ${isso(p)} tirou da vida dele, e o que ele mais quer de volta?`), diz: 'Três respostas diferentes: o que parou de acontecer, do que essa pessoa tem medo, e o que ela faria primeiro se o problema sumisse.', f: [
      ta('problema.deixou', F('O que a família deixou de viver', 'O que ele deixou de viver'), 'Jogar bola, viajar, pegar o filho no colo', EX),
      ta('problema.dor', F('Do que a família mais tem medo', 'Do que ele mais tem medo'), 'O que só aparece no fim da consulta', EX),
      ta('paciente.desejo', F('O que a família mais quer', 'O que ele quer voltar a viver'), 'Voltar a jogar bola no domingo', EX)] },
  ],
  plano: [
    { id: 'causas', t: 'O que está por trás do problema, e o que você faz com cada coisa?', diz: 'De 3 a 8 causas, uma por linha. Ao lado, o que o seu plano faz com ela. Esta é a sua metodologia: o que os outros tratam em pedaços, você trata junto.', f: [{ c: 'causas', tipo: 'causas' }] },
    { id: 'caminho', t: 'Qual é o caminho, do primeiro dia até o fim do plano?', diz: 'As etapas, na ordem em que você faz. Pense no porquê dessa ordem: o que dá errado se inverter? Sem semana marcada.', f: [
      ta('jornada.fases', 'As etapas, uma por linha', 'Acalmar: tirar o que mais incomoda'),
      ta('jornada.micro', 'O que melhora primeiro', F('A família dorme tranquila, porque sabe o que fazer', 'Dormir a noite inteira'), { opc: true }),
      ta('ciclo.renovacao', 'E quando o plano acaba?', 'Reavaliação, manutenção, alta')] },
    { id: 'explicacao', t: 'Como você explicaria esse plano para alguém da sua família?', diz: 'Em duas ou três frases, sem palavra de médico. Depois, uma comparação com alguma coisa da vida dele.', f: [
      ta('promessa.como', 'A explicação', 'Primeiro a gente... depois...', S),
      ta('conexao.analogias', 'A comparação', 'É como fazer uma viagem...', { ...S, banco: true, opc: true })] },
    { id: 'promessa', t: 'Quanto tempo dura, como se chama e qual é o trato?', diz: F('O trato é o que você assume com a família: que ela não vai passar por isso sozinha. Sem número, sem prazo e sem garantia.', 'O trato é sobre a vida dele: “quando você pegar o seu neto no colo, sem dor, me manda uma foto”. Sem número, sem prazo e sem garantia.'), f: [
      { c: 'jornada.meses', tipo: 'duracao' },
      t('promessa.nome', 'Nome do plano', 'Resultado + público'),
      ta('promessa.frase', 'O trato, como você fala', F('Vocês não vão passar por isso sozinhos...', 'Quando você..., vai me mandar uma foto. Temos um trato?'), S)] },
  ],
  entregas: [
    { id: 'incluso', t: 'O que está incluído no plano, da consulta ao dia a dia?', diz: 'O que você faz e como vocês se falam toda semana. Os profissionais e os procedimentos ficam para o próximo bloco.', f: [
      ta('entregas.inclui', 'O que você entrega, um por linha', 'Visita em casa: exame completo e conversa com a família'),
      t('entre.canal', 'Por onde vocês se falam', 'WhatsApp do consultório'),
      t('entre.quem', 'Quem faz o check-in da semana', 'A secretária, ou você'),
      t('entre.quando', 'Dia e horário do check-in', 'Toda sexta, até 10h'),
      ta('entre.regra', 'O que essa pessoa pergunta, e o que chega até você', 'Como está a dor, o sono... Ela resume, e você responde por áudio'),
      ta('trat.casa', 'O que o paciente faz em casa', 'Exercício, sono, alimentação, medicação', { ...EX, opc: true }),
      antigo('entre.leva', 'O que chega até você'), antigo('entre.conte', 'Como você diz que ele pode contar com você')] },
    { id: 'crise', t: 'Mensagem, ligação ou emergência: qual é o combinado?', diz: 'Escreva como você fala. Isso vai para a folha do paciente. Só ofereça o que você consegue cumprir, inclusive de madrugada.', f: [
      ta('crise.msg', 'Quando mandar mensagem, e até quando vem a resposta', 'Dúvida do dia a dia, manda mensagem...', S),
      ta('crise.avisa', 'Quando ligar', 'Se der uma crise, liga...', S),
      ta('crise.responde', 'Quem atende quando você não pode', 'Em plantão, férias ou de madrugada', S),
      ta('crise.ps', 'Quando é emergência', 'Chama o SAMU, no 192, e depois me avisa', S),
      t('entre.horario', 'Dias e horários em que tem alguém respondendo', 'Segunda a sexta, das 8h às 18h'),
      antigo('crise.depois', 'O que acontece no dia seguinte')] },
  ],
  parceiros: [
    { id: 'casos', t: 'Como você reconhece um caso simples e um caso complexo?', diz: 'O complexo pede mais sessões e mais de você. É essa diferença que cria a sua faixa de valor.', f: [
      ta('trat.simples', 'O caso simples', 'Como ele chega, e o que costuma bastar', EX),
      ta('trat.complexo', 'O caso complexo', 'O que faz você pensar: esse vai dar trabalho', EX),
      ta('trat.muda', 'E se um caso simples complicar no meio do plano?', 'Eu reavalio o plano e o valor com o paciente...')] },
    { id: 'equipe', t: (p) => `Quem e o que entra no plano de ${meses(p)}?`, diz: (p) => `Quantas sessões em ${meses(p)} no caso simples e no complexo, e quanto você paga por cada uma. Quem recebe pacientes de você não gasta para captá-los: negocie. Se for só você, siga em frente.`, f: [
      { c: 'parceiros', r: 'Profissionais', tipo: 'parceiros' }, { c: 'procs', r: 'Procedimentos e exames', tipo: 'procs' }, antigo('parcPag', 'Como você paga')] },
  ],
  custos: [
    { id: 'seutempo', t: (p) => `Quanto custa entregar ${meses(p)} de plano?`, diz: 'O seu honorário também é custo: ele é pago antes do lucro. O número de consultas é só para esta conta. Para o paciente, são quantas ele precisar.', f: [
      n('jornada.consultas', 'Consultas no caso simples', '6', 'consultas'), n('jornada.consultasC', 'Consultas no caso complexo', '9', 'consultas'), n('calc.consulta', 'Quanto vale a sua consulta', '500', 'R$'), n('calc.hora', 'Quanto vale a sua hora', '500', 'R$'),
      n('calc.minCheck', 'Seu tempo por paciente, por semana, com prontuário e recados', '3', 'minutos'), n('calc.desloc', 'Ida e volta de cada visita', '60', 'minutos', { se: atendeEmCasa, opc: true }), n('calc.imp', 'Impostos sobre o que você recebe', '8', '%'),
      { c: 'custos', r: 'O que mais sai do bolso, por paciente', tipo: 'custos' }] },
  ],
  receita: [
    { id: 'preco', t: (p) => `Quanto vai custar o plano de ${meses(p)}?`, diz: 'O seu honorário já está no custo. A margem é o que sobra além dele, para o consultório e para imprevisto. Pode ser zero. O desconto à vista e os impostos já entram na conta e não comem a margem.', f: [{ c: 'preco', tipo: 'preco' }] },
    { id: 'pagamento', t: 'Como a pessoa paga?', diz: 'A taxa do cartão já entra na parcela, então o parcelado não diminui o que você recebe.', nota: 'Taxas variam por operadora e pelo número de parcelas. Confirme com a sua e com o seu contador.', f: [n('calc.parcelas', 'Parcelas no cartão', '12', 'vezes'), n('calc.taxa', 'Taxa do cartão nesse parcelamento', '12', '%'), { c: 'dinheiro', tipo: 'dinheiro' }] },
  ],
};
export const totalPassos = Object.values(PASSOS).reduce((s, x) => s + x.length, 0);
export const indiceDoPasso = (bloco, id) => Math.max(0, PASSOS[bloco].findIndex((s) => s.id === id));

// O que ficou em branco: [{ bloco, passo, r }]. Bloco concluído não quer dizer bloco completo.
const vazio = (p, f) => !f.opc && (!f.se || f.se(p)) && ['ta', 't', 'n', 'escolha'].includes(f.tipo) && !tem(pega(p, f.c));
export const vazioNoPasso = (p, s) => s.f.some((f) => vazio(p, f));
// Fora da lista o que a pessoa dispensou: `todas` traz também as dispensadas.
export const pendencias = (p, todas) => Object.entries(PASSOS).flatMap(([bloco, l]) => l.flatMap((s) => s.f.filter((f) => vazio(p, f)).map((f) => ({ id: `vazio:${f.c}`, bloco, passo: s.id, r: texto(f.r, p) })))).filter((x) => todas || !(p.recusados.includes(x.id) || (x.id === 'vazio:trat.muda' && p.recusados.includes('complicar'))));
