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
    [c.piso, c.X, c.alvo, c.X2, c.impostos, c.sobra, c.parcela, c.aVista, c.ativos, c.novosMes, c.ofertasMes].map(r2),
    [8616.67, 14997, 16997, 28997, 1359.76, 13287.24, 1609.56, 15297.3, 15, 4, 12],
  );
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
        assert.ok(!P.avisoCFM(t, { processo: true }) || /nunca de garantia|não cura todo mundo/.test(t), `${f.c}: ${t}`);
        assert.ok(!/undefined|NaN|null|\{|Laura/.test(t), `${f.c}: ${t}`);
        if (f.simples) assert.equal(P.avisoTecnico(t), null, `${f.c} técnico: ${t}`);
      }
    }
    assert.ok(M.obstaculosSug(p).length >= 3);
  }
});

test("aceitar todas as sugestões monta um plano completo e coerente", () => {
  const p = P.planoVazio({ consulta: "600", hora: "600" }, { medico: "Dra. Ana", esp: "Dor" });
  p.paciente.perfil = TEMAS.find((t: any) => t.id === "coluna").perfil[0];
  Object.assign(p.problema, { score: "7", tempo: "5 anos" });
  p.paciente.nicho = [true, true, true, true]; p.promessa.prazo = "16";
  let q = p;
  for (const passos of Object.values(PASSOS) as any[]) for (const s of passos) for (const f of s.f) {
    if (f.tipo === "pilha") q = P.troca(q, "pilha.itens", M.obstaculosSug(q));
    else if (f.tipo === "parceiros") q = P.troca(q, "parceiros", M.parceirosSug(q).map((x: any) => ({ ...x, valor: "150" })));
    else { const g = M.sugerir(q, f.c); const v = g.textos[0] ?? (f.c === "promessa.causas" ? g.partes.join(", ") : g.partes[0]); if (v && !P.tem(P.pega(q, f.c))) q = P.troca(q, f.c, v); }
  }
  q = P.troca(q, "ciclo.sec", "Bia");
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
  assert.equal(M.roteiro(p).length, 12);
  p.ciclo.fecha = "dupla"; p.ciclo.sec = "Bia";
  assert.match(M.roteiroTexto(p), /aqui é a Bia, da equipe do/);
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

test("simulador: 300 planos preenchidos por médicos virtuais não quebram conta, texto nem regra", async () => {
  // @ts-ignore
  const S = await import("../../src/continuum/engine/simulador.js");
  const s = S.sorteio(1);
  for (const tema of Object.keys(S.HIPOTESES)) for (const jeito of Object.keys(S.JEITOS)) for (let i = 0; i < 10; i++) {
    const { p, comentarios } = S.preencher({ tema, jeito, consulta: 300 + s.r() * 1700, s });
    assert.deepEqual(S.conferir(p, comentarios), [], `${tema}/${jeito}`);
  }
  const a = S.preencher({ tema: "coluna", jeito: "comum", consulta: 800, s: S.sorteio(3) }).p;
  assert.deepEqual(a, S.preencher({ tema: "coluna", jeito: "comum", consulta: 800, s: S.sorteio(3) }).p); // mesma semente, mesmo plano
  assert.equal(S.conferir({ ...a, promessa: { ...a.promessa, resultado: "Cura garantida" } }).length, 1); // o conferidor pega erro de verdade
});

test("o sistema não compara o preço do plano com o gasto do paciente, em lugar nenhum", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const raiz = path.resolve(import.meta.dirname, "../../src/continuum");
  const proibido = /gastoMes|perdaMes|custoAno|custo de não tratar|seguir como está|gasta (hoje|por mês)|meses do problema/i;
  for (const f of fs.readdirSync(raiz, { recursive: true }) as string[]) {
    if (!/\.jsx?$/.test(f) || f.endsWith("simulador.js")) continue;
    const m = fs.readFileSync(path.join(raiz, f), "utf8").match(proibido);
    assert.equal(m, null, `${f}: ${m?.[0]}`);
  }
  // passo 11: faixa, silêncio, e só depois a forma de pagamento; o valor final fica para o 12
  const inv = M.roteiro(P.planoExemplo())[10].falas;
  assert.match(inv[0].join(""), /16\.997 a R\$ 28\.997/);
  assert.match(inv[1].acao, /^Silêncio/);
  assert.match(M.roteiro(P.planoExemplo())[11].falas[0].join(""), /16\.997/);
});

test("balança: valor percebido aponta o que falta; economia corta custo e mantém o valor", async () => {
  // @ts-ignore
  const B = await import("../../src/continuum/engine/balanca.js");
  assert.equal(B.valorPercebido(P.planoVazio()).pontos, 0);
  const p = P.planoExemplo();
  assert.equal(B.valorPercebido(p).pontos, 15);
  for (const x of B.valorPercebido(P.planoVazio()).faltam) assert.ok(PASSOS[x.bloco].some((s: any) => s.id === x.passo), x.passo);
  for (const e of B.economias(p)) {
    assert.ok(PASSOS[e.bloco].some((s: any) => s.id === e.passo), e.passo);
    if (!e.aplicar) continue;
    const a = P.calcular(p), d = P.calcular(B.enxugar(p, e).p);
    assert.ok(d.piso < a.piso && d.alvo >= a.alvo && d.sobra >= a.sobra - 0.01, e.id);
  }
  assert.equal(B.economias(p)[0].id, "checkin");
  const m = P.planoDeModelo("coluna");
  assert.ok(B.valorPercebido(m).pontos <= 1, "modelo sem confirmar não conta");
  assert.equal(B.valorPercebido({ ...m, confirmar: [] }).pontos, 15);
});

test("explicação: personagem, analogias por mundo e metodologia, sem buraco no plano completo", async () => {
  // @ts-ignore
  const X = await import("../../src/continuum/engine/explicacao.js");
  const p = P.planoExemplo();
  assert.equal(X.mundoSugerido(p), "futebol");
  assert.equal(X.personagem(p).falta.length, 0);
  assert.ok(X.metodologia(p).every((x: any) => x.ok));
  for (const m of X.MUNDOS) {
    for (const [k] of X.CHECKLIST) if (!["destino", "sentido", "simples", "diferente"].includes(k)) assert.ok(m[k], `${m.id}.${k}`);
    const t = X.explicacaoTexto(p, m.id);
    assert.ok(!/undefined|\[preencha|null/.test(t), t);
    for (const [k] of X.CHECKLIST) if (m[k]) assert.equal(P.avisoCFM(m[k]), null);
  }
  const v = P.planoVazio();
  for (const x of [...X.explicacaoFalada(v).flatMap((y: any) => y.f), ...X.metodologia(v)]) if (x.passo) assert.ok(PASSOS[x.bloco].some((s: any) => s.id === x.passo), x.passo);
  for (const [, passo] of X.personagem(v).falta) assert.ok(PASSOS.paciente.some((s: any) => s.id === passo));
});

test("faixa livre, três jeitos de fechar e aviso de linguagem técnica", () => {
  const p = P.planoExemplo();
  p.calc.maxMult = "3";
  assert.equal(P.calcular(p).X2, 42997);
  p.calc.maxMult = "1";
  assert.equal(P.calcular(p).X2, P.calcular(p).alvo); // a faixa nunca termina antes de começar
  for (const [k, re] of [["dupla", /passo para a Laura/], ["volta", /já volto para você com o valor/], ["medico", /já te apresento o valor/]] as const) {
    const q = P.normalizar({ ...p, rxv: 2, ciclo: { ...p.ciclo, fecha: k } });
    assert.equal(q.ciclo.fecha, k);
    assert.match(M.roteiroTexto(q), re);
  }
  assert.match(P.avisoTecnico("Fazemos neuromodulação e analgesia")!.texto, /“neuromodulação” é palavra de médico/);
  assert.equal(P.avisoTecnico("A gente desliga o alarme da dor"), null);
  const passo9 = M.roteiro(P.planoExemplo())[8];
  assert.equal(passo9.t, "Metodologia");
  assert.match(JSON.stringify(passo9.falas), /6 causas que andam juntas/);
});
