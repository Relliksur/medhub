// Motor do Canvas Continuum: formato do plano, contas e Raio-X.
// Funções puras, sem navegador e sem banco: o site e o servidor usam exatamente o mesmo código.
// Regras e fórmulas: especificação do Canvas Continuum, seções 8 a 15.
import { COMPLEMENTO, EXEMPLO_DADOS, MODELOS, PROCS } from './modelos.js';
import { PERGUNTAS } from './raiox-perguntas.js';

export const BLOCOS = [
  { k: 'paciente', n: 1, t: 'Paciente', q: 'Quem é o paciente que você trata melhor que os outros, o que esse problema tirou da vida dele e o que ele quer de volta?' },
  { k: 'plano', n: 2, t: 'Plano', q: 'Qual é o trato com o paciente, e como o seu método leva ele até lá?' },
  { k: 'conexao', n: 3, t: 'Conexão', q: 'Como você conecta o paciente ao plano na consulta?' },
  { k: 'receita', n: 4, t: 'Receita', q: 'Qual é a faixa de investimento, o valor-alvo e as condições de pagamento?' },
  { k: 'entregas', n: 5, t: 'Entregas', q: 'O que você faz durante o plano, e o que acontece se der uma crise?' },
  { k: 'parceiros', n: 6, t: 'Parceiros', q: 'Quem entrega com você, quanto custa cada sessão e como você paga?' },
  { k: 'custos', n: 7, t: 'Custos', q: 'Quanto custa entregar o plano, com impostos, e qual margem sobra?' },
];
export const bloco = (k) => BLOCOS.find((b) => b.k === k);

export const NICHO = [
  'Dor forte: o problema incomoda todo dia',
  'Pode pagar: já paga particular por saúde',
  'Fácil de achar: está na sua agenda, vem por indicação ou pelas redes',
  'Demanda crescente: o problema está aumentando',
];

// Valores de referência de quem cria o plano (seção 9.4). Entram em todo plano novo.
export const CONFIG_PADRAO = { consulta: '500', hora: '500', imp: '8', taxa: '12', parcelas: '12', desc: '10' };

// ---------- números ----------
// Guardados como texto. Aceita vírgula decimal, "R$" e ponto de milhar ("1.500" é mil e quinhentos;
// "1.5", que os sliders gravam, continua sendo um e meio).
export function num(v) {
  let s = String(v ?? '').replace(/[^\d.,-]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : 0;
}
// Sempre para cima, até o próximo valor terminado em 997.
export const r997 = (v) => (v > 0 ? Math.ceil((v + 3) / 1000) * 1000 - 3 : 0);
export const brl = (n) => 'R$ ' + Math.round(n || 0).toLocaleString('pt-BR');
export const brl2 = (n) => 'R$ ' + (n || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const dec1 = (n) => (n || 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 });

// ---------- caminhos ----------
export const pega = (o, caminho) => caminho.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
export function troca(o, caminho, valor) {
  const [k, ...resto] = caminho.split('.');
  const base = Array.isArray(o) ? [...o] : { ...o };
  base[k] = resto.length ? troca(base[k] ?? {}, resto.join('.'), valor) : valor;
  return base;
}
export const tem = (v) => v != null && String(v).trim() !== '';

// ---------- formato do plano (seção 15.2) ----------
export function planoVazio(config = {}, meta = {}) {
  const c = { ...CONFIG_PADRAO, ...config };
  return {
    rxv: 3, // versão das perguntas do Raio-X
    modelo: '',
    objetivo: 'construir',
    meta: { medico: meta.medico || '', esp: meta.esp || '' },
    paciente: { perfil: '', patologias: '', desejo: '', objetivo2: '', onde: '', agendaSemana: '', nicho: [false, false, false, false] },
    problema: { queixa: '', score: '', tempo: '', deixou: '', impacto: '', tentou: '', porque: '' },
    // frase = o trato com o paciente. resultado, prazo, garantia e bonus são de planos antigos: ficam guardados, não aparecem
    promessa: { como: '', causas: '', diferente: '', resultado: '', prazo: '', nome: '', frase: '', secretaria: '' },
    jornada: { meses: '4', consultas: '', intervalo: '', fases: '', micro: '', preop: '' },
    pilha: { itens: [{ obs: '', ent: '' }], garantia: '', bonus: '' },
    conexao: { perguntas: '', ponte: '', expectativa: '', analogias: '', caminhos: '' },
    entregas: { procedimentos: '' },
    entre: { canal: '', quando: '', quem: '', regra: '', conte: '', intercorrencia: '' },
    metricas: { scores: '', alertas: '', acao: '' },
    parceiros: [{ quem: '', sessoes: '', valor: '' }],
    procs: [{ nome: '', qtd: '', valor: '' }], // procedimentos: quantos e quanto custa o insumo de cada um
    parcPag: '',
    invest: { pagamento: '', contrato: '', primeiros: '' },
    ciclo: { fecha: 'dupla', sec: '', quem: '', renovacao: '', indicacao: '' },
    calc: {
      consulta: c.consulta, minCheck: '3', hora: c.hora, insumos: '0', extras: '0', imp: c.imp, mult: '1.5', alvoPct: '15', maxMult: '2',
      parcelas: c.parcelas, taxa: c.taxa, desc: c.desc, meta: '30000', conv: '30',
    },
    rx: {}, // respostas do Raio-X: índice -> 0 | 1 | 2
    treino: {}, // roleplay: item da explicação -> true
    mundo: '', // mundo do paciente usado nas analogias
    ret: {}, // checklist de retenção: "grupo-item" -> true
    semanas: {}, // painel: "2027-W02" -> { eleg, ofertas, ... }
    confirmar: [], // campos que vieram de um modelo e ainda não foram validados
    done: {}, // blocos concluídos
    passo: {}, // último passo aberto de cada bloco
    atual: 'paciente', // bloco em que a pessoa parou
  };
}

export const NUMEROS_PAINEL = ['eleg', 'ofertas', 'fech', 'ckEsp', 'ckResp', 'concl', 'aband', 'renov', 'indic'];
const MAX_TEXTO = 4000;
const MAX_LINHAS = 30;
const texto = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, MAX_TEXTO) : null);
const ehObjeto = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

