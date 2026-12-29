// A explicação do plano (passo 9 do framework de vendas): metodologia, fases e analogia tirada do
// mundo do paciente. É o que se treina no roleplay do onboarding.
import { daFamilia, pega, perfilDe, tem } from './plano.js';
import { analogiaFalas, caminhoFalado, conteFala, criseFala, diferente, falaCompleta, frase, haTempo, itens, lerFases, minus, nucleo, semSemana } from './motor.js';
import { causasDe } from './balanca.js';

// O que uma boa explicação precisa ter. A chave liga o item às analogias.
export const CHECKLIST = [
  ['simples', 'Falou simples, sem termo técnico'],
  ['diferente', 'Mostrou por que é diferente do que ele já tentou'],
  ['porque', 'Explicou por que o problema acontece, numa linguagem que o paciente entende'],
  ['destino', 'Falou do que ele vai voltar a viver, não de número nem de semanas'],
  ['fases', 'Deu nome à metodologia e mostrou as fases do caminho'],
  ['conjunto', 'Mostrou as causas, e por que tratar uma só não resolve'],
  ['conte', 'Deixou claro que ele pode contar com você, e o que fazer numa crise'],
  ['recaida', 'Avisou que pode ter dia ruim, e que isso faz parte'],
  ['melhora', 'Contou qual é a primeira melhora que vocês vão buscar'],
  ['papel', 'Deixou claro o papel do paciente'],
  ['sentido', 'Fechou com “faz sentido?” e esperou a resposta'],
];

