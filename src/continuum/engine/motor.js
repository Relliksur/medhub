// A "inteligência" do Continuum: a partir do que já foi respondido, propõe os próximos textos,
// comenta cada resposta, monta a linha do tempo, o roteiro e o diagnóstico do plano.
// Tudo por regra, sem serviço externo: não custa por uso e responde na hora.
import { avisoCFM, avisoNome, avisoTecnico, avisoTrato, BLOCOS, brl, brl2, calcular, dec1, INDICADORES, num, pega, perfilDe, r997, raioX, RETENCAO, tem, VAZIO } from './plano.js';
import { temaDe } from './temas.js';
import { repertorio, patologias } from './repertorio.js';
import { causasDe, economias, valorPercebido } from './balanca.js';

export const frase = (s) => String(s ?? '').trim().replace(/[.;,\s]+$/, '');
// minúscula na primeira letra, sem estragar siglas ("IMC alto" continua igual)
export const minus = (s) => { const v = frase(s); return v && !/^[A-ZÀ-Ú]{2}/.test(v) ? v[0].toLowerCase() + v.slice(1) : v; };
const maius = (s) => { const v = String(s ?? '').trim(); return v ? v[0].toUpperCase() + v.slice(1) : v; };
// Planos antigos traziam "Na semana 3: dormir bem". O plano não marca semana: fica só a melhora.
export const semSemana = (s) => maius(frase(String(s ?? '').replace(/^\s*(na\s+)?semana\s+\d+[^:]{0,24}:\s*/i, '')));
const lista = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} e ${a.at(-1)}` : a[0] ?? '');
const doutor = (p) => { const m = p.meta.medico.trim(); return !m ? '' : /^dr/i.test(m) ? m : `Dr(a). ${m}`; };

const infinitivo = (s) => /^(se |me )?([a-zà-ú]*(ar|er|ir)|(re|com|pro)?p[oô]r)(?![a-zà-ú])/.test(s);
export const haTempo = (p) => minus(p.problema.tempo).replace(/^(há|ha|faz)\s+/i, '');
// "deixou de jogar bola" quando a resposta começa com verbo; senão, "sente falta de: ..."
// "jogar bola, treinar" vira "jogar bola e treinar"; se a pessoa já escreveu o "e", fica como está
const comE = (txt) => (/ e [^,]*$/.test(txt) ? txt : lista(txt.split(', ')));
const deixouDe = (t) => { const txt = comE(t); return infinitivo(txt) ? `deixou de ${txt}` : `sente falta de: ${txt}`; };
const voltarA = (txt) => (infinitivo(txt) ? `para você ${txt}` : `para você chegar em: ${txt}`);
const duracao = (p) => { const m = Math.max(1, num(p.jornada.meses)); return `${dec1(m)} ${m > 1 ? 'meses' : 'mês'}`; };
const primeiroDesejo = (p) => minus(p.paciente.desejo).split(', ')[0];

// ---------- o trato ----------
// A promessa do plano é um trato sobre a vida do paciente, nunca número, prazo ou garantia.
const SUBJ = { fazer: 'fizer', ir: 'for', ser: 'for', ter: 'tiver', estar: 'estiver', poder: 'puder', ver: 'vir', trazer: 'trouxer', dizer: 'disser', querer: 'quiser', vir: 'vier', saber: 'souber', manter: 'mantiver', pôr: 'puser' };
// "ir à praia e fazer trilha" vira "for à praia e fizer trilha": como se fala depois de "quando você"
export const quandoVoce = (t) => { const x = minus(t); return !x ? 'voltar a fazer o que mais gosta' : infinitivo(x) ? x.replace(/(^| e )([a-zà-ú]+)(?= |$)/g, (o, a, v) => (SUBJ[v] ? a + SUBJ[v] : o)) : `tiver ${x}`; };
const eDor = (p) => temaDe(p).medida === 'dor' || /\bdor(es)?\b|dói/i.test(p.problema.queixa);
// O trato pede uma cena que cabe numa foto: o neto no colo, o campo, a praia. Dormir bem não dá foto.
const CENA = /net[oa]|filh|bola|jog|viaj|praia|corr|festa|amig|trein|dan[çc]|passe|pesc|brinc|roupa|famíli|espelho|caminh|pedal|nadar|escada|igreja|moto|cavalo|maquiagem/i;
function tratoSug(p) {
  const quer = p.paciente.desejo.split(/,\s*/).map(minus).filter(Boolean);
  const perdeu = comE(minus(p.problema.deixou)).split(/,\s*| e /).map(minus).filter(infinitivo).map((x) => (/^voltar /.test(x) ? x : `voltar a ${x}`));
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
// Devolve { textos: [frases prontas para o campo], partes: [pedaços que se somam] }.
export function sugerir(p, caminho) {
  const t = temaDe(p);
  const dor = eDor(p);
  const rep = repertorio(p);
  const canal = frase(p.entre.canal) || 'WhatsApp do consultório';
  const nome = frase(p.promessa.nome) || 'o programa';
  const S = {
    'paciente.perfil': { textos: t.perfil },
    'pat.nome': { partes: patologias(p) },
    'paciente.quem': { partes: rep.quem },
    'paciente.patologias': { partes: ['Consulta longa', 'Equipe que trabalha junto', 'Procedimento que poucos fazem na região', 'Especialização nessa área', 'Evito cirurgia sempre que dá', 'Acompanho toda semana'] },
    'problema.convenio': { partes: rep.convenio },
    'problema.dor': { partes: rep.dores },
    'trat.simples': { partes: rep.simples },
    'trat.complexo': { partes: rep.complexo },
    'trat.retorno': { partes: ['A cada 15 dias', 'A cada 30 dias', 'A cada 45 dias', 'A cada 2 meses', 'Conforme a resposta'] },
    'problema.queixa': { textos: t.queixa },
    'paciente.desejo': { partes: t.desejo },
    'problema.impacto': { partes: t.impacto },
    'problema.tentou': { partes: t.tentou },
    'problema.tempo': { partes: ['Menos de 1 ano', '1 a 2 anos', '3 anos', '5 anos', 'Mais de 10 anos'] },
    'problema.deixou': { partes: t.deixou },
    'problema.porque': { textos: [...faltaNoConvenio(p), 'Cada tratamento cuidou de uma parte, e ninguém acompanhou o conjunto.', 'Aliviou por um tempo, mas não tratou o que faz o problema voltar.', 'Faltou acompanhamento: começou bem e parou no meio.'] },
    'promessa.como': { textos: [t.como] },
    'promessa.causas': { partes: t.causas },
    'promessa.diferente': { textos: [`O que você já fez cuidou de uma parte. Aqui a gente olha as ${causasDe(p).length || 'várias'} causas do seu problema ao mesmo tempo, com uma equipe que conversa sobre o seu caso.`, 'Os outros tratamentos cuidaram do sintoma. O nosso cuida do que faz o sintoma voltar.'] },
    'conexao.perguntas': { textos: [PERGUNTAS_CONEXAO.join('\n')] },
    'conexao.ponte': { textos: [ponteSug(p)] },
    'paciente.objetivo2': { textos: t.id === 'emag' ? ['Treinar sem dor no joelho e na coluna.'] : ['Perder peso para aliviar o corpo.', 'Dormir melhor.', 'Reduzir os remédios com segurança.'] },
    'promessa.nome': { textos: t.nomes },
    'promessa.frase': { textos: tratoSug(p) },
    'promessa.secretaria': { textos: [`Aqui no consultório existe ${tem(p.promessa.nome) ? `uma metodologia chamada ${nome}` : 'uma metodologia própria'}. São ${duracao(p)} com a equipe inteira perto de você, para o que você precisar, até você ficar bem.`] },
    'jornada.consultas': { textos: [String(Math.round(num(p.jornada.meses)) + 1)] },
    'jornada.fases': { textos: [fasesSug(FASES_PACIENTE), fasesSug(t.fases)] },
    'jornada.micro': { textos: [t.micro] },
    'jornada.preop': { textos: t.id === 'protese' ? ['Preparo com nutrição e condicionamento; pós com fisioterapia dedicada e nutrição para cicatrização.'] : [] },
    'entre.conte': { textos: [`Nesses ${duracao(p)}, você pode contar comigo para o que precisar. Se ${dor ? 'a dor aumentar' : 'piorar'}, me manda mensagem. Se melhorar, me conta também. Se precisar voltar antes${dor ? ', fazer um procedimento ou mais fisioterapia' : ' ou mudar o tratamento'}, a gente faz. O objetivo é você ficar bem.`] },
    'entre.intercorrencia': { textos: [`Se ${dor ? 'der uma crise de dor' : 'você passar mal'} fora do horário, manda mensagem no ${canal}. Se for ${dor ? 'forte demais ou diferente do que você já sentiu' : 'forte ou diferente do que você já sentiu'}, vai direto ao pronto-socorro${t.id === 'mente' ? ', ou liga para o CVV, no 188, que atende dia e noite,' : ''} e me avisa. No dia seguinte a equipe fala com você e, se precisar, a gente antecipa o seu retorno.`] },
    'ciclo.quem': { textos: [`${p.ciclo.fecha === 'dupla' ? 'O médico apresenta e recomenda' : 'O próprio médico'}, na primeira consulta, depois do exame físico.`] },
    'conexao.caminhos': { textos: [`Caminho 1: uma consulta rápida, de 10 minutos, uma receita, tratamento com várias pessoas ao mesmo tempo e retorno só daqui a 4 meses.\nCaminho 2: ${dec1(Math.max(1, num(p.jornada.meses)))} ${num(p.jornada.meses) > 1 ? 'meses acompanhado' : 'mês acompanhado'} de perto por mim, com uma equipe que conversa sobre o seu caso${p.parceiros.some((x) => tem(x.quem)) ? ` (${lista(p.parceiros.filter((x) => tem(x.quem)).map((x) => minus(x.quem)))})` : ''} e acesso direto a mim.`] },
    'conexao.expectativa': { textos: [`A medicina não cura todo mundo, mas eu dediquei a minha carreira ${AREA[t.id] ?? `a cuidar de quem vive com ${t.id === 'geral' ? 'esse problema' : t.t.toLowerCase()}`} e vou fazer tudo o que estiver ao meu alcance para você melhorar.`] },
    'conexao.analogias': { textos: ANALOGIAS.map((a) => a[1]) },
    'ciclo.renovacao': { textos: ['Fase de manutenção de 6 meses, para cuidar do que você conquistou. Proponho antes de o plano terminar.'] },
    'ciclo.indicacao': { textos: ['Quando chegar a foto do trato: agradecer, pedir o depoimento, com consentimento por escrito, e a indicação de alguém que passa pelo mesmo problema.'] },
    'invest.pagamento': { textos: [`${Math.max(1, num(p.calc.parcelas))}x no cartão ou à vista com ${dec1(num(p.calc.desc))}% de desconto.`] },
    'invest.contrato': { textos: ['Contrato com regras de desistência, interrupção e reembolso, revisado por advogado. Nota fiscal com o valor total.'] },
    'invest.primeiros': { textos: ['Valor cheio ou nada. Condição especial só com contrapartida: depoimento com consentimento por escrito e indicações.'] },
    'entregas.procedimentos': { textos: [maius(`${t.proc}.`)] },
    'entre.canal': { textos: ['WhatsApp do consultório'] },
    'entre.quando': { textos: ['Toda sexta, até 10h', 'Toda segunda, até 10h'] },
    'entre.quem': { textos: ['A secretária recebe e organiza; o médico vê só os alertas.'] },
    'entre.regra': { textos: [`3 perguntas, menos de 5 minutos: nota de ${t.medida === 'peso' || t.medida === 'glicada' ? 'disposição' : t.medida}, sono e se seguiu o combinado. Não é consulta: o que for clínico vai para o prontuário.`] },
    'metricas.scores': { textos: [`${t.escores}: no começo, no meio e no fim do plano.`] },
    'metricas.alertas': { textos: ['Não respondeu o check-in, desmarcou consulta ou a nota piorou 2 pontos.'] },
    'metricas.acao': { textos: ['A secretária liga em até 48h; o médico revisa o caso no mesmo dia.'] },
    parcPag: { textos: ['Valor especial por sessão, pago no fim do mês contra nota, pelas sessões feitas.'] },
    'paciente.onde': { partes: ['Agenda atual', 'Indicação de pacientes', 'Indicação de colegas', 'Redes sociais'] },
  }[caminho] ?? {};
  const unicos = (a) => [...new Set((a ?? []).filter(tem))];
  return { textos: unicos(S.textos), partes: unicos(S.partes) };
}

// "Com consulta de 10 minutos e retorno só daqui a meses, ninguém cuidou do problema inteiro."
function faltaNoConvenio(p) {
  const l = p.problema.convenio.split(/,\s*/).map(minus).filter((x) => x && !/^(não|ninguém|cada|só|sem|psiquiatra)/.test(x)).slice(0, 2);
  return l.length ? [`Com ${lista(l)}, ninguém cuidou do problema inteiro.`] : [];
}

export const PERGUNTAS_CONEXAO = ['Há quanto tempo você está com isso?', 'O que você fazia antes e hoje não faz mais por causa disso?', 'E o sono, o trabalho, o humor em casa: mudou alguma coisa?', 'Do que você mais sente falta?'];
const AREA = { coluna: 'a cuidar de quem tem dor na coluna', joelho: 'a devolver pessoas ao esporte', protese: 'a devolver movimento a quem parou de andar bem', emag: 'a cuidar de quem quer emagrecer com saúde', fibro: 'a cuidar de quem vive com dor', cefaleia: 'a cuidar de quem tem enxaqueca' };
function ponteSug(p) {
  const tempo = haTempo(p);
  const perdeu = lista(minus(p.problema.deixou).split(', ').slice(0, 2));
  const quer = minus(p.paciente.desejo).split(', ')[0];
  const nome = frase(p.promessa.nome);
  return `Você me contou que ${tempo ? `há ${tempo} convive com isso` : 'convive com isso há muito tempo'}${perdeu ? ` e que ${deixouDe(perdeu)}` : ''}. ${nome ? `O ${nome}` : 'O plano'} existe para resolver esse problema${quer ? ` ${voltarA(quer)}` : ' e te devolver isso'}.`;
}

// as mesmas fases, com nomes que o paciente entende e repete em casa
const FASES_PACIENTE = [['Entender', 'achar de onde vem o problema'], ['Acalmar', 'tirar o que mais incomoda'], ['Fortalecer', 'preparar o corpo para a sua rotina'], ['Voltar', 'retomar o que você deixou de fazer']];
const fasesSug = (fases) => fases.map(([nome, obj]) => `${nome}: ${obj}`).join('\n');
export const obstaculosSug = (p) => temaDe(p).obst.filter(([o]) => !p.pilha.itens.some((i) => frase(i.obs).toLowerCase() === o.toLowerCase())).map(([obs, ent]) => ({ obs, ent }));
export const parceirosSug = (p) => temaDe(p).parceiros.filter(([q]) => !p.parceiros.some((x) => frase(x.quem).toLowerCase() === q.toLowerCase())).map(([quem, mes]) => ({ ...VAZIO.parceiros, quem, sessoes: String(Math.max(1, Math.round(mes * Math.max(1, num(p.jornada.meses))))) }));

export const habitosSug = (p) => repertorio(p).habitos.filter((n) => !p.habitos.some((x) => frase(x.nome).toLowerCase() === n.toLowerCase())).map((nome) => ({ ...VAZIO.habitos, nome }));
export const procsSug = (p) => temaDe(p).procs.filter((n) => !p.procs.some((x) => frase(x.nome).toLowerCase() === n.toLowerCase())).map((nome) => ({ ...VAZIO.procs, nome, qtd: '1' }));
const semPreco = (p) => ({ equipe: p.parceiros.filter((x) => tem(x.quem) && !(num(x.sessoes) * num(x.valor))).map((x) => frase(x.quem)), procs: p.procs.filter((x) => tem(x.nome) && !(num(x.qtd) * num(x.valor))).map((x) => frase(x.nome)) });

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
    case 'patologia': return !tem(p.pat.nome) ? at('Sem a patologia, as próximas perguntas ficam genéricas. Escolha uma, mesmo que mude depois.') : t.id === 'geral' ? ok(`${frase(p.pat.nome)}. O plano inteiro vai girar em torno disso.`) : ok(`${frase(p.pat.nome)}. As próximas perguntas e sugestões já vão falar disso.`);
    case 'quem': return tem(p.paciente.quem) ? ok('Já dá para imaginar essa pessoa entrando no consultório.') : at('Comece pelo que mais se repete: mulheres ou homens, trabalho, momento de vida.');
    case 'tempo': { const h = haTempo(p); return h ? ok(`${maius(h)} convivendo com isso. Esse tempo diz o tamanho do que o seu plano resolve.`) : at('Falta há quanto tempo. Isso pesa muito na conversa.'); }
    case 'convenio': return tem(p.problema.convenio) ? ok('Isso vai responder “vou fazer pelo convênio” antes de ele falar.') : null;
    case 'dor': return tem(p.problema.dor) ? ok('É essa dor que faz alguém decidir. No roteiro, ela entra logo depois das primeiras perguntas.') : at('Pense no que ele fala com vergonha, ou no que conta quando já está saindo da sala.');
    case 'retrato': return perfilDe(p) ? ok('Paciente definido. Agora vamos ao tratamento: o que a ciência tem para essa pessoa.') : at('Falta dizer quem é esse paciente e a idade dele.');
    case 'habitos': { const f = p.habitos.filter((x) => tem(x.nome)); return f.length ? ok(`${f.length} ${f.length > 1 ? 'hábitos que ajudam' : 'hábito que ajuda'}. Isso também é tratamento, e o paciente precisa ver que faz parte do plano.`) : null; }
    case 'procs': { const f = p.procs.filter((x) => tem(x.nome)); const semEv = f.filter((x) => !x.evid).map((x) => frase(x.nome)); return !f.length ? ok('Sem procedimento, tudo bem: nem todo plano precisa.') : semEv.length ? at(`Marque o nível de evidência de ${lista(semEv)}. Ele aparece no seu documento.`) : ok(`${f.length} no plano. O valor de cada um a gente coloca no bloco Custos.`); }
    case 'casos': return tem(p.trat.simples) && tem(p.trat.complexo) ? ok('Essa diferença explica a sua faixa de preço: o mínimo é o caso simples, o máximo é o complexo.') : at('Sem essa diferença, fica difícil explicar por que um paciente paga mais que o outro.');
    case 'duracao': return !c.cons ? at('Falta quantas consultas você imagina. O paciente não vê esse número, mas o seu custo depende dele.') : num(p.trat.mesesMax) && num(p.trat.mesesMax) < c.meses ? at('O caso complexo está mais curto que o simples. Confira.') : ok(`${duracao(p)} no caso simples${c.mesesC > c.meses ? ` e ${dec1(c.mesesC)} no complexo` : ''}. As ${c.cons} consultas ficam só no seu custo: para o paciente, são quantas ele precisar.`);
    case 'diferencial': return tem(p.paciente.patologias) ? ok('Esse diferencial é o motivo de o paciente escolher você, e não outro. Ele volta quando a gente der nome à metodologia.') : null;
    case 'nicho': { const n = p.paciente.nicho.filter(Boolean).length; return n >= 3 ? ok(`${n} de 4. Esse público sustenta um plano.`) : at('Público difícil de sustentar um plano. Vale afunilar: volte ao perfil e escolha quem sente o problema todo dia e já paga por saúde.'); }
    case 'problema': return tem(p.problema.queixa) ? ok('Guarde essas palavras: na consulta, é assim que você vai devolver a história para ele.') : at('Sem o problema bem definido, o plano vira mais uma consulta. Escreva com as palavras do paciente.');
    case 'vida': return tem(p.problema.deixou) ? ok(`${maius(frase(p.problema.deixou))}. Isso vale muito mais para ele do que qualquer procedimento. Vai voltar na sua frase de conexão.`) : at('Falta o mais importante: o que ele deixou de viver. É daqui que sai o valor do plano.');
    case 'desejo': return tem(p.paciente.desejo) ? ok(`É isso que ele compra: “${frase(p.paciente.desejo)}”. O tratamento é o caminho.`) : null;
    case 'porque': return tem(p.problema.porque) ? ok('Pronto: já sabemos por que não resolveu antes. O seu tratamento precisa responder exatamente a isso.') : at('Se ele já tentou e não resolveu, vai se perguntar o que muda agora.');
    case 'causas': { const n = causasDe(p).length; return n >= 3 ? ok(`${n} causas. Esse é o seu mecanismo único: ele responde “já tentei de tudo” e “por que tanto profissional?” antes de o paciente perguntar.`) : at('Liste pelo menos 3 causas. Sem isso, o seu plano parece mais um tratamento igual aos que ele já fez.'); }
    case 'resolve': if (avisoTecnico(p.promessa.como)) return at(avisoTecnico(p.promessa.como).texto); return tem(p.promessa.como) ? ok('O paciente precisa entender isso numa frase. Leia em voz alta: se você tropeçar, simplifique.') : at('Sem explicar como o plano resolve o problema, o paciente compara você com os outros pelo preço.');
    case 'perguntas': return tem(p.conexao.perguntas) ? ok('Faça uma de cada vez e espere a resposta. O que ele contar é o que dá valor ao plano.') : null;
    case 'ponte': return tem(p.conexao.ponte) ? ok('Na consulta, troque pelas palavras exatas que o paciente usou.') : at('Essa frase é o coração da conexão. Junte o que ele perdeu com o que o plano devolve.');
    case 'agenda': { const n = num(p.paciente.agendaSemana); return n > 0 ? ok(`São uns ${Math.round(n * 4.33)} pacientes por mês para quem você já pode oferecer o plano, sem depender de gente nova.`) : null; }
    case 'meta': { const a = avisoCFM(p.promessa.frase) ?? avisoTrato(p.promessa.frase); return a ? at(a.texto) : tem(p.promessa.frase) ? ok('É disso que ele vai lembrar no caminho de casa. Fale olhando nos olhos e feche com um aperto de mão.') : at('Sem o trato, sobra só um tratamento. Diga o que ele vai estar vivendo quando mandar a foto para você.'); }
    case 'nome': { const a = avisoNome(p.promessa.nome); return a ? at(a.texto) : tem(p.promessa.nome) ? ok(`${frase(p.promessa.nome)}. A partir de agora é assim que o plano se chama em todo o roteiro.`) : null; }
    case 'jornada': return lerFases(p).length ? ok(`Contado assim: “${caminhoFalado(p)}”`) : at('Sem as fases, o paciente não enxerga o caminho. Três ou quatro já bastam.');
    case 'conte': return tem(p.entre.conte) ? ok('É isso que ele compra: saber que não está sozinho. Quando perguntar quantas consultas tem, responda: “quantas você precisar para ficar bem”. Só confira se tudo o que você oferece aqui entrou no seu custo.') : at('Falta dizer que ele pode contar com você. Sem isso, o plano vira uma lista de consultas.');
    case 'vitoria': return tem(p.jornada.micro) ? ok('É essa primeira melhora que segura o paciente no plano. Fale como algo que vocês vão buscar, não como promessa.') : at('Sem uma melhora cedo, muita gente desiste no primeiro mês.');
    case 'obstaculos': { const n = p.pilha.itens.filter((i) => tem(i.ent)).length; return n ? ok(`${n} ${n > 1 ? 'obstáculos viraram itens' : 'obstáculo virou item'} do plano. É isso que separa um acompanhamento de consultas soltas.`) : null; }
    case 'apresenta': return p.ciclo.fecha === 'volta' ? ok('Você fala a faixa, sai para cotar e volta com o valor. A saída dá tempo de ele pensar.') : p.ciclo.fecha === 'dupla' ? ok(`Fechamento em dupla: você recomenda e ${tem(p.ciclo.sec) ? frase(p.ciclo.sec) : 'a secretária'} conduz o investimento. A regra é a mesma: fala a faixa e espera.`) : ok('Você conduz do começo ao fim. Falou a faixa, silêncio: deixe o paciente pensar e responder.');
    case 'caminhos': return tem(p.conexao.caminhos) ? ok('Mostrar os dois caminhos conduz a decisão sem empurrar.') : null;
    case 'analogias': return tem(p.conexao.analogias) ? ok('Ensaie em voz alta: a analogia só funciona se sair natural.') : null;
    case 'faixa': { if (c.cons && !c.cobreC) return at(`Entregar o caso complexo custa cerca de ${brl(c.pisoC)}, e o topo da faixa não paga isso depois dos impostos. Suba o caso complexo.`); if (!c.cons) return at('A faixa depende do número de consultas, que está no bloco Plano.'); const v = valorPercebido(p); return v.faltam.length > 3 ? at(`Antes de subir o valor, feche o que sustenta ele: faltam ${v.faltam.length} pontos antes dos números. O primeiro é “${v.faltam[0].t.toLowerCase()}”.`) : ok('O problema, o tratamento e a conexão estão fortes, e é isso que sustenta o valor. Suba a margem até o maior valor que você fala com segurança.'); }
    case 'pagamento': return c.alvo ? ok(`Em ${c.n}x fica ${brl2(c.parcela)} por mês. Só fale das parcelas depois que ele responder ao valor.`) : null;
    case 'entrega': return ok('Releia item por item: se tirar e o resultado não mudar, tire. Menos coisa também é mais fácil de seguir.');
    case 'entre': return tem(p.entre.quando) ? ok(`${maius(frase(p.entre.quando))}: a secretária puxa a conversa toda semana, e o paciente sente que tem alguém com ele.`) : at('Defina o dia e a hora do check-in. Sem isso ele vira “quando der”.');
    case 'intercorrencia': return tem(p.entre.intercorrencia) ? ok('Ensaie essa resposta. Quem vive com dor tem medo da próxima crise, e ouvir que existe um caminho já acalma.') : at('Todo paciente vai perguntar o que fazer numa crise. Deixe a resposta pronta.');
    case 'medir': return tem(p.metricas.scores) ? ok('Melhora que o paciente não vê não conta. Mostre a evolução em toda consulta.') : null;
    case 'parceiros': { const n = p.parceiros.filter((x) => tem(x.quem)).length; return n ? ok(`${n > 1 ? `${n} profissionais` : 'Um profissional'} no plano com você. Quanto custa cada um a gente coloca no bloco Parceiros.`) : null; }
    case 'equipe': { const f = semPreco(p).equipe; return f.length ? at(`Falta sessão ou valor de ${lista(f)}. Sem isso o custo sai menor do que é.`) : c.vParceiros ? ok(`A equipe custa ${brl(c.vParceiros)} por paciente.`) : null; }
    case 'seutempo': return c.tempo ? ok(`O seu tempo vale ${brl(c.tempo)} neste plano: ${brl(c.vConsultas)} de consultas e ${brl(c.vCheckins)} de check-ins.`) : null;
    case 'enxugar': { const e = economias(p).filter((x) => x.aplicar); return e.length ? at(`Ainda dá para cortar cerca de ${brl(e[0].economia)} por paciente. Se for essencial para o resultado, mantenha.`) : ok('Custo enxuto. O que ficou é o que ajuda o paciente a ficar bem.'); }
    case 'insumos': { const f = semPreco(p).procs; return !num(p.calc.imp) ? at('Imposto zerado? Confira com o seu contador, porque ele sai do valor-alvo.') : f.length ? at(`Falta quantidade ou insumo de ${lista(f)}.`) : c.vProcs ? ok(`Os procedimentos somam ${brl(c.vProcs)} de insumo por paciente.`) : null; }
    default: return null;
  }
}

// ---------- diagnóstico: o que eu mudaria antes de oferecer ----------
// [bloco, texto]. Só o que os próprios números e textos do plano mostram.
export function diagnostico(p) {
  const c = calcular(p);
  const d = [];
  const add = (bloco, passo, texto) => d.push({ bloco, passo, texto });
  for (const [k, nomeCampo, passo] of [['promessa.frase', 'no trato', 'meta'], ['promessa.nome', 'no nome', 'nome'], ['entre.conte', 'no “conte comigo”', 'conte']]) {
    const a = avisoCFM(pega(p, k));
    if (a) add('plano', passo, `Há a palavra “${a.palavra}” ${nomeCampo}. ${a.texto}`);
  }
  for (const [k, passo, bl] of [['promessa.como', 'resolve', 'plano'], ['promessa.diferente', 'resolve', 'plano'], ['promessa.frase', 'meta', 'plano'], ['conexao.analogias', 'analogias', 'conexao']]) { const t = avisoTecnico(pega(p, k)); if (t) add(bl, passo, t.texto); }
  if (avisoNome(p.promessa.nome)) add('plano', 'nome', avisoNome(p.promessa.nome).texto);
  if (p.paciente.nicho.filter(Boolean).length < 3) add('paciente', 'nicho', 'O público marca menos de 3 dos 4 critérios. Vale afunilar antes de oferecer.');
  for (const f of valorPercebido(p).faltam) add(f.bloco, f.passo, f.falta);
  if (c.cons && c.alvo && c.sobra < c.tempo) add('receita', 'sobra', `Sobram ${brl(c.sobra)}, menos do que o seu tempo vale (${brl(c.tempo)}). Suba a margem ou tire um item caro.`);
  else if (c.alvo && c.terceiros / c.alvo > 0.45) add('parceiros', 'equipe', `Equipe e procedimentos levam ${Math.round((c.terceiros / c.alvo) * 100)}% do valor-alvo. Negocie o valor por sessão ou troque parte por atendimento em grupo.`);
  if (semPreco(p).equipe.length) add('parceiros', 'equipe', `Falta quantidade ou valor de ${lista(semPreco(p).equipe)}. O custo do plano está saindo menor do que é.`);
  if (semPreco(p).procs.length) add('custos', 'insumos', `Falta quantidade ou insumo de ${lista(semPreco(p).procs)}. Se não tem custo, escreva 0 ou tire da lista.`);
  if (c.cons && c.alvo && !c.cobreC) add('receita', 'faixa', `O caso complexo custa cerca de ${brl(c.pisoC)} para entregar, e o topo da faixa (${brl(c.X2)}) não cobre isso com os impostos. Suba o caso complexo.`);
  if (!tem(p.entre.intercorrencia)) add('entregas', 'intercorrencia', 'Falta o combinado para crise fora do horário. O paciente vai perguntar.');
  if (!tem(p.entre.quando)) add('entregas', 'entre', 'O check-in está sem dia e horário.');
  if (!tem(p.ciclo.renovacao)) add('conexao', 'renovacao', 'Falta combinar a próxima fase, proposta antes da última consulta.');
  return d;
}

// ---------- pré-resposta do Raio-X (seção 10.1): sugere, a pessoa confirma ----------
export function sugerirRaioX(p) {
  const c = calcular(p);
  const s = {};
  const v = (i, sim, parte = false) => { s[i] = sim ? 2 : parte ? 1 : 0; };
  const itens = p.pilha.itens.filter((i) => tem(i.ent));
  const parc = p.parceiros.filter((x) => tem(x.quem));
  v(0, tem(p.pat.nome) && !!perfilDe(p), tem(p.pat.nome) || !!perfilDe(p));
  v(1, p.paciente.nicho[0] && p.paciente.nicho[1], p.paciente.nicho[0] || p.paciente.nicho[1]);
  v(2, num(p.problema.score) > 0);
  v(3, tem(p.problema.deixou));
  v(4, tem(p.problema.tentou) && tem(p.problema.porque), tem(p.problema.tentou));
  v(5, tem(p.problema.tempo));
  v(6, tem(p.promessa.frase) && !avisoTrato(p.promessa.frase), tem(p.promessa.frase));
  v(7, tem(p.entre.intercorrencia));
  v(8, tem(p.promessa.nome) && tem(p.promessa.secretaria), tem(p.promessa.nome));
  if (tem(p.promessa.frase)) v(9, !avisoCFM(p.promessa.frase));
  v(10, p.jornada.fases.split('\n').filter(tem).length >= 3 && /:/.test(p.jornada.fases), tem(p.jornada.fases));
  v(11, tem(p.jornada.micro));
  v(14, itens.length >= 3, itens.length > 0);
  v(17, tem(p.entre.conte));
  v(18, tem(p.entre.quando), tem(p.entre.canal));
  v(20, tem(p.metricas.scores));
  v(21, tem(p.metricas.alertas) && tem(p.metricas.acao), tem(p.metricas.alertas));
  if (parc.length) v(22, parc.every((x) => num(x.sessoes) * num(x.valor) > 0) && tem(p.parcPag), true);
  v(23, c.cons > 0 && c.piso > 0 && num(p.calc.imp) > 0, c.piso > 0);
  v(24, c.cons > 0 && c.alvo > 0);
  v(25, num(p.calc.taxa) > 0);
  v(26, tem(p.invest.contrato));
  v(28, tem(p.conexao.caminhos));
  v(29, tem(p.ciclo.renovacao));
  return s;
}

// ---------- a jornada: as fases e os marcos. Sem semana marcada: cada paciente tem o seu tempo ----------
export function lerFases(p) {
  return p.jornada.fases.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 8).map((l) => {
    const [antes, ...resto] = l.split(':');
    return { nome: antes.replace(/\([^)]*\)/, '').trim(), objetivo: resto.join(':').trim() };
  });
}
export function linhaDoTempo(p) {
  const marcos = [];
  if (tem(p.jornada.micro)) marcos.push({ tipo: 'vitoria', t: 'A primeira melhora que vocês vão buscar', d: semSemana(p.jornada.micro) });
  if (tem(p.promessa.frase)) marcos.push({ tipo: 'meta', t: 'O trato', d: falaCompleta(p.promessa.frase) });
  if (tem(p.ciclo.renovacao)) marcos.push({ tipo: 'renovacao', t: 'Depois do plano', d: maius(frase(p.ciclo.renovacao)) });
  return { fases: lerFases(p), marcos };
}
// Fala com o ponto final que a pessoa escreveu ("Temos um trato?" não ganha outro ponto).
export const falaCompleta = (s) => { const v = String(s ?? '').trim(); return !v || /[.!?]$/.test(v) ? v : `${frase(v)}.`; };

// ---------- roteiro da consulta (seção 11) ----------
// Cada fala é uma lista de pedaços: texto ou { falta: rótulo, bloco, passo }, que a tela pinta e liga ao campo.
// Os 12 passos são os do Framework de Vendas (Método Dr. Adriano Scaff). (Parênteses) = trocar na hora.
const gerundio = (t) => t.replace(/^([a-zà-ú]+?)(ar|er|ir)\b/, (_, a, b) => `${a}${{ ar: 'ando', er: 'endo', ir: 'indo' }[b]}`);
export function roteiro(p) {
  const c = calcular(p);
  const dupla = p.ciclo.fecha === 'dupla';
  const volta = p.ciclo.fecha === 'volta';
  const causas = causasDe(p);
  const temSec = tem(p.ciclo.sec);
  const secF = temSec ? frase(p.ciclo.sec) : { falta: 'nome da secretária', bloco: 'conexao', passo: 'apresenta' };
  const fases = lerFases(p);
  const v = (caminho, rotulo, bloco, passo, f = frase) => (tem(pega(p, caminho)) ? f(pega(p, caminho)) : { falta: rotulo, bloco, passo });
  const valor = (n, fmt = brl) => (c.cons && n > 0 ? fmt(n) : { falta: 'número de consultas', bloco: 'plano', passo: 'duracao' });
  const fala = (...x) => x;
  const quer = tem(p.paciente.desejo) ? minus(p.paciente.desejo).split(', ')[0] : '';
  const nome = v('promessa.nome', 'nome da metodologia', 'plano', 'nome');
  const doDesejo = (f) => (quer ? f(quer) : { falta: 'o que ele quer de volta', bloco: 'paciente', passo: 'desejo' });
  const sessoes = p.parceiros.filter((x) => tem(x.quem)).map((x) => `sessões de ${minus(x.quem)}`);
  const caminhos = p.conexao.caminhos.split('\n').map((x) => x.trim()).filter(Boolean);
  const m = [
    ['Conexão', 'Quebre o gelo antes de falar do problema. Use o que a secretária levantou na pré-consulta.', [
      fala('(Nome do paciente), tudo bem? ', dupla || temSec ? secF : 'A minha secretária', ' me contou que você está vindo de (cidade), certo?'),
      fala('E como estão as coisas por lá?'),
      fala('Também me falaram que você (algo que ele contou). Me conta mais disso!')]],
    ['A dor e o impacto', 'Pergunte, não explique. Cave o que ele não conta sozinho: sono, trabalho, convívio, peso, humor em casa.', [
      ...(tem(p.conexao.perguntas) ? p.conexao.perguntas.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 8) : PERGUNTAS_CONEXAO).map((x) => fala(x)),
      tem(p.problema.dor) && { acao: `O que ele talvez não conte de cara: ${minus(p.problema.dor)}. Se aparecer, pare e escute.` }]],
    ['O motivo verdadeiro', 'Ninguém compra um procedimento. Ele compra o que quer voltar a ter. A partir daqui, a conversa é sobre isso.', [
      fala('Por que é importante para você resolver isso agora?'),
      quer && { acao: `Ouça até aparecer o motivo. No seu paciente típico: ${quer}.` }]],
    ['O que já fez', 'Não critique o tratamento anterior. Pergunte, e deixe ele mesmo concluir.', [
      fala('O que você já fez de tratamento?'), fala('Resolveu?'), fala('Você acha que fazer mais do mesmo vai resolver?')]],
    ['Resumo com “sins”', 'Devolva a história com as palavras dele e colete confirmações.', [
      fala('Deixa eu ver se entendi: você está há ', v('problema.tempo', 'há quanto tempo', 'paciente', 'tempo', () => haTempo(p)), ' com isso, ', v('problema.deixou', 'o que ele deixou de fazer', 'paciente', 'vida', (x) => deixouDe(minus(x))), ', já tentou ', v('problema.tentou', 'o que já tentou', 'paciente', 'tentou', (x) => comE(minus(x))), ' e não resolveu. É isso?'),
      { acao: 'Espere o “é isso”. Cada sim mostra para ele o tamanho do problema.' }]],
    ['Custo da inação', 'O preço de continuar igual, na vida dele. Nunca em dinheiro.', [
      fala('Como seria passar mais seis meses, um ano, três anos assim?'), { acao: 'Silêncio. Deixe ele imaginar.' }, fala('Você tomou a decisão de mudar isso?')]],
    ['Cenário desejado e trato', 'Faça ele se ver com o resultado: nome, lugar, pessoas. Feche com um trato.', [
      fala('Imagina você acordando sem isso e ', doDesejo(gerundio), '. Consegue se ver lá?'),
      tem(p.promessa.frase) ? fala(falaCompleta(p.promessa.frase), /trato|combinad/i.test(p.promessa.frase) ? '' : ' Temos um trato?') : fala({ falta: 'o trato com o paciente', bloco: 'plano', passo: 'meta' }),
      { acao: 'Aperto de mão.' }]],
    ['Expectativa e os dois caminhos', 'Você não promete cura, promete se dedicar. Descreva os dois caminhos sem dizer qual é melhor, e deixe ele escolher.', [
      fala(v('conexao.expectativa', 'a sua fala de expectativa', 'conexao', 'caminhos'), '.'),
      ...(caminhos.length ? caminhos.map((x) => fala(x)) : [fala({ falta: 'os dois caminhos', bloco: 'conexao', passo: 'caminhos' })]),
      fala('Qual dos dois você quer?')]],
    ['Metodologia', 'É aqui que entra o plano que você desenhou. Fale simples, sem termo técnico: o objetivo é ele entender por que é diferente e já responder às objeções antes do preço.', [
      fala('Você acha que existe um remédio milagroso, ou que vai ser um tratamento combinado, por alguns meses?'),
      fala('Aqui eu trabalho com a metodologia ', nome, '. ', fases.length ? caminhoFalado(p) : { falta: 'fases da jornada', bloco: 'plano', passo: 'jornada' }),
      causas.length ? fala(`Esse problema tem ${causas.length} causas que andam juntas: ${lista(causas.map(minus))}. Se a gente cuidar de uma só, as outras trazem ele de volta.`) : fala({ falta: 'as causas que o seu método trata', bloco: 'plano', passo: 'causas' }),
      tem(p.promessa.diferente) && fala(`${frase(p.promessa.diferente)}.`),
      fala(v('promessa.como', 'como o plano resolve o problema', 'plano', 'resolve'), '.'),
      fala(v('conexao.analogias', 'uma analogia sua', 'conexao', 'analogias', (x) => frase(x.split('\n').filter(tem)[0]).replace(/^["“]|["”]$/g, '')), '. Faz sentido?'),
      tem(p.jornada.micro) && fala(`A primeira coisa que a gente vai buscar é esta: ${minus(semSemana(p.jornada.micro))}.`),
      fala(v('entre.conte', 'como você diz que ele pode contar com você', 'plano', 'conte', falaCompleta)),
      fala(v('entre.intercorrencia', 'o que fazer numa crise fora do horário', 'entregas', 'intercorrencia', falaCompleta)),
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
// Objeção se responde voltando ao problema e à vida dele, nunca comparando valores.
export function objecoes(p) {
  const quer = minus(p.paciente.desejo).split(', ')[0];
  return [
    ['Está caro', `Entendo. Me ajuda a entender uma coisa: ${quer ? `pensando em ${quer}` : 'pensando no que você me contou que quer voltar a viver'}, o que você sente que falta para começar?`],
    ['Preciso falar com meu marido / minha esposa', 'Faz todo o sentido. Quem vive isso com você também precisa entender o plano. Quer que eu marque 15 minutos com vocês dois?'],
    ['Não tenho limite no cartão', 'Podemos dividir entre dois cartões, ou uma entrada e o restante no cartão.'],
    ['Vou fazer pelo convênio', `Você pode, e eu respeito. Só me diz uma coisa: ${tem(p.problema.convenio) ? `o que costuma acontecer lá é ${lista(p.problema.convenio.split(/,\s*/).slice(0, 3).map(minus))}. Foi assim com você também?` : 'o que você já fez por lá resolveu?'}`],
    ['Quantas consultas tem?', 'Quantas você precisar para ficar bem. Esse é o objetivo do plano.'],
    ['E se der uma crise de madrugada?', falaCompleta(p.entre.intercorrencia) || 'Você me manda mensagem. Se for forte demais, vai ao pronto-socorro e me avisa. No dia seguinte a equipe fala com você e, se precisar, a gente antecipa o seu retorno.'],
    ['E se eu não melhorar?', 'Nenhum médico pode te prometer resultado. O que eu te digo é que eu não vou te deixar no meio do caminho: a gente vai ajustando o caminho juntos, e você pode contar comigo do começo ao fim.'],
    ['Vou pensar', 'Claro. O que ainda não ficou claro sobre como a gente vai resolver isso?'],
  ];
}
const falaTexto = (f) => f.map((x) => (typeof x === 'string' ? x : `[preencha: ${x.falta}]`)).join('').replace(/([.?!”"])\.(?=\s|$)/g, '$1');
export const roteiroTexto = (p) => `${roteiro(p).map((m, i) => `${i + 1}. ${m.t.toUpperCase()}\n${m.porque}\n${m.falas.map((f) => (f.acao ? `  (${f.acao})` : `- "${falaTexto(f)}"`)).join('\n')}`).join('\n\n')}\n\nOBJEÇÕES\nAntes de responder, confirme: "Tirando isso, você quer começar?"\n${objecoes(p).map(([o, r]) => `- ${o}: "${r}"`).join('\n')}`;

export const renovacaoFala = (p) => [
  `Lembra do nosso trato? Quando você chegou aqui, ${tem(p.problema.deixou) ? `você ${deixouDe(minus(p.problema.deixou)).replace(/^deixou/, 'tinha deixado').replace(/^sente/, 'sentia')}` : 'você me contou o que queria voltar a viver'}. E olha você agora: (o que ele voltou a fazer).`,
  `O próximo passo é: ${minus(p.ciclo.renovacao.split(/\.\s/)[0].replace(/, proposta .*$/i, '')) || '[preencha: próxima fase]'}. Faz sentido seguir comigo?`,
  'Você conhece alguém passando pelo que você passava? Eu ficaria feliz em ajudar também.',
];

// ---------- resumo para WhatsApp (seção 14) ----------
export function textoWhatsApp(p) {
  const c = calcular(p);
  const r = raioX(p);
  const L = (t, v) => (tem(v) ? `*${t}:* ${frase(v)}\n` : '');
  const f = lerFases(p);
  return `*${frase(p.promessa.nome) || 'Plano de acompanhamento'}*\n${[p.meta.medico, p.meta.esp].filter(tem).join(' · ')}\n\n${L('Para quem', perfilDe(p))}${L('Problema que resolve', p.problema.queixa)}${L('O que devolve', p.paciente.desejo)}${L('O trato', p.promessa.frase)}${L('Fases', f.map((x) => x.nome).join(' → '))}${L('Primeira melhora', semSemana(p.jornada.micro))}${c.cons ? `*Faixa:* ${brl(c.alvo)} a ${brl(c.X2)}\n*Valor-alvo:* ${brl(c.alvo)} ou ${c.n}x de ${brl2(c.parcela)}\n` : ''}${r.faltando < 31 ? `\n*Raio-X:* ${r.total}/100\n${r.correcoes[0] ? `*Primeira correção:* ${r.correcoes[0].correcao}` : ''}` : ''}`.trim();
}
export { BLOCOS, INDICADORES, RETENCAO, economias, valorPercebido };
