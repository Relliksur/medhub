// Laboratório de planos (especificação, seção 13.2): preenche planos com médicos virtuais e mede
// o que sai. Serve para testar o método e o motor, não para o médico. Mesmas funções do sistema.
// Os números de entrada são hipóteses (modelos ilustrativos + variação), não dados de mercado.
import { avisoCFM, avisoNome, avisoTrato, blocoComecou, BLOCOS, calcular, normalizar, num, pega, planoDeModelo, planoVazio, raioX, troca } from './plano.js';
import { comentar, diagnostico, frase, habitosSug, linhaDoTempo, obstaculosSug, parceirosSug, procsSug, renovacaoFala, roteiro, roteiroTexto, sugerir, sugerirRaioX, textoWhatsApp } from './motor.js';
import { economias, enxugar, valorPercebido } from './balanca.js';
import { checklist, documentoTexto } from './documento.js';
import { explicacaoTexto } from './explicacao.js';
import { MODELOS } from './modelos.js';
import { PASSOS } from './passos.js';
import { TEMAS } from './temas.js';

// Sorteio com semente: a mesma semente repete exatamente a mesma simulação.
export function sorteio(semente) {
  let a = semente >>> 0;
  const r = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { r, varia: (v, pct) => v * (1 + (r() * 2 - 1) * pct), um: (l) => l[Math.floor(r() * l.length)] };
}
export const percentil = (l, q) => { const s = [...l].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))))]; };

// Hipóteses por tema. coluna a cefaleia: dos modelos do método. As quatro últimas são estimativas
// minhas, sem fonte: trocar pelos números dos médicos quando existirem.
export const HIPOTESES = {
  coluna: { meses: 4, insumos: 500 }, joelho: { meses: 3, insumos: 450 },
  protese: { meses: 6, insumos: 300 }, emag: { meses: 6, insumos: 3000 },
  fibro: { meses: 4, insumos: 300 }, cefaleia: { meses: 4, insumos: 1200 },
  diabetes: { meses: 6, insumos: 200, estimativa: true }, mente: { meses: 4, insumos: 0, estimativa: true },
  menopausa: { meses: 6, insumos: 300, estimativa: true }, pele: { meses: 4, insumos: 1500, estimativa: true },
};
const SESSAO = { fisioterapeuta: 170, 'fisioterapeuta esportivo': 200, nutricionista: 250, 'educador físico': 120, psicólogo: 200, 'esteticista ou enfermeira': 150 };

// Como cada médico virtual responde.
export const JEITOS = {
  caprichoso: { t: 'Preenche tudo', pula: 0, soModelo: false },
  comum: { t: 'Pula alguns campos', pula: 0.2, soModelo: false },
  apressado: { t: 'Pula quase metade', pula: 0.45, soModelo: false },
};

