// A "inteligência" do Continuum: a partir do que já foi respondido, propõe os próximos textos,
// comenta cada resposta, monta a linha do tempo, o roteiro e o diagnóstico do plano.
// Tudo por regra, sem serviço externo: não custa por uso e responde na hora.
import { atendeEmCasa, avisoCFM, avisoNome, avisoTecnico, avisoTrato, BLOCOS, brl, brl2, calcular, daFamilia, dec1, INDICADORES, num, patDe, pega, perfilDe, r997, raioX, RETENCAO, tem, VAZIO, noHonorario, slug } from './plano.js';
import { temaDe } from './temas.js';
import { causasDe, economias, valorPercebido } from './balanca.js';

// Acentos que quase todo mundo pula ao digitar rápido. Só palavra sem outra leitura.
const ACENTO = { fonoaudiologo: 'fonoaudiólogo', fonoaudiologa: 'fonoaudióloga', psicologo: 'psicólogo', psicologa: 'psicóloga', medico: 'médico', medicos: 'médicos', medica: 'médica', familia: 'família', familias: 'famílias', familair: 'familiar', limpino: 'limpinho', multidiciplinar: 'multidisciplinar', disponivel: 'disponível', hospitalizacao: 'hospitalização', duvida: 'dúvida', duvidas: 'dúvidas', traquiostomia: 'traqueostomia', traqueostomia: 'traqueostomia', canula: 'cânula', estomago: 'estômago', mecanica: 'mecânica', delirio: 'delírio', fisico: 'físico', respiracao: 'respiração', medicacao: 'medicação', alimentacao: 'alimentação', orientacao: 'orientação', orientacoes: 'orientações', avaliacao: 'avaliação', reabilitacao: 'reabilitação', internacao: 'internação', convenio: 'convênio', clinica: 'clínica', consultorio: 'consultório', nao: 'não', voce: 'você', voces: 'vocês', tambem: 'também', proximo: 'próximo', dificil: 'difícil', organica: 'orgânica', lucido: 'lúcido', horario: 'horário', horarios: 'horários', remedio: 'remédio', remedios: 'remédios', exercicio: 'exercício', exercicios: 'exercícios' };
export const acentos = (s) => String(s ?? '').replace(/[a-zA-Zà-úÀ-Ú]+/g, (w) => { const t = ACENTO[w.toLowerCase()]; return !t ? w : w[0] === w[0].toUpperCase() ? t[0].toUpperCase() + t.slice(1) : t; }).replace(/ e ?\/? ?ou /g, ' ou ').replace(/ {2,}/g, ' ').replace(/ ([,.;:!?])/g, '$1');
export const frase = (s) => String(s ?? '').trim().replace(/[.;,\s]+$/, '');
// minúscula na primeira letra, sem estragar siglas ("IMC alto" continua igual)
export const minus = (s) => { const v = frase(s); return v && !/^[A-ZÀ-Ú]{2}/.test(v) ? v[0].toLowerCase() + v.slice(1) : v; };
export const maius = (s) => { const v = String(s ?? '').trim(); return v ? v[0].toUpperCase() + v.slice(1) : v; };
// Planos antigos traziam "Na semana 3: dormir bem". O plano não marca semana: fica só a melhora.
export const semSemana = (s) => maius(frase(String(s ?? '').replace(/^\s*(na\s+)?semana\s+\d+[^:]{0,24}:\s*/i, '')));
const lista = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} e ${a.at(-1)}` : a[0] ?? '');
const doutor = (p) => { const m = p.meta.medico.trim(); return !m ? '' : /^dr/i.test(m) ? m : `Dr(a). ${m}`; };

const infinitivo = (s) => /^(se |me )?([a-zà-ú]*(ar|er|ir)|(re|com|pro)?p[oô]r)(?![a-zà-ú])/.test(s);

// ---------- ler resposta aberta ----------
// A pessoa escreve do jeito dela ("Ela já fez dieta, tomou remédio. Gastou anos nisso."). Aqui sai o miolo
// que cabe numa fala: "dieta, tomou remédio". Quando a resposta é longa demais para encaixar, o roteiro
// deixa o espaço entre parênteses e mostra a resposta inteira como lembrete.
const COMECO = [
  /^["“”']+/, /^(normalmente|geralmente|quase sempre|a maioria( deles| delas)?|em geral|hoje em dia|hoje|muitas vezes)[, ]+/i,
  /^(ele|ela|eles|elas|o paciente|a paciente|os pacientes|as pacientes)\s+/i,
  /^(já\s+)?(tentou|tentaram|fez|fizeram)\s+/i, /^(deixou|deixaram|parou|pararam) de\s+/i, /^não (consegue|conseguem|pode|podem)( mais)?\s+/i,
  /^(quer|querem|queria|queriam|gostaria|gostariam|sonha|sonham|deseja|desejam|precisa|precisam)( em| de)?\s+/i, /^(é|são|seria)\s+/i,
];
export function nucleo(v) {
  let x = String(v ?? '').trim().split(/(?<=[a-zà-ú\d"”])[.!?](?:\s|$)|\n/)[0];
  for (let i = 0; i < 2; i++) for (const re of COMECO) x = x.replace(re, '');
  return minus(x);
}
// Cabe no meio de uma fala? Curta, e sem outro sujeito no meio.
const cabe = (v) => { const x = nucleo(v); return x.length > 2 && x.length <= 120 && !/\b(ele|ela|eles|elas|doutor|doutora)\b/i.test(x); };
// "voltar a treinar, dormir bem e brincar com os filhos" vira três itens; o "e" só separa se vier outro verbo.
export const itens = (v) => nucleo(v).split(/,\s*|;\s*|\s+e\s+(?=(?:se |me )?[a-zà-ú]*(?:ar|er|ir)\b)/).map((x) => frase(x.replace(/^e\s+/, ''))).filter(Boolean);
export const haTempo = (p) => nucleo(p.problema.tempo).replace(/^(há|ha|faz)\s+/i, '');
// "deixou de jogar bola" quando a resposta começa com verbo; senão, "sente falta de: ..."
// "jogar bola, treinar" vira "jogar bola e treinar"; se a pessoa já escreveu o "e", fica como está
const comE = (txt) => (/ e [^,]*$/.test(txt) ? txt : lista(txt.split(', ')));
const deixouDe = (t) => { const txt = comE(t); return infinitivo(txt) ? `deixou de ${txt}` : `sente falta de: ${txt}`; };
const duracao = (p) => { const m = Math.max(1, num(p.jornada.meses)); return `${dec1(m)} ${m > 1 ? 'meses' : 'mês'}`; };
const primeiroDesejo = (p) => (cabe(p.paciente.desejo) || itens(p.paciente.desejo)[0]?.length < 90 ? itens(p.paciente.desejo)[0] ?? '' : '');
// A fala do médico sobre a crise: mensagem, ligação, quem cobre e emergência, na ordem de gravidade.
export const criseFala = (p) => ['msg', 'avisa', 'responde', 'ps', 'depois'].map((k) => falaCompleta(maius(p.crise[k]))).filter(Boolean).join(' ');

// ---------- o trato ----------
// A promessa do plano é um trato sobre a vida do paciente, nunca número, prazo ou garantia.
const SUBJ = { fazer: 'fizer', ir: 'for', ser: 'for', ter: 'tiver', estar: 'estiver', poder: 'puder', ver: 'vir', trazer: 'trouxer', dizer: 'disser', querer: 'quiser', vir: 'vier', saber: 'souber', manter: 'mantiver', pôr: 'puser' };
// "ir à praia e fazer trilha" vira "for à praia e fizer trilha": como se fala depois de "quando você"
export const quandoVoce = (t) => { const x = minus(t); return !x ? 'voltar a fazer o que mais gosta' : infinitivo(x) ? x.replace(/(^| e )([a-zà-ú]+)(?= |$)/g, (o, a, v) => (SUBJ[v] ? a + SUBJ[v] : o)) : `tiver ${x}`; };
const eDor = (p) => temaDe(p).medida === 'dor' || /\bdor(es)?\b|dói/i.test(p.problema.queixa);
// O trato pede uma cena que cabe numa foto: o neto no colo, o campo, a praia. Dormir bem não dá foto.
const CENA = /net[oa]|filh|bola|jog|viaj|praia|corr|festa|amig|trein|dan[çc]|passe|pesc|brinc|roupa|famíli|espelho|caminh|pedal|nadar|escada|igreja|moto|cavalo|maquiagem/i;
function tratoSug(p) {
  if (daFamilia(p)) return ['Eu não posso prometer que vai ser fácil. Eu prometo que vocês não vão passar por isso sozinhos. Temos um trato?', 'Se piorar, vocês me chamam. Se melhorar, também quero saber. Vocês têm uma médica ou um médico da família agora. Temos um trato?'];
  const quer = itens(p.paciente.desejo).filter((x) => x.length < 90);
  const perdeu = itens(p.problema.deixou).filter((x) => x.length < 90).filter(infinitivo).map((x) => (/^voltar /.test(x) ? x : `voltar a ${x}`));
  const cenas = [...new Set([...quer, ...perdeu].filter((x) => CENA.test(x)))];
  const alvo = (cenas.length ? cenas : [quer[0] ?? '']).slice(0, 3);
  return alvo.map((x) => {
    const semDor = eDor(p) && !/\b(sem|dor)\b/.test(x) ? ' e estiver sem dor' : '';
    return `Quando você ${quandoVoce(x)}${semDor}, vai ${!x || CENA.test(x) ? 'tirar uma foto e mandar para mim' : 'me mandar uma mensagem para contar'}. Combinado? Temos um trato?`;
  });
}
// "Primeiro a gente vai tirar o que mais incomoda. Depois, preparar o corpo...": as fases como se conta para alguém.
export function caminhoFalado(p) {
  const fases = lerFases(p);
  const quer = primeiroDesejo(p);
  const passos = fases.map((f, i) => {
    const o = minus(f.objetivo);
    const nome = minus(f.nome);
    const acao = infinitivo(o) ? o : infinitivo(nome) ? `${nome}${o ? `: ${o}` : ''}` : '';
    const ultima = i > 0 && i === fases.length - 1;
    if (!acao) return `${i === 0 ? 'Primeiro' : ultima ? 'E então' : 'Depois'}, ${nome}${o ? `: ${o}` : ''}.`;
    return `${i === 0 ? 'Primeiro a gente vai' : ultima ? 'E então,' : i % 2 ? 'Depois,' : 'Aí a gente vai'} ${acao}.`;
  });
  return `${passos.join(' ')}${quer && passos.length ? ` Tudo isso até você ${infinitivo(quer) ? quer : `ter ${quer}`}.` : ''}`;
}

// ---------- sugestões ----------
// Rascunhos que o sistema escreve a partir do que a pessoa já respondeu. Nas perguntas de investigação
// não há sugestão: quem responde é o médico (o exemplo de resposta fica em repertorio.js).
export function sugerir(p, caminho) {
  const t = temaDe(p);
  const dor = eDor(p);
  const canal = frase(p.entre.canal) || 'WhatsApp do consultório';
  const S = {
    'promessa.como': [t.como],
    'promessa.nome': t.nomes,
    'promessa.frase': tratoSug(p),
    'jornada.fases': [fasesSug(FASES_PACIENTE), fasesSug(t.fases)],
    'jornada.micro': [t.micro],
    'conexao.analogias': ANALOGIAS.map((a) => a[1]),
    'entre.canal': ['WhatsApp do consultório'],
    'entre.horario': ['Segunda a sexta, das 8h às 18h'],
    'entre.conte': [daFamilia(p) ? `Nesses ${duracao(p)}, vocês podem contar comigo para o que precisarem. Se piorar, me chamem. Se melhorar, me contem também. O objetivo é ele estar bem cuidado, e vocês, tranquilos.` : `Nesses ${duracao(p)}, você pode contar comigo para o que precisar. Se ${dor ? 'a dor aumentar' : 'piorar'}, me manda mensagem. Se melhorar, me conta também. Se precisar voltar antes${dor ? ', fazer um procedimento ou mais fisioterapia' : ' ou mudar o tratamento'}, a gente faz. O objetivo é você ficar bem.`],
    'entre.quem': ['A secretária'],
    'entre.quando': ['Toda sexta, até 10h'],
    'entre.regra': [`Como está ${dor ? 'a dor' : 'o que mais incomodava'}, como está o sono e se conseguiu seguir o combinado. Quem pergunta resume e me passa só o que mudou, e eu respondo por áudio.`],
    'entregas.inclui': [`${atendeEmCasa(p) ? 'Visita em casa: exame completo e conversa com a família' : 'Consulta: avaliação completa e ajuste do plano'}\nTeleconsulta: quando surgir uma dúvida\nConversa com os outros médicos dele\nCheck-in toda semana`],
    'trat.muda': ['Se o caso ficar mais complexo, eu reavalio o plano e o valor com você antes de mudar qualquer coisa.'],
    'ciclo.renovacao': ['Manutenção com uma consulta por mês comigo, e a equipe só quando precisar.', 'Reavaliação no fim do plano, para decidir se ele segue comigo numa manutenção ou recebe alta.'],
    'crise.msg': [`Dúvida do dia a dia, manda mensagem no ${canal}. A resposta vem até o fim do dia.`],
    'crise.avisa': [`Se ${dor ? 'der uma crise de dor' : 'surgir alguma coisa que não dá para esperar'}, liga em vez de mandar mensagem.`],
    'crise.responde': ['Se eu não puder atender na hora, a equipe te responde e me avisa.'],
    'crise.ps': [`Falta de ar, dor forte no peito, desmaio ou fraqueza de um lado do corpo: chama o SAMU, no 192, ou vai direto ao pronto-socorro, e depois me avisa.${dor ? ' O mesmo vale para uma dor diferente de tudo o que você já sentiu.' : ''}${t.id === 'mente' ? ' Se bater um desespero, liga para o CVV, no 188, que atende dia e noite.' : ''}`],
  }[caminho] ?? [];
  return [...new Set(S.filter(tem))];
}

export const PERGUNTAS_CONEXAO = ['Há quanto tempo você está com isso?', 'O que você fazia antes e hoje não faz mais por causa disso?', 'E o sono, o trabalho, o humor em casa: mudou alguma coisa?', 'Do que você mais sente falta?'];
const AREA = { coluna: 'a cuidar de quem tem dor na coluna', joelho: 'a devolver pessoas ao esporte', protese: 'a devolver movimento a quem parou de andar bem', emag: 'a cuidar de quem quer emagrecer com saúde', fibro: 'a cuidar de quem vive com dor', cefaleia: 'a cuidar de quem tem enxaqueca' };
// Falas do framework que o sistema escreve sozinho com as respostas do plano. Texto próprio de planos antigos vale mais.
const expectativa = (p) => frase(p.conexao.expectativa) || `A medicina não cura todo mundo, mas eu dediquei a minha carreira ${AREA[temaDe(p).id] ?? `a cuidar de quem vive com ${patDe(p) || 'esse problema'}`} e vou fazer tudo o que estiver ao meu alcance para você melhorar`;
const caminhos = (p) => {
  if (tem(p.conexao.caminhos)) return p.conexao.caminhos.split('\n').map((x) => x.trim()).filter(Boolean);
  const eq = p.parceiros.filter((x) => tem(x.quem)).map((x) => minus(x.quem));
  return ['Caminho 1: uma consulta rápida, de 10 minutos, uma receita, cada um cuidando de uma parte e retorno só daqui a meses.',
    `Caminho 2: ${duracao(p)} de acompanhamento comigo, com uma equipe que conversa sobre o seu caso${eq.length ? ` (${lista(eq)})` : ''} e acesso direto a mim.`];
};
export const diferente = (p) => frase(p.promessa.diferente) || `O que você já fez cuidou de uma parte. Aqui a gente olha ${causasDe(p).length > 1 ? `as ${causasDe(p).length} causas do ${daFamilia(p) ? '' : 'seu '}problema` : `o ${daFamilia(p) ? '' : 'seu '}problema por inteiro`} ao mesmo tempo, ${p.parceiros.some((x) => tem(x.quem)) ? `com uma equipe que conversa sobre o ${daFamilia(p) ? '' : 'seu '}caso` : 'e eu acompanho de perto'}`;
export const secretariaFala = (p) => falaCompleta(p.promessa.secretaria) || `Aqui no consultório existe ${tem(p.promessa.nome) ? `uma metodologia chamada ${frase(p.promessa.nome)}` : 'uma metodologia própria'}. São ${duracao(p)} com a equipe inteira perto de você, para o que você precisar, até você ficar bem.`;
// Ninguém precisa escrever “conte comigo”: se a pessoa não escreveu a fala dela, o sistema fala por ela.
export const conteFala = (p) => falaCompleta(p.entre.conte) || (tem(p.entre.canal) ? sugerir(p, 'entre.conte')[0] : '');
// A comparação inteira. Cada parágrafo é uma fala; a comparação com dois lados não pode perder o segundo.
export const analogiaFalas = (p) => p.conexao.analogias.split('\n').map((x) => maius(falaCompleta(x.trim().replace(/^["“]|["”]$/g, '')))).filter(Boolean);
const RENOVACAO = 'fase de manutenção de 6 meses, para cuidar do que você conquistou';

// as mesmas fases, com nomes que o paciente entende e repete em casa
const FASES_PACIENTE = [['Entender', 'achar de onde vem o problema'], ['Acalmar', 'tirar o que mais incomoda'], ['Fortalecer', 'preparar o corpo para a sua rotina'], ['Voltar', 'retomar o que você deixou de fazer']];
const fasesSug = (fases) => fases.map(([nome, obj]) => `${nome}: ${obj}`).join('\n');
export const parceirosSug = (p) => temaDe(p).parceiros.filter(([q]) => !p.parceiros.some((x) => frase(x.quem).toLowerCase() === q.toLowerCase())).map(([quem, mes]) => ({ ...VAZIO.parceiros, quem, sessoes: String(Math.max(1, Math.round(mes * Math.max(1, num(p.jornada.meses))))) }));

export const procsSug = (p) => temaDe(p).procs.filter((n) => !p.procs.some((x) => frase(x.nome).toLowerCase() === n.toLowerCase())).map((nome) => ({ ...VAZIO.procs, nome, qtd: '1' }));
const CUSTOS = ['Hospital', 'Medicação', 'Material', 'Exames', 'Locomoção', 'Anestesista'];
export const custosSug = (p) => CUSTOS.filter((n) => !p.custos.some((x) => frase(x.nome).toLowerCase() === n.toLowerCase())).map((nome) => ({ ...VAZIO.custos, nome }));
// linhas com nome, mas sem conta: quantidade nos dois casos zerada, ou sem valor
const semConta = (l, nome, q) => l.filter((x) => tem(x[nome]) && !(Math.max(num(x[q]), num(x[`${q}C`])) * num(x.valor))).map((x) => frase(x[nome]));
const semPreco = (p) => ({ equipe: semConta(p.parceiros, 'quem', 'sessoes'), procs: semConta(p.procs.filter((x) => !noHonorario(x)), 'nome', 'qtd'), custos: p.custos.filter((x) => tem(x.nome) && !num(x.valor) && !num(x.valorC)).map((x) => frase(x.nome)) });

// Banco de analogias (seção 8.9): [quando usar, texto]. Falam de caminho e de meta, nunca de garantia de chegada.
export const ANALOGIAS = [
  ['Dar um destino', 'O tratamento é uma viagem de barco: a gente sai de um ponto e vai para outro. No caminho tem tempestade, venta para lá, venta para cá, e o barco desvia um pouco. O importante é que a gente está sempre indo para onde você quer chegar.'],
  ['Explicar por que dói', 'A dor crônica é como o alarme de uma casa que ficou sensível demais. De tanto tocar, ele dispara quando chove, dispara quando bate um vento. A gente precisa desligar esse alarme para ele se recuperar, e depois ligar de novo.'],
  ['Falar de recaída', 'Errar uma saída não muda o destino, só a rota. O GPS recalcula.'],
  ['Mostrar as fases', 'Ninguém fica em forma com um treino só. O resultado vem da sequência e do ajuste.'],
  ['Por que um procedimento só não resolve', 'O procedimento tira a infiltração da parede; o plano conserta o encanamento.'],
  ['A primeira melhora', 'Não é liga e desliga: a gente vai baixando o volume da dor.'],
  ['Cada fase no seu tempo', 'Cada fase é um acampamento. A gente só sobe quando o corpo se adaptou.'],
  ['Explicar o limite do corpo', 'O copo já está cheio, e qualquer gota faz transbordar. Primeiro a gente esvazia o copo.'],
  ['O papel do paciente', 'Eu traço a rota, mas quem segura o volante no dia a dia é você.'],
];

// ---------- a conversa: o que o sistema comenta depois de cada resposta ----------
// Só fala quando tem algo útil a dizer sobre o que a pessoa escreveu. tom: 'ok' ou 'atencao'.
export function comentar(p, passo) {
  const c = calcular(p);
  const t = temaDe(p);
  const ok = (texto) => ({ tom: 'ok', texto });
  const at = (texto) => ({ tom: 'atencao', texto });
  switch (passo) {
    case 'patologia': { const l = p.pats.filter(tem); return !l.length ? at('Sem a patologia, as próximas perguntas ficam genéricas. Escreva uma, mesmo que mude depois.') : l.length > 1 ? ok(`${l.length} patologias: ${patDe(p)}. As próximas perguntas valem para todas. Pense no paciente que mais se repete entre elas.`) : ok(`${frase(l[0])}. As próximas perguntas já vão falar disso.`); }
    case 'historia': return tem(p.paciente.patologias) ? ok('É por isso que ele vai escolher você, e não outro. Guarde para quando ele perguntar o que muda.') : at('Sem o seu diferencial, o paciente compara você com os outros pelo preço.');
    case 'quem': { const n = p.paciente.nicho.filter(Boolean).length; return !tem(p.paciente.quem) ? at('Comece pelo paciente que você atendeu esta semana. Como ele era?') : !tem(p.problema.queixa) ? at('Falta o que você ouve na primeira conversa. Sem isso, o plano vira mais uma consulta.') : !/\d/.test(p.paciente.quem) ? at('Boa descrição. Falta só a idade: ela muda o que ele sente e o que ele quer.') : n < 3 ? at(`${n} de 4 critérios do público. Vale pensar se é esse mesmo o paciente que sente o problema todo dia e já paga por saúde.`) : ok('Já dá para imaginar essa pessoa na sua frente. E esse público sustenta um plano.'); }
    case 'tentou': return tem(p.problema.porque) ? ok('Pronto: já sabemos por que não resolveu antes. É isso que responde “já tentei de tudo” e “vou fazer pelo convênio”.') : at('Falta o porquê. Se ele já tentou e não resolveu, vai se perguntar o que muda agora.');
    case 'vida': return !tem(p.problema.deixou) ? at('Falta o mais importante: o que deixou de acontecer. É daqui que sai o valor do plano.') : !tem(p.paciente.desejo) ? at('Falta o que essa pessoa mais quer. É isso que ela compra, e é daqui que sai o trato.') : !tem(p.problema.dor) ? at('Falta o medo. Pense no que ela só conta quando já está saindo da sala.') : ok('Isso vale muito mais do que qualquer procedimento. No roteiro, entra logo no começo da consulta.');
    case 'casos': return tem(p.trat.simples) && tem(p.trat.complexo) ? ok('Essa diferença vai virar número: agora você diz quantas sessões cada caso leva.') : at('Sem essa diferença, fica difícil explicar por que um paciente paga mais que o outro.');
    case 'causas': { const n = causasDe(p).length; const f = p.causas.filter((x) => tem(x.causa) && !tem(x.faz)).map((x) => minus(x.causa)); return n < 3 ? at('Tente chegar a pelo menos 3 causas. Sem isso, o seu plano parece mais um tratamento igual aos que ele já fez.') : f.length ? at(`Falta dizer o que você faz com ${lista(f)}.`) : ok(`${n} causas, cada uma com a sua resposta. Essa é a sua metodologia.`); }
    case 'explicacao': { const a = avisoTecnico(p.promessa.como) ?? avisoTecnico(p.conexao.analogias); return a ? at(a.texto) : tem(p.promessa.como) ? ok('Leia em voz alta. Se tropeçar, simplifique.') : at('Sem a explicação simples, o paciente ouve uma lista de procedimentos.'); }
    case 'caminho': return lerFases(p).length ? ok(`Contado assim: “${caminhoFalado(p)}”`) : at('Sem as etapas, o paciente não enxerga o caminho. Três ou quatro já bastam.');
    case 'promessa': { const a = avisoNome(p.promessa.nome) ?? avisoCFM(p.promessa.frase) ?? avisoTrato(p.promessa.frase); return a ? at(a.texto) : tem(p.promessa.frase) ? ok('É desse trato que ele vai lembrar no caminho de casa. Fale olhando nos olhos e feche com um aperto de mão.') : at('Sem o trato, sobra só um tratamento. Diga o que ele vai estar vivendo quando mandar a foto para você.'); }
    case 'incluso': return !tem(p.entre.quando) ? at('Defina o dia e a hora do check-in. Sem isso ele vira “quando der”.') : ok(`${maius(frase(p.entre.quando))}: com dia fixo, a pessoa sente que não está sozinha. É isso que ela compra.`);
    case 'crise': return /24 ?h|24 horas/i.test(`${p.entre.horario} ${p.crise.msg} ${p.crise.avisa}`) ? at('Você prometeu 24 horas. Quem atende de madrugada e nas suas férias? Só ofereça o que dá para cumprir.') : ['msg', 'avisa', 'responde', 'ps'].every((k) => tem(p.crise[k])) ? ok(`Fica assim: “${criseFala(p)}”`) : at('Todo paciente vai perguntar o que fazer numa crise. Deixe as quatro respostas prontas.');
    case 'equipe': { const f = [...semPreco(p).equipe, ...semPreco(p).procs]; return f.length ? at(`Falta quantidade ou valor de ${lista(f)}. Sem isso o custo sai menor do que é.`) : ((a, b) => (a || b ? ok(`Isso custa ${brl(a)} no caso simples${b > a ? ` e ${brl(b)} no complexo` : ''}.`) : null))(c.vParceiros + c.vProcs, c.complexo.parc + c.complexo.procs); }
    case 'seutempo': return !c.cons ? at('Falta quantas consultas você imagina. O paciente não vê esse número, mas o seu custo depende dele.') : !num(p.calc.imp) ? at('Imposto zerado? Confira com o seu contador, porque ele sai do valor do plano.') : ok(`Este plano custa ${brl(c.piso)} no caso simples${c.pisoC > c.piso ? ` e ${brl(c.pisoC)} no complexo` : ''}. O seu honorário, de ${brl(c.tempo)}${c.complexo.tempo > c.tempo ? ` a ${brl(c.complexo.tempo)}` : ''}, já está aí dentro.`);
    case 'preco': return !c.cons ? at('Falta o número de consultas, no bloco Custos.') : c.seComplicar < 0 && !tem(p.trat.muda) && !p.recusados.includes('complicar') ? at(`Se um caso simples complicar, faltam ${brl(-c.seComplicar)}. Combine a reavaliação no bloco Parceiros, ou suba a margem.`) : !num(p.calc.margem) ? ok(`Sem margem, o plano paga os custos e o seu honorário, de ${brl(c.tempo)}. Não sobra para imprevisto.`) : c.seComplicar < 0 && !tem(p.trat.muda) ? ok(`No caso simples, sobram ${brl(c.margem)} além do seu honorário, no pagamento à vista.`) : c.seComplicar < 0 ? ok('Se um caso simples complicar, vale o que você combinou: o plano e o valor são reavaliados.') : ok(`Se um caso simples complicar, ainda sobram ${brl(c.seComplicar)} além do seu honorário.`);
    case 'pagamento': return c.alvo ? ok(`Em ${c.n}x fica ${brl2(c.parcela)} por mês. Só fale das parcelas depois que ele responder ao valor.`) : null;
    default: return null;
  }
}

// ---------- diagnóstico: o que eu mudaria antes de oferecer ----------
// [bloco, texto]. Só o que os próprios números e textos do plano mostram.
// Cada item tem um id estável: o que a pessoa recusou não volta, a não ser que o conteúdo mude.
export function diagnostico(p, todas) {
  const c = calcular(p);
  const d = [];
  const add = (id, bloco, passo, texto) => { if (todas || !p.recusados.includes(id)) d.push({ id, bloco, passo, texto }); };
  const nomes = (k, l) => `${k}:${l.map((x) => slug(x).slice(0, 24)).join('.')}`.slice(0, 160);
  for (const [k, nomeCampo, bl, passo] of [['promessa.frase', 'no trato', 'plano', 'promessa'], ['promessa.nome', 'no nome', 'plano', 'promessa'], ['entre.conte', 'na fala “conte comigo”', 'entregas', 'incluso']]) {
    const a = avisoCFM(pega(p, k));
    if (a) add(`cfm:${k}:${slug(a.palavra)}`, bl, passo, `Há a palavra “${a.palavra}” ${nomeCampo}. ${a.texto}`);
  }
  for (const [k, passo] of [['promessa.como', 'explicacao'], ['promessa.frase', 'promessa'], ['conexao.analogias', 'explicacao']]) { const t = avisoTecnico(pega(p, k)); if (t) add(`tecnico:${k}`, 'plano', passo, t.texto); }
  if (avisoNome(p.promessa.nome)) add(`nome:${slug(p.promessa.nome)}`, 'plano', 'promessa', avisoNome(p.promessa.nome).texto);
  if (p.paciente.nicho.filter(Boolean).length < 3) add('nicho', 'paciente', 'quem', 'O público marca menos de 3 dos 4 critérios. Vale afunilar antes de oferecer.');
  for (const f of valorPercebido(p).faltam) add(f.id, f.bloco, f.passo, f.falta);
  if (!c.cons) add('consultas', 'custos', 'seutempo', 'Falta quantas consultas você imagina. Sem isso não dá para calcular o valor.');
  else if (c.seComplicar < 0 && !tem(p.trat.muda)) add('complicar', 'parceiros', 'casos', `Se um caso simples complicar, ele custa ${brl(c.pisoC)} e o valor cobrado não paga. Combine com o paciente que o plano e o valor são reavaliados.`);
  const sp = semPreco(p);
  if (sp.equipe.length) add(nomes('equipe', sp.equipe), 'parceiros', 'equipe', `Falta quantidade ou valor de ${lista(sp.equipe)}. O custo do plano está saindo menor do que é.`);
  if (sp.procs.length) add(nomes('procs', sp.procs), 'parceiros', 'equipe', `Falta quantidade ou material de ${lista(sp.procs)}. O custo do plano está saindo menor do que é.`);
  if (sp.custos.length) add(nomes('custos', sp.custos), 'custos', 'seutempo', `Falta o valor de ${lista(sp.custos)}.`);
  if (!tem(p.entre.quando)) add('dia-checkin', 'entregas', 'incluso', 'O check-in está sem dia e horário.');
  return d;
}

// ---------- pré-resposta do Raio-X (seção 10.1): sugere, a pessoa confirma ----------
export function sugerirRaioX(p) {
  const c = calcular(p);
  const s = {};
  const v = (i, sim, parte = false) => { s[i] = sim ? 2 : parte ? 1 : 0; };
  const parc = p.parceiros.filter((x) => tem(x.quem));
  const pat = p.pats.some(tem);
  v(0, pat && !!perfilDe(p), pat || !!perfilDe(p));
  v(1, p.paciente.nicho[0] && p.paciente.nicho[1], p.paciente.nicho[0] || p.paciente.nicho[1]);
  v(3, tem(p.problema.deixou));
  v(4, tem(p.problema.tentou) && tem(p.problema.porque), tem(p.problema.tentou));
  v(5, tem(p.problema.tempo));
  v(6, tem(p.promessa.frase) && !avisoTrato(p.promessa.frase), tem(p.promessa.frase));
  v(7, Object.values(p.crise).filter(tem).length > 2, Object.values(p.crise).some(tem));
  if (tem(p.promessa.frase)) v(9, !avisoCFM(p.promessa.frase));
  v(10, lerFases(p).length >= 3 && lerFases(p).every((x) => x.objetivo), tem(p.jornada.fases));
  v(11, tem(p.jornada.micro));
  v(12, c.cons > 0);
  v(17, tem(p.entre.canal) && Object.values(p.crise).some(tem), tem(p.entre.canal));
  v(18, tem(p.entre.quando), tem(p.entre.canal));
  if (parc.length) v(22, !semPreco(p).equipe.length, true);
  v(23, c.cons > 0 && c.piso > 0 && num(p.calc.imp) > 0, c.piso > 0);
  v(24, c.cons > 0 && c.alvo > 0);
  v(25, num(p.calc.taxa) > 0);
  return s;
}

// ---------- a jornada: as fases e os marcos. Sem semana marcada: cada paciente tem o seu tempo ----------
export function lerFases(p) {
  return p.jornada.fases.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 8).map((l) => {
    const [, antes, resto = ''] = l.match(/^(.*?)(?:\s*:\s*|\s+[-–]\s*)(.*)$/) ?? [null, l]; // “Acalmar: tirar a dor” ou “Acalmar - tirar a dor”
    return { nome: antes.replace(/^\d+[.)]\s*/, '').replace(/\([^)]*\)/, '').trim(), objetivo: resto.trim() };
  });
}
export function linhaDoTempo(p) {
  const marcos = [];
  if (tem(p.jornada.micro)) marcos.push({ tipo: 'vitoria', t: 'A primeira melhora que vocês vão buscar', d: semSemana(p.jornada.micro) });
  if (tem(p.promessa.frase)) marcos.push({ tipo: 'meta', t: 'O trato', d: falaCompleta(p.promessa.frase) });
  if (marcos.length) marcos.push({ tipo: 'renovacao', t: 'Depois do plano', d: maius(frase(p.ciclo.renovacao) || RENOVACAO) });
  return { fases: lerFases(p), marcos };
}
// Fala com o ponto final que a pessoa escreveu ("Temos um trato?" não ganha outro ponto).
export const falaCompleta = (s) => { const v = String(s ?? '').trim(); return !v || /[.!?]$/.test(v) ? v : `${frase(v)}.`; };

// ---------- roteiro da consulta (seção 11) ----------
// Cada fala é uma lista de pedaços: texto ou { falta: rótulo, bloco, passo }, que a tela pinta e liga ao campo.
// Os 12 passos são os do Framework de Vendas (Método Dr. Adriano Scaff). (Parênteses) = trocar na hora.
const gerundio = (t) => t.replace(/^([a-zà-ú]+?)(ar|er|ir)\b/, (_, a, b) => `${a}${{ ar: 'ando', er: 'endo', ir: 'indo' }[b]}`);
export function roteiro(p) {
  if (daFamilia(p)) return roteiroFamilia(p);
  const c = calcular(p);
  const dupla = p.ciclo.fecha === 'dupla';
  const volta = p.ciclo.fecha === 'volta';
  const causas = causasDe(p);
  const temSec = tem(p.ciclo.sec);
  const secF = temSec ? frase(p.ciclo.sec) : { falta: 'nome da secretária', roteiro: true };
  const fases = lerFases(p);
  const v = (caminho, rotulo, bloco, passo, f = frase) => (tem(pega(p, caminho)) ? f(pega(p, caminho)) : { falta: rotulo, bloco, passo });
  const valor = (n, fmt = brl) => (c.cons && n > 0 ? fmt(n) : { falta: 'número de consultas', bloco: 'custos', passo: 'seutempo' });
  const fala = (...x) => x;
  const quer = primeiroDesejo(p);
  const nome = v('promessa.nome', 'nome do plano', 'plano', 'promessa');
  // resposta curta entra na fala; resposta longa vira espaço para completar com as palavras do paciente
  const miolo = (caminho, rotulo, passo, espaco, f = (x) => x) => (!tem(pega(p, caminho)) ? { falta: rotulo, bloco: 'paciente', passo } : cabe(pega(p, caminho)) ? f(nucleo(pega(p, caminho))) : espaco);
  const lembra = (...x) => { const l = x.filter(([c]) => tem(pega(p, c)) && !cabe(pega(p, c))).map(([c, t]) => `${t}: ${falaCompleta(pega(p, c))}`); return l.length > 0 && { acao: `No seu paciente típico. ${l.join(' ')}` }; };
  const doDesejo = (f) => (quer ? f(quer) : tem(p.paciente.desejo) ? '(o que ele contou que quer voltar a viver)' : { falta: 'o que ele quer de volta', bloco: 'paciente', passo: 'vida' });
  const sessoes = p.parceiros.filter((x) => tem(x.quem)).map((x) => `sessões de ${minus(x.quem)}`);
  const m = [
    ['Conexão', 'Quebre o gelo antes de falar do problema. Use o que a secretária levantou na pré-consulta.', [
      fala('(Nome do paciente), tudo bem? ', dupla || temSec ? secF : 'A minha secretária', ' me contou que você está vindo de (cidade), certo?'),
      fala('E como estão as coisas por lá?'),
      fala('Também me falaram que você (algo que ele contou). Me conta mais disso!')]],
    ['A dor e o impacto', 'Pergunte, não explique. Cave o que ele não conta sozinho: sono, trabalho, convívio, peso, humor em casa.', [
      ...(tem(p.conexao.perguntas) ? p.conexao.perguntas.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 8) : PERGUNTAS_CONEXAO).map((x) => fala(x)),
      tem(p.problema.dor) && { acao: `O que ele talvez não conte de cara: ${falaCompleta(minus(p.problema.dor))} Se aparecer, pare e escute.` }]],
    ['O motivo verdadeiro', 'Ninguém compra um procedimento. Ele compra o que quer voltar a ter. A partir daqui, a conversa é sobre isso.', [
      fala('Por que é importante para você resolver isso agora?'),
      quer && { acao: `Ouça até aparecer o motivo. No seu paciente típico: ${quer}.` }]],
    ['O que já fez', 'Não critique o tratamento anterior. Pergunte, e deixe ele mesmo concluir.', [
      fala('O que você já fez de tratamento?'), fala('Resolveu?'), fala('Você acha que fazer mais do mesmo vai resolver?')]],
    ['Resumo com “sins”', 'Devolva a história com as palavras dele e colete confirmações.', [
      fala('Deixa eu ver se entendi: você está há ', miolo('problema.tempo', 'há quanto tempo', 'quem', '(quanto tempo)', () => haTempo(p)), ' com isso, ', miolo('problema.deixou', 'o que ele deixou de fazer', 'vida', 'deixou de (o que ele contou)', deixouDe), ', já tentou ', miolo('problema.tentou', 'o que já tentou', 'tentou', '(o que ele contou)', comE), ' e não resolveu. É isso?'),
      lembra(['problema.deixou', 'Deixou de fazer'], ['problema.tentou', 'Já tentou']),
      { acao: 'Espere o “é isso”. Cada sim mostra para ele o tamanho do problema.' }]],
    ['Custo da inação', 'O preço de continuar igual, na vida dele. Nunca em dinheiro.', [
      fala('Como seria passar mais seis meses, um ano, três anos assim?'), { acao: 'Silêncio. Deixe ele imaginar.' }, fala('Você tomou a decisão de mudar isso?')]],
    ['Cenário desejado e trato', 'Faça ele se ver com o resultado: nome, lugar, pessoas. Feche com um trato.', [
      fala('Imagina você acordando sem isso e ', doDesejo(gerundio), '. Consegue se ver lá?'),
      tem(p.promessa.frase) ? fala(falaCompleta(p.promessa.frase), /trato|combinad/i.test(p.promessa.frase) ? '' : ' Temos um trato?') : fala({ falta: 'o trato com o paciente', bloco: 'plano', passo: 'promessa' }),
      { acao: 'Aperto de mão.' }]],
    ['Expectativa e os dois caminhos', 'Você não promete cura, promete se dedicar. Descreva os dois caminhos sem dizer qual é melhor, e deixe ele escolher.', [
      fala(expectativa(p), '.'),
      ...caminhos(p).map((x) => fala(x)),
      fala('Qual dos dois você quer?')]],
    ['Metodologia', 'É aqui que entra o plano que você desenhou. Fale simples, sem termo técnico: o objetivo é ele entender por que é diferente e já responder às objeções antes do preço.', [
      fala('Você acha que existe um remédio milagroso, ou que vai ser um tratamento combinado, por alguns meses?'),
      fala('Aqui eu trabalho com a metodologia ', nome, '. ', fases.length ? caminhoFalado(p) : { falta: 'as etapas do caminho', bloco: 'plano', passo: 'caminho' }),
      causas.length ? fala(`Esse problema tem ${causas.length} causas que andam juntas: ${lista(causas.map(minus))}. Se a gente cuidar de uma só, as outras trazem ele de volta.`) : fala({ falta: 'as causas que o seu método trata', bloco: 'plano', passo: 'causas' }),
      fala(`${diferente(p)}.`),
      fala(v('promessa.como', 'como o plano resolve o problema', 'plano', 'explicacao'), '.'),
      ...comparacao(p),
      tem(p.jornada.micro) && fala(`A primeira coisa que a gente vai buscar é esta: ${minus(semSemana(p.jornada.micro))}.`),
      fala(conteFala(p) || { falta: 'por onde ele fala com você', bloco: 'entregas', passo: 'incluso' }),
      fala(criseFala(p) || { falta: 'o que fazer numa crise fora do horário', bloco: 'entregas', passo: 'crise' }),
      { acao: 'Se ele perguntar quantas consultas tem: “quantas você precisar para ficar bem. Esse é o objetivo do plano”.' }]],
    ['Confirmação da decisão', 'Antes do valor, confirme duas coisas: que faz sentido e que está decidido. Se a nota não vier alta, pergunte o que falta para chegar a 10 e resolva agora.', [
      fala('De 0 a 10, o quanto esse tratamento, a metodologia ', nome, ', faz sentido para você?'),
      fala('É isso que você está buscando?'), fala('Então está decidido que vamos fazer o tratamento?')]],
    ['Faixa de preço', 'A faixa começa perto de onde você imagina que o plano dele vai ficar e termina perto dos seus planos mais caros. Fale com naturalidade e fique em silêncio. Sem justificar e sem comparar.' + (c.cons > 0 && c.alvo > 0 && c.X2 > c.alvo ? ` Percebeu que ele vai exigir muito de você? É caso complexo: comece a faixa mais alto, em ${brl(Math.min(c.X2, r997((c.alvo + c.X2) / 2)))}.` : ''), [
      fala('O investimento do plano fica na faixa de ', valor(c.alvo), ' a ', valor(c.X2), '.'),
      { acao: 'Silêncio. Deixe o paciente falar. Quem fala primeiro depois do valor é ele.' },
      fala('Para você, fica melhor um desconto à vista ou um parcelamento? E quantas parcelas encaixam para você?'),
      fala(`Então eu vou montar o seu plano, com ${p.procs.some((x) => tem(x.nome)) ? 'os procedimentos e materiais' : 'os materiais'}${sessoes.length ? `, a quantidade de ${lista(sessoes)}` : ''}, tudo certinho${dupla ? ', e passo para a ' : volta ? '. Vou cotar os materiais e já volto para você com o valor.' : ', e já te apresento o valor.'}`, ...(dupla ? [secF, '. Ela vai entrar em contato com você para a gente começar.'] : []))]],
    ['Fechamento', dupla ? 'Com a secretária, por ligação ou mensagem: valor final dentro da faixa, no formato que ele escolheu, e a data de início.' : volta ? 'Volte com o valor final, dentro da faixa e no formato que ele escolheu. Depois, silêncio e a data de início.' : 'Na própria consulta: valor final dentro da faixa, no formato que ele escolheu, e a data de início.', [
      dupla ? fala('(Nome do paciente), aqui é a ', secF, ', da equipe do ', doutor(p) || { falta: 'nome do médico', conta: true }, '. Ficou pronto o seu plano: ', valor(c.alvo), `, em ${c.n}x de `, valor(c.parcela, brl2), ', ou ', valor(c.aVista), ' à vista, como você preferiu.')
        : fala('O seu plano ficou em ', valor(c.alvo), `, em ${c.n}x de `, valor(c.parcela, brl2), ', ou ', valor(c.aVista), ' à vista, como você preferiu.'),
      !dupla && { acao: 'Silêncio de novo. Deixe ele responder.' },
      fala('Posso já deixar agendado o seu primeiro encontro para (data)?')]],
  ];
  return m.map(([t, porque, falas]) => ({ t, porque, falas: falas.filter(Boolean) }));
}
// A comparação e a pergunta que fecha. Sem comparação própria, entra uma do banco.
function comparacao(p) {
  const l = analogiaFalas(p);
  const f = l.length ? l : [falaCompleta(ANALOGIAS[eDor(p) ? 1 : 0][1])];
  return f.map((x, i) => (i === f.length - 1 ? [`${x} Faz sentido?`] : [x]));
}
// O mesmo framework quando quem ouve e decide é a família: o filho não é o paciente.
function roteiroFamilia(p) {
  const c = calcular(p);
  const dupla = p.ciclo.fecha === 'dupla' && tem(p.ciclo.sec);
  const causas = causasDe(p);
  const F = (falta, bloco, passo) => ({ falta, bloco, passo });
  const nome = frase(p.promessa.nome) || F('nome do plano', 'plano', 'promessa');
  const valor = (n, fmt = brl) => (c.cons && n > 0 ? fmt(n) : F('número de consultas', 'custos', 'seutempo'));
  const nota = (rotulo, v) => tem(v) && { acao: `Na família típica. ${rotulo}: ${falaCompleta(minus(v))}` };
  const fases = lerFases(p);
  const inclui = p.entregas.inclui.split('\n').map((x) => minus(x.split(':')[0])).filter(Boolean);
  const eq = p.parceiros.filter((x) => tem(x.quem)).map((x) => minus(x.quem));
  const m = [
    ['Conexão', 'Antes de falar do problema. Quem está na sua frente também está cansado.', [['Oi, (nome). Como vocês estão?'], ['Quem está cuidando dele no dia a dia?']]],
    ['A dor e o impacto', 'Hora de escutar. Deixe a pessoa contar do jeito dela.', [['Como foram essas últimas semanas para vocês?'], ['O que mais assusta hoje?'], nota('O medo', p.problema.dor)]],
    ['O motivo verdadeiro', 'O que realmente importa para a família.', [['O que você mais quer para ele agora?'], ['Por que isso é importante para você?'], nota('O que ela mais quer', p.paciente.desejo)]],
    ['O que já fizeram', 'Com curiosidade, sem criticar ninguém.', [['Quando aparece um problema ou uma dúvida, o que vocês fazem hoje?'], ['E tem resolvido?'], nota('O que costuma faltar', p.problema.porque)]],
    ['Resumo com “sins”', 'Devolva a história com as palavras da família.', [['Deixa eu ver se entendi: (o que aconteceu com ele), vocês têm medo de (o que ela contou), e hoje (o que está faltando). É isso?'], { acao: 'Espere o “é isso”.' }]],
    ['Se nada mudar', 'Com calma e acolhimento. Nunca em dinheiro.', [['Como você imagina os próximos meses, se continuar assim?'], { acao: 'Silêncio. Deixe a pessoa pensar.' }]],
    ['O cenário e o trato', 'Olho no olho.', [['Imagina ele bem cuidado, e vocês sabendo o que fazer e com quem falar.'], tem(p.promessa.frase) ? [falaCompleta(p.promessa.frase)] : [F('o trato com a família', 'plano', 'promessa')]]],
    ['Expectativa e os dois caminhos', 'Você não promete cura, promete se dedicar. Deixe a família escolher.', [
      ['A medicina não resolve tudo, mas eu vou fazer o que estiver ao meu alcance por ele e por vocês.'],
      ['Caminho 1: seguir como hoje, cada um cuidando de uma parte.'],
      [`Caminho 2: ${duracao(p)} comigo coordenando o cuidado${atendeEmCasa(p) ? ', indo até a casa' : ''}${eq.length ? `, com ${lista(eq)}` : ''}, e vocês falando direto com a gente.`], ['Qual dos dois faz mais sentido para vocês?']]],
    ['Metodologia', 'É aqui que entra o plano que você desenhou. Simples, sem termo técnico.', [
      ['Aqui eu trabalho com uma metodologia, ', nome, '. ', tem(p.promessa.como) ? maius(falaCompleta(p.promessa.como)) : F('a explicação em palavras simples', 'plano', 'explicacao')],
      fases.length ? [caminhoFalado(p).replace(/ Tudo isso até você .*$/, '')] : [F('as etapas do caminho', 'plano', 'caminho')],
      causas.length ? [`O que a gente cuida ao mesmo tempo: ${lista(causas.map(minus))}.`] : [F('as causas que o seu método trata', 'plano', 'causas')],
      ...comparacao(p),
      inclui.length > 0 && [`O plano inclui ${lista(inclui)}.`],
      [conteFala(p) || F('por onde a família fala com você', 'entregas', 'incluso')],
      [criseFala(p) || F('o combinado para uma crise', 'entregas', 'crise')],
      { acao: 'Se perguntarem quantas consultas tem: “quantas ele precisar. O plano tem um ritmo previsto, e eu ajusto”.' }]],
    ['Confirmação da decisão', 'Antes de falar de valor.', [['De 0 a 10, quanto isso faz sentido para vocês?'], ['O que falta para chegar a 10?'], ['Mais alguém precisa ouvir isso para vocês decidirem?']]],
    ['Faixa de preço', `Com naturalidade, sem justificar e sem comparar.${c.cons > 0 && c.X2 > c.alvo ? ` Se já parece caso complexo, comece em ${brl(Math.min(c.X2, r997((c.alvo + c.X2) / 2)))}.` : ''}`, [
      ['O investimento do plano fica na faixa de ', valor(c.alvo), ' a ', valor(c.X2), ', dependendo do que ele precisar.'], { acao: 'Silêncio. Espere a família falar.' }, ['Para vocês, fica melhor à vista ou parcelado?']]],
    ['Fechamento', 'No mesmo dia: o valor final dentro da faixa e a data de início.', [
      dupla ? [`Vou montar o plano dele, e a ${frase(p.ciclo.sec)}, da minha equipe, manda para vocês hoje com o valor final.`] : ['Vou montar o plano dele e mando para vocês hoje, com o valor final e a forma de pagamento.'],
      ['O plano ficou em ', valor(c.alvo), `, em ${c.n}x de `, valor(c.parcela, brl2), ', ou ', valor(c.aVista), ' à vista, como vocês preferiram.'],
      [`Posso deixar a primeira ${atendeEmCasa(p) ? 'visita' : 'consulta'} marcada para (data)?`]]],
  ];
  return m.map(([t, porque, falas]) => ({ t, porque, falas: falas.filter(Boolean) }));
}
// Objeção se responde voltando ao problema e à vida dele, nunca comparando valores.
export function objecoes(p) {
  if (daFamilia(p)) return [
    ['Já temos cuidador', 'Que bom, essa pessoa é importante. Eu cuido da parte médica: os remédios, os sinais de alarme e a hora de agir.'],
    ['O convênio já cobre uma parte', 'Ótimo, usem. Eu alinho esse trabalho com o resto do cuidado.'],
    ['Você garante que ele vai ficar bem?', 'Nenhum médico pode prometer isso. O que eu digo é que vocês não vão estar sozinhos, e que eu vou ajustando o plano conforme ele precisar.'],
    ['Quantas consultas tem?', 'Quantas ele precisar. O plano tem um ritmo previsto, e eu ajusto.'],
    ['E se for de madrugada?', criseFala(p) || 'Emergência é SAMU primeiro, no 192. Para o resto, vocês me chamam.'],
    ['Está caro', 'Entendo. Pensando em ter ele bem cuidado e vocês tranquilos, o que você sente que falta para começar?'],
    ['Preciso falar com a família', 'Faz todo sentido. Quer que eu faça uma chamada de 15 minutos com todos?'],
    ['Vou pensar', 'Claro. O que ainda não ficou claro sobre como eu vou cuidar dele?'],
  ];
  const quer = primeiroDesejo(p);
  return [
    ['Está caro', `Entendo. Me ajuda a entender uma coisa: ${quer ? `pensando em ${quer}` : 'pensando no que você me contou que quer voltar a viver'}, o que você sente que falta para começar?`],
    ['Preciso falar com meu marido / minha esposa', 'Faz todo o sentido. Quem vive isso com você também precisa entender o plano. Quer que eu marque 15 minutos com vocês dois?'],
    ['Não tenho limite no cartão', 'Podemos dividir entre dois cartões, ou uma entrada e o restante no cartão.'],
    ['Vou fazer pelo convênio', 'Você pode, e eu respeito. Só me diz uma coisa: o que você já fez por lá resolveu? O que faltou?'],
    ['Quantas consultas tem?', 'Quantas você precisar para ficar bem. Esse é o objetivo do plano.'],
    ['E se der uma crise de madrugada?', criseFala(p) || 'Você me manda mensagem. Se for forte demais, vai ao pronto-socorro e me avisa. No dia seguinte a equipe fala com você e, se precisar, a gente antecipa o seu retorno.'],
    ['E se eu não melhorar?', 'Nenhum médico pode te prometer resultado. O que eu te digo é que eu não vou te deixar no meio do caminho: a gente vai ajustando o caminho juntos, e você pode contar comigo do começo ao fim.'],
    ['Vou pensar', 'Claro. O que ainda não ficou claro sobre como a gente vai resolver isso?'],
  ];
}
const falaTexto = (f) => f.map((x) => (typeof x === 'string' ? x : `[preencha: ${x.falta}]`)).join('').replace(/([.?!”"])\.(?=\s|$)/g, '$1');
export const roteiroTexto = (p) => `${roteiro(p).map((m, i) => `${i + 1}. ${m.t.toUpperCase()}\n${m.porque}\n${m.falas.map((f) => (f.acao ? `  (${f.acao})` : `- "${falaTexto(f)}"`)).join('\n')}`).join('\n\n')}\n\nOBJEÇÕES\nAntes de responder, confirme: "Tirando isso, você quer começar?"\n${objecoes(p).map(([o, r]) => `- ${o}: "${r}"`).join('\n')}`;

export const renovacaoFala = (p) => (daFamilia(p) ? [
  'Lembra do nosso trato? Quando a gente se conheceu, vocês me contaram do que tinham medo. Olha como ele está agora: (o que melhorou).',
  `O próximo passo é: ${minus(p.ciclo.renovacao.split(/\.\s/)[0]) || RENOVACAO}. Faz sentido vocês seguirem comigo?`,
  'Vocês conhecem outra família passando por isso? Eu ficaria feliz em ajudar também.',
] : [
  `Lembra do nosso trato? Quando você chegou aqui, ${cabe(p.problema.deixou) ? `você ${deixouDe(nucleo(p.problema.deixou)).replace(/^deixou/, 'tinha deixado').replace(/^sente/, 'sentia')}` : 'você me contou o que queria voltar a viver'}. E olha você agora: (o que ele voltou a fazer).`,
  `O próximo passo é: ${minus(p.ciclo.renovacao.split(/\.\s/)[0].replace(/, proposta .*$/i, '')) || RENOVACAO}. Faz sentido seguir comigo?`,
  'Você conhece alguém passando pelo que você passava? Eu ficaria feliz em ajudar também.',
]);

// ---------- resumo para WhatsApp (seção 14) ----------
export function textoWhatsApp(p) {
  const c = calcular(p);
  const r = raioX(p);
  const L = (t, v) => (tem(v) ? `*${t}:* ${frase(v)}\n` : '');
  const f = lerFases(p);
  return `*${frase(p.promessa.nome) || 'Plano de acompanhamento'}*\n${[p.meta.medico, p.meta.esp].filter(tem).join(' · ')}\n\n${L('Trata', p.pats.filter(tem).join(', '))}${L('Duração', duracao(p))}${L('Para quem', perfilDe(p))}${L('Problema que resolve', p.problema.queixa)}${L('O que devolve', p.paciente.desejo)}${L('O trato', p.promessa.frase)}${L('Fases', f.map((x) => x.nome).join(' → '))}${L('Primeira melhora', semSemana(p.jornada.micro))}${c.cons ? `*Valor:* de ${brl(c.alvo)} a ${brl(c.X2)}, ou ${c.n}x de ${brl2(c.parcela)}\n` : ''}${r.faltando < 31 ? `\n*Raio-X:* ${r.total}/100\n${r.correcoes[0] ? `*Primeira correção:* ${r.correcoes[0].correcao}` : ''}` : ''}`.trim();
}
export { BLOCOS, INDICADORES, RETENCAO, economias, valorPercebido };