// Recebe qualquer coisa (o que o navegador mandou, um arquivo do protótipo) e devolve um plano no
// formato certo: só os campos conhecidos, com o tipo certo e tamanho limitado (seção 15.4).
export function normalizar(entrada, config, meta) {
  const e = ehObjeto(entrada) ? entrada : {};
  const p = planoVazio(config, meta);
  for (const k of ['meta', 'paciente', 'problema', 'promessa', 'jornada', 'conexao', 'entregas', 'entre', 'metricas', 'invest', 'ciclo', 'calc']) {
    if (!ehObjeto(e[k])) continue;
    for (const f of Object.keys(p[k])) {
      if (f === 'nicho') continue;
      const v = texto(e[k][f]);
      if (v !== null) p[k][f] = v;
    }
  }
  if (Array.isArray(e.paciente?.nicho)) p.paciente.nicho = [0, 1, 2, 3].map((i) => e.paciente.nicho[i] === true);
  p.ciclo.fecha = ['medico', 'volta'].includes(p.ciclo.fecha) ? p.ciclo.fecha : 'dupla';
  if (ehObjeto(e.pilha)) {
    for (const f of ['garantia', 'bonus']) p.pilha[f] = texto(e.pilha[f]) ?? '';
    if (Array.isArray(e.pilha.itens)) p.pilha.itens = e.pilha.itens.slice(0, MAX_LINHAS).filter(ehObjeto).map((x) => ({ obs: texto(x.obs) ?? '', ent: texto(x.ent) ?? '' }));
  }
  if (Array.isArray(e.parceiros)) p.parceiros = e.parceiros.slice(0, MAX_LINHAS).filter(ehObjeto).map((x) => ({ quem: texto(x.quem) ?? '', sessoes: texto(x.sessoes) ?? '', valor: texto(x.valor) ?? '' }));
  if (Array.isArray(e.procs)) p.procs = e.procs.slice(0, MAX_LINHAS).filter(ehObjeto).map((x) => ({ nome: texto(x.nome) ?? '', qtd: texto(x.qtd) ?? '', valor: texto(x.valor) ?? '' }));
  // planos antigos tinham um valor só para insumos e procedimentos: vira a primeira linha da lista
  if (num(p.calc.insumos) > 0 && !p.procs.some((x) => tem(x.nome) || tem(x.valor))) p.procs = [{ nome: 'Insumos e procedimentos', qtd: '1', valor: p.calc.insumos }];
  p.calc.insumos = '0';
  p.parcPag = texto(e.parcPag) ?? '';
  p.modelo = MODELOS.some((m) => m.id === (e.modelo ?? e.model)) ? (e.modelo ?? e.model) : '';
  p.objetivo = ['construir', 'reestruturar', 'melhorar'].includes(e.objetivo) ? e.objetivo : 'construir';
  if (ehObjeto(e.rx)) PERGUNTAS.forEach((_, i) => { if ([0, 1, 2].includes(e.rx[i])) p.rx[i] = e.rx[i]; });
  if (ehObjeto(e.ret)) RETENCAO.forEach((g, gi) => g[1].forEach((_, ti) => { if (e.ret[`${gi}-${ti}`] === true) p.ret[`${gi}-${ti}`] = true; }));
  if (ehObjeto(e.treino)) for (const k of Object.keys(e.treino).slice(0, 12)) if (/^[a-z]{2,12}$/.test(k) && e.treino[k] === true) p.treino[k] = true;
  if (typeof e.mundo === 'string' && /^[a-z]{2,12}$/.test(e.mundo)) p.mundo = e.mundo;
  if (ehObjeto(e.semanas)) {
    for (const s of Object.keys(e.semanas).filter((x) => /^\d{4}-W\d{2}$/.test(x)).sort().slice(-60)) {
      if (!ehObjeto(e.semanas[s])) continue;
      p.semanas[s] = Object.fromEntries(NUMEROS_PAINEL.map((k) => [k, texto(e.semanas[s][k]) ?? '']));
    }
  }
  if (Array.isArray(e.confirmar)) p.confirmar = e.confirmar.filter((c) => typeof c === 'string' && c.length < 60).slice(0, 80);
  for (const b of BLOCOS) {
    if (e.done?.[b.k]) p.done[b.k] = true;
    const passo = Number(e.passo?.[b.k]);
    if (Number.isInteger(passo) && passo > 0 && passo < 20) p.passo[b.k] = passo;
  }
  if (BLOCOS.some((b) => b.k === e.atual)) p.atual = e.atual;

  // arquivos antigos do protótipo
  if (e.rxv === 2) for (const i of [6, 7, 17]) delete p.rx[i]; // perguntas trocadas: a resposta antiga não vale
  const antigo = !!entrada && ![2, 3].includes(e.rxv);
  if (antigo) {
    p.rx = {};
    if (!p.parceiros[0]?.quem && num(e.calc?.parcQtd) > 0) p.parceiros = [{ quem: 'Parceiros', sessoes: texto(e.calc.parcQtd) ?? '', valor: texto(e.calc.parcVal) ?? '' }];
  }
  if (!p.pilha.itens.length) p.pilha.itens = [{ obs: '', ent: '' }];
  if (!p.parceiros.length) p.parceiros = [{ quem: '', sessoes: '', valor: '' }];
  if (!p.procs.length) p.procs = [{ nome: '', qtd: '', valor: '' }];
  if (!ehObjeto(e.done)) {
    for (const b of BLOCOS) { if (!blocoComecou(p, b.k)) break; p.done[b.k] = true; }
  }
  return p;
}