// Analogias pelo mundo do paciente: { id, nome, item: texto }.
export const MUNDOS = [
  { id: 'alarme', t: 'Alarme da casa', porque: 'A dor crônica é como o alarme de uma casa que ficou sensível demais. De tanto tocar, ele dispara quando chove, dispara quando bate um vento. Por isso dói o tempo inteiro, mesmo sem ladrão nenhum.', conjunto: 'Tirar a pilha do alarme dá silêncio por uma noite. A gente vai ver a fiação, os sensores e as janelas, porque são várias coisas fazendo ele disparar.', fases: 'Primeiro a gente desliga o alarme, para o sistema descansar. Depois arruma o que faz ele disparar. E então liga de novo, regulado.', recaida: 'Um dia ele pode apitar com o vento. Não quer dizer que quebrou: a gente ajusta o sensor.', melhora: 'A primeira noite de silêncio vem antes de a casa inteira estar pronta.', papel: 'Eu regulo o alarme, mas quem fecha as janelas todo dia é você.' },
  { id: 'barco', t: 'Viagem de barco', porque: 'Você está há anos no mar sem rumo: gasta combustível, se cansa e não chega.', conjunto: 'Só içar a vela não leva ninguém ao porto. Precisa de vela, leme, mapa e tripulação trabalhando juntos.', fases: 'A gente sai de um ponto e vai para outro: prepara o barco, sai do porto, atravessa e chega onde você quer.', recaida: 'No meio do caminho tem tempestade, venta para lá, venta para cá, e o barco desvia um pouco. O importante é que a gente continua indo para o mesmo destino.', melhora: 'A primeira terra à vista aparece cedo, e é ela que mostra que estamos na rota.', papel: 'Eu traço a rota e fico no barco com você, mas quem rema todo dia é você.' },
  { id: 'futebol', t: 'Futebol', porque: 'Seu corpo está como um time que joga com um a menos: os outros correm por ele, e uma hora todo mundo cansa. A dor é o time pedindo substituição.', conjunto: 'Trocar só o atacante não resolve se a defesa está aberta. A gente vai arrumar o time inteiro.', fases: 'É como voltar de lesão: primeiro o departamento médico, depois a academia, depois o treino com bola, e só então o jogo.', recaida: 'Perder uma partida não tira ninguém do campeonato. A gente ajusta e segue.', melhora: 'O primeiro gol é voltar a treinar sem dor. O campeonato vem depois.', papel: 'Eu sou o técnico e monto o plano de jogo. Quem entra em campo todo dia é você.' },
  { id: 'corrida', t: 'Corrida', porque: 'É como correr com o tênis gasto: cada passo parece normal, mas o impacto vai para onde não devia, até o corpo reclamar.', conjunto: 'Tênis novo sem treino não faz ninguém completar a prova. Precisa do tênis, do treino, do sono e da comida.', fases: 'Ninguém corre 42 km na primeira semana. Primeiro você caminha, depois trota, depois corre, e só então faz a prova.', recaida: 'Tem dia de treino ruim. Quem completa a prova é quem volta no treino seguinte.', melhora: 'Os primeiros 5 km já mudam a sua semana. É por eles que a gente começa.', papel: 'Eu faço a planilha e corro do seu lado, mas as pernas são suas.' },
  { id: 'carro', t: 'Carro e oficina', porque: 'É como o carro desalinhado: você troca o pneu e ele gasta de novo, porque o problema está no alinhamento.', conjunto: 'É como o amortecedor do carro: não adianta só trocar o pneu. A gente vai acertar a suspensão inteira.', fases: 'Primeiro o diagnóstico na oficina, depois o conserto, depois o alinhamento, e por fim a revisão para não quebrar de novo.', recaida: 'Pegar um buraco não estraga a revisão. A gente confere e volta para a estrada.', melhora: 'A primeira coisa que você vai notar é o carro parar de puxar para o lado.', papel: 'Eu cuido da oficina, mas quem dirige todo dia é você.' },
  { id: 'casa', t: 'Casa e obra', porque: 'A dor é a mancha na parede. O problema é o cano que vaza lá dentro.', conjunto: 'Pintar a parede esconde a mancha por um mês. A gente vai consertar o encanamento.', fases: 'É uma reforma: primeiro achar o vazamento, depois consertar, depois refazer a parede, e então cuidar para durar.', recaida: 'Obra tem dia de poeira. Isso não quer dizer que deu errado.', melhora: 'O primeiro sinal é a parede parar de molhar. O acabamento vem depois.', papel: 'Eu sou o engenheiro da obra, mas quem mora na casa e cuida dela é você.' },
  { id: 'viagem', t: 'Viagem e estrada', porque: 'Você está dirigindo há anos com o GPS desatualizado: anda, gasta energia e não chega.', conjunto: 'Encher o tanque não adianta sem saber o caminho. Precisa de rota, carro revisado e companhia.', fases: 'A gente define o destino, traça a rota, faz as paradas certas e chega.', recaida: 'Errar uma saída não muda o destino, só a rota. O GPS recalcula.', melhora: 'A primeira parada é logo ali na frente, e você já vai sentir que saiu do lugar.', papel: 'Eu traço a rota, mas quem segura o volante é você.' },
  { id: 'jardim', t: 'Jardim e roça', porque: 'A folha amarela é o que você vê. O problema está na raiz e na terra.', conjunto: 'Só regar não salva planta em terra ruim. A gente vai cuidar da terra, da água e do sol.', fases: 'Primeiro prepara a terra, depois planta, depois rega e protege, e então colhe.', recaida: 'Uma semana de sol forte não mata o que tem raiz. A gente rega e segue.', melhora: 'O primeiro broto aparece cedo, e é ele que mostra que pegou.', papel: 'Eu sei do que a planta precisa, mas quem rega todo dia é você.' },
  { id: 'cozinha', t: 'Cozinha', porque: 'É como panela de pressão com a válvula entupida: o chiado é só o aviso do que está acontecendo lá dentro.', conjunto: 'Um ingrediente bom não faz o prato sozinho. É a receita inteira, na ordem certa.', fases: 'Primeiro separa os ingredientes, depois prepara a base, depois cozinha no tempo certo, e só então serve.', recaida: 'Queimou um pouco? A gente baixa o fogo e continua. Não joga a panela fora.', melhora: 'O cheiro bom aparece antes de o prato ficar pronto. É a nossa primeira vitória.', papel: 'A receita é minha, mas quem mexe a panela em casa é você.' },
  { id: 'trabalho', t: 'Empresa e trabalho', porque: 'É como uma empresa em que um setor parou e os outros cobrem. Funciona um tempo, até sobrecarregar todo mundo.', conjunto: 'Contratar uma pessoa não arruma um processo quebrado. A gente vai organizar o setor inteiro.', fases: 'É um projeto: diagnóstico, ação, consolidação e autonomia, uma etapa de cada vez.', recaida: 'Um mês ruim não fecha a empresa. A gente olha os números e corrige.', melhora: 'O primeiro resultado costuma aparecer cedo, e é ele que mostra que o caminho está certo.', papel: 'Eu sou o consultor, mas quem executa no dia a dia é você.' },
];
export const analogiasDo = (mundo, item) => { const m = MUNDOS.find((x) => x.id === mundo); return m ? [m[item]].filter(Boolean) : MUNDOS.map((x) => x[item]).filter(Boolean); };

// O mundo do paciente a partir do que ele deixou de fazer e quer de volta.
export function mundoSugerido(p) {
  const t = `${p.problema.deixou} ${p.paciente.desejo} ${perfilDe(p)}`.toLowerCase();
  const r = [['futebol', /bola|futebol|campo|jogar/], ['corrida', /corr|marat|trein|caminh/], ['viagem', /viaj|dirig|estrada/], ['jardim', /jardim|roça|horta|fazenda|neto/], ['cozinha', /cozinh|comer/], ['trabalho', /trabalh|empres/]].find(([, re]) => re.test(t));
  return r?.[0] ?? (/\bdor(es)?\b|dói/i.test(p.problema.queixa) ? 'alarme' : 'barco');
}

