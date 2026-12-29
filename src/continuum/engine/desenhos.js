// A biblioteca de desenhos do documento. Nada aqui inventa conteúdo clínico novo do paciente: o motor
// lê as respostas, corta em itens curtos, escolhe o desenho que combina e encaixa. A pessoa pode trocar
// o desenho e a fala (p.desenho). Quem desenha é partes/Desenhos.jsx.
import { calcular, daFamilia, dec1, noHonorario, num, patDe, tem } from './plano.js';
import { acentos, falaCompleta, frase, lerFases, maius, minus } from './motor.js';
import { causasDe } from './balanca.js';
import { temaDe } from './temas.js';

const limpo = (s) => maius(acentos(frase(String(s ?? '').replace(/^["“”'\s]+|["“”'\s]+$/g, ''))));
const lista = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} e ${a.at(-1)}` : a[0] ?? '');
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// "não teve orientação, não teve equipe" -> ["Sem orientação", "Sem equipe"]. Devolve null quando cortar
// mudaria o sentido ("não quero que ele sinta dor, sofra") ou quando sobra pedaço comprido demais.
export function pontos(v, max = 5, larg = 74) {
  const s = String(v ?? '').trim();
  if (!s || /^["“]?\s*(eu )?n[aã]o (quer|gostari|deix|pod)/i.test(s)) return null;
  const r = [];
  for (const x of s.split(/\n|;|(?<=[a-zà-ú\d)"”])[.!?]+(?:\s+|$)|,\s*(?![^()]*\))/i).map((y) => frase(y))) {
    if (!x) continue;
    // continuação da ideia anterior: fica junto
    if (r.length && /^(mas|que|porque|pois|quando|para|pra|por|com|sem|se|onde|como|principalmente|inclusive|ou|até)\b/i.test(x)) r[r.length - 1] += `, ${x}`;
    else r.push(x.replace(/^e\s+/i, ''));
  }
  const l = r.map((x) => limpo(x.replace(/^(?:ele |ela |eles |elas )?n[aã]o (?:teve|tem|tinha|tiveram|havia|houve)\s+/i, 'sem '))).filter((x) => x.length > 2);
  return !l.length || l.some((x) => x.length > larg) ? null : l.slice(0, max);
}
// Os mesmos itens, numa frase: "Sem orientação, sem equipe e sem ninguém por perto".
export const emFrase = (v) => { const l = pontos(v, 4, 60); return l?.length > 1 ? lista(l.map((x, i) => (i ? minus(x) : x))) : ''; };
// Quebra o texto em linhas pela largura aproximada das letras. Diminui a fonte antes de cortar palavra.
const LARG = (s) => [...s].reduce((n, c) => n + (/[il.,;:'’!|()\sjtfr]/.test(c) ? 0.31 : /[mwMW]/.test(c) ? 0.86 : /[A-ZÀ-Ú]/.test(c) ? 0.67 : 0.545), 0);
export function quebra(texto, larg, corpo, max = 99) {
  // palavra composta comprida também quebra no hífen
  const palavras = String(texto ?? '').split(/\s+/).filter(Boolean).flatMap((w) => (w.length > 16 && w.includes('-') ? w.split(/(?<=-)/) : [w]));
  for (let s = corpo; ; s -= 1) {
    const l = [''];
    for (const w of palavras) { const t = !l.at(-1) ? w : /[a-zà-ú]-$/i.test(l.at(-1)) ? l.at(-1) + w : `${l.at(-1)} ${w}`; if (l.at(-1) && LARG(t) * s > larg) l.push(w); else l[l.length - 1] = t; }
    const cabe = l.length <= max && l.every((x) => LARG(x) * s <= larg);
    if (cabe || s <= corpo * 0.68) return { linhas: l.length > max ? [...l.slice(0, max - 1), `${l[max - 1].replace(/[,.;:]+$/, '')}…`] : l, corpo: s };
  }
}

// ---------- o mecanismo ----------
export const MECANISMOS = [
  { id: 'reserva', t: 'A poupança de saúde', d: 'Para quem saiu do hospital, é idoso ou ficou frágil.', titulo: 'O mecanismo: proteger a reserva' },
  { id: 'ciclo', t: 'A roda que gira', d: 'Para dor, sono e ansiedade: uma coisa puxa a outra.', titulo: 'O mecanismo: tirar a força da roda' },
  { id: 'sanfona', t: 'O vai e volta', d: 'Para quem já tentou várias vezes, melhorou e voltou.', titulo: 'O mecanismo: sair do vai e volta' },
  { id: 'iceberg', t: 'O iceberg', d: 'Para quando o sintoma esconde várias causas.', titulo: 'O mecanismo: cuidar do que está embaixo' },
];
const FRAGIL = /pos[ -]?alta|\balta\b|intern|reintern|hospital|\buti\b|idos|geriatr|fragil|sarcopen|paliativ|demenc|alzheimer|parkinson|\bavc\b/;
const POR_TEMA = { fibro: 'ciclo', coluna: 'ciclo', cefaleia: 'ciclo', joelho: 'ciclo', protese: 'ciclo', mente: 'ciclo', emag: 'sanfona', diabetes: 'sanfona' };
const RODA = {
  fibro: ['A dor não passa', 'O sono piora', 'O corpo cansa e para', 'Fica mais sensível'],
  cefaleia: ['Vem a crise', 'Mais remédio', 'Menos sono e mais tensão', 'Fica mais sensível'],
  mente: ['Dorme mal', 'Rende menos', 'Se cobra mais', 'A cabeça não desliga'],
  dor: ['Dói', 'Para de se mexer', 'Perde força', 'Sobrecarrega'],
  geral: ['O problema aparece', 'A rotina encolhe', 'O corpo perde preparo', 'Fica mais sensível'],
};
export function mecanismoSugerido(p) {
  const onde = norm(`${p.pats.join(' ')} ${p.paciente.quem}`);
  if (FRAGIL.test(norm(p.pats.join(' '))) || (/intern|\balta\b|hospital/.test(onde) && FRAGIL.test(onde))) return 'reserva';
  return POR_TEMA[temaDe(p).id] ?? (causasDe(p).length < 2 && /\bdor|doi/.test(norm(p.problema.queixa)) ? 'ciclo' : 'iceberg');
}
export function rodaSugerida(p) { const t = temaDe(p); return RODA[t.id] ?? (t.medida === 'dor' || /\bdor|doi/.test(norm(p.problema.queixa)) ? RODA.dor : RODA.geral); }
export function falaDoMecanismo(p, tipo = p.desenho.tipo || mecanismoSugerido(p)) {
  const fam = daFamilia(p);
  const c = causasDe(p).map(minus);
  if (tipo === 'reserva') {
    const hosp = /intern|\balta\b|hospital|\buti\b/.test(norm(`${p.pats.join(' ')} ${p.paciente.quem} ${p.problema.tempo}`));
    return `${hosp ? 'A internação gastou' : 'Os últimos tempos gastaram'} boa parte da ${fam ? 'poupança de saúde dele' : 'sua poupança de saúde'}. Hoje, um problema pequeno, que antes ${fam ? 'ele venceria' : 'você venceria'} fácil, pesa muito mais. Primeiro a gente protege o que sobrou. Depois, a gente repõe o que der.`;
  }
  if (tipo === 'ciclo') {
    const n = rodaDe(p).map(minus);
    return `É uma roda: ${n.join(', ')}, e começa tudo de novo. O que ${fam ? 'ele' : 'você'} já tentou aliviou um ponto, e a roda continuou girando. A gente entra em vários pontos ao mesmo tempo, para ela ir perdendo a força.`;
  }
  if (tipo === 'sanfona') return `Cada tentativa funcionou por um tempo, e depois voltou. Isso não é falta de força de vontade: é que o corpo reage, e nessa hora não tinha ninguém por perto. Aqui a gente vai no passo certo, ajusta no caminho e fica por perto justamente na hora em que quase todo mundo desiste.`;
  return `O que ${fam ? 'aparece' : 'você sente'} é só a ponta. ${c.length > 1 ? `Embaixo tem ${c.length} coisas acontecendo juntas: ${lista(c.slice(0, 6))}` : 'Embaixo tem mais de uma coisa acontecendo ao mesmo tempo'}. Quem cuida só da ponta vê o problema voltar. A gente cuida do que está embaixo.`;
}
const rodaDe = (p) => { const l = p.desenho.nos.split('\n').map(limpo).filter(Boolean).slice(0, 6); return l.length > 2 ? l : rodaSugerida(p); };
export function mecanismo(p) {
  const tipo = p.desenho.tipo || mecanismoSugerido(p);
  const hosp = /intern|\balta\b|hospital|\buti\b/.test(norm(`${p.pats.join(' ')} ${p.paciente.quem}`));
  return {
    ...MECANISMOS.find((x) => x.id === tipo), tipo, sugerido: mecanismoSugerido(p), fala: falaCompleta(p.desenho.fala) || falaDoMecanismo(p, tipo),
    nos: rodaDe(p), evento: hosp ? 'Internação' : 'O que aconteceu', marco: hosp ? 'Alta' : 'Hoje',
    causas: causasDe(p).map(limpo).slice(0, 6), ponta: (tipo === 'iceberg' && pontos(p.problema.queixa, 1, 46)?.[0]) || limpo(patDe(p)) || 'O sintoma', nome: limpo(p.promessa.nome) || 'O plano',
  };
}

// ---------- os outros desenhos: cada um devolve null se faltar resposta ----------
export function ponte(p) {
  const falta = pontos(p.problema.porque, 4, 60) ?? (tem(p.problema.porque) && p.problema.porque.length < 170 ? [limpo(p.problema.porque)] : null);
  const quer = pontos(p.paciente.desejo, 3, 60) ?? (tem(p.paciente.desejo) && p.paciente.desejo.length < 170 ? [/^n[aã]o\b/i.test(p.paciente.desejo.trim()) ? `“${limpo(p.paciente.desejo)}”` : limpo(p.paciente.desejo)] : null);
  const hoje = pontos(p.problema.queixa, 2, 70) ?? (tem(p.problema.queixa) && p.problema.queixa.length < 150 ? [limpo(p.problema.queixa)] : null);
  const deixou = hoje ? null : pontos(p.problema.deixou, 2, 70);
  if (!falta || !quer || !(hoje ?? deixou)) return null;
  return { tHoje: hoje ? 'Hoje' : 'O que deixou de viver', hoje: hoje ?? deixou, falta, quer, nome: limpo(p.promessa.nome) || 'O plano', fam: daFamilia(p) };
}
export function escada(p) {
  const l = lerFases(p).slice(0, 5).map((f) => ({ t: limpo(f.nome), d: tem(f.objetivo) ? limpo(f.objetivo) : '' }));
  if (l.length < 2) return null;
  const q = pontos(p.paciente.desejo, 2, 70) ?? (p.paciente.desejo.length < 140 && !/^\s*n[aã]o\b/i.test(p.paciente.desejo) ? [limpo(p.paciente.desejo)].filter(Boolean) : []);
  return { fases: l, destino: q };
}
const faixa = (x, k, um, varios) => { const a = num(x[k]); const b = tem(x[`${k}C`]) ? num(x[`${k}C`]) : a; const m = Math.max(a, b); return !m ? '' : `${a === b ? dec1(a) : a ? `${dec1(a)} a ${dec1(b)}` : `até ${dec1(b)}`} ${m > 1 ? varios : um}`; };
export function equipe(p) {
  const l = p.parceiros.filter((x) => tem(x.quem)).slice(0, 8).map((x) => ({ t: limpo(x.quem.replace(/\s*\([^)]*\)\s*$/, '')), d: faixa(x, 'sessoes', 'sessão', 'sessões') }));
  if (l.length < 2) return null;
  return { centro: limpo(p.meta.medico) || 'Você', l, junto: p.procs.filter((x) => tem(x.nome) && (noHonorario(x) || num(x.qtd))).slice(0, 5).map((x) => limpo(x.nome)) };
}
export function rotina(p) {
  const c = calcular(p);
  if (!c.cons || (!tem(p.entre.quando) && !tem(p.entre.canal))) return null;
  const curto = (v, n, senao) => { const x = limpo(String(v ?? '').split(/(?<=[a-zà-ú\d])[.!?](?:\s|$)|\n/)[0]); return x && x.length <= n ? x : senao; };
  const quem = curto(p.entre.quem, 40, 'A equipe');
  const canal = curto(p.entre.canal, 60, '');
  return {
    semanas: Math.min(52, Math.max(4, c.semanas)), consultas: Math.min(24, Math.round(c.cons)), meses: c.meses, quando: curto(p.entre.quando, 60, ''),
    passos: [
      ['A pergunta chega', curto(p.entre.quando, 60, 'Uma vez por semana, no mesmo dia')],
      [daFamilia(p) ? 'A família responde' : 'A pessoa responde', canal ? `Pelo ${canal.replace(/^(Pelo|Por|O)\s+/i, '')}` : 'Em poucos minutos'],
      ['A equipe resume', `${quem} passa só o que mudou`],
      ['Você ajusta', 'Orienta, muda o tratamento ou antecipa a consulta'],
    ],
  };
}
// Comparação contada em duas partes, uma do medo e outra da segurança: vira dois caminhos.
export function doisCaminhos(p) {
  const l = p.conexao.analogias.split(/\n+/).map((x) => x.trim()).filter(Boolean);
  if (l.length !== 2) return null;
  const [a, b] = l.map(norm);
  if (!/medo|sem |careca|sozinh|perig|quebra|escur|nao /.test(a) || !/seguran|revisad|amparad|junto|\bcom |tranquil|ilumin/.test(b) || /seguran/.test(a)) return null;
  const tira = (x) => falaCompleta(limpo(x.replace(/\s*\((medo|seguran[çc]a|inseguran[çc]a)\)\s*\.?$/i, '').replace(/^(\p{L}+)\s+-\s+/u, '$1: ')));
  return { sem: tira(l[0]), com: tira(l[1]) };
}
// Quantos desenhos o documento deste plano leva.
export const quantos = (p) => 1 + [ponte, escada, equipe, rotina, doisCaminhos].filter((f) => f(p)).length;