// ---------- modelos ----------
// Todo campo preenchido por um modelo entra em `confirmar`: a pessoa valida um por um.
export function planoDeModelo(id, config, meta) {
  const m = MODELOS.find((x) => x.id === id);
  const p = planoVazio(config, meta);
  if (!m) return p;
  const s = m.set ?? EXEMPLO_DADOS;
  for (const k of ['paciente', 'problema', 'promessa', 'jornada', 'conexao', 'entregas', 'entre', 'metricas', 'invest', 'ciclo']) if (s[k]) p[k] = { ...p[k], ...structuredClone(s[k]) };
  completar(p, id);
  if (s.pilha) p.pilha = structuredClone(s.pilha);
  if (s.parceiros) p.parceiros = structuredClone(s.parceiros);
  if (s.parcPag) p.parcPag = s.parcPag;
  // Do modelo só vêm os custos do caso. Consulta, hora, imposto e taxa são os da própria pessoa.
  if (PROCS[id]) p.procs = structuredClone(PROCS[id]);
  for (const f of ['extras', 'mult', 'alvoPct']) if (s.calc?.[f] != null) p.calc[f] = s.calc[f];
  if (!m.set) p.ciclo.sec = ''; // nome de exemplo: não pode ir parar no roteiro de ninguém
  p.parceiros = p.parceiros.map((x) => ({ ...x, quem: x.quem.replace(/\s*\([^)]*\)$/, '') }));
  p.modelo = id;
  p.confirmar = CAMPOS_TEXTO.filter((c) => tem(pega(p, c)) && pega(p, c) !== pega(planoVazio(config, meta), c));
  if (p.parceiros.some((x) => tem(x.quem))) p.confirmar.push('parceiros');
  if (p.procs.some((x) => tem(x.nome))) p.confirmar.push('procs');
  if (p.pilha.itens.some((x) => tem(x.ent))) p.confirmar.push('pilha.itens');
  return p;
}
// Campos que o protótipo não tinha: a vida do paciente, como o plano resolve e a conexão.
function completar(p, id) {
  for (const [c, v] of Object.entries(COMPLEMENTO[id] ?? {})) { const [a, b] = c.split('.'); p[a][b] = v; }
  return p;
}
export const planoExemplo = () => completar(normalizar({ ...structuredClone(EXEMPLO_DADOS), procs: PROCS.coluna, rxv: 3, modelo: 'coluna' }), 'coluna');

