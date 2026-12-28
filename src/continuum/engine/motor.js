// A "inteligência" do Continuum: a partir do que já foi respondido, propõe os próximos textos,
// comenta cada resposta, monta a linha do tempo, o roteiro e o diagnóstico do plano.
// Tudo por regra, sem serviço externo: não custa por uso e responde na hora.
import { avisoCFM, avisoNome, avisoTecnico, BLOCOS, brl, brl2, calcular, dec1, INDICADORES, num, pega, raioX, RETENCAO, tem } from './plano.js';
import { temaDe } from './temas.js';
import { causasDe, economias, valorPercebido } from './balanca.js';

export const frase = (s) => String(s ?? '').trim().replace(/[.;,\s]+$/, '');
// minúscula na primeira letra, sem estragar siglas ("IMC alto" continua igual)
export const minus = (s) => { const v = frase(s); return v && !/^[A-ZÀ-Ú]{2}/.test(v) ? v[0].toLowerCase() + v.slice(1) : v; };
const maius = (s) => { const v = String(s ?? '').trim(); return v ? v[0].toUpperCase() + v.slice(1) : v; };
// "Na semana 3: dormir bem" vira "na semana 3, dormir bem" quando entra no meio de uma frase
const semanaDentro = (s) => minus(s).replace(/^((?:na )?semana \d+[^:]{0,24}):\s*/i, '$1, ').replace(/^semana/, 'na semana');
const lista = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} e ${a.at(-1)}` : a[0] ?? '');
const doutor = (p) => { const m = p.meta.medico.trim(); return !m ? '' : /^dr/i.test(m) ? m : `Dr(a). ${m}`; };

const infinitivo = (s) => /^[a-zà-ú]+(ar|er|ir|or|ôr)\b/.test(s);
export const haTempo = (p) => frase(p.problema.tempo).replace(/^(há|ha|faz)\s+/i, '');
// "deixou de jogar bola" quando a resposta começa com verbo; senão, "sente falta de: ..."
// "jogar bola, treinar" vira "jogar bola e treinar"; se a pessoa já escreveu o "e", fica como está
const comE = (txt) => (/ e [^,]*$/.test(txt) ? txt : lista(txt.split(', ')));
const deixouDe = (t) => { const txt = comE(t); return infinitivo(txt) ? `deixou de ${txt}` : `sente falta de: ${txt}`; };
const voltarA = (txt) => (infinitivo(txt) ? `para você ${txt}` : `para você chegar em: ${txt}`);
export const semanasDoPlano = (p) => num(p.promessa.prazo) || Math.round(Math.max(1, num(p.jornada.meses)) * 4);
const metaNota = (p) => { const s = num(p.problema.score); return s >= 2 ? [s, Math.floor(s / 2)] : null; };

// Consultas espalhadas pelo plano: começo, semana 2, e o resto dividido até a semana final.
export function semanasDasConsultas(p) {
  const n = Math.round(num(p.jornada.consultas)) || Math.round(num(p.jornada.meses)) + 1;
  const fim = semanasDoPlano(p);
  if (n <= 1) return [0];
  if (n === 2) return [0, fim];
  const meio = Array.from({ length: n - 2 }, (_, i) => Math.round(2 + ((fim - 2) * i) / (n - 2)));
  return [...new Set([0, ...meio, fim])].sort((a, b) => a - b);
}
const intervaloSug = (p) => `Semanas ${lista(semanasDasConsultas(p).map(String))}`;

// ---------- sugestões ----------
// Devolve { textos: [frases prontas para o campo], partes: [pedaços que se somam] }.
export function sugerir(p, caminho) {
  const t = temaDe(p);
  const sem = semanasDoPlano(p);
  const mn = metaNota(p);
  // "Treinar, dormir bem, viajar": a meta leva só o primeiro; a promessa leva todos
  const desejos = minus(p.paciente.desejo).split(', ');
  const desejo = lista(desejos);
  const nome = frase(p.promessa.nome) || 'o programa';
  const cons = Math.round(num(p.jornada.consultas)) || Math.round(num(p.jornada.meses)) + 1;
  const meio = Math.round(sem / 2);
  const alvoNota = t.nota && mn ? `${t.medida} de ${mn[0]} para ${mn[1]} ou menos` : null;
  const levar = alvoNota ? `levar ${t.medida === 'dor' ? 'sua dor' : `a nota de ${t.medida}`} do ${mn[0]} para ${mn[1]} ou menos` : t.prom ?? `reduzir ${t.medida === 'dor' ? 'a dor' : `o impacto de ${t.medida}`} no seu dia a dia`;
  const comDesejo = desejo ? ` e te ajudar a ${/^[a-zà-ú]+[aei]r\b/.test(desejo) ? desejo : `chegar em: ${desejo}`}` : '';
  const S = {
    'paciente.perfil': { textos: t.perfil },
    'paciente.patologias': { textos: [] },
    'problema.queixa': { textos: t.queixa },
    'paciente.desejo': { partes: t.desejo },
    'problema.impacto': { partes: t.impacto },
    'problema.tentou': { partes: t.tentou },
    'problema.tempo': { textos: ['1 ano', '3 anos', '5 anos'] },
    'problema.deixou': { partes: t.deixou },
    'problema.porque': { textos: ['Cada tratamento cuidou de uma parte, e ninguém acompanhou o conjunto.', 'Aliviou por um tempo, mas não tratou o que faz o problema voltar.', 'Faltou acompanhamento: começou bem e parou no meio.'] },
    'promessa.como': { textos: [t.como] },
    'promessa.causas': { partes: t.causas },
    'promessa.diferente': { textos: [`O que você já fez cuidou de uma parte. Aqui a gente olha as ${causasDe(p).length || 'várias'} causas do seu problema ao mesmo tempo, com uma equipe que conversa sobre o seu caso.`, 'Os outros tratamentos cuidaram do sintoma. O nosso cuida do que faz o sintoma voltar.'] },
    'conexao.perguntas': { textos: [PERGUNTAS_CONEXAO.join('\n')] },
    'conexao.ponte': { textos: [ponteSug(p)] },
    'paciente.objetivo2': { textos: t.id === 'emag' ? ['Treinar sem dor no joelho e na coluna.'] : ['Perder peso para aliviar o corpo.', 'Dormir melhor.', 'Reduzir os remédios com segurança.'] },
    'promessa.resultado': { textos: [
      ...(alvoNota ? [`Meta: ${alvoNota}${desejo ? ` e ${desejos[0]}` : ''} em ${sem} semanas.`, `Meta: ${alvoNota} em ${sem} semanas.`] : []),
      ...(t.metas ?? []).map((m) => m.replace('{sem}', sem)),
      ...(!alvoNota && !t.metas ? [`Meta: reduzir pela metade a nota de ${t.medida} em ${sem} semanas.`] : []),
    ] },
    'promessa.nome': { textos: t.nomes },
    'promessa.frase': { textos: [`Em ${sem} semanas, o nosso objetivo é ${levar}${comDesejo}, com acompanhamento toda semana.`] },
    'promessa.secretaria': { textos: [`Aqui no consultório existe ${tem(p.promessa.nome) ? `uma metodologia chamada ${nome}:` : 'uma metodologia própria:'} um acompanhamento de ${dec1(Math.max(1, num(p.jornada.meses)))} ${num(p.jornada.meses) > 1 ? 'meses' : 'mês'}, com meta e prazo, em que a equipe fica junto com o paciente entre as consultas.`] },
    'jornada.consultas': { textos: [String(Math.round(num(p.jornada.meses)) + 1)] },
    'jornada.intervalo': { textos: [intervaloSug(p)] },
    'jornada.fases': { textos: [fasesSug(t, sem), fasesSug({ fases: FASES_PACIENTE }, sem)] },
    'jornada.micro': { textos: [t.micro] },
    'jornada.preop': { textos: t.id === 'protese' ? ['Preparo com nutrição e condicionamento; pós com fisioterapia dedicada e nutrição para cicatrização.'] : [] },
    'pilha.garantia': { textos: [`Se você fizer os check-ins e as sessões e não houver melhora na nota até a semana ${meio}, fazemos uma consulta extra de reavaliação sem custo.`] },
    'pilha.bonus': { partes: ['Kit de boas-vindas', 'Guia impresso da jornada', 'Grupo de pacientes com temas do mês', 'Consulta com a família'] },
    'ciclo.quem': { textos: [`${p.ciclo.fecha === 'dupla' ? 'O médico apresenta e recomenda' : 'O próprio médico'}, na primeira consulta, depois do exame físico.`] },
    'conexao.caminhos': { textos: [`Caminho 1: uma consulta rápida, de 10 minutos, uma receita, tratamento com várias pessoas ao mesmo tempo e retorno só daqui a 4 meses.\nCaminho 2: ${dec1(Math.max(1, num(p.jornada.meses)))} ${num(p.jornada.meses) > 1 ? 'meses acompanhado' : 'mês acompanhado'} de perto por mim, com uma equipe que conversa sobre o seu caso${p.parceiros.some((x) => tem(x.quem)) ? ` (${lista(p.parceiros.filter((x) => tem(x.quem)).map((x) => minus(x.quem)))})` : ''} e acesso direto a mim.`] },
    'conexao.expectativa': { textos: [`A medicina não cura todo mundo, mas eu dediquei a minha carreira ${AREA[t.id] ?? `a cuidar de quem vive com ${t.id === 'geral' ? 'esse problema' : t.t.toLowerCase()}`} e vou fazer tudo o que estiver ao meu alcance para você melhorar.`] },
    'conexao.analogias': { textos: ANALOGIAS.map((a) => a[1]) },
    'ciclo.renovacao': { textos: [`Fase de manutenção de 6 meses, proposta na consulta da semana ${semanasDasConsultas(p).at(-2) ?? meio}, com os resultados em mãos.`] },
    'ciclo.indicacao': { textos: [`Na semana ${sem}: pedir depoimento, com consentimento por escrito, e a indicação de alguém que passa pelo mesmo problema.`] },
    'invest.pagamento': { textos: [`${Math.max(1, num(p.calc.parcelas))}x no cartão ou à vista com ${dec1(num(p.calc.desc))}% de desconto.`] },
    'invest.contrato': { textos: ['Contrato com regras de desistência, interrupção e reembolso, revisado por advogado. Nota fiscal com o valor total.'] },
    'invest.primeiros': { textos: ['Valor cheio ou nada. Condição especial só com contrapartida: depoimento com consentimento por escrito e indicações.'] },
    'entregas.procedimentos': { textos: [`${cons} consultas; ${t.proc}; reavaliações nas semanas 0, ${meio} e ${sem}.`] },
    'entre.canal': { textos: ['WhatsApp do consultório'] },
    'entre.quando': { textos: ['Toda sexta, até 10h', 'Toda segunda, até 10h'] },
    'entre.quem': { textos: ['A secretária recebe e organiza; o médico vê só os alertas.'] },
    'entre.regra': { textos: [`3 perguntas, menos de 5 minutos: nota de ${t.medida === 'peso' || t.medida === 'glicada' ? 'disposição' : t.medida}, sono e se seguiu o combinado. Não é consulta: o que for clínico vai para o prontuário.`] },
    'metricas.scores': { textos: [`${t.escores}, nas semanas 0, ${meio} e ${sem}.`] },
    'metricas.alertas': { textos: ['Não respondeu o check-in, desmarcou consulta ou a nota piorou 2 pontos.'] },
    'metricas.acao': { textos: ['A secretária liga em até 48h; o médico revisa o caso no mesmo dia.'] },
    parcPag: { textos: ['Valor especial por sessão, pago no fim do mês contra nota, pelas sessões feitas.'] },
    'paciente.onde': { partes: ['Agenda atual', 'Indicação de pacientes', 'Indicação de colegas', 'Redes sociais'] },
  }[caminho] ?? {};
  const unicos = (a) => [...new Set((a ?? []).filter(tem))];
  return { textos: unicos(S.textos), partes: unicos(S.partes) };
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
function fasesSug(t, sem) {
  const n = t.fases.length;
  // fases que cobrem o plano inteiro: a primeira é curta, as outras dividem o resto
  const cortes = [0, Math.max(1, Math.round(sem / 8)), ...Array.from({ length: n - 2 }, (_, i) => Math.round(sem / 8 + ((sem * 7) / 8) * ((i + 1) / (n - 1)))), sem];
  return t.fases.map(([nome, obj], i) => { const a = cortes[i] + 1; const b = Math.max(a, cortes[i + 1]); return `${nome} (${a === b ? `semana ${a}` : `semanas ${a} a ${b}`}): ${obj}`; }).join('\n');
}
export const obstaculosSug = (p) => temaDe(p).obst.filter(([o]) => !p.pilha.itens.some((i) => frase(i.obs).toLowerCase() === o.toLowerCase())).map(([obs, ent]) => ({ obs, ent }));
export const parceirosSug = (p) => temaDe(p).parceiros.filter(([q]) => !p.parceiros.some((x) => frase(x.quem).toLowerCase() === q.toLowerCase())).map(([quem, mes]) => ({ quem, sessoes: String(Math.max(1, Math.round(mes * Math.max(1, num(p.jornada.meses))))), valor: '' }));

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
    case 'perfil': return !tem(p.paciente.perfil) ? null : t.id === 'geral' ? ok('Anotado. É para essa pessoa que o plano inteiro vai falar.') : ok(`Anotado. Pelo que você descreveu, vou usar o repertório de ${t.t.toLowerCase()} nas sugestões daqui para frente. Troque o que não combinar com você.`);
    case 'diferencial': return tem(p.paciente.patologias) ? ok('Esse diferencial é o motivo de o paciente escolher você, e não outro. Ele volta quando a gente der nome à metodologia.') : null;
    case 'nicho': { const n = p.paciente.nicho.filter(Boolean).length; return n >= 3 ? ok(`${n} de 4. Esse público sustenta um plano.`) : at('Público difícil de sustentar um plano. Vale afunilar: volte ao perfil e escolha quem sente o problema todo dia e já paga por saúde.'); }
    case 'problema': { if (!tem(p.problema.queixa)) return at('Sem o problema bem definido, o plano vira mais uma consulta. Escreva com as palavras do paciente.'); const h = haTempo(p); return ok(h ? `${maius(h)} convivendo com isso. Esse tempo diz o tamanho do que o seu plano resolve.` : 'Problema claro. Falta dizer há quanto tempo ele convive com isso: o tempo pesa muito na conversa.'); }
    case 'vida': return tem(p.problema.deixou) ? ok(`${maius(frase(p.problema.deixou))}. Isso vale muito mais para ele do que qualquer procedimento. Vai voltar na sua frase de conexão.`) : at('Falta o mais importante: o que ele deixou de viver. É daqui que sai o valor do plano.');
    case 'desejo': return tem(p.paciente.desejo) ? ok(`É isso que ele compra: “${frase(p.paciente.desejo)}”. O tratamento é o caminho.`) : null;
    case 'tentou': return tem(p.problema.porque) ? ok('Pronto: já sabemos por que não resolveu antes. No próximo bloco você mostra por que com você é diferente.') : tem(p.problema.tentou) ? at('Falta o porquê. Se ele já tentou e não resolveu, vai se perguntar o que muda agora.') : null;
    case 'causas': { const n = causasDe(p).length; return n >= 3 ? ok(`${n} causas. Esse é o seu mecanismo único: ele responde “já tentei de tudo” e “por que tanto profissional?” antes de o paciente perguntar.`) : at('Liste pelo menos 3 causas. Sem isso, o seu plano parece mais um tratamento igual aos que ele já fez.'); }
    case 'resolve': if (avisoTecnico(p.promessa.como)) return at(avisoTecnico(p.promessa.como).texto); return tem(p.promessa.como) ? ok('O paciente precisa entender isso numa frase. Leia em voz alta: se você tropeçar, simplifique.') : at('Sem explicar como o plano resolve o problema, o paciente compara você com os outros pelo preço.');
    case 'perguntas': return tem(p.conexao.perguntas) ? ok('Faça uma de cada vez e espere a resposta. O que ele contar é o que dá valor ao plano.') : null;
    case 'ponte': return tem(p.conexao.ponte) ? ok('Na consulta, troque pelas palavras exatas que o paciente usou.') : at('Essa frase é o coração da conexão. Junte o que ele perdeu com o que o plano devolve.');
    case 'agenda': { const n = num(p.paciente.agendaSemana); return n > 0 ? ok(`São uns ${Math.round(n * 4.33)} pacientes por mês para quem você já pode oferecer o plano, sem depender de gente nova.`) : null; }
    case 'meta': { const a = avisoCFM(p.promessa.resultado); if (a) return at(a.texto); if (prazoPassa(p)) return at('O prazo da meta passa da duração do plano. Ajuste um dos dois.'); return tem(p.promessa.resultado) ? (/\d/.test(p.promessa.resultado) ? ok('Meta com número e prazo: o paciente entende e você consegue provar.') : at('Faltou um número na meta. Troque a palavra genérica por uma escala: dor de 7 para 3, 8 kg, 5 dias de crise.')) : null; }
    case 'nome': { const a = avisoNome(p.promessa.nome) ?? avisoCFM(p.promessa.frase); return a ? at(a.texto) : tem(p.promessa.nome) ? ok(`${frase(p.promessa.nome)}. A partir de agora é assim que o plano se chama em todo o roteiro.`) : null; }
    case 'jornada': { const n = c.cons; if (!n) return at('Sem o número de consultas, o cálculo do valor fica incompleto.'); const cada = semanasDoPlano(p) / Math.max(1, n - 1); return ok(`${n} consultas em ${semanasDoPlano(p)} semanas: uma a cada ${dec1(cada)} semanas, em média. ${cada > 5 ? 'O intervalo é longo, então o check-in entre as consultas vai ter peso.' : 'Dá para sentir que tem alguém junto.'}`); }
    case 'vitoria': return tem(p.jornada.micro) ? ok('É essa primeira vitória que segura o paciente no plano. Ela entra na linha do tempo.') : at('Sem uma melhora cedo, muita gente desiste no primeiro mês.');
    case 'obstaculos': { const n = p.pilha.itens.filter((i) => tem(i.ent)).length; return n ? ok(`${n} ${n > 1 ? 'obstáculos viraram itens' : 'obstáculo virou item'} do plano. É isso que separa um acompanhamento de consultas soltas.`) : null; }
    case 'garantia': { const a = avisoCFM(p.pilha.garantia, { processo: true }); return a ? at(`A garantia precisa ser do processo, nunca do resultado. ${a.texto}`) : tem(p.pilha.garantia) ? ok('Garantia de processo, com a parte do paciente combinada. Está dentro da regra.') : null; }
    case 'apresenta': return p.ciclo.fecha === 'volta' ? ok('Você fala a faixa, sai para cotar e volta com o valor. A saída dá tempo de ele pensar.') : p.ciclo.fecha === 'dupla' ? ok(`Fechamento em dupla: você recomenda e ${tem(p.ciclo.sec) ? frase(p.ciclo.sec) : 'a secretária'} conduz o investimento. A regra é a mesma: fala a faixa e espera.`) : ok('Você conduz do começo ao fim. Falou a faixa, silêncio: deixe o paciente pensar e responder.');
    case 'caminhos': return tem(p.conexao.caminhos) ? ok('Mostrar os dois caminhos conduz a decisão sem empurrar.') : null;
    case 'analogias': return tem(p.conexao.analogias) ? ok('Ensaie em voz alta: a analogia só funciona se sair natural.') : null;
    case 'faixa': { if (!c.cons) return at('A faixa depende do número de consultas, que está no bloco Plano.'); const v = valorPercebido(p); return v.faltam.length > 3 ? at(`Antes de subir o valor, feche o que sustenta ele: faltam ${v.faltam.length} pontos nos blocos 1, 2 e 3. O primeiro é “${v.faltam[0].t.toLowerCase()}”.`) : ok('Os blocos 1, 2 e 3 estão fortes, e é isso que sustenta o valor. Suba a margem até o maior valor que você fala com segurança. Agora vamos enxugar a entrega.'); }
    case 'pagamento': return c.alvo ? ok(`Em ${c.n}x fica ${brl2(c.parcela)} por mês. Só fale das parcelas depois que ele responder ao valor.`) : null;
    case 'entrega': return ok('Releia item por item: se tirar e o resultado não mudar, tire. Menos coisa também é mais fácil de seguir.');
    case 'entre': return tem(p.entre.quando) ? ok(`${maius(frase(p.entre.quando))}: dia fixo é o que faz o paciente responder.`) : at('Defina o dia e a hora do check-in. Sem isso ele vira “quando der”.');
    case 'medir': return tem(p.metricas.scores) ? ok('Melhora que o paciente não vê não conta. Mostre a evolução em toda consulta.') : null;
    case 'parceiros': { const f = p.parceiros.filter((x) => tem(x.quem) && !(num(x.sessoes) * num(x.valor))); return f.length ? at(`Falta sessão ou valor de ${lista(f.map((x) => frase(x.quem)))}. Sem isso o custo sai menor do que é.`) : c.vParceiros ? ok(`Os parceiros somam ${brl(c.vParceiros)} por paciente.`) : null; }
    case 'tempo': return c.tempo ? ok(`O seu tempo vale ${brl(c.tempo)} neste plano: ${brl(c.vConsultas)} de consultas e ${brl(c.vCheckins)} de check-ins.`) : null;
    case 'enxugar': { const e = economias(p).filter((x) => x.aplicar); return e.length ? at(`Ainda dá para cortar cerca de ${brl(e[0].economia)} por paciente. Se for essencial para o resultado, mantenha.`) : ok('Custo enxuto. O que ficou é o que leva o paciente à meta.'); }
    case 'insumos': return num(p.calc.imp) ? null : at('Imposto zerado? Confira com o seu contador, porque ele sai do valor-alvo.');
    default: return null;
  }
}
const prazoPassa = (p) => num(p.promessa.prazo) > Math.max(1, num(p.jornada.meses)) * 4.33 + 0.5;

// ---------- diagnóstico: o que eu mudaria antes de oferecer ----------
// [bloco, texto]. Só o que os próprios números e textos do plano mostram.
export function diagnostico(p) {
  const c = calcular(p);
  const d = [];
  const add = (bloco, passo, texto) => d.push({ bloco, passo, texto });
  for (const [k, nomeCampo, passo, op] of [['promessa.resultado', 'na meta', 'meta'], ['promessa.frase', 'na promessa', 'nome'], ['promessa.nome', 'no nome', 'nome'], ['pilha.garantia', 'na garantia', 'garantia', { processo: true }]]) {
    const a = avisoCFM(pega(p, k), op);
    if (a) add('plano', passo, `Há a palavra “${a.palavra}” ${nomeCampo}. ${a.texto}`);
  }
  for (const [k, passo, bl] of [['promessa.como', 'resolve', 'plano'], ['promessa.diferente', 'causas', 'plano'], ['promessa.frase', 'nome', 'plano'], ['conexao.analogias', 'analogias', 'conexao']]) { const t = avisoTecnico(pega(p, k)); if (t) add(bl, passo, t.texto); }
  if (tem(p.promessa.resultado) && !/\d/.test(p.promessa.resultado)) add('plano', 'meta', 'A meta não tem número. Sem número, você não consegue mostrar a melhora.');
  if (prazoPassa(p)) add('plano', 'meta', `A meta é de ${num(p.promessa.prazo)} semanas, mas o plano dura ${dec1(c.meses)} meses.`);
  if (avisoNome(p.promessa.nome)) add('plano', 'nome', avisoNome(p.promessa.nome).texto);
  if (p.paciente.nicho.filter(Boolean).length < 3) add('paciente', 'nicho', 'O público marca menos de 3 dos 4 critérios. Vale afunilar antes de oferecer.');
  for (const f of valorPercebido(p).faltam) if (!['meta', 'vitoria'].includes(f.passo)) add(f.bloco, f.passo, f.falta);
  if (c.cons && c.alvo && c.sobra < c.tempo) add('custos', 'sobra', `Sobram ${brl(c.sobra)}, menos do que o seu tempo vale (${brl(c.tempo)}). Suba a margem ou tire um item caro.`);
  else if (c.alvo && c.terceiros / c.alvo > 0.45) add('parceiros', 'parceiros', `Parceiros e insumos levam ${Math.round((c.terceiros / c.alvo) * 100)}% do valor-alvo. Negocie o valor por sessão ou troque parte por atendimento em grupo.`);
  if (p.parceiros.some((x) => tem(x.quem) && !(num(x.sessoes) * num(x.valor)))) add('parceiros', 'parceiros', 'Há parceiro sem sessões ou valor. O custo do plano está saindo menor do que é.');
  if (!tem(p.jornada.micro)) add('plano', 'vitoria', 'Falta a primeira vitória, entre a semana 2 e a 4.');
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
  v(0, tem(p.paciente.perfil) && tem(p.paciente.patologias), tem(p.paciente.perfil));
  v(1, p.paciente.nicho[0] && p.paciente.nicho[1], p.paciente.nicho[0] || p.paciente.nicho[1]);
  v(2, num(p.problema.score) > 0);
  v(3, tem(p.problema.deixou));
  v(4, tem(p.problema.tentou) && tem(p.problema.porque), tem(p.problema.tentou));
  v(5, tem(p.problema.tempo));
  v(6, tem(p.promessa.resultado) && /\d/.test(p.promessa.resultado), tem(p.promessa.resultado));
  v(7, num(p.promessa.prazo) > 0 && !prazoPassa(p), num(p.promessa.prazo) > 0);
  v(8, tem(p.promessa.nome) && tem(p.promessa.secretaria), tem(p.promessa.nome));
  if (tem(p.promessa.resultado)) v(9, !avisoCFM(`${p.promessa.resultado} ${p.promessa.frase}`));
  v(10, p.jornada.fases.split('\n').filter(tem).length >= 3 && /:/.test(p.jornada.fases), tem(p.jornada.fases));
  v(11, tem(p.jornada.micro));
  v(14, itens.length >= 3, itens.length > 0);
  v(17, tem(p.pilha.garantia));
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

// ---------- linha do tempo: como o plano funciona, semana a semana ----------
export function lerFases(p) {
  return p.jornada.fases.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 8).map((l) => {
    const [antes, ...resto] = l.split(':');
    const par = antes.match(/\(([^)]*)\)/)?.[1] ?? '';
    const n = par.match(/\d+/g)?.map(Number) ?? [];
    return { nome: antes.replace(/\([^)]*\)/, '').trim(), objetivo: resto.join(':').trim(), de: n[0] ?? null, ate: n[1] ?? n[0] ?? null };
  });
}
export function linhaDoTempo(p) {
  const fim = Math.max(1, semanasDoPlano(p));
  let fases = lerFases(p);
  // fases escritas sem semanas dividem o plano por igual
  if (fases.some((f) => f.de == null)) fases = fases.map((f, i, a) => ({ ...f, de: Math.round((fim * i) / a.length) + 1, ate: Math.round((fim * (i + 1)) / a.length) }));
  const escritas = (p.jornada.intervalo.match(/\d+/g) ?? []).map(Number).filter((n) => n <= fim + 4);
  const consultas = /semana/i.test(p.jornada.intervalo) && escritas.length > 1 ? [...new Set(escritas)].sort((a, b) => a - b) : num(p.jornada.consultas) ? semanasDasConsultas(p) : [];
  const mv = p.jornada.micro.match(/semana\s+(\d+)/i);
  const marcos = [];
  if (tem(p.jornada.micro)) marcos.push({ semana: Math.min(fim, mv ? Number(mv[1]) : 3), tipo: 'vitoria', t: 'Primeira vitória', d: frase(p.jornada.micro.replace(/^\s*(na\s+)?semana\s+\d+[^:]{0,20}:\s*/i, '')) });
  if (tem(p.ciclo.renovacao)) marcos.push({ semana: consultas.at(-2) ?? Math.round(fim * 0.6), tipo: 'renovacao', t: 'Proposta da próxima fase', d: frase(p.ciclo.renovacao) });
  if (tem(p.promessa.resultado)) marcos.push({ semana: fim, tipo: 'meta', t: 'Meta', d: frase(p.promessa.resultado).replace(/^meta:\s*/i, '') });
  return { fim, fases, consultas, marcos: marcos.map((m) => ({ ...m, d: maius(m.d) })), checkins: tem(p.entre.quando) || tem(p.entre.canal) };
}

// Explicação em texto corrido, para quem abre o plano meses depois.
export function explicar(p) {
  const c = calcular(p);
  const l = linhaDoTempo(p);
  const itens = p.pilha.itens.filter((i) => tem(i.ent));
  const parc = p.parceiros.filter((x) => tem(x.quem));
  const nome = frase(p.promessa.nome) || 'Este plano';
  return [
    ['Para quem é', tem(p.paciente.perfil) ? `${frase(p.paciente.perfil)}.` : '', 'paciente'],
    ['Que problema resolve', tem(p.problema.queixa) || tem(p.problema.deixou) ? `${tem(p.problema.queixa) ? `${frase(p.problema.queixa)}.` : ''}${haTempo(p) ? ` Convive com isso há ${haTempo(p)}.` : ''}${tem(p.problema.deixou) ? ` Por causa disso, ${deixouDe(minus(p.problema.deixou))}.` : ''}`.trim() : '', 'paciente'],
    ['Por que tem valor para ele', tem(p.paciente.desejo) ? `Porque devolve o que importa: ${comE(minus(p.paciente.desejo))}.${tem(p.problema.porque) ? ` E porque explica o que faltou antes: ${minus(p.problema.porque)}.` : ''}` : '', 'paciente'],
    ['O que o método trata', causasDe(p).length ? `${causasDe(p).length} causas: ${lista(causasDe(p).map(minus))}.${tem(p.promessa.diferente) ? ` ${frase(p.promessa.diferente)}.` : ''}` : '', 'plano'],
    ['Como resolve', tem(p.promessa.como) ? `${frase(p.promessa.como)}.` : '', 'plano'],
    ['O que promete', tem(p.promessa.resultado) ? `${maius(frase(p.promessa.resultado))}.${tem(p.jornada.micro) ? ` O primeiro sinal de melhora: ${semanaDentro(p.jornada.micro)}.` : ''}` : '', 'plano'],
    ['Como anda', c.cons ? `${nome} dura ${dec1(c.meses)} ${c.meses > 1 ? 'meses' : 'mês'}, com ${c.cons} consultas${l.fases.length ? ` e ${l.fases.length} fases: ${lista(l.fases.map((f) => f.nome))}` : ''}.${tem(p.entre.quando) ? ` Entre as consultas, o check-in acontece ${minus(p.entre.quando)}${tem(p.entre.canal) ? `, pelo ${frase(p.entre.canal)}` : ''}.` : ''}` : '', 'plano'],
    ['O que tira os obstáculos do caminho', itens.length ? `${itens.map((i) => (tem(i.obs) ? `${maius(frase(i.obs))}: ${minus(i.ent)}` : maius(frase(i.ent)))).join('. ')}.` : '', 'plano'],
    ['Quem entrega com você', parc.length ? `${lista(parc.map((x) => `${frase(x.quem)}${num(x.sessoes) ? ` (${dec1(num(x.sessoes))} ${num(x.sessoes) > 1 ? 'sessões' : 'sessão'})` : ''}`))}.${tem(p.parcPag) ? ` ${frase(p.parcPag)}.` : ''}` : p.done.parceiros ? 'Só você e a sua equipe.' : '', 'parceiros'],
    ['Como o valor foi calculado', c.cons ? `O seu tempo vale ${brl(c.tempo)} e parceiros e insumos somam ${brl(c.terceiros)}: o caso custa ${brl(c.piso)}. Com margem e impostos, o caso mais simples fica em ${brl(c.X)} e o mais complexo em ${brl(c.X2)}. Na consulta você fala de ${brl(c.alvo)} a ${brl(c.X2)}. Depois dos impostos e de pagar os outros, ficam ${brl(c.sobra)} para você.` : '', 'receita'],
  ].map(([t, d, bloco]) => ({ t, d, bloco }));
}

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
  const valor = (n, fmt = brl) => (c.cons && n > 0 ? fmt(n) : { falta: 'número de consultas', bloco: 'plano', passo: 'jornada' });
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
      ...(tem(p.conexao.perguntas) ? p.conexao.perguntas.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 8) : PERGUNTAS_CONEXAO).map((x) => fala(x))]],
    ['O motivo verdadeiro', 'Ninguém compra um procedimento. Ele compra o que quer voltar a ter. A partir daqui, a conversa é sobre isso.', [
      fala('Por que é importante para você resolver isso agora?'),
      quer && { acao: `Ouça até aparecer o motivo. No seu paciente típico: ${quer}.` }]],
    ['O que já fez', 'Não critique o tratamento anterior. Pergunte, e deixe ele mesmo concluir.', [
      fala('O que você já fez de tratamento?'), fala('Resolveu?'), fala('Você acha que fazer mais do mesmo vai resolver?')]],
    ['Resumo com “sins”', 'Devolva a história com as palavras dele e colete confirmações.', [
      fala('Deixa eu ver se entendi: você está há ', v('problema.tempo', 'há quanto tempo', 'paciente', 'problema', () => haTempo(p)), ' com isso, ', v('problema.deixou', 'o que ele deixou de fazer', 'paciente', 'vida', (x) => deixouDe(minus(x))), ', já tentou ', v('problema.tentou', 'o que já tentou', 'paciente', 'tentou', (x) => comE(minus(x))), ' e não resolveu. É isso?'),
      { acao: 'Espere o “é isso”. Cada sim mostra para ele o tamanho do problema.' }]],
    ['Custo da inação', 'O preço de continuar igual, na vida dele. Nunca em dinheiro.', [
      fala('Como seria passar mais seis meses, um ano, três anos assim?'), { acao: 'Silêncio. Deixe ele imaginar.' }, fala('Você tomou a decisão de mudar isso?')]],
    ['Cenário desejado e trato', 'Faça ele se ver com o resultado: nome, lugar, pessoas. Feche com um trato.', [
      fala('Imagina você acordando sem isso e ', doDesejo(gerundio), '. Consegue se ver lá?'),
      fala('Então vamos fazer um trato: quando você ', doDesejo((x) => x), ', vai gravar um vídeo e mandar para mim. Temos um trato?'),
      { acao: 'Aperto de mão.' }]],
    ['Expectativa e os dois caminhos', 'Você não promete cura, promete se dedicar. Descreva os dois caminhos sem dizer qual é melhor, e deixe ele escolher.', [
      fala(v('conexao.expectativa', 'a sua fala de expectativa', 'conexao', 'caminhos'), '.'),
      ...(caminhos.length ? caminhos.map((x) => fala(x)) : [fala({ falta: 'os dois caminhos', bloco: 'conexao', passo: 'caminhos' })]),
      fala('Qual dos dois você quer?')]],
    ['Metodologia', 'É aqui que entra o plano que você desenhou. Fale simples, sem termo técnico: o objetivo é ele entender por que é diferente e já responder às objeções antes do preço.', [
      fala('Você acha que existe um remédio milagroso, ou que vai ser um tratamento combinado, por alguns meses?'),
      fala('Aqui eu trabalho com a metodologia ', nome, ': ', fases.length ? `${fases.map((f, i) => `${i === 0 ? 'primeiro' : i === fases.length - 1 ? 'e depois' : 'depois'} ${minus(f.nome)}${f.objetivo ? ` (${minus(f.objetivo)})` : ''}`).join(', ')}.` : { falta: 'fases da jornada', bloco: 'plano', passo: 'jornada' }),
      causas.length ? fala(`Esse problema tem ${causas.length} causas que andam juntas: ${lista(causas.map(minus))}. Se a gente cuidar de uma só, as outras trazem ele de volta.`) : fala({ falta: 'as causas que o seu método trata', bloco: 'plano', passo: 'causas' }),
      tem(p.promessa.diferente) && fala(`${frase(p.promessa.diferente)}.`),
      fala(v('promessa.como', 'como o plano resolve o problema', 'plano', 'resolve'), '.'),
      fala(v('conexao.analogias', 'uma analogia sua', 'conexao', 'analogias', (x) => frase(x.split('\n').filter(tem)[0]).replace(/^["“]|["”]$/g, '')), '. Faz sentido?'),
      tem(p.jornada.micro) && fala('E a primeira melhora vem cedo: ', semanaDentro(p.jornada.micro), '.')]],
    ['Confirmação da decisão', 'Antes do valor, confirme duas coisas: que faz sentido e que está decidido. Se a nota não vier alta, pergunte o que falta para chegar a 10 e resolva agora.', [
      fala('De 0 a 10, o quanto esse tratamento, a metodologia ', nome, ', faz sentido para você?'),
      fala('É isso que você está buscando?'), fala('Então está decidido que vamos fazer o tratamento?')]],
    ['Faixa de preço', 'A faixa começa perto de onde você imagina que o plano dele vai ficar e termina perto dos seus planos mais caros. Fale com naturalidade e fique em silêncio. Sem justificar e sem comparar.', [
      fala('O investimento do plano fica na faixa de ', valor(c.alvo), ' a ', valor(c.X2), '.'),
      { acao: 'Silêncio. Deixe o paciente falar. Quem fala primeiro depois do valor é ele.' },
      fala('Para você, fica melhor um desconto à vista ou um parcelamento? E quantas parcelas encaixam para você?'),
      fala(`Então eu vou montar o seu plano, com os materiais${sessoes.length ? `, a quantidade de ${lista(sessoes)}` : ''}, tudo certinho${dupla ? ', e passo para a ' : volta ? '. Vou cotar os materiais e já volto para você com o valor.' : ', e já te apresento o valor.'}`, ...(dupla ? [secF, '. Ela vai entrar em contato com você para a gente começar.'] : []))]],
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
    ['Vou pensar', 'Claro. O que ainda não ficou claro sobre como a gente vai resolver isso?'],
  ];
}
const falaTexto = (f) => f.map((x) => (typeof x === 'string' ? x : `[preencha: ${x.falta}]`)).join('').replace(/([.?!”"])\.(?=\s|$)/g, '$1');
export const roteiroTexto = (p) => `${roteiro(p).map((m, i) => `${i + 1}. ${m.t.toUpperCase()}\n${m.porque}\n${m.falas.map((f) => (f.acao ? `  (${f.acao})` : `- "${falaTexto(f)}"`)).join('\n')}`).join('\n\n')}\n\nOBJEÇÕES\nAntes de responder, confirme: "Tirando isso, você quer começar?"\n${objecoes(p).map(([o, r]) => `- ${o}: "${r}"`).join('\n')}`;

export const renovacaoFala = (p) => [
  `Quando você chegou aqui, sua nota estava em ${frase(p.problema.score) || '[preencha: nota de hoje]'}. Hoje ela está em (nota de hoje)${tem(p.problema.deixou) ? `, e você voltou a (o que ele voltou a fazer)` : ''}. O objetivo do programa era: ${minus(p.promessa.resultado).replace(/^meta:\s*/i, '') || '[preencha: a meta]'}.`,
  `O próximo passo para manter isso é: ${minus(p.ciclo.renovacao) || '[preencha: próxima fase]'}. Faz sentido seguir comigo?`,
  'Você conhece alguém passando pelo que você passava? Eu ficaria feliz em ajudar também.',
];

// ---------- resumo para WhatsApp (seção 14) ----------
export function textoWhatsApp(p) {
  const c = calcular(p);
  const r = raioX(p);
  const L = (t, v) => (tem(v) ? `*${t}:* ${frase(v)}\n` : '');
  const f = lerFases(p);
  return `*${frase(p.promessa.nome) || 'Plano de acompanhamento'}*\n${[p.meta.medico, p.meta.esp].filter(tem).join(' · ')}\n\n${L('Para quem', p.paciente.perfil)}${L('Problema que resolve', p.problema.queixa)}${L('O que devolve', p.paciente.desejo)}${L('Meta', p.promessa.resultado.replace(/^meta:\s*/i, ''))}${L('Fases', f.map((x) => x.nome).join(' → '))}${L('Primeira vitória', p.jornada.micro)}${c.cons ? `*Faixa:* ${brl(c.alvo)} a ${brl(c.X2)}\n*Valor-alvo:* ${brl(c.alvo)} ou ${c.n}x de ${brl2(c.parcela)}\n` : ''}${r.faltando < 31 ? `\n*Raio-X:* ${r.total}/100\n${r.correcoes[0] ? `*Primeira correção:* ${r.correcoes[0].correcao}` : ''}` : ''}`.trim();
}
export { BLOCOS, INDICADORES, RETENCAO, economias, valorPercebido };
