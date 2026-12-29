// Laboratório de planos na linha de comando: node scripts/simular-planos.mjs [semente]
// Preenche planos com médicos virtuais, confere que nada quebra e mede as duas forças do método:
// valor percebido (blocos 1 a 3) e custo de entregar (blocos 5 a 7).
import { calcular, num } from '../src/continuum/engine/plano.js';
import { economias, enxugar, valorPercebido } from '../src/continuum/engine/balanca.js';
import { conferir, HIPOTESES, JEITOS, medir, percentil as pc, preencher, sorteio } from '../src/continuum/engine/simulador.js';

const s = sorteio(Number(process.argv[2] ?? 2026));
const med = (l) => pc(l, 0.5);
const R = (v) => Math.round(v).toLocaleString('pt-BR');
const pct = (v) => `${Math.round(v * 100)}%`;
const precos = [300, 500, 800, 1200, 2000];
const rs = [];
for (const tema of Object.keys(HIPOTESES)) for (const jeito of Object.keys(JEITOS)) for (const consulta of precos) for (let i = 0; i < 20; i++) {
  const { p, comentarios } = preencher({ tema, consulta: s.varia(consulta, 0.1), jeito, s });
  rs.push({ tema, jeito, consulta, p, ...medir(p), erros: conferir(p, comentarios) });
}
console.log(`${rs.length} planos preenchidos. Com problema: ${rs.filter((r) => r.erros.length).length}`);
const erros = {}; for (const r of rs) for (const e of r.erros) (erros[e.replace(/\d+/g, '#').slice(0, 110)] ??= `${r.tema}/${r.jeito}: ${e}`); console.log(Object.values(erros).slice(0, 10).join('\n'));

console.log('\n== Jeito de preencher'); console.table(Object.fromEntries(Object.keys(JEITOS).map((j) => { const l = rs.filter((r) => r.jeito === j); return [j, { 'valor (de 16)': med(l.map((r) => r.valor)), raio_x: med(l.map((r) => r.nota)), lacunas_roteiro: med(l.map((r) => r.buracos)) }]; })));

// aplica todas as economias que o sistema oferece, mantendo o valor do plano
const cortar = (p) => { let q = p; for (let i = 0; i < 6; i++) { const e = economias(q).find((x) => x.aplicar); if (!e) break; q = enxugar(q, e).p; if (/^sessoes/.test(e.id)) break; } return q; };
const cheio = rs.filter((r) => r.jeito === 'caprichoso').map((r) => { const a = calcular(r.p); const b = calcular(cortar(r.p)); const inchado = calcular({ ...r.p, calc: { ...r.p.calc, minCheck: '10' }, jornada: { ...r.p.jornada, consultas: String(num(r.p.jornada.consultas) + 1) } }); return { ...r, a, b, inchado }; });
const linha = (l) => ({ valor_alvo: R(med(l.map((r) => r.a.alvo))), custo: R(med(l.map((r) => r.a.piso))), 'custo enxuto': R(med(l.map((r) => r.b.piso))), corte: pct(med(l.map((r) => 1 - r.b.piso / r.a.piso))), sobra: R(med(l.map((r) => r.a.sobra))), 'sobra enxuta': R(med(l.map((r) => r.b.sobra))), 'peso parceiros': pct(med(l.map((r) => r.a.vParceiros / r.a.piso))), 'peso insumos': pct(med(l.map((r) => (r.a.vProcs + r.a.vOutros) / r.a.piso))) });
console.log('== Custo por tema (consulta de R$ 500 a R$ 1.200)'); console.table(Object.fromEntries(Object.keys(HIPOTESES).map((t) => [t, linha(cheio.filter((r) => r.tema === t && r.consulta >= 500 && r.consulta <= 1200))])));
console.log('== Custo por preço da consulta'); console.table(Object.fromEntries(precos.map((c) => [c, linha(cheio.filter((r) => r.consulta === c))])));
console.log('== Uma consulta a mais e check-in de 10 minutos do médico: custo +', pct(med(cheio.map((r) => r.inchado.piso / r.a.piso - 1))));
const f = {}; for (const r of rs.filter((x) => x.jeito !== 'caprichoso')) for (const x of valorPercebido(r.p).faltam) f[x.t] = (f[x.t] ?? 0) + 1; console.log('== O que mais fica faltando no valor:', Object.entries(f).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k} ${pct(v / 2000)}`).join(' | '));