export const CAMPOS_TEXTO = [
  'paciente.perfil', 'paciente.patologias', 'paciente.desejo', 'paciente.objetivo2', 'paciente.onde', 'paciente.agendaSemana',
  'problema.queixa', 'problema.score', 'problema.tempo', 'problema.deixou', 'problema.impacto', 'problema.tentou', 'problema.porque',
  'promessa.como', 'promessa.causas', 'promessa.diferente', 'promessa.nome', 'promessa.frase', 'promessa.secretaria',
  'jornada.meses', 'jornada.consultas', 'jornada.fases', 'jornada.micro', 'jornada.preop',
  'conexao.perguntas', 'conexao.ponte', 'conexao.expectativa', 'conexao.analogias', 'conexao.caminhos', 'entregas.procedimentos',
  'entre.canal', 'entre.quando', 'entre.quem', 'entre.regra', 'entre.conte', 'entre.intercorrencia', 'metricas.scores', 'metricas.alertas', 'metricas.acao', 'parcPag',
  'invest.pagamento', 'invest.contrato', 'invest.primeiros', 'ciclo.sec', 'ciclo.quem', 'ciclo.renovacao', 'ciclo.indicacao',
  'calc.extras',
];

export function blocoComecou(p, k) {
  const v = {
    paciente: p.paciente.perfil, plano: p.promessa.frase || p.promessa.nome || p.promessa.resultado, conexao: p.conexao.caminhos || p.ciclo.quem,
    receita: p.invest.pagamento, entregas: p.procs[0]?.nome || p.entregas.procedimentos || p.entre.canal, parceiros: p.parceiros[0]?.quem,
    custos: num(p.calc.consulta) && p.jornada.consultas ? 'ok' : '',
  }[k];
  return tem(v);
}
export const blocosProntos = (p) => BLOCOS.filter((b) => p.done?.[b.k]).length;

// ---------- calculadora (seção 9) ----------
export function calcular(p) {
  const c = p.calc;
  const meses = Math.max(1, num(p.jornada.meses));
  const cons = num(p.jornada.consultas);
  const semanas = Math.round(meses * 4.33);
  const vConsultas = cons * num(c.consulta);
  const vCheckins = ((semanas * num(c.minCheck)) / 60) * num(c.hora);
  const vParceiros = (p.parceiros || []).reduce((s, x) => s + num(x.sessoes) * num(x.valor), 0);
  const vProcs = (p.procs || []).reduce((s, x) => s + num(x.qtd) * num(x.valor), 0);
  const vInsumos = vProcs + num(c.insumos) + num(c.extras);
  const terceiros = vParceiros + vInsumos;
  const tempo = vConsultas + vCheckins;
  const piso = terceiros + tempo;
  const imp = Math.min(Math.max(num(c.imp), 0), 50) / 100;
  const bruto = (piso * (num(c.mult) || 1)) / (1 - imp);
  const alvoPct = Math.min(Math.max(num(c.alvoPct), 0), 100) / 100;
  const X = r997(bruto);
  const alvo = r997(bruto * (1 + alvoPct));
  // caso mais complexo: quantas vezes o simples (o médico define; o padrão do método é o dobro)
  const X2 = Math.max(alvo, r997(bruto * Math.max(1, num(c.maxMult) || 2)));
  const impostos = alvo * imp;
  const sobra = alvo - terceiros - impostos;
  const margem = alvo - piso - impostos;
  const n = Math.max(1, Math.round(num(c.parcelas)));
  const taxa = Math.min(Math.max(num(c.taxa), 0), 60) / 100;
  const parcTotal = alvo / (1 - taxa);
  const parcela = parcTotal / n;
  const aVista = alvo * (1 - Math.min(Math.max(num(c.desc), 0), 100) / 100);
  const mensal = alvo / meses;
  const ativos = mensal > 0 ? Math.ceil(num(c.meta) / mensal) : 0;
  const novosMes = Math.ceil(ativos / meses);
  const conv = num(c.conv) / 100;
  const ofertasMes = conv > 0 ? Math.ceil(novosMes / conv) : 0;
  return {
    meses, cons, semanas, vConsultas, vCheckins, vParceiros, vProcs, vInsumos, terceiros, tempo, piso, X, X2, alvo, impostos, sobra, margem,
    n, parcTotal, parcela, aVista, mensal, ativos, novosMes, ofertasMes,
    eqConsultas: num(c.consulta) > 0 ? alvo / num(c.consulta) : 0,
  };
}