// O paciente do roleplay, falado em primeira pessoa. Fictício, montado com o bloco 1.
export function personagem(p) {
  const f = [];
  const falta = [];
  const v = (c, txt, rotulo, passo) => { if (tem(pega(p, c))) f.push(txt(nucleo(pega(p, c)))); else falta.push([rotulo, passo]); };
  if (daFamilia(p)) {
    if (tem(p.problema.queixa)) f.push(falaCompleta(p.problema.queixa.replace(/^["“]|["”]$/g, ''))); else falta.push(['o que a família fala', 'quem']);
    if (tem(p.problema.dor)) f.push(`O que mais assusta a gente: ${falaCompleta(minus(p.problema.dor))}`); else falta.push(['do que a família tem medo', 'vida']);
    if (tem(p.paciente.desejo)) f.push(`O que a gente mais quer: ${falaCompleta(minus(p.paciente.desejo))}`); else falta.push(['o que a família mais quer', 'vida']);
    return { falas: f, falta };
  }
  v('problema.queixa', (s) => `Doutor, ${haTempo(p) ? `faz ${haTempo(p)} que eu convivo com isso: ` : 'o meu problema é este: '}${s.replace(/^doutora?,?\s*/i, '')}.`, 'o problema', 'quem');
  v('problema.deixou', (s) => `Por causa disso eu parei com muita coisa: ${s}.`, 'o que ele deixou de fazer', 'vida');
  v('problema.tentou', (s) => `Eu já tentei ${s}, e não resolveu.`, 'o que já tentou', 'tentou');
  v('paciente.desejo', (s) => `O que eu queria mesmo era ${s}.`, 'o que ele quer de volta', 'vida');
  return { falas: f, falta };
}
// Perguntas para o médico achar a analogia dele, em vez de decorar uma pronta.
export const PERGUNTAS_ANALOGIA = ['Como você explicaria isso para uma criança de 10 anos?', 'Quando um paciente disse “agora eu entendi”, o que você tinha acabado de falar?', 'O que, na casa ou no trabalho do seu paciente, estraga aos poucos se ninguém cuida?', 'O que na vida dele só funciona por etapas?', 'O que acontece se ele tratar só um pedaço do problema?'];
// A explicação serve para responder à objeção antes de ela aparecer.
export function quebras(p) {
  const fases = lerFases(p).length;
  return [
    ['“Já tentei de tudo”', 'Por que o que ele fez não resolveu, e o que muda agora', tem(p.problema.porque), 'paciente', 'tentou'],
    ['“É muito profissional, é muita coisa”', 'As causas que andam juntas: cada um cuida de uma', causasDe(p).length >= 3, 'plano', 'causas'],
    ['“É muito tempo”', 'As etapas, e a primeira melhora logo no começo', fases >= 3 && tem(p.jornada.micro), 'plano', 'caminho'],
    ['“E se não funcionar?”', 'Você não promete resultado: diz que ele pode contar com você e que vão ajustando juntos', !!conteFala(p), 'entregas', 'incluso'],
    ['“Quantas consultas tem?”', 'Quantas ele precisar para ficar bem', !!conteFala(p), 'entregas', 'incluso'],
    ['“E se me der uma crise de madrugada?”', 'O combinado para fora do horário', !!criseFala(p), 'entregas', 'crise'],
    ['“Vou fazer pelo convênio”', 'O que costuma faltar lá, e ele já viveu', tem(p.problema.porque), 'paciente', 'tentou'],
  ].map(([o, r, ok, bloco, passo]) => ({ o, r, ok, bloco, passo }));
}
export const PERGUNTAS_PACIENTE = ['Isso tem cura?', 'Por que não faz só um procedimento e pronto?', 'E se voltar?', 'Quanto tempo até eu melhorar?', 'Quantas consultas tem?', 'E se me der uma crise de madrugada?', 'Por que eu preciso voltar tantas vezes?', 'O que eu já fiz não era a mesma coisa?', 'O que eu vou ter que fazer?'];

