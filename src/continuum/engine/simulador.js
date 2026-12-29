// Laboratório de planos (especificação, seção 13.2): preenche planos com médicos virtuais e mede
// o que sai. Serve para testar o método e o motor, não para o médico. Mesmas funções do sistema.
// Os números de entrada são hipóteses (modelos ilustrativos + variação), não dados de mercado.
import { avisoCFM, avisoNome, avisoTrato, blocoComecou, BLOCOS, calcular, normalizar, num, pega, planoDeModelo, planoVazio, raioX, troca } from './plano.js';
import { comentar, diagnostico, custosSug, frase, linhaDoTempo, parceirosSug, procsSug, renovacaoFala, roteiro, roteiroTexto, sugerir, sugerirRaioX, textoWhatsApp } from './motor.js';
import { economias, enxugar, valorPercebido } from './balanca.js';
import { doisCaminhos, equipe, escada, falaDoMecanismo, mecanismo, MECANISMOS, ponte, quebra, rotina } from './desenhos.js';
import { checklist, documentoTexto } from './documento.js';
import { explicacaoTexto } from './explicacao.js';
import { exemplo, REPERTORIO } from './repertorio.js';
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
export function preencher({ tema, consulta, jeito, s, margem }) {
  const t = TEMAS.find((x) => x.id === tema);
  const h = HIPOTESES[tema];
  const j = JEITOS[jeito];
  const n = (v) => String(Math.max(0, Math.round(v)));
  let p = planoVazio({ consulta: n(consulta), hora: n(consulta), imp: n(6 + s.r() * 6) }, { medico: 'Dra. Teste', esp: t.t });
  if (margem != null) p = troca(p, 'calc.margem', String(margem));
  const comentarios = [];
  const numeros = { 'problema.tempo': `${1 + Math.floor(s.r() * 9)} anos`, 'jornada.consultas': n(h.meses + 1), 'jornada.consultasC': n(h.meses + 3), 'calc.desloc': n(30 + s.r() * 60) };
  // o que o motor precisa para existir plano: o apressado pula detalhes, não isto
  const essencial = ['pats', 'paciente.quem', 'jornada.meses', 'jornada.consultas', 'procs'];
  // metade escreve frase inteira, como quem dita; a outra metade escreve em lista
  const fala = (c, x) => (s.r() < 0.5 ? x : { 'problema.deixou': `Ele deixou de ${x[0].toLowerCase()}${x.slice(1)}`, 'problema.tentou': `A maioria já tentou ${x[0].toLowerCase()}${x.slice(1)} Gastaram anos nisso.`, 'paciente.desejo': `Ela quer ${x[0].toLowerCase()}${x.slice(1)}` }[c] ?? x);
  for (const b of BLOCOS) {
    for (const passo of PASSOS[b.k]) {
      for (const f of passo.f) {
        if (!essencial.includes(f.c) && s.r() < j.pula) continue;
        if (f.tipo === 'pats') p = troca(p, 'pats', REPERTORIO[tema].pats.slice(0, 1 + Math.floor(s.r() * 3)));
        else if (f.tipo === 'nicho') p = troca(p, 'paciente.nicho', [0, 1, 2, 3].map(() => s.r() > j.pula));
        else if (f.tipo === 'duracao') p = troca(p, 'jornada.meses', String(h.meses));
        else if (f.tipo === 'escolha') p = troca(p, f.c, f.varias ? f.op.filter(() => s.r() < 0.5).map(([k]) => k).join(',') : s.um(f.op)[0]);
        else if (f.tipo === 'causas') p = troca(p, 'causas', t.causas.slice(0, 2 + Math.floor(s.r() * 5)).map((causa) => ({ causa, faz: s.r() < j.pula ? '' : 'Ajuste da rotina, com acompanhamento' })));
        else if (f.tipo === 'parceiros') p = troca(p, 'parceiros', parceirosSug(p).map((x) => (x.quem ? { ...x, sessoesC: s.r() < 0.6 ? n(num(x.sessoes) * 1.5) : '', valor: n(s.varia(SESSAO[x.quem.toLowerCase()] ?? 180, 0.2)) } : x)));
        else if (f.tipo === 'procs') p = troca(p, 'procs', procsSug(p).slice(0, h.insumos ? 1 + Math.floor(s.r() * 2) : 0).map((x, i, l) => (x.nome ? { ...x, qtd: i ? '0' : '1', qtdC: '2', valor: n(s.varia(h.insumos, 0.3) / l.length) } : x)));
        else if (f.tipo === 'custos') p = troca(p, 'custos', custosSug(p).slice(0, 1 + Math.floor(s.r() * 3)).map((x) => ({ ...x, valor: n(s.r() * 400), valorC: n(400 + s.r() * 600) })));
        else if (f.c in numeros) p = troca(p, f.c, numeros[f.c]);
        else if (['ta', 't'].includes(f.tipo)) {
          const x = exemplo(p, f.c);
          const g = sugerir(p, f.c);
          if (x) p = troca(p, f.c, fala(f.c, x)); else if (g.length) p = troca(p, f.c, s.um(g));
        }
      }
      const c = comentar(p, passo.id);
      if (c) comentarios.push([passo.id, c.tom, c.texto]);
    }
    if (blocoComecou(p, b.k)) p = troca(p, `done.${b.k}`, true);
  }
  p = troca(p, 'rx', sugerirRaioX(p));
  return { p, comentarios };
}