// Percorre todos os passos na ordem, aceitando sugestões e escrevendo números, como na tela.
export function preencher({ tema, consulta, jeito, s, mult }) {
  const t = TEMAS.find((x) => x.id === tema);
  const h = HIPOTESES[tema];
  const j = JEITOS[jeito];
  const n = (v) => String(Math.max(0, Math.round(v)));
  let p = planoVazio({ consulta: n(consulta), hora: n(consulta), imp: n(6 + s.r() * 6) }, { medico: 'Dra. Teste', esp: t.t });
  if (mult) p = troca(p, 'calc.mult', String(mult));
  const comentarios = [];
  const numeros = {
    'problema.score': n(6 + s.r() * 3), 'problema.tempo': `${1 + Math.floor(s.r() * 9)} anos`, 'paciente.agendaSemana': n(2 + s.r() * 8),
    'jornada.meses': String(h.meses), 'trat.mesesMax': String(h.meses + 2), 'paciente.idadeDe': n(25 + s.r() * 20), 'paciente.idadeAte': n(50 + s.r() * 25), 'jornada.consultas': n(h.meses + 1), 'calc.extras': n(s.r() * 200),
  };
  // o que o motor precisa para existir plano: o apressado pula detalhes, não isto
  const essencial = ['pat.nome', 'paciente.quem', 'jornada.meses', 'jornada.consultas', 'procs'];
  for (const b of BLOCOS) {
    for (const passo of PASSOS[b.k]) {
      for (const f of passo.f) {
        if (f.se && !f.se(p)) continue;
        if (!essencial.includes(f.c) && s.r() < j.pula) continue;
        if (f.tipo === 'nicho') p = troca(p, 'paciente.nicho', [0, 1, 2, 3].map(() => s.r() > j.pula));
        else if (f.tipo === 'pilha') p = troca(p, 'pilha.itens', obstaculosSug(p).slice(0, 2 + Math.floor(s.r() * 3)));
        else if (f.tipo === 'retrato') continue;
        else if (f.tipo === 'cuidado') {
          const ev = () => s.um(['alta', 'moderada', 'baixa', '']);
          const l = { habitos: habitosSug, parceiros: parceirosSug, procs: procsSug }[f.c](p).slice(0, f.c === 'procs' ? (h.insumos ? 1 + Math.floor(s.r() * 2) : 0) : 3);
          if (l.length) p = troca(p, f.c, l.map((x, i) => ({ ...x, evid: ev(), ...(f.c === 'habitos' ? {} : { caso: i && s.r() < 0.4 ? 'complexo' : '', cada: 'A cada 30 dias' }) })));
        } else if (f.tipo === 'parceiros') p = troca(p, 'parceiros', p.parceiros.map((x) => (x.quem ? { ...x, valor: n(s.varia(SESSAO[x.quem.toLowerCase()] ?? 180, 0.2)) } : x)));
        else if (f.tipo === 'procs') { if (!h.insumos) continue; p = troca(p, 'procs', p.procs.map((x, i, l) => (!x.nome ? x : { ...x, qtd: String(i + 1), valor: n(s.varia(h.insumos, 0.3) / l.length / (i + 1)) }))); }
        else if (f.tipo === 'sel') p = troca(p, f.c, s.r() < 0.5 ? 'dupla' : 'medico');
        else if (f.c in numeros) p = troca(p, f.c, numeros[f.c]);
        else if (f.c === 'paciente.patologias') p = troca(p, f.c, 'Casos que já passaram por outros médicos.');
        else if (f.c === 'ciclo.sec') p = troca(p, f.c, 'Bia');
        else if (['ta', 't'].includes(f.tipo)) {
          const g = sugerir(p, f.c);
          if (g.partes.length && f.uma) p = troca(p, f.c, s.um(g.partes));
          else if (g.partes.length) p = troca(p, f.c, g.partes.slice(0, 1 + Math.floor(s.r() * 3)).map((x, i) => (i ? x[0].toLowerCase() + x.slice(1) : x)).join(', '));
          else if (g.textos.length) p = troca(p, f.c, s.um(g.textos));
        }
      }
      const c = comentar(p, passo.id);
      if (c) comentarios.push([passo.id, c.tom, c.texto]);
    }
    if (b.k === 'parceiros' || blocoComecou(p, b.k)) p = troca(p, `done.${b.k}`, true);
  }
  p = troca(p, 'rx', sugerirRaioX(p));
  return { p, comentarios };
}

