// Motor do Canvas Continuum: contas, Raio-X, regras de promessa, sugestões, roteiro e linha do tempo.
import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore: módulos do site (JS), regras puras
import * as P from "../../src/continuum/engine/plano.js";
// @ts-ignore
import * as M from "../../src/continuum/engine/motor.js";
// @ts-ignore
import { PASSOS } from "../../src/continuum/engine/passos.js";
// @ts-ignore
import { TEMAS, temaDe } from "../../src/continuum/engine/temas.js";

const r2 = (n: number) => Math.round(n * 100) / 100;

test("calculadora: plano-exemplo bate com o protótipo até o centavo", () => {
  const c = P.calcular(P.planoExemplo());
  assert.deepEqual(
    [c.piso, c.X, c.alvo, c.X2, c.impostos, c.sobra, c.parcela, c.aVista, c.custoAno, c.ativos, c.novosMes, c.ofertasMes].map(r2),
    [8616.67, 14997, 16997, 28997, 1359.76, 13287.24, 1609.56, 15297.3, 18000, 15, 4, 12],
  );
  assert.equal(c.cabeNoAno, true);
  assert.equal(P.raioX(P.planoExemplo()).total, 74);
});

test("números: vírgula, R$, milhar e decimal com ponto", () => {
  assert.deepEqual(["1.500", "1.500,50", "R$ 12.997", "1.5", "7,5", "", null, "abc", "1.234.567"].map(P.num), [1500, 1500.5, 12997, 1.5, 7.5, 0, 0, 0, 1234567]);
  assert.deepEqual([0, 1, 997, 998, 12400, 12997, 12998].map(P.r997), [0, 997, 997, 1997, 12997, 12997, 13997]);
});

test("plano vazio e valores absurdos não quebram a conta", () => {
  const c = P.calcular(P.planoVazio());
  for (const v of Object.values(c)) assert.ok(v === null || Number.isFinite(v));
  const p = P.planoVazio();
  Object.assign(p.calc, { imp: "500", taxa: "100", parcelas: "0", desc: "900", mult: "0" });
  p.jornada.meses = "0"; p.jornada.consultas = "3";
  for (const v of Object.values(P.calcular(p))) assert.ok(v === null || Number.isFinite(v));
});

test("importa arquivo do protótipo sem perder campo, e descarta o que não conhece", () => {
  const antigo = { ...P.planoExemplo(), id: "abc", hist: [], pn: {}, est: { 0: true }, model: "coluna", extra: "<script>" } as any;
  const n = P.normalizar(antigo);
  assert.equal(n.extra, undefined);
  assert.deepEqual(n.promessa, antigo.promessa);
  assert.deepEqual(n.rx, antigo.rx);
  assert.equal(P.blocosProntos(n), 7);
  const v1 = P.normalizar({ calc: { parcQtd: "8", parcVal: "150" }, rx: { 0: 2 }, paciente: { perfil: "x" }, promessa: { resultado: "y" } });
  assert.deepEqual(v1.parceiros, [{ quem: "Parceiros", sessoes: "8", valor: "150" }]);
  assert.deepEqual(v1.rx, {});
  assert.deepEqual(Object.keys(v1.done), ["paciente", "plano"]);
  for (const lixo of [null, [], "x", 5, { paciente: null, parceiros: "a", rx: [9], pilha: { itens: [null, 3] }, done: 1 }]) assert.equal(P.normalizar(lixo).parceiros.length, 1);
  assert.deepEqual(P.normalizar(P.normalizar(n)), P.normalizar(n)); // passar duas vezes não muda nada
});

test("Raio-X: 5 correções, zero antes de meio, com fator antes de sem fator", () => {
  const p = P.planoVazio();
  assert.equal(P.raioX(p).faltando, 31);
  for (let i = 0; i < 31; i++) p.rx[i] = 2;
  assert.equal(P.raioX(p).total, 100);
  assert.deepEqual(P.raioX(p).correcoes, []);
  Object.assign(p.rx, { 0: 1, 5: 0, 6: 0, 22: 1 });
  assert.deepEqual(P.raioX(p).correcoes.map((x: any) => x.i), [6, 5, 0, 22]);
});

test("CFM: aponta cura e garantia, sem acusar palavras parecidas", () => {
  for (const s of ["Cura garantida", "vamos curar", "100% de melhora", "resultado definitivo", "Garantimos"]) assert.ok(P.avisoCFM(s), s);
  for (const s of ["Quem procura cuidado", "Meta: dor de 7 para 3", "securitizar", "obscuras"]) assert.equal(P.avisoCFM(s), null, s);
  assert.equal(P.avisoCFM("Garantia de processo: consulta extra", { processo: true }), null);
  assert.ok(P.avisoCFM("Garantia de cura", { processo: true }));
  assert.ok(P.avisoNome("Pacote Joelho") && P.avisoNome("5 consultas") && !P.avisoNome("Programa Leveza"));
});