// Coisas que nunca podem acontecer, em plano nenhum. Devolve a lista de problemas.
export function conferir(p, comentarios = []) {
  const erros = [];
  const c = calcular(p);
  for (const [k, v] of Object.entries(c)) if (typeof v === 'number' && !Number.isFinite(v)) erros.push(`conta ${k} = ${v}`);
  for (const k of ['X2', 'alvo']) if (c[k] > 0 && c[k] % 1000 !== 997) erros.push(`${k} não termina em 997`);
  if (c.piso > 0 && !(c.alvo <= c.X2)) erros.push(`faixa invertida (${c.alvo}/${c.X2})`);
  if (c.piso > 0 && c.margem / c.aVista < num(p.calc.margem) / 100 - 0.001) erros.push(`margem abaixo da pedida, no pagamento à vista: ${c.margem / c.aVista}`);
  const partes = c.tempo + c.terceiros + c.impostos + c.margem + c.desconto;
  if (Math.abs(partes - c.alvo) > 0.01) erros.push('as partes não somam o valor-alvo');
  const textos = [roteiroTexto(p), textoWhatsApp(p), documentoTexto(p), ...checklist(p).grupos.flatMap((g) => g.itens.map((x) => `${x.t}. ${x.d}`)), ...diagnostico(p).map((x) => x.texto), ...comentarios.map((x) => x[2])];
  // os desenhos: a fala de cada modelo e tudo o que entra escrito neles
  const falasMec = MECANISMOS.map((x) => falaDoMecanismo(p, x.id));
  const escritos = []; const junta = (x) => (typeof x === 'string' ? escritos.push(x) : x && typeof x === 'object' && Object.values(x).forEach(junta));
  [ponte(p), escada(p), equipe(p), rotina(p), doisCaminhos(p), mecanismo(p).nos, mecanismo(p).causas].forEach(junta);
  for (const x of escritos) if (x && quebra(x, 368, 28, 9).linhas.length > 9) erros.push(`texto comprido demais num desenho: ${x.slice(0, 50)}`);
  textos.push(...falasMec, ...escritos.filter(Boolean));
  for (const t of textos) { const m = t.match(/undefined|NaN|null|\[object|\.\.(?!\.)|,\s*,| {3,}|: \./); if (m) erros.push(`texto estranho "${m[0]}": …${t.slice(Math.max(0, m.index - 40), m.index + 30)}…`); }
  for (const k of ['promessa.frase', 'promessa.nome', 'entre.conte', 'crise.msg', 'crise.avisa', 'crise.ps']) if (avisoCFM(pega(p, k)) || (k === 'promessa.frase' && avisoTrato(pega(p, k))) || (k === 'promessa.nome' && avisoNome(pega(p, k)))) erros.push(`sugestão fora da regra em ${k}`);
  // o que o paciente ouve ou lê: um trato, sem semana marcada, sem "de 7 para 3", sem garantia e sem kit
  const paciente = [roteiroTexto(p), textoWhatsApp(p), explicacaoTexto(p), ...falasMec, ...renovacaoFala(p), ...linhaDoTempo(p).marcos.map((x) => x.d)].join(' ').split(frase(p.paciente.perfil) || '\n').join(''); // o perfil pode dizer “há 6 semanas”
  const robo = paciente.match(/\bsemanas? \d|\d+ semanas|\b(de|do) \d+ para \d|\bgarantia\b|\bkit\b|\bbônus\b/i);
  if (robo) erros.push(`fala de robô "${robo[0]}": …${paciente.slice(Math.max(0, robo.index - 40), robo.index + 30)}…`);
  if (/gast(a|o) (hoje|por mês|com o problema)|seguir como está|troca de gasto|custo de não tratar/i.test(textos.join(' '))) erros.push('compara o valor do plano com gasto do paciente');
  for (const e of economias(p).filter((x) => x.aplicar)) {
    const d = calcular(enxugar(p, e).p);
    if (!(d.piso < c.piso)) erros.push(`economia ${e.id} não reduziu o custo`);
    if (num(p.calc.margem) < 75 && d.alvo < c.alvo) erros.push(`economia ${e.id} derrubou o valor do plano`);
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
    alvo: c.alvo, X2: c.X2, piso: c.piso, sobra: c.sobra, margem: c.alvo ? c.sobra / c.alvo : 0, terceiros: c.alvo ? c.terceiros / c.alvo : 0, tempo: c.alvo ? c.tempo / c.alvo : 0,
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
    p.calc.margem = String(Math.min(80, Math.max(0, s.varia(num(p.calc.margem), V)))); p.calc.imp = String(6 + s.r() * 6);
    p.parceiros = p.parceiros.map((x) => ({ ...x, sessoes: String(Math.max(1, Math.round(s.varia(num(x.sessoes), V)))), valor: v(x.valor) }));
    return medir(p);
  });
}