// ---------- Raio-X (seção 10) ----------
export const FATORES = {
  R: ['Resultado dos sonhos', 'O tamanho do que ele ganha'],
  P: ['Probabilidade percebida', 'O quanto acredita que vai dar certo'],
  T: ['Tempo até o resultado', 'Quanto mais cedo ele sente, melhor'],
  E: ['Esforço e sacrifício', 'Quanto menos ele precisa fazer, melhor'],
};
export function raioX(p) {
  const f = { R: [0, 0], P: [0, 0], T: [0, 0], E: [0, 0] };
  const b = Object.fromEntries(BLOCOS.map((x) => [x.k, [0, 0]]));
  let soma = 0;
  let faltando = 0;
  PERGUNTAS.forEach(([k, , fator], i) => {
    const r = p.rx?.[i];
    if (r == null) faltando++;
    const v = r ?? 0;
    soma += v;
    b[k][0] += v; b[k][1] += 2;
    if (fator) { f[fator][0] += v; f[fator][1] += 2; }
  });
  const pc = ([a, t]) => (t ? Math.round((a / t) * 100) : 0);
  const mapa = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, pc(v)]));
  const correcoes = PERGUNTAS.map(([k, pergunta, fator, correcao], i) => ({ i, bloco: k, pergunta, fator, correcao, v: p.rx?.[i] ?? 0 }))
    .filter((x) => x.v < 2)
    .sort((x, y) => x.v - y.v || (x.fator ? 0 : 1) - (y.fator ? 0 : 1) || x.i - y.i)
    .slice(0, 5);
  return { total: pc([soma, PERGUNTAS.length * 2]), faltando, blocos: mapa(b), fatores: mapa(f), correcoes };
}

// ---------- painel semanal e retenção (seção 12) ----------
export const INDICADORES = [
  { k: 'oferta', t: 'Taxa de oferta', conta: 'Oferecidos ÷ elegíveis atendidos', ab: (n) => [n.ofertas, n.eleg], meta: 80, bloco: 'conexao', dica: 'Use o roteiro com todo paciente elegível.' },
  { k: 'conv', t: 'Entrada no plano', conta: 'Entraram ÷ oferecidos', ab: (n) => [n.fech, n.ofertas], meta: 30, bloco: 'plano', dica: 'Revise a promessa e os itens do plano (bloco 2), os dois caminhos (3) e a faixa (4).' },
  { k: 'ades', t: 'Adesão', conta: 'Check-ins respondidos ÷ esperados', ab: (n) => [n.ckResp, n.ckEsp], meta: 80, bloco: 'entregas', dica: 'Simplifique o check-in (bloco 5).' },
  { k: 'concl', t: 'Conclusão', conta: 'Terminaram ÷ (terminaram + saíram)', ab: (n) => [n.concl, num(n.concl) + num(n.aband)], meta: 85, bloco: 'plano', dica: 'Antecipe a primeira vitória (bloco 2) e aja nos alertas (5).' },
  { k: 'renov', t: 'Renovação', conta: 'Renovaram ÷ terminaram', ab: (n) => [n.renov, n.concl], meta: 40, bloco: 'conexao', dica: 'Proponha a próxima fase antes da última consulta (bloco 3).' },
  { k: 'indic', t: 'Indicação', conta: 'Por indicação ÷ terminaram', ab: (n) => [n.indic, n.concl], meta: 20, bloco: 'conexao', dica: 'Peça depoimento e indicação no fim do ciclo (bloco 3).' },
];
export function taxas(numeros = {}) {
  const t = {};
  for (const i of INDICADORES) { const [a, b] = i.ab(numeros); t[i.k] = num(b) > 0 ? Math.round((num(a) / num(b)) * 100) : null; }
  const ajuste = INDICADORES.filter((i) => t[i.k] != null && t[i.k] < i.meta).sort((x, y) => t[x.k] / x.meta - t[y.k] / y.meta)[0] ?? null;
  return { t, ajuste };
}
// Semana ISO de uma data local: "2026-W53".
export function semanaISO(d = new Date()) {
  const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  x.setUTCDate(x.getUTCDate() + 4 - (x.getUTCDay() || 7));
  const ini = Date.UTC(x.getUTCFullYear(), 0, 1);
  return `${x.getUTCFullYear()}-W${String(Math.ceil(((x - ini) / 864e5 + 1) / 7)).padStart(2, '0')}`;
}

