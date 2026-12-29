// Motor do Canvas Continuum: formato do plano, contas e Raio-X.
// Funções puras, sem navegador e sem banco: o site e o servidor usam exatamente o mesmo código.
// Regras e fórmulas: especificação do Canvas Continuum, seções 8 a 15.
import { COMPLEMENTO, EXEMPLO_DADOS, HABITOS, MODELOS, PROCS } from './modelos.js';
import { PERGUNTAS } from './raiox-perguntas.js';

// Os 7 blocos do Canvas Continuum. O Canvas é o modelo do produto (o plano), como o Business Model
// Canvas é o de um negócio. Técnica de consulta e de venda não é bloco: vive no roteiro.
export const BLOCOS = [
  { k: 'patologia', n: 1, t: 'Patologia', q: 'O que este plano trata, quem decide e por que com você?' },
  { k: 'paciente', n: 2, t: 'Paciente', q: 'Quem é a pessoa: o que já viveu, o que dói e o que quer de volta?' },
  { k: 'plano', n: 3, t: 'Plano', q: 'Quanto tempo dura, o que entra e qual é o trato com o paciente?' },
  { k: 'entregas', n: 4, t: 'Entregas', q: 'Como o paciente fala com você, quem faz o check-in e o que acontece numa crise?' },
  { k: 'parceiros', n: 5, t: 'Parceiros', q: 'Quem entrega com você, e quantas sessões entram neste plano?' },
  { k: 'custos', n: 6, t: 'Custos', q: 'Quanto custa entregar: seu tempo, procedimentos, hospital, medicação e o que mais houver?' },
  { k: 'receita', n: 7, t: 'Receita', q: 'Qual é a margem, quanto custa o plano e como o paciente paga?' },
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
export const slug = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'item';
// Procedimento sem quantidade e sem valor já está no honorário. Zero escrito é que não entra.
export const noHonorario = (x) => tem(x.nome) && !tem(x.qtd) && !tem(x.qtdC) && !tem(x.valor);

// Uma linha em branco de cada lista. Quantidade em dobro: caso simples e caso complexo (em branco = igual ao simples).
export const VAZIO = {
  parceiros: { quem: '', sessoes: '', sessoesC: '', valor: '', espera: '' },
  procs: { nome: '', qtd: '', qtdC: '', valor: '', espera: '' },
  custos: { nome: '', valor: '', valorC: '' },
  causas: { causa: '', faz: '' }, // o que está por trás do problema e o que o plano faz com isso
};
export const ONDE = [['consultorio', 'No consultório'], ['casa', 'Na casa do paciente'], ['online', 'Por vídeo']];
export const atendeEmCasa = (p) => p.paciente.onde.split(',').includes('casa');
// Quem ouve a explicação e decide. Muda todas as falas: o filho não é o paciente.
export const daFamilia = (p) => p.paciente.decide === 'familia';
export const MAX_PATS = 4;

// ---------- formato do plano (seção 15.2) ----------
export function planoVazio(config = {}, meta = {}) {
  const c = { ...CONFIG_PADRAO, ...config };
  return {
    rxv: 6, // versão do formato e das perguntas do Raio-X
    modelo: '',
    objetivo: 'construir',
    meta: { medico: meta.medico || '', esp: meta.esp || '', versao: '' }, // versao: só aparece na lista de planos
    pats: [''], // as patologias que o plano trata, de 1 a 4
    paciente: { quem: '', perfil: '', patologias: '', historia: '', decide: '', onde: '', desejo: '', objetivo2: '', nicho: [false, false, false, false] },
    problema: { queixa: '', tempo: '', deixou: '', dor: '', tentou: '', porque: '' },
    trat: { simples: '', complexo: '', casa: '', muda: '' },
    causas: [{ ...VAZIO.causas }],
    // frase = o trato com o paciente. resultado, prazo, garantia e bonus são de planos antigos: ficam guardados, não aparecem
    promessa: { como: '', causas: '', diferente: '', resultado: '', prazo: '', nome: '', frase: '', secretaria: '' },
    jornada: { meses: '6', consultas: '', consultasC: '', intervalo: '', fases: '', micro: '', preop: '' },
    pilha: { itens: [{ obs: '', ent: '' }], garantia: '', bonus: '' },
    conexao: { perguntas: '', ponte: '', expectativa: '', analogias: '', caminhos: '' },
    entregas: { procedimentos: '', inclui: '' },
    entre: { canal: '', quando: '', quem: '', regra: '', leva: '', horario: '', conte: '' },
    // o combinado, na voz do médico: o que espera uma mensagem, quando ligar, quem cobre, quando é emergência
    crise: { msg: '', avisa: '', responde: '', ps: '', depois: '' },
    metricas: { scores: '', alertas: '', acao: '' },
    parceiros: [{ ...VAZIO.parceiros }],
    procs: [{ ...VAZIO.procs }], // procedimentos: quantos e quanto custa o insumo de cada um
    custos: [{ ...VAZIO.custos }], // hospital, medicação, locomoção: o que mais houver
    parcPag: '',
    invest: { pagamento: '', contrato: '', primeiros: '' },
    ciclo: { fecha: 'dupla', sec: '', quem: '', renovacao: '', indicacao: '' },
    calc: {
      consulta: c.consulta, minCheck: '3', desloc: '', hora: c.hora, imp: c.imp, margem: '20', folga: '30',
      parcelas: c.parcelas, taxa: c.taxa, desc: c.desc, meta: '30000', conv: '30',
    },
    rx: {}, // respostas do Raio-X: índice -> 0 | 1 | 2
    tarefas: {}, // checklist de execução: tarefa -> true
    minhasTarefas: [], // tarefas que a pessoa escreveu: { t, ok }
    treino: {}, // roleplay: item da explicação -> true
    mundo: '', // mundo do paciente usado nas analogias
    desenho: { tipo: '', fala: '', nos: '' }, // o desenho do mecanismo; vazio, o sistema escolhe e escreve
    ret: {}, // checklist de retenção: "grupo-item" -> true
    semanas: {}, // painel: "2027-W02" -> { eleg, ofertas, ... }
    confirmar: [], // campos que vieram de um modelo e ainda não foram validados
    recusados: [], // sugestões e avisos que a pessoa dispensou neste plano (ids)
    done: {}, // blocos concluídos
    passo: {}, // último passo aberto de cada bloco
    atual: 'patologia', // bloco em que a pessoa parou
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
  for (const k of ['meta', 'paciente', 'problema', 'trat', 'promessa', 'jornada', 'conexao', 'entregas', 'entre', 'crise', 'metricas', 'invest', 'ciclo', 'calc', 'desenho']) {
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
  for (const k of Object.keys(VAZIO)) {
    if (!Array.isArray(e[k])) continue;
    p[k] = e[k].slice(0, MAX_LINHAS).filter(ehObjeto).map((x) => Object.fromEntries(Object.keys(VAZIO[k]).map((f) => [f, texto(x[f]) ?? ''])));
  }
  if (Array.isArray(e.pats)) p.pats = e.pats.slice(0, MAX_PATS).map((x) => (texto(x) ?? '').slice(0, 120));
  if (!['paciente', 'familia'].includes(p.paciente.decide)) p.paciente.decide = '';
  p.paciente.onde = ONDE.map(([k]) => k).filter((k) => p.paciente.onde.split(',').includes(k)).join(',');
  if (e.rxv !== 5 && e.rxv !== 6) deAntes(p, e);
  if (e.rxv !== 6) deCinco(p, e);
  p.parcPag = texto(e.parcPag) ?? '';
  p.modelo = MODELOS.some((m) => m.id === (e.modelo ?? e.model)) ? (e.modelo ?? e.model) : '';
  p.objetivo = ['construir', 'reestruturar', 'melhorar'].includes(e.objetivo) ? e.objetivo : 'construir';
  if (ehObjeto(e.rx)) PERGUNTAS.forEach((_, i) => { if ([0, 1, 2].includes(e.rx[i])) p.rx[i] = e.rx[i]; });
  if (ehObjeto(e.ret)) RETENCAO.forEach((g, gi) => g[1].forEach((_, ti) => { if (e.ret[`${gi}-${ti}`] === true) p.ret[`${gi}-${ti}`] = true; }));
  if (ehObjeto(e.tarefas)) for (const k of Object.keys(e.tarefas).slice(0, 200)) if (/^[a-z0-9-]{2,80}$/.test(k) && e.tarefas[k] === true) p.tarefas[k] = true;
  if (Array.isArray(e.minhasTarefas)) p.minhasTarefas = e.minhasTarefas.slice(0, 60).filter((x) => ehObjeto(x) && tem(texto(x.t))).map((x) => ({ t: texto(x.t).slice(0, 300), ok: x.ok === true }));
  if (ehObjeto(e.treino)) for (const k of Object.keys(e.treino).slice(0, 12)) if (/^[a-z]{2,12}$/.test(k) && e.treino[k] === true) p.treino[k] = true;
  if (!['reserva', 'ciclo', 'sanfona', 'iceberg'].includes(p.desenho.tipo)) p.desenho.tipo = '';
  if (typeof e.mundo === 'string' && /^[a-z]{2,12}$/.test(e.mundo)) p.mundo = e.mundo;
  if (ehObjeto(e.semanas)) {
    for (const s of Object.keys(e.semanas).filter((x) => /^\d{4}-W\d{2}$/.test(x)).sort().slice(-60)) {
      if (!ehObjeto(e.semanas[s])) continue;
      p.semanas[s] = Object.fromEntries(NUMEROS_PAINEL.map((k) => [k, texto(e.semanas[s][k]) ?? '']));
    }
  }
  if (Array.isArray(e.confirmar)) p.confirmar = (e.rxv === 6 ? e.confirmar : p.confirmar).filter((c) => typeof c === 'string' && c.length < 60).slice(0, 80);
  if (Array.isArray(e.recusados)) p.recusados = [...new Set(e.recusados.filter((x) => typeof x === 'string' && /^[a-z0-9:.-]{2,160}$/i.test(x)))].slice(-200);
  for (const b of BLOCOS) {
    if (e.done?.[b.k]) p.done[b.k] = true;
    const passo = Number(e.passo?.[b.k]);
    if (Number.isInteger(passo) && passo > 0 && passo < 20) p.passo[b.k] = passo;
  }
  if (BLOCOS.some((b) => b.k === e.atual)) p.atual = e.atual;

  // arquivos antigos do protótipo
  if (e.rxv === 2) for (const i of [6, 7, 17]) delete p.rx[i]; // perguntas trocadas: a resposta antiga não vale
  const antigo = !!entrada && ![2, 3, 4, 5, 6].includes(e.rxv);
  if (antigo) {
    p.rx = {};
    if (!p.parceiros[0]?.quem && num(e.calc?.parcQtd) > 0) p.parceiros = [{ ...VAZIO.parceiros, quem: 'Parceiros', sessoes: texto(e.calc.parcQtd) ?? '', valor: texto(e.calc.parcVal) ?? '' }];
  }
  if (!p.pilha.itens.length) p.pilha.itens = [{ obs: '', ent: '' }];
  if (!p.pats.length) p.pats = [''];
  for (const k of Object.keys(VAZIO)) if (!p[k].length) p[k] = [{ ...VAZIO[k] }];
  if (e.rxv === 5) p.passo = {}; // as telas mudaram: o número da tela antiga não vale
  if (ehObjeto(e.done) && e.rxv !== 5 && e.rxv !== 6) {
    // perguntas novas: o que estava pronto continua pronto, e o plano abre no primeiro bloco em aberto
    if (e.done.paciente) p.done.patologia = true;
    for (const b of BLOCOS) if (!blocoComecou(p, b.k)) delete p.done[b.k];
    p.passo = {};
    p.atual = (BLOCOS.find((b) => !p.done[b.k]) ?? BLOCOS[0]).k;
  }
  if (!ehObjeto(e.done)) {
    for (const b of BLOCOS) { if (!blocoComecou(p, b.k)) break; p.done[b.k] = true; }
  }
  return p;
}

// Planos de versões anteriores: o que foi escrito muda de lugar, sem se perder.
function deAntes(p, e) {
  const o = (k) => (ehObjeto(e[k]) ? e[k] : {});
  const t = (k, f) => (texto(o(k)[f]) ?? '').trim();
  const L = (k) => (Array.isArray(e[k]) ? e[k].filter(ehObjeto) : []);
  const soma = (a, b, junta = '. ') => (!b || a.includes(b) ? a : a ? `${a.replace(/[.;,\s]+$/, '')}${junta}${b}` : b);
  if (t('pat', 'nome') && !tem(p.pats[0])) p.pats = [t('pat', 'nome').slice(0, 120)];
  const [a, b] = [num(o('paciente').idadeDe), num(o('paciente').idadeAte)];
  if ((a || b) && !/\d/.test(p.paciente.quem)) p.paciente.quem = soma(p.paciente.quem.replace(/[.\s]+$/, ''), a && b ? `de ${Math.min(a, b)} a ${Math.max(a, b)} anos` : `por volta de ${a || b} anos`, ', ');
  p.problema.porque = soma(p.problema.porque, t('problema', 'convenio') && `No convênio: ${t('problema', 'convenio')[0].toLowerCase()}${t('problema', 'convenio').slice(1)}`);
  if (!tem(p.problema.dor)) p.problema.dor = t('problema', 'impacto');
  if (!tem(p.trat.casa)) p.trat.casa = L('habitos').map((x) => [texto(x.nome), texto(x.como)].filter(tem).join(': ')).filter(tem).join('\n');
  if (!Object.values(p.crise).some(tem)) p.crise.avisa = t('entre', 'intercorrencia');
  // só no caso complexo: zero no simples
  for (const [k, q] of [['parceiros', 'sessoes'], ['procs', 'qtd']]) L(k).forEach((x, i) => { if (x.caso === 'complexo' && p[k][i]) { p[k][i][`${q}C`] = p[k][i][q]; p[k][i][q] = '0'; } });
  const [m, mx, cons] = [num(p.jornada.meses), num(o('trat').mesesMax), num(p.jornada.consultas)];
  if (m && mx > m && cons && !tem(p.jornada.consultasC)) p.jornada.consultasC = String(Math.round((cons * mx) / m));
  const c = o('calc');
  if (num(c.insumos) > 0 && !p.procs.some((x) => tem(x.nome) || tem(x.valor))) p.procs = [{ ...VAZIO.procs, nome: 'Insumos e procedimentos', qtd: '1', valor: texto(c.insumos) }];
  if (num(c.extras) > 0 && !p.custos.some((x) => tem(x.nome))) p.custos = [{ ...VAZIO.custos, nome: 'Exames e materiais', valor: texto(c.extras) }];
  // o preço que a pessoa já tinha não muda sozinho: vira a margem equivalente
  const piso = calcular(p).piso;
  if (c.mult != null && piso > 0) {
    const imp = Math.min(Math.max(num(c.imp), 0), 50) / 100;
    const base = (piso * (num(c.mult) || 1)) / (1 - imp);
    const alvo = r997(base * (1 + Math.min(Math.max(num(c.alvoPct), 0), 100) / 100));
    const x2 = Math.max(alvo, r997(base * Math.max(1, num(c.maxMult) || 2)));
    p.calc.margem = String(Math.min(85, Math.max(0, Math.round((1 - imp - piso / alvo) * 100))));
    p.calc.folga = String(Math.min(150, Math.round((x2 / alvo - 1) * 100)));
  }
}

// A versão 5 tinha as causas num texto só e a margem sem contar o desconto à vista. As causas viram
// linhas, e a margem mostrada passa a ser a verdadeira (com o desconto dado), sem mexer no preço.
export const separaCausas = (v) => { const l = String(v ?? '').split(/[,;\n]/).map((x) => x.trim().replace(/^(\d+[.)]|-|e )\s*/i, '').replace(/\.$/, '')).filter(Boolean); const u = l.at(-1); return (l.length > 1 && u.split(' e ').length === 2 ? [...l.slice(0, -1), ...u.split(' e ')] : l).map((x) => x.trim()).filter(Boolean).slice(0, 12); };
function deCinco(p, e) {
  if (tem(p.promessa.causas) && !p.causas.some((x) => tem(x.causa))) { p.causas = separaCausas(p.promessa.causas).map((causa) => ({ causa, faz: '' })); p.promessa.causas = ''; }
  p.confirmar = (Array.isArray(e.confirmar) ? e.confirmar : []).map((c) => (c === 'promessa.causas' ? 'causas' : c));
  const { piso } = calcular(p);
  if (!(piso > 0) || (e.calc?.margem == null && e.calc?.mult == null)) return;
  const imp = Math.min(Math.max(num(p.calc.imp), 0), 50) / 100;
  const d = descontoDe(p);
  const antes = Math.max(0.05, 1 - Math.min(Math.max(num(p.calc.margem), 0), 85) / 100 - imp); // a conta da versão 5
  const alvo = r997(piso / antes);
  const certa = 100 * (1 - imp - piso / (alvo * (1 - d))); // a margem que sobra depois do desconto
  const tenta = [num(p.calc.margem), Math.floor(certa), Math.round(certa), Math.floor(certa) - 1, Math.floor(certa) - 2, Math.floor(certa * 10) / 10].filter((m) => m >= 0);
  const { pisoC } = calcular(p);
  const x2 = pisoC > piso ? r997(pisoC / antes) : 0;
  const com = (m) => calcular({ ...p, calc: { ...p.calc, margem: String(m) } });
  p.calc.margem = String(tenta.find((m) => com(m).alvo === alvo && (!x2 || com(m).X2 === x2)) ?? tenta.find((m) => com(m).alvo === alvo) ?? Math.max(0, Math.floor(certa)));
}

// ---------- modelos ----------
// Os modelos passam pelo mesmo caminho dos planos de antes. Todo campo preenchido por um modelo entra
// em `confirmar`: a pessoa valida um por um.
function montar(s, id, extra = {}) {
  const x = { rxv: 4, modelo: id, done: {}, pat: { nome: '' } };
  for (const k of ['meta', 'paciente', 'problema', 'promessa', 'jornada', 'conexao', 'entregas', 'entre', 'metricas', 'invest', 'ciclo', 'parceiros', 'parcPag', 'rx']) if (s[k]) x[k] = structuredClone(s[k]);
  for (const [c, v] of Object.entries(COMPLEMENTO[id] ?? {})) { const [a, b] = c.split('.'); x[a] = { ...x[a], [b]: v }; }
  x.paciente.perfil = ''; // o retrato sai das respostas
  x.habitos = (HABITOS[id] ?? []).map((nome) => ({ nome }));
  x.procs = structuredClone(PROCS[id] ?? []);
  return { ...x, ...extra };
}
export function planoDeModelo(id, config, meta) {
  const m = MODELOS.find((x) => x.id === id);
  if (!m) return planoVazio(config, meta);
  const x = montar(m.set ?? EXEMPLO_DADOS, id);
  delete x.meta; delete x.rx;
  if (!m.set) x.ciclo.sec = ''; // nome de exemplo: não pode ir parar no roteiro de ninguém
  const p = normalizar(x, config, meta);
  p.parceiros = p.parceiros.map((y) => ({ ...y, quem: y.quem.replace(/\s*\([^)]*\)$/, '') }));
  p.confirmar = CAMPOS_TEXTO.filter((c) => tem(pega(p, c)) && pega(p, c) !== pega(planoVazio(config, meta), c));
  p.confirmar.push('pats', ...['parceiros', 'procs', 'causas'].filter((k) => p[k].some((y) => tem(y.quem) || tem(y.nome) || tem(y.causa))));
  return p;
}
export function planoExemplo() {
  const { mult, alvoPct, extras, ...calc } = EXEMPLO_DADOS.calc;
  const p = normalizar(montar(EXEMPLO_DADOS, 'coluna', { calc }));
  const marca = (l, x) => l.map((y, i) => ({ ...y, ...x[i] }));
  p.done = Object.fromEntries(BLOCOS.map((b) => [b.k, true]));
  p.passo = {};
  p.calc.margem = '20';
  p.parceiros = marca(p.parceiros, [{ sessoesC: '12', espera: 'Força e confiança para se mexer' }, { sessoesC: '3', espera: 'Menos peso na coluna' }]);
  p.procs = marca(p.procs, [{ espera: 'Alívio para conseguir treinar' }, { espera: 'Alívio mais longo, se a dor voltar' }]);
  p.custos = [{ nome: 'Exames e materiais', valor: '150', valorC: '' }, { nome: 'Sala no hospital', valor: '0', valorC: '900' }];
  p.trat.casa = 'Exercício de força 2 vezes por semana e hora certa para dormir.';
  p.entre.horario = 'Segunda a sexta, das 8h às 18h';
  p.entre.leva = 'Ela resume os áudios e me passa só o que mudou. Eu respondo por áudio até o fim do dia.';
  p.crise = { msg: 'Dúvida do dia a dia, manda mensagem no WhatsApp da clínica, e a equipe te responde até o fim do dia.', avisa: 'Se der uma crise de dor, liga para a clínica.', responde: 'Se eu não puder atender na hora, a equipe te responde e me avisa.', ps: 'Se a dor for forte demais ou diferente do que você já sentiu, vai direto ao pronto-socorro e depois me avisa.', depois: '' };
  Object.assign(p.paciente, { decide: 'paciente', onde: 'consultorio', historia: 'Um professor chegou travado, sem conseguir dar aula em pé. A gente tirou a dor, ele fortaleceu com o fisioterapeuta e voltou a jogar bola com o filho.' });
  p.entregas.inclui = 'Consulta: avaliação completa e ajuste do plano\nTeleconsulta: quando surgir uma dúvida\nCheck-in toda semana';
  p.trat.muda = 'Se o caso ficar mais complexo, eu reavalio o plano e o valor com o paciente antes de mudar qualquer coisa.';
  const FAZ = ['Procedimento e ajuste da postura no trabalho', 'Fortalecimento com o fisioterapeuta', 'Hora certa para dormir', 'Exames e ajuste da medicação', 'Orientação do nutricionista', 'Pausas na rotina', 'Conversa em toda consulta'];
  p.causas = p.causas.map((x, i) => ({ ...x, faz: FAZ[i] ?? '' }));
  return p;
}

export const CAMPOS_TEXTO = [
  'paciente.quem', 'paciente.historia', 'paciente.patologias', 'paciente.desejo', 'problema.queixa', 'problema.tempo', 'problema.deixou', 'problema.dor', 'problema.tentou', 'problema.porque',
  'trat.simples', 'trat.complexo', 'trat.casa', 'trat.muda', 'promessa.como', 'promessa.nome', 'promessa.frase', 'conexao.analogias',
  'jornada.meses', 'jornada.consultas', 'jornada.consultasC', 'jornada.fases', 'jornada.micro', 'ciclo.renovacao', 'entregas.inclui',
  'entre.canal', 'entre.horario', 'entre.quando', 'entre.quem', 'entre.regra', 'entre.leva', 'entre.conte', 'crise.msg', 'crise.avisa', 'crise.responde', 'crise.ps', 'crise.depois', 'parcPag',
];

export function blocoComecou(p, k) {
  const v = {
    patologia: p.pats.find(tem), paciente: p.paciente.quem || p.paciente.perfil || p.problema.queixa,
    plano: p.promessa.frase || p.promessa.nome || p.causas[0]?.causa || p.promessa.como || p.jornada.fases || p.promessa.resultado,
    entregas: p.entregas.inclui || p.entre.canal || p.entre.quando || p.crise.avisa, parceiros: p.parceiros[0]?.quem || p.procs[0]?.nome || p.trat.simples,
    custos: num(p.calc.consulta) && num(p.jornada.consultas) ? 'ok' : '', receita: num(p.jornada.consultas) ? 'ok' : '',
  }[k];
  return tem(v);
}

// ---------- o retrato do paciente ----------
const limpa = (s) => String(s ?? '').trim().replace(/[.;,\s]+$/, '');
const baixa = (s) => { const v = limpa(s); return v && !/^[A-ZÀ-Ú]{2}/.test(v) ? v[0].toLowerCase() + v.slice(1) : v; };
// As patologias juntas, no meio de uma frase: "hérnia de disco e dor lombar".
export const patDe = (p) => { const l = p.pats.map(baixa).filter(Boolean); return l.length > 1 ? `${l.slice(0, -1).join(', ')} e ${l.at(-1)}` : l[0] ?? ''; };
// A idade que a pessoa escreveu no texto aberto: "mulheres de 40 a 60 anos", "acima dos 50".
export const idade = (p) => { const m = `${p.paciente.quem} ${p.paciente.perfil}`.match(/\b(?:de |entre )?\d{2} ?(?:a|e|até|-|–) ?\d{2}(?: anos)?|(?:mais de|acima d[eo]s?|por volta d[eo]s?|a partir d[eo]s?|menos de|até) \d{2}(?: anos)?|\b\d{2} anos/i); return m ? m[0].trim() : ''; };
// Quem é o paciente, numa frase. O que a pessoa escreveu do jeito dela vale mais que o montado.
export function perfilDe(p) {
  if (tem(p.paciente.perfil)) return limpa(p.paciente.perfil);
  const quem = limpa(p.paciente.quem).split(/(?<=[a-zà-ú\d])\.\s|\n/)[0];
  if (!quem) return '';
  const pat = patDe(p);
  const f = pat && !quem.toLowerCase().includes(pat.toLowerCase()) ? `${quem}, com ${pat}` : quem;
  return f[0].toUpperCase() + f.slice(1);
}
export const blocosProntos = (p) => BLOCOS.filter((b) => p.done?.[b.k]).length;

// ---------- calculadora (seção 9) ----------
// As margens para escolher num toque, com o preço que cada uma dá. Zero vale: o honorário já está no custo. Acima de 95% com os impostos a conta não fecha.
export const margemMax = (p) => Math.min(80, Math.floor(95 - Math.min(Math.max(num(p.calc.imp), 0), 50)));
// O desconto à vista já entra na conta: quem paga à vista com desconto deixa a margem escolhida, não menos.
const descontoDe = (p) => Math.min(Math.max(num(p.calc.desc), 0), 50) / 100;
export const margens = (p) => [0, 10, 20, 50, 60, 70].filter((m) => m <= margemMax(p)).map((m) => { const c = calcular({ ...p, calc: { ...p.calc, margem: String(m) } }); return { m, alvo: c.alvo, X2: c.X2 }; });
export function calcular(p) {
  const c = p.calc;
  const meses = Math.max(1, num(p.jornada.meses));
  const cons = num(p.jornada.consultas);
  const semanas = Math.round(meses * 4.33);
  const vConsultas = cons * num(c.consulta);
  const vCheckins = ((semanas * num(c.minCheck)) / 60) * num(c.hora);
  const vDesloc = atendeEmCasa(p) ? (num(c.desloc) / 60) * num(c.hora) : 0; // ida e volta de cada visita
  // caso simples e caso complexo: as mesmas contas, com as quantidades de cada um
  const q = (x, k, cx) => num(cx && tem(x[`${k}C`]) ? x[`${k}C`] : x[k]);
  const somaDe = (cx) => {
    const parc = (p.parceiros || []).reduce((s, x) => s + q(x, 'sessoes', cx) * num(x.valor), 0);
    const procs = (p.procs || []).reduce((s, x) => s + q(x, 'qtd', cx) * num(x.valor), 0);
    const outros = (p.custos || []).reduce((s, x) => s + q(x, 'valor', cx), 0);
    const tempo = q(p.jornada, 'consultas', cx) * (num(c.consulta) + vDesloc) + vCheckins;
    return { parc, procs, outros, tempo, total: parc + procs + outros + tempo };
  };
  const S = somaDe(false);
  const C = somaDe(true);
  const [vParceiros, vProcs, vOutros, tempo, piso] = [S.parc, S.procs, S.outros, S.tempo, S.total];
  const pisoC = Math.max(piso, C.total);
  const consC = Math.max(cons, q(p.jornada, 'consultas', true));
  const terceiros = vParceiros + vProcs + vOutros;
  const imp = Math.min(Math.max(num(c.imp), 0), 50) / 100;
  // margem sobre o preço: de cada R$ 100 cobrados, quanto é lucro depois de custos e impostos
  const pct = Math.min(Math.max(num(c.margem), 0), 85) / 100;
  const d = descontoDe(p);
  const divisor = Math.max(0.05, 1 - pct - imp) * (1 - d);
  const alvo = r997(piso / divisor);
  // a margem manda nos dois preços. A folga só abre a faixa enquanto o complexo não tem custo próprio
  const X2 = pisoC > piso ? Math.max(alvo, r997(pisoC / divisor)) : Math.max(alvo, r997(alvo * (1 + Math.min(Math.max(num(c.folga), 0), 200) / 100) - 3));
  // as contas de quem recebe usam o pior caso: a pessoa pagou à vista, com o desconto
  const aVista = alvo * (1 - d);
  const desconto = alvo - aVista;
  const impostos = aVista * imp;
  const sobra = aVista - terceiros - impostos;
  const margem = aVista - piso - impostos;
  const margemCartao = alvo * (1 - imp) - piso;
  // a gordura para imprevisto: cobrou como simples e virou complexo
  const seComplicar = aVista - impostos - pisoC;
  const impostosC = X2 * (1 - d) * imp;
  const margemC = X2 * (1 - d) - impostosC - pisoC;
  const n = Math.max(1, Math.round(num(c.parcelas)));
  const taxa = Math.min(Math.max(num(c.taxa), 0), 60) / 100;
  const parcTotal = alvo / (1 - taxa);
  const parcela = parcTotal / n;
  const mensal = alvo / meses;
  const ativos = mensal > 0 ? Math.ceil(num(c.meta) / mensal) : 0;
  const novosMes = Math.ceil(ativos / meses);
  const conv = num(c.conv) / 100;
  const ofertasMes = conv > 0 ? Math.ceil(novosMes / conv) : 0;
  return {
    meses, cons, consC, semanas, vConsultas, vCheckins, vParceiros, vProcs, vOutros, simples: S, complexo: C, pisoC, terceiros, tempo, piso, X2, alvo, pct, seComplicar, margemC, impostos, impostosC, sobra, margem, margemCartao, desconto, vDesloc,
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

// Um plano de cada vez: a mesma metodologia noutra duração. Consultas e sessões acompanham o tempo.
export function outraDuracao(p, meses) {
  const f = meses / Math.max(1, num(p.jornada.meses));
  const n = (v) => (num(v) ? String(Math.max(1, Math.round(num(v) * f))) : v);
  const d = structuredClone(p);
  const antes = num(p.jornada.meses);
  d.jornada = { ...d.jornada, meses: String(meses), consultas: n(d.jornada.consultas), consultasC: n(d.jornada.consultasC) };
  d.parceiros = d.parceiros.map((x) => ({ ...x, sessoes: n(x.sessoes), sessoesC: n(x.sessoesC) }));
  d.entre.conte = d.entre.conte.replace(new RegExp(`\\b${antes} (meses|mês)`), `${meses} ${meses > 1 ? 'meses' : 'mês'}`);
  return { ...d, rx: {}, ret: {}, semanas: {}, tarefas: {}, treino: {}, atual: 'parceiros', passo: {} };
}
// O mesmo plano com menos gente: para a família que já tem fisio, ou quer só o médico.
export function semEquipe(p, fora) {
  const fica = (l, k) => { const r = l.filter((x) => !fora.includes(x[k])); return r.length ? r : [{ ...VAZIO[k === 'quem' ? 'parceiros' : 'procs'] }]; };
  return { ...structuredClone(p), parceiros: fica(p.parceiros, 'quem'), procs: fica(p.procs, 'nome'), recusados: [...p.recusados], rx: {}, ret: {}, semanas: {}, tarefas: {}, treino: {}, atual: 'receita', passo: {} };
}

// ---------- resumo que o servidor grava junto do plano (lista "Meus planos") ----------
export function resumo(p) {
  const c = calcular(p);
  const r = raioX(p);
  const m = num(p.jornada.meses);
  return { nome: tem(p.promessa.nome) ? `${p.promessa.nome.trim().slice(0, 130)}${m ? `, ${dec1(m)} ${m > 1 ? 'meses' : 'mês'}` : ''}${tem(p.meta.versao) ? `, ${p.meta.versao.slice(0, 40)}` : ''}` : '', prontos: blocosProntos(p), nota: r.total, alvo: c.piso > 0 && c.cons > 0 ? c.alvo : 0 };
}