// A explicação pronta para falar em voz alta, com a analogia do mundo do paciente.
export function explicacaoFalada(p, mundo) {
  const m = MUNDOS.find((x) => x.id === mundo) ?? MUNDOS.find((x) => x.id === mundoSugerido(p));
  const fases = lerFases(p);
  const F = (falta, passo, bloco = 'plano') => ({ falta, passo, bloco });
  const nome = frase(p.promessa.nome);
  const quer = itens(p.paciente.desejo)[0] ?? '';
  if (daFamilia(p)) return [
    { item: 'porque', t: 'Por que acontece', f: [causasDe(p).length ? `O que a gente precisa cuidar ao mesmo tempo: ${causasDe(p).map(minus).join(', ')}.` : F('as causas que o método trata', 'causas')] },
    { item: 'fases', t: 'A metodologia', f: ['Por isso eu trabalho com uma metodologia, ', nome || F('nome do plano', 'promessa'), '. ', tem(p.promessa.como) ? falaCompleta(p.promessa.como) : F('a explicação em palavras simples', 'explicacao')] },
    { item: 'fases', t: 'O caminho', f: [fases.length ? caminhoFalado(p).replace(/ Tudo isso até você .*$/, '') : F('as etapas', 'caminho')] },
    { item: 'diferente', t: 'A comparação', f: [analogiaFalas(p).join(' ') || F('uma comparação', 'explicacao')] },
    { item: 'conte', t: 'Vocês podem contar comigo', f: [conteFala(p) || F('por onde a família fala com você', 'incluso', 'entregas')] },
    { item: 'conte', t: 'Dúvida, urgência e emergência', f: [criseFala(p) || F('o combinado para uma crise', 'crise', 'entregas')] },
    { item: 'recaida', t: 'Se tiver dia difícil', f: ['Vai ter dia bom e dia ruim. Isso faz parte, e a gente vai ajustando juntos.'] },
    { item: 'sentido', t: 'Feche', f: ['Faz sentido para vocês?'] },
  ];
  return [
    { item: 'porque', t: 'Por que acontece', f: [m.porque] },
    { item: 'fases', t: 'A metodologia', f: ['Por isso aqui eu trabalho com uma metodologia, ', nome ? `${/^(o|a) /i.test(nome) ? '' : 'o '}${nome}` : F('nome do plano', 'promessa'), '. ', tem(p.promessa.como) ? `${frase(p.promessa.como)}.` : F('como o plano resolve', 'explicacao')] },
    { item: 'fases', t: 'O caminho', f: fases.length ? [`${caminhoFalado(p)} `, m.fases] : [F('as etapas', 'caminho'), ' ', m.fases] },
    { item: 'conjunto', t: 'Por que não é uma coisa só', f: [causasDe(p).length ? `São ${causasDe(p).length} causas andando juntas: ${causasDe(p).map(minus).join(', ')}. ` : F('as causas que o método trata', 'causas'), m.conjunto] },
    { item: 'diferente', t: 'Por que desta vez é diferente', f: [`${diferente(p)}.`] },
    { item: 'destino', t: 'Aonde a gente quer chegar', f: ['Eu não prometo cura, prometo me dedicar. O que a gente vai buscar é ', quer ? `a sua vida de volta: ${quer}.` : F('o que ele quer de volta', 'vida', 'paciente')] },
    { item: 'melhora', t: 'A primeira melhora', f: [tem(p.jornada.micro) ? `A primeira coisa que a gente vai buscar é esta: ${minus(semSemana(p.jornada.micro))}. ` : F('a primeira melhora', 'caminho'), m.melhora] },
    { item: 'conte', t: 'Você pode contar comigo', f: [conteFala(p) || F('por onde ele fala com você', 'incluso', 'entregas')] },
    { item: 'conte', t: 'Se der uma crise', f: [criseFala(p) || F('o combinado para uma crise', 'crise', 'entregas')] },
    { item: 'recaida', t: 'Se tiver dia ruim', f: [m.recaida] },
    { item: 'papel', t: 'O seu papel', f: [m.papel] },
    { item: 'sentido', t: 'Feche', f: ['Faz sentido para você?'] },
  ];
}
export const explicacaoTexto = (p, mundo) => explicacaoFalada(p, mundo).map((x) => x.f.map((y) => (typeof y === 'string' ? y : `[preencha: ${y.falta}]`)).join('')).join('\n\n');

// De "plano de acompanhamento" para metodologia: o que falta.
export function metodologia(p) {
  const fases = lerFases(p);
  return [
    ['Tem um nome que diz o resultado', tem(p.promessa.nome) && !/acompanhamento|pacote|consultas|plano/i.test(p.promessa.nome), 'plano', 'promessa'],
    ['Tem 3 ou 4 etapas, com nomes que o paciente entende', fases.length >= 3 && fases.length <= 4, 'plano', 'caminho'],
    ['Cada etapa tem um objetivo', fases.length > 0 && fases.every((x) => x.objetivo), 'plano', 'caminho'],
    ['Tem um mecanismo próprio: as causas que ele trata', causasDe(p).length >= 3, 'plano', 'causas'],
    ['Explica como resolve, em palavras simples', tem(p.promessa.como), 'plano', 'explicacao'],
    ['Diz qual é a primeira melhora', tem(p.jornada.micro), 'plano', 'caminho'],
    ['Tem uma analogia', tem(p.conexao.analogias), 'plano', 'explicacao'],
  ].map(([t, ok, bloco, passo]) => ({ t, ok, bloco, passo }));
}