export const RETENCAO = [
  ['Começo (semana 1)', ['Boas-vindas na mesma semana da entrada no plano', 'Jornada visual entregue na primeira consulta', 'Check-in combinado', 'Expectativas alinhadas', 'Escore inicial registrado']],
  ['Durante', ['Escores medidos nos intervalos combinados', 'Primeira vitória celebrada', 'Evolução mostrada em cada consulta', 'Ligação em até 48h quando um alerta acende', 'Plano ajustado quando o escore não anda']],
  ['Fim do ciclo', ['Próxima fase proposta antes da última consulta', 'Antes e depois entregue ao paciente', 'Depoimento com consentimento por escrito', 'Pedido de indicação', 'Motivo de quem não renovou registrado']],
];

// ---------- regras de promessa (Resolução CFM 2.336/2023, seções 8.2 e 19) ----------
const semAcento = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function avisoCFM(txt) {
  const m = semAcento(txt).match(/\b(cura|curas|curar|curad[oa]s?|garant\w*|definitiv\w*)\b|\b100 ?%/);
  return m ? { palavra: m[0], texto: 'Pela Resolução CFM 2.336/2023, não prometa cura nem dê garantia. Fale do que vocês vão buscar juntos.' } : null;
}
// O trato é sobre a vida do paciente. Número e semana soam como planilha, e soam como promessa de resultado.
export function avisoTrato(txt) {
  const m = String(txt ?? '').match(/\b\d+\s*(semanas?|dias|meses)\b|\b(de|do) \d+ (para|pra|a) \d+|\bnota\b|\d+ ?(%|kg|quilos)/i);
  return m ? { palavra: m[0], texto: `“${m[0]}” é número. O trato é sobre o que ele vai voltar a viver: “quando você pegar o seu neto no colo, sem dor, me manda uma foto”.` } : null;
}
// O erro mais comum na explicação: falar difícil. Aponta o termo para o médico trocar por palavra de casa.
const TECNICO = /\b(nocicep\w*|sensibilizacao central|neuromodula\w*|radiofrequencia|analgesia|etiolog\w*|fisiopatolog\w*|biomecanic\w*|degenerativ\w*|sinovial|citocina\w*|foramin\w*|discopatia|cervicalgia|lombalgia|artropatia|tendinopatia|patolog\w*|miofascial|multimodal|multidisciplinar|terapeutic\w*|farmacolog\w*|adjuvante\w*|homeostas\w*|insulinic\w*|vasomotor\w*|profilax\w*|refratari\w*|comorbidade\w*|prognostico|viscossuplement\w*|hiperalges\w*)\b/;
export function avisoTecnico(txt) {
  const m = semAcento(txt).match(TECNICO);
  const palavra = m && String(txt).normalize('NFC').substr(m.index, m[0].length); // com o acento que a pessoa escreveu
  return m ? { palavra, texto: `“${palavra}” é palavra de médico. Como você diria isso para um amigo?` } : null;
}
export const avisoNome = (nome) => (/pacote|consultas/.test(semAcento(nome)) ? { texto: 'O nome diz o resultado, não a quantidade de consultas.' } : null);

// ---------- resumo que o servidor grava junto do plano (lista "Meus planos") ----------
export function resumo(p) {
  const c = calcular(p);
  const r = raioX(p);
  return { nome: p.promessa.nome.trim().slice(0, 160), prontos: blocosProntos(p), nota: r.total, alvo: c.piso > 0 && c.cons > 0 ? c.alvo : 0 };
}