test("sugestões: nenhuma, em nenhum tema, promete cura, traz nome de exemplo ou deixa buraco", () => {
  for (const tema of [null, ...TEMAS]) {
    const p = P.planoVazio({}, { medico: "Dra. Ana", esp: "" });
    if (tema) { p.paciente.perfil = tema.perfil[0]; assert.equal(temaDe(p).id, tema.id, `perfil do tema ${tema.id}`); }
    p.problema.score = "8"; p.paciente.desejo = "Dormir bem"; p.promessa.nome = "Programa X";
    for (const passos of Object.values(PASSOS) as any[]) for (const s of passos) for (const f of s.f) {
      const g = M.sugerir(p, f.c);
      for (const t of [...g.textos, ...g.partes]) {
        assert.ok(!P.avisoCFM(t, { processo: true }) || /nunca de garantia/.test(t), `${f.c}: ${t}`);
        assert.ok(!/undefined|NaN|null|\{|Laura/.test(t), `${f.c}: ${t}`);
      }
    }
    assert.ok(M.obstaculosSug(p).length >= 3);
  }
});

test("aceitar todas as sugestões monta um plano completo e coerente", () => {
  const p = P.planoVazio({ consulta: "600", hora: "600" }, { medico: "Dra. Ana", esp: "Dor" });
  p.paciente.perfil = TEMAS.find((t: any) => t.id === "coluna").perfil[0];
  Object.assign(p.problema, { score: "7", gastoMes: "900", perdaMes: "600" });
  p.paciente.nicho = [true, true, true, true]; p.promessa.prazo = "16";
  let q = p;
  for (const passos of Object.values(PASSOS) as any[]) for (const s of passos) for (const f of s.f) {
    if (f.tipo === "pilha") q = P.troca(q, "pilha.itens", M.obstaculosSug(q));
    else if (f.tipo === "parceiros") q = P.troca(q, "parceiros", M.parceirosSug(q).map((x: any) => ({ ...x, valor: "150" })));
    else { const g = M.sugerir(q, f.c); const v = g.textos[0] ?? g.partes[0]; if (v && !P.tem(P.pega(q, f.c))) q = P.troca(q, f.c, v); }
  }
  q = P.troca(q, "paciente.patologias", "Hérnia e dor pós-cirúrgica"); // só o médico sabe o diferencial dele: não há sugestão
  assert.deepEqual(M.diagnostico(q), []);
  assert.ok(!M.roteiroTexto(q).includes("[preencha"), M.roteiroTexto(q));
  assert.deepEqual(M.linhaDoTempo(q).consultas, [0, 2, 7, 11, 16]);
  assert.ok(Object.values(M.sugerirRaioX(q)).every((v) => v === 2));
});

test("roteiro: campo vazio vira [preencha: ...] com o passo certo", () => {
  const p = P.planoVazio();
  assert.match(M.roteiroTexto(p), /\[preencha: nome da metodologia\]/);
  const faltas = M.roteiro(p).flatMap((m: any) => m.falas.flat()).filter((x: any) => x.falta && !x.conta);
  assert.ok(faltas.length > 8);
  for (const f of faltas) assert.ok(PASSOS[f.bloco].some((s: any) => s.id === f.passo), JSON.stringify(f));
  assert.equal(M.roteiro(p).length, 8);
  p.ciclo.fecha = "dupla"; p.ciclo.sec = "Bia";
  assert.match(M.roteiroTexto(p), /INVESTIMENTO, COM BIA/);
});

test("diagnóstico e comentários apontam para passos que existem", () => {
  const p = P.planoVazio();
  p.promessa.resultado = "Cura garantida"; p.promessa.prazo = "40"; p.jornada.consultas = "2"; p.parceiros = [{ quem: "Fisio", sessoes: "", valor: "" }];
  const d = M.diagnostico(p);
  assert.ok(d.some((x: any) => /CFM/.test(x.texto)));
  for (const x of d) assert.ok(PASSOS[x.bloco].some((s: any) => s.id === x.passo), JSON.stringify(x));
  for (const passos of Object.values(PASSOS) as any[]) for (const s of passos) { const c = M.comentar(p, s.id); assert.ok(c === null || (c.texto && !/undefined|NaN/.test(c.texto)), s.id); }
});

test("linha do tempo: fases sem semanas dividem o plano, e consultas saem do texto", () => {
  const p = P.planoVazio();
  p.promessa.prazo = "12"; p.jornada.fases = "Começo\nMeio: ajuste\nFim"; p.jornada.intervalo = "Semanas 0, 4 e 12";
  const l = M.linhaDoTempo(p);
  assert.deepEqual(l.fases.map((f: any) => [f.nome, f.de, f.ate]), [["Começo", 1, 4], ["Meio", 5, 8], ["Fim", 9, 12]]);
  assert.deepEqual(l.consultas, [0, 4, 12]);
  p.jornada.intervalo = "a cada 15 dias"; p.jornada.consultas = "4";
  assert.deepEqual(M.linhaDoTempo(p).consultas, [0, 2, 7, 12]);
});

test("painel: taxas, traço sem denominador e ajuste pela menor razão", () => {
  const { t, ajuste } = P.taxas({ eleg: "22", ofertas: "15", fech: "5", ckEsp: "60", ckResp: "46", concl: "4", aband: "1", renov: "1", indic: "1" });
  assert.deepEqual(t, { oferta: 68, conv: 33, ades: 77, concl: 80, renov: 25, indic: 25 });
  assert.equal(ajuste.k, "renov");
  assert.deepEqual(P.taxas({}), { t: { oferta: null, conv: null, ades: null, concl: null, renov: null, indic: null }, ajuste: null });
  assert.equal(P.semanaISO(new Date(2026, 11, 27)), "2026-W52");
  assert.equal(P.semanaISO(new Date(2027, 0, 1)), "2026-W53");
});