// Coisas que nunca podem acontecer, em plano nenhum. Devolve a lista de problemas.
export function conferir(p, comentarios = []) {
  const erros = [];
  const c = calcular(p);
  for (const [k, v] of Object.entries(c)) if (typeof v === 'number' && !Number.isFinite(v)) erros.push(`conta ${k} = ${v}`);
  for (const k of ['X', 'X2', 'alvo']) if (c[k] > 0 && c[k] % 1000 !== 997) erros.push(`${k} não termina em 997`);
  if (c.piso > 0 && !(c.X <= c.alvo && c.alvo <= c.X2)) erros.push(`alvo fora da faixa (${c.X}/${c.alvo}/${c.X2})`);
  const partes = c.tempo + c.terceiros + c.impostos + c.margem;
  if (Math.abs(partes - c.alvo) > 0.01) erros.push('as partes não somam o valor-alvo');
  const textos = [roteiroTexto(p), textoWhatsApp(p), documentoTexto(p), ...checklist(p).grupos.flatMap((g) => g.itens.map((x) => `${x.t}. ${x.d}`)), ...diagnostico(p).map((x) => x.texto), ...comentarios.map((x) => x[2])];
  for (const t of textos) { const m = t.match(/undefined|NaN|null|\[object|\.\.(?!\.)|,\s*,| {3,}|: \./); if (m) erros.push(`texto estranho "${m[0]}": …${t.slice(Math.max(0, m.index - 40), m.index + 30)}…`); }
  for (const k of ['promessa.frase', 'promessa.nome', 'entre.conte', 'entre.intercorrencia']) if (avisoCFM(pega(p, k)) || (k === 'promessa.frase' && avisoTrato(pega(p, k))) || (k === 'promessa.nome' && avisoNome(pega(p, k)))) erros.push(`sugestão fora da regra em ${k}`);
  // o que o paciente ouve ou lê: um trato, sem semana marcada, sem "de 7 para 3", sem garantia e sem kit
  const paciente = [roteiroTexto(p), textoWhatsApp(p), explicacaoTexto(p), ...renovacaoFala(p), ...linhaDoTempo(p).marcos.map((x) => x.d)].join(' ').split(frase(p.paciente.perfil) || '\n').join(''); // o perfil pode dizer “há 6 semanas”
  const robo = paciente.match(/\bsemanas? \d|\d+ semanas|\b(de|do) \d+ para \d|\bgarantia\b|\bkit\b|\bbônus\b/i);
  if (robo) erros.push(`fala de robô "${robo[0]}": …${paciente.slice(Math.max(0, robo.index - 40), robo.index + 30)}…`);
  if (/gast(a|o) (hoje|por mês|com o problema)|seguir como está|troca de gasto|custo de não tratar/i.test(textos.join(' '))) erros.push('compara o valor do plano com gasto do paciente');
  for (const e of economias(p).filter((x) => x.aplicar)) {
    const d = calcular(enxugar(p, e).p);
    if (!(d.piso < c.piso)) erros.push(`economia ${e.id} não reduziu o custo`);
    if (num(p.calc.mult) < 3 && d.alvo < c.alvo) erros.push(`economia ${e.id} derrubou o valor do plano`);
    if (d.sobra < c.sobra - 0.01) erros.push(`economia ${e.id} tirou dinheiro do médico`);
  }
  const ida = normalizar(p);
  if (JSON.stringify(normalizar(JSON.parse(JSON.stringify(ida)))) !== JSON.stringify(ida)) erros.push('muda ao salvar e reabrir');
  return erros;
}

export function medir(p) {
  const c = calcular(p);
  const falas = roteiro(p).flatMap((m) => m.falas.flat());
  return {
    alvo: c.alvo, X: c.X, X2: c.X2, piso: c.piso, sobra: c.sobra, margem: c.alvo ? c.sobra / c.alvo : 0, terceiros: c.alvo ? c.terceiros / c.alvo : 0, tempo: c.alvo ? c.tempo / c.alvo : 0,
    parcela: c.parcela, valor: valorPercebido(p).pontos, eq: c.eqConsultas,
    nota: raioX(p).total, prontos: BLOCOS.filter((b) => p.done[b.k]).length, buracos: falas.filter((x) => x.falta).length, ajustes: diagnostico(p),
  };
}

// Simulação da especificação: só varia os números de um modelo pronto.
export function simularModelo(id, N, V, s) {
  const base = planoDeModelo(id);
  const m = MODELOS.find((x) => x.id === id);
  const cons = num(m.set?.calc.consulta ?? '800');
  const v = (x, pct = V) => String(s.varia(num(x), pct));
  return Array.from({ length: N }, () => {
    const p = structuredClone(base);
    p.calc.consulta = v(String(cons)); p.calc.hora = p.calc.consulta; p.procs = p.procs.map((x) => ({ ...x, valor: v(x.valor) }));
    p.calc.mult = String(Math.max(1, s.varia(num(p.calc.mult), V))); p.calc.imp = String(6 + s.r() * 6);
    p.parceiros = p.parceiros.map((x) => ({ ...x, sessoes: String(Math.max(1, Math.round(s.varia(num(x.sessoes), V)))), valor: v(x.valor) }));
    return medir(p);
  });
}
