// Motor do Canvas Continuum: contas, Raio-X, regras de promessa, sugestões, roteiro e linha do tempo.
import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore: módulos do site (JS), regras puras
import * as P from "../../src/continuum/engine/plano.js";
// @ts-ignore
import * as M from "../../src/continuum/engine/motor.js";
// @ts-ignore
import { PASSOS, pendencias, texto } from "../../src/continuum/engine/passos.js";
// @ts-ignore
import { TEMAS, temaDe } from "../../src/continuum/engine/temas.js";
// @ts-ignore
import { exemplo, REPERTORIO } from "../../src/continuum/engine/repertorio.js";
// @ts-ignore
import * as D from "../../src/continuum/engine/documento.js";

const r2 = (n: number) => Math.round(n * 100) / 100;

test("calculadora: margem sobre o preço, caso simples e complexo, e a gordura para imprevisto", () => {
  const c = P.calcular(P.planoExemplo());
  assert.deepEqual([c.piso, c.pisoC, c.alvo, c.X2, c.parcela, c.aVista].map(r2), [8616.67, 14566.67, 13997, 22997, 1325.47, 12597.3]);
  assert.ok(c.margem / c.aVista >= 0.2); // a margem pedida sobra mesmo no pagamento à vista
  assert.equal(r2(c.margem + c.piso + c.impostos + c.desconto), c.alvo);
  assert.equal(r2(c.seComplicar), r2(c.aVista * 0.92 - c.pisoC)); // cobrou como simples e complicou
  assert.ok(c.margemCartao > c.margem);
  const p = P.planoVazio({ consulta: "1000", hora: "0", imp: "8" });
  p.jornada.consultas = "10";
  p.calc.margem = "0"; // sem margem, o plano ainda paga custo, honorário, imposto e desconto
  const z = P.calcular(p);
  assert.ok(z.margem >= 0 && z.alvo >= 10000 / 0.92 / 0.9 && z.alvo < 10000 / 0.92 / 0.9 + 1000);
  assert.ok(P.calcular(p).X2 >= P.calcular(p).alvo * 1.29); // sem nada a mais no complexo, vale a folga
  p.calc.margem = "85"; p.calc.imp = "50";
  assert.ok(Number.isFinite(P.calcular(p).alvo));
});

test("a margem escolhida e o custo definem o preço, nos dois casos", () => {
  const p = P.planoExemplo();
  p.calc.folga = "200"; // com custo próprio no complexo, a folga não passa por cima da margem
  const l = P.margens(p);
  assert.deepEqual(l.map((x: any) => x.m), [0, 10, 20, 50, 60, 70]);
  for (const [i, o] of l.entries()) {
    p.calc.margem = String(o.m);
    const c = P.calcular(p);
    assert.deepEqual([c.alvo, c.X2], [o.alvo, o.X2]);
    for (const [preco, custo] of [[c.alvo, c.piso], [c.X2, c.pisoC]]) {
      const exato = custo / (1 - o.m / 100 - 0.08) / 0.9;
      assert.ok(preco >= exato && preco - exato < 1000);
    }
    if (i) assert.ok(o.alvo > l[i - 1].alvo && o.X2 > l[i - 1].X2);
  }
  p.calc.imp = "30";
  assert.equal(P.margemMax(p), 65);
  assert.deepEqual(P.margens(p).map((x: any) => x.m), [0, 10, 20, 50, 60]);
});

test("desconto à vista entra na conta: mudar o desconto não come a margem", () => {
  const p = P.planoExemplo();
  for (const d of ["0", "5", "10", "20"]) { p.calc.desc = d; const c = P.calcular(p); assert.ok(c.margem / c.aVista >= 0.2, d); assert.equal(r2(c.aVista), r2(c.alvo * (1 - Number(d) / 100))); }
});

test("visita em casa: o deslocamento entra no custo, e só para quem atende em casa", () => {
  const p = P.planoVazio({ consulta: "1000", hora: "600" });
  Object.assign(p.jornada, { consultas: "3", consultasC: "12" }); Object.assign(p.calc, { minCheck: "0", desloc: "60" });
  assert.equal(P.calcular(p).piso, 3000);
  p.paciente.onde = "casa,online";
  assert.deepEqual([P.calcular(p).piso, P.calcular(p).pisoC], [4800, 19200]);
});

test("plano da versão 5: o preço não muda, as causas viram linhas e nada se perde", () => {
  const v5: any = { ...P.planoVazio({ consulta: "1.000", hora: "1.000" }), rxv: 5, passo: { plano: 6 }, done: { plano: true } };
  v5.jornada = { ...v5.jornada, meses: "3", consultas: "3", consultasC: "12" }; v5.calc = { ...v5.calc, minCheck: "30", margem: "20", desc: "10" };
  v5.parceiros = [{ quem: "Fisio", sessoes: "24", sessoesC: "36", valor: "150" }, { quem: "Enfermeiro", sessoes: "6", sessoesC: "12", valor: "180" }];
  v5.promessa = { ...v5.promessa, causas: "Infecção, desidratação, dor e delírio" }; v5.entre = { ...v5.entre, conte: "Pode contar comigo.", leva: "Ela resume." }; v5.crise = { avisa: "Liga.", responde: "", ps: "SAMU.", depois: "Falo no dia seguinte." };
  const n = P.normalizar(v5);
  const antes = (custo: number) => P.r997(custo / (1 - 0.2 - 0.08));
  assert.deepEqual([P.calcular(n).alvo, P.calcular(n).X2], [antes(14180), antes(18500 + 5400 + 2160)]);
  assert.ok(Number(n.calc.margem) < 20); // a margem de verdade, depois do desconto
  assert.deepEqual(n.causas.map((x: any) => x.causa), ["Infecção", "desidratação", "dor", "delírio"]);
  assert.deepEqual([n.entre.conte, n.entre.leva, n.crise.depois, n.passo, n.done.plano], ["Pode contar comigo.", "Ela resume.", "Falo no dia seguinte.", {}, true]);
  assert.deepEqual(P.normalizar(n), n);
});

test("quando a família decide, nenhuma fala trata o filho como paciente", async () => {
  // @ts-ignore
  const X = await import("../../src/continuum/engine/explicacao.js");
  const p = P.normalizar({ ...P.planoExemplo(), entre: { ...P.planoExemplo().entre, conte: "" } });
  p.paciente.decide = "familia"; p.paciente.onde = "casa"; p.jornada.fases = "Proteger: revisar os remédios\nReconstruir: recuperar a força";
  p.promessa.frase = M.sugerir(p, "promessa.frase")[0];
  const t = M.roteiroTexto(p) + M.renovacaoFala(p).join(" ");
  assert.equal(M.roteiro(p).length, 12);
  assert.ok(!/imagina você acordando|você deixou de|a sua dor|até você ficar bem|\[preencha/i.test(t), t);
  assert.match(t, /vocês não vão passar por isso sozinhos/i);
  assert.match(t, /primeira visita marcada/);
  assert.ok(X.explicacaoFalada(p).at(-1).f[0].includes("vocês"));
});

test("a comparação com dois lados vai inteira para o roteiro e para o documento", () => {
  const p = P.planoExemplo();
  p.conexao.analogias = "Estrada ruim, pneu careca\n\ncarro revisado, alguém que sabe onde parar";
  for (const t of [M.roteiroTexto(p), D.documentoTexto(p)]) { assert.match(t, /pneu careca/); assert.match(t, /Carro revisado/); }
});

test("o que ficou em branco aparece, e menos gente no plano custa menos", () => {
  const p = P.planoExemplo();
  assert.deepEqual(pendencias(p), []);
  p.promessa.nome = ""; p.promessa.frase = "";
  assert.deepEqual(pendencias(p).map((x: any) => x.passo), ["promessa", "promessa"]);
  const s = P.semEquipe(p, p.parceiros.map((x: any) => x.quem));
  assert.ok(P.calcular(s).alvo < P.calcular(p).alvo && p.parceiros.length === 2 && s.parceiros.length === 1);
});

test("números: vírgula, R$, milhar e decimal com ponto", () => {
  assert.deepEqual(["1.500", "1.500,50", "R$ 12.997", "1.5", "7,5", "", null, "abc", "1.234.567"].map(P.num), [1500, 1500.5, 12997, 1.5, 7.5, 0, 0, 0, 1234567]);
  assert.deepEqual([0, 1, 997, 998, 12400, 12997, 12998].map(P.r997), [0, 997, 997, 1997, 12997, 12997, 13997]);
});

test("plano vazio e valores absurdos não quebram a conta", () => {
  const c = P.calcular(P.planoVazio());
  const finito = (o: any): boolean => Object.values(o).every((v: any) => (typeof v === "object" ? finito(v) : Number.isFinite(v)));
  assert.ok(finito(c));
  const p = P.planoVazio();
  Object.assign(p.calc, { imp: "500", taxa: "100", parcelas: "0", desc: "900", margem: "900", folga: "-3" });
  p.jornada.meses = "0"; p.jornada.consultas = "3";
  assert.ok(finito(P.calcular(p)));
});

test("importa arquivo do protótipo sem perder campo, e descarta o que não conhece", () => {
  const antigo = { ...P.planoExemplo(), id: "abc", hist: [], pn: {}, est: { 0: true }, model: "coluna", extra: "<script>" } as any;
  const n = P.normalizar(antigo);
  assert.equal(n.extra, undefined);
  assert.deepEqual(n.promessa, antigo.promessa);
  assert.deepEqual([n.trat, n.pats, n.crise, n.custos], [antigo.trat, antigo.pats, antigo.crise, antigo.custos]);
  assert.deepEqual(n.rx, antigo.rx);
  assert.equal(P.blocosProntos(n), 7);
  const v1 = P.normalizar({ calc: { parcQtd: "8", parcVal: "150" }, rx: { 0: 2 }, paciente: { perfil: "x" }, promessa: { frase: "y" } });
  assert.deepEqual(v1.parceiros, [{ ...P.VAZIO.parceiros, quem: "Parceiros", sessoes: "8", valor: "150" }]);
  assert.deepEqual(v1.rx, {});
  assert.deepEqual(Object.keys(v1.done), []); // sem patologia, o plano começa do começo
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
  assert.ok(P.avisoCFM("Garantia de processo"));
  assert.ok(P.avisoNome("Pacote Joelho") && P.avisoNome("5 consultas") && !P.avisoNome("Programa Leveza"));
});

test("sugestões e exemplos: nenhum, em nenhum tema, promete cura, usa termo técnico na fala ou deixa buraco", () => {
  for (const tema of [null, ...TEMAS]) {
    const p = P.planoVazio({}, { medico: "Dra. Ana", esp: "" });
    if (tema) { p.pats = [REPERTORIO[tema.id].pats[0]]; assert.equal(temaDe(p).id, tema.id, `patologia do tema ${tema.id}`); }
    p.paciente.desejo = "Dormir bem"; p.promessa.nome = "Programa X";
    for (const s of (Object.values(PASSOS) as any[]).flat()) for (const f of s.f) {
      for (const t of [...M.sugerir(p, f.c), exemplo(p, f.c)].filter(Boolean)) {
        assert.ok(!P.avisoCFM(t), `${f.c}: ${t}`);
        assert.ok(!/undefined|NaN|null|\{|Laura/.test(t), `${f.c}: ${t}`);
        if (f.simples) assert.equal(P.avisoTecnico(t), null, `${f.c} técnico: ${t}`);
      }
      if (f.ex) assert.ok(exemplo(p, f.c).length > 5, `${f.c} sem exemplo`);
    }
  }
});

test("responder tudo monta um plano completo, sem ajuste pendente e sem buraco no roteiro", () => {
  let q = P.planoVazio({ consulta: "600", hora: "600" }, { medico: "Dra. Ana", esp: "Dor" });
  q.pats = ["Hérnia de disco", "Dor lombar crônica"];
  q.paciente.nicho = [true, true, true, true];
  Object.assign(q.jornada, { consultas: "7", consultasC: "10" }); q.problema.tempo = "5 anos"; q.ciclo.sec = "Bia";
  for (const s of (Object.values(PASSOS) as any[]).flat()) for (const f of s.f) {
    if (["parceiros", "procs"].includes(f.tipo)) q = P.troca(q, f.tipo, (f.c === "procs" ? M.procsSug(q) : M.parceirosSug(q)).map((x: any) => ({ ...x, valor: "150" })));
    else if (f.tipo === "escolha") q = P.troca(q, f.c, f.op[0][0]);
    else if (f.tipo === "causas") q = P.troca(q, "causas", ["Sono", "Força", "Peso"].map((causa) => ({ causa, faz: "Ajuste da rotina" })));
    else if (f.tipo === "custos") q = P.troca(q, "custos", [{ nome: "Hospital", valor: "800", valorC: "1600" }]);
    else if (["ta", "t"].includes(f.tipo) && !P.tem(P.pega(q, f.c))) q = P.troca(q, f.c, exemplo(q, f.c) || M.sugerir(q, f.c)[0]);
  }
  assert.deepEqual(M.diagnostico(q), []);
  assert.ok(!M.roteiroTexto(q).includes("[preencha"), M.roteiroTexto(q));
  assert.ok(Object.values(M.sugerirRaioX(q)).every((v) => v === 2));
  for (const s of (Object.values(PASSOS) as any[]).flat()) { const c = M.comentar(q, s.id); assert.ok(c === null || c.tom === "ok", `${s.id}: ${c?.texto}`); }
});

test("resposta aberta: o motor tira o miolo da frase e separa em itens", () => {
  for (const [de, para] of [
    ["Ela já fez dieta low carb, tomou remédio. Gastou anos nisso.", "dieta low carb, tomou remédio"], ["Não consegue mais pegar o filho no colo", "pegar o filho no colo"],
    ["A maioria sonha em voltar a correr.", "voltar a correr"], ["O paciente deixou de jogar bola", "jogar bola"], ["Fisioterapia, remédio", "fisioterapia, remédio"], ["", ""],
  ]) assert.equal(M.nucleo(de), para, de);
  assert.deepEqual(M.itens("Ela quer se sentir bem, colocar uma roupa que gosta e ter um filho"), ["se sentir bem", "colocar uma roupa que gosta", "ter um filho"]);
  assert.deepEqual(M.itens("Brincar com o filho e a esposa"), ["brincar com o filho e a esposa"]);
  const p = P.planoVazio();
  p.paciente.desejo = "Ela quer se sentir bem, colocar uma roupa que gosta e ter um filho";
  assert.match(M.sugerir(p, "promessa.frase")[0], /^Quando você colocar uma roupa que gosta, vai tirar uma foto/);
  // resposta longa não quebra a fala: vira espaço para completar, com o lembrete embaixo
  p.problema.tempo = "3 anos"; p.problema.tentou = "remédio"; p.problema.deixou = "Ele parou de jogar bola porque o joelho falha e ele tem medo de cair na frente dos amigos";
  const t = M.roteiroTexto(p);
  assert.match(t, /há 3 anos com isso, deixou de \(o que ele contou\), já tentou remédio e não resolveu/);
  assert.match(t, /No seu paciente típico\. Deixou de fazer: Ele parou de jogar bola/);
});

test("roteiro: campo vazio vira [preencha: ...] com o passo certo", () => {
  const p = P.planoVazio();
  assert.match(M.roteiroTexto(p), /\[preencha: nome do plano\]/);
  const faltas = M.roteiro(p).flatMap((m: any) => m.falas.flat()).filter((x: any) => x.falta && !x.conta && !x.roteiro);
  assert.ok(faltas.length > 8);
  for (const f of faltas) assert.ok(PASSOS[f.bloco].some((s: any) => s.id === f.passo), JSON.stringify(f));
  assert.equal(M.roteiro(p).length, 12);
  p.ciclo.fecha = "dupla"; p.ciclo.sec = "Bia";
  assert.match(M.roteiroTexto(p), /aqui é a Bia, da equipe do/);
});

test("diagnóstico e comentários apontam para passos que existem", () => {
  const p = P.planoVazio();
  p.promessa.frase = "Cura garantida"; p.jornada.consultas = "2"; p.parceiros = [{ ...P.VAZIO.parceiros, quem: "Fisio" }]; p.custos = [{ nome: "Hospital", valor: "", valorC: "" }];
  const d = M.diagnostico(p);
  assert.ok(d.some((x: any) => /CFM/.test(x.texto)));
  for (const x of d) assert.ok(PASSOS[x.bloco].some((s: any) => s.id === x.passo), JSON.stringify(x));
  for (const passos of Object.values(PASSOS) as any[]) for (const s of passos) { const c = M.comentar(p, s.id); assert.ok(c === null || (c.texto && !/undefined|NaN/.test(c.texto)), s.id); }
});

test("a promessa é um trato sobre a vida do paciente, sem número, prazo, garantia nem kit", () => {
  const p = P.planoVazio();
  p.problema.queixa = "Dor no joelho"; p.paciente.desejo = "Pegar o neto no colo, ir à praia"; p.jornada.meses = "6";
  assert.equal(M.sugerir(p, "promessa.frase")[0], "Quando você pegar o neto no colo e estiver sem dor, vai tirar uma foto e mandar para mim. Combinado? Temos um trato?");
  for (const [de, para] of [["Ir à praia e fazer trilha", "for à praia e fizer trilha"], ["Voltar a jogar bola", "voltar a jogar bola"], ["Mais disposição", "tiver mais disposição"]]) assert.equal(M.quandoVoce(de), para);
  for (const s of ["Em 16 semanas vou tirar a sua dor", "dor de 7 para 3", "perder 10 kg", "nota menor"]) assert.ok(P.avisoTrato(s), s);
  assert.equal(P.avisoTrato(M.sugerir(p, "promessa.frase")[0]), null);
  p.promessa.frase = M.sugerir(p, "promessa.frase")[0];
  p.entre.conte = M.sugerir(p, "entre.conte")[0];
  for (const k of ["msg", "avisa", "responde", "ps"]) p.crise[k] = M.sugerir(p, `crise.${k}`)[0];
  assert.match(p.entre.conte, /Nesses 6 meses, você pode contar comigo/);
  assert.match(M.criseFala(p), /manda mensagem.*liga.*192.*pronto-socorro/);
  const t = M.roteiroTexto(p);
  assert.match(t, /Temos um trato\?"/); assert.match(t, /contar comigo/); assert.match(t, /quantas você precisar para ficar bem/i);
  for (const b of Object.values(PASSOS) as any[]) for (const s of b) for (const f of s.f) assert.ok(!/garantia|bonus|resultado|prazo|intervalo/.test(f.c), f.c);
});

test("planos antigos: semanas saem da jornada, garantia fica guardada mas não aparece, respostas trocadas do Raio-X voltam a em branco", async () => {
  // @ts-ignore
  const X = await import("../../src/continuum/engine/explicacao.js");
  const p = P.normalizar({ ...P.planoExemplo(), rxv: 2, pilha: { itens: [], garantia: "Consulta extra", bonus: "Kit" }, jornada: { meses: "4", consultas: "5", fases: "Alívio (semanas 3-6): tirar a dor\nFim", micro: "Na semana 3: dormir bem" }, promessa: { resultado: "Meta: dor de 7 para 3 em 16 semanas" } });
  assert.deepEqual(M.linhaDoTempo(p).fases, [{ nome: "Alívio", objetivo: "tirar a dor" }, { nome: "Fim", objetivo: "" }]);
  assert.equal(M.linhaDoTempo(p).marcos[0].d, "Dormir bem");
  assert.equal(p.pilha.garantia, "Consulta extra");
  assert.deepEqual([p.rx[6], p.rx[7], p.rx[17], p.rx[8]], [undefined, undefined, undefined, 2]);
  assert.ok(!/16 semanas|7 para 3|garantia|\bkit\b/i.test(M.roteiroTexto(p) + M.textoWhatsApp(p) + X.explicacaoTexto(p)));
  assert.equal(P.normalizar(p).rxv, 6);
});

test("números: cada linha tem o caso simples e o complexo; em branco no complexo vale o simples", () => {
  const p = P.planoVazio({ consulta: "500", hora: "500" });
  Object.assign(p.jornada, { meses: "6", consultas: "7", consultasC: "10" }); p.calc.minCheck = "0";
  p.parceiros = [{ quem: "Fisio", sessoes: "10", sessoesC: "16", valor: "120", espera: "" }, { quem: "Nutri", sessoes: "2", sessoesC: "", valor: "250", espera: "" }];
  p.procs = [{ nome: "Infiltração", qtd: "0", qtdC: "2", valor: "R$ 1.200", espera: "" }, { nome: "Sem preço", qtd: "1", qtdC: "", valor: "", espera: "" }];
  p.custos = [{ nome: "Hospital", valor: "0", valorC: "3000" }, { nome: "Medicação", valor: "400", valorC: "" }];
  const c = P.calcular(p);
  assert.deepEqual([c.simples.parc, c.complexo.parc, c.simples.procs, c.complexo.procs, c.simples.outros, c.complexo.outros], [1700, 2420, 0, 2400, 400, 3400]);
  assert.deepEqual([c.piso, c.pisoC], [3500 + 1700 + 400, 5000 + 2420 + 2400 + 3400]);
  assert.ok(M.diagnostico(p).some((x: any) => x.passo === "equipe" && /Sem preço/.test(x.texto)));
  assert.deepEqual([P.normalizar(p).procs, P.normalizar(p).custos], [p.procs, p.custos]);
});

test("outra duração: copia o plano, ajusta consultas e sessões, e mostra o prazo no nome", () => {
  const p = P.planoExemplo();
  p.jornada.meses = "6"; p.tarefas = { x: true };
  const d = P.normalizar(P.outraDuracao(p, 3));
  assert.deepEqual([d.jornada.meses, d.jornada.consultas, d.parceiros[0].sessoes, d.parceiros[0].sessoesC, d.procs[0].qtd], ["3", "3", "4", "6", "1"]);
  assert.deepEqual([d.tarefas, d.atual, p.jornada.meses], [{}, "parceiros", "6"]);
  assert.equal(P.resumo(d).nome, "Programa Coluna em Movimento, 3 meses");
  assert.equal(P.resumo(P.planoVazio()).nome, "");
});

test("os 7 blocos do Canvas são o produto: patologia, paciente, plano, entregas, parceiros, custos e receita", () => {
  assert.deepEqual(P.BLOCOS.map((b: any) => b.k), ["patologia", "paciente", "plano", "entregas", "parceiros", "custos", "receita"]);
  assert.deepEqual(Object.keys(PASSOS), P.BLOCOS.map((b: any) => b.k));
  const passos = (Object.values(PASSOS) as any[]).flat();
  assert.ok(passos.length <= 16, `${passos.length} telas`);
  assert.equal(new Set(passos.map((s: any) => s.id)).size, passos.length); // o comentário de cada resposta é achado pelo id
  // decisões do dono: sem nível de evidência, sem frequência nem fonte de pacientes, sem técnica de venda no preenchimento
  const tudo = passos.map((s: any) => `${texto(s.t, P.planoVazio())} ${texto(s.diz, P.planoVazio())} ${s.f.map((f: any) => `${f.c} ${texto(f.r, P.planoVazio())}`).join(" ")}`).join(" ");
  assert.ok(!/evidência|por semana, vindos|agendaSemana|caminho 1|fecha na consulta|metricas/i.test(tudo));
  for (const [id, r] of Object.entries(REPERTORIO) as any) for (const nome of r.pats) { const p = P.planoVazio(); p.pats = [nome]; const t = temaDe(p).id; assert.ok(t === id || (id === "protese" && t === "joelho") || (id === "joelho" && t === "protese"), `${nome}: ${t}, esperado ${id}`); }
});

test("patologias: de uma a quatro, e o texto junta todas", () => {
  const p = P.planoVazio();
  assert.equal(P.patDe(p), "");
  p.pats = ["Obesidade", "", "Pré-diabetes", "HAS"];
  assert.equal(P.patDe(p), "obesidade, pré-diabetes e HAS");
  assert.equal(P.normalizar({ ...p, pats: ["a", "b", "c", "d", "e", "f"] }).pats.length, 4);
  p.paciente.quem = "Mulheres de 40 a 60 anos, mães. Trabalham o dia todo.";
  assert.equal(P.idade(p), "de 40 a 60 anos");
  assert.equal(P.perfilDe(p), "Mulheres de 40 a 60 anos, mães, com obesidade, pré-diabetes e HAS");
});

test("se o caso simples complicar e o valor não pagar, o sistema avisa", () => {
  const p = P.planoExemplo();
  p.custos = [{ nome: "Cirurgia", valor: "0", valorC: "40000" }];
  const c = P.calcular(p);
  assert.ok(c.seComplicar < 0 && c.margemC > 0);
  assert.equal(M.comentar(p, "preco").tom, "ok"); // o combinado de reavaliar já cobre
  p.trat.muda = "";
  assert.ok(M.diagnostico(p).some((x: any) => x.passo === "casos" && /complicar/.test(x.texto)));
  assert.equal(M.comentar(p, "preco").tom, "atencao");
});

test("documento e checklist: tudo o que foi respondido aparece, e o que falta é apontado", () => {
  const p = P.planoExemplo();
  const doc = D.documento(p);
  assert.deepEqual(doc.map((s: any) => s.id), ["patologia", "paciente", "plano", "entregas", "custos", "receita"]);
  assert.deepEqual(doc.flatMap((s: any) => s.falta), []);
  const txt = D.documentoTexto(p);
  for (const c of ["pats.0", "problema.dor", "problema.porque", "trat.simples", "trat.complexo", "promessa.nome", "crise.ps", "entre.horario"]) assert.ok(txt.includes(String(P.pega(p, c)).replace(/[.]$/, "")), c);
  for (const x of p.procs) assert.ok(txt.includes(x.nome) && txt.includes(x.espera), x.nome);
  for (const x of p.custos) assert.ok(txt.includes(x.nome), x.nome);
  assert.ok(!/undefined|NaN|null/.test(txt));
  const vazio = D.documento(P.planoVazio());
  for (const s of vazio) assert.ok(s.falta.length > 0 && P.bloco(s.bloco), s.id);
  const k = D.checklist(p);
  const ids = k.grupos.flatMap((g: any) => g.itens.map((x: any) => x.id));
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.includes("eq-fisioterapeuta-ana") && ids.includes("pr-infiltracao-guiada-insumo"));
  const q = P.normalizar({ ...p, tarefas: { "eq-fisioterapeuta-ana": true, "<x>": true }, minhasTarefas: [{ t: "Visitar o hospital", ok: true }, { t: " " }] });
  assert.deepEqual([D.checklist(q).feitos, D.checklist(q).total], [2, k.total + 1]);
  assert.match(D.checklistTexto(q), /\[x\] Visitar o hospital/);
});

test("plano da versão anterior: o que foi escrito muda de lugar, sem se perder, e o preço não muda sozinho", () => {
  const velho: any = {
    rxv: 4, atual: "receita", passo: { plano: 5 }, pat: { nome: "Enxaqueca" }, done: { paciente: true, plano: true, conexao: true, entregas: true, parceiros: true, custos: true, receita: true },
    paciente: { quem: "Mulheres", idadeDe: "50", idadeAte: "30", patologias: "x" }, problema: { convenio: "Consulta rápida", porque: "Faltou acompanhar", impacto: "Dorme mal" },
    habitos: [{ nome: "Sono", como: "Hora certa" }], entre: { canal: "WhatsApp", intercorrencia: "Manda mensagem." }, promessa: { nome: "Programa Leve" },
    trat: { mesesMax: "6" }, jornada: { meses: "4", consultas: "5" }, parceiros: [{ quem: "Fisio", sessoes: "8", valor: "150", caso: "complexo" }],
    calc: { consulta: "800", hora: "800", minCheck: "3", imp: "8", extras: "200", mult: "1.5", alvoPct: "15", maxMult: "2" }, rx: { 3: 2 },
  };
  const n = P.normalizar(velho);
  assert.deepEqual([n.pats, n.paciente.quem, n.problema.porque, n.problema.dor], [["Enxaqueca"], "Mulheres, de 30 a 50 anos", "Faltou acompanhar. No convênio: consulta rápida", "Dorme mal"]);
  assert.deepEqual([n.trat.casa, n.crise.avisa, n.jornada.consultasC], ["Sono: Hora certa", "Manda mensagem.", "8"]);
  assert.deepEqual([n.parceiros[0].sessoes, n.parceiros[0].sessoesC, n.custos[0]], ["0", "8", { nome: "Exames e materiais", valor: "200", valorC: "" }]);
  const piso = P.calcular(n).piso;
  const antes = P.r997((piso * 1.5 * 1.15) / 0.92);
  assert.ok(Math.abs(P.calcular(n).alvo - antes) <= 1000, `${P.calcular(n).alvo} era ${antes}`);
  assert.deepEqual([P.blocosProntos(n), n.passo, n.rx], [7, {}, { 3: 2 }]);
  assert.deepEqual(P.normalizar(n), n);
  // sem patologia, o primeiro bloco volta a ficar em aberto
  const semPat = P.normalizar({ ...velho, pat: undefined });
  assert.deepEqual([semPat.atual, semPat.done.patologia], ["patologia", undefined]);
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
  assert.equal(S.conferir({ ...a, promessa: { ...a.promessa, frase: "Cura garantida" } }).length, 1); // o conferidor pega erro de verdade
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
  assert.match(inv[0].join(""), /13\.997 a R\$ 22\.997/);
  assert.match(inv[1].acao, /^Silêncio/);
  assert.match(M.roteiro(P.planoExemplo())[11].falas[0].join(""), /13\.997/);
});

test("balança: valor percebido aponta o que falta; economia corta custo e mantém o valor", async () => {
  // @ts-ignore
  const B = await import("../../src/continuum/engine/balanca.js");
  assert.equal(B.valorPercebido(P.planoVazio()).pontos, 0);
  const p = P.planoExemplo();
  assert.equal(B.valorPercebido(p).pontos, B.valorPercebido(p).total);
  for (const x of B.valorPercebido(P.planoVazio()).faltam) assert.ok(PASSOS[x.bloco].some((s: any) => s.id === x.passo), x.passo);
  for (const e of B.economias(p)) {
    assert.ok(PASSOS[e.bloco].some((s: any) => s.id === e.passo), e.passo);
    if (!e.aplicar) continue;
    const a = P.calcular(p), d = P.calcular(B.enxugar(p, e).p);
    assert.ok(d.piso < a.piso && d.alvo >= a.alvo && d.sobra >= a.sobra - 0.01, e.id);
  }
  assert.equal(B.economias(p)[0].id, "eco:checkin");
  const m = P.planoDeModelo("coluna");
  assert.ok(B.valorPercebido(m).pontos <= 1, "modelo sem confirmar não conta");
  assert.equal(B.valorPercebido({ ...m, confirmar: [] }).pontos, B.valorPercebido(p).total);
});

test("explicação: personagem, analogias por mundo e metodologia, sem buraco no plano completo", async () => {
  // @ts-ignore
  const X = await import("../../src/continuum/engine/explicacao.js");
  const p = P.planoExemplo();
  assert.equal(X.mundoSugerido(p), "futebol");
  assert.equal(X.personagem(p).falta.length, 0);
  assert.ok(X.metodologia(p).every((x: any) => x.ok));
  for (const m of X.MUNDOS) {
    for (const [k] of X.CHECKLIST) if (!["destino", "sentido", "simples", "diferente", "conte"].includes(k)) assert.ok(m[k], `${m.id}.${k}`);
    const t = X.explicacaoTexto(p, m.id);
    assert.ok(!/undefined|\[preencha|null/.test(t), t);
    for (const [k] of X.CHECKLIST) if (m[k]) assert.equal(P.avisoCFM(m[k]), null);
  }
  const v = P.planoVazio();
  for (const x of [...X.explicacaoFalada(v).flatMap((y: any) => y.f), ...X.metodologia(v)]) if (x.passo) assert.ok(PASSOS[x.bloco].some((s: any) => s.id === x.passo), x.passo);
  for (const [, passo] of X.personagem(v).falta) assert.ok(PASSOS.paciente.some((s: any) => s.id === passo));
});

test("três jeitos de fechar, configurados no roteiro, e aviso de linguagem técnica", () => {
  const p = P.planoExemplo();
  for (const [k, re] of [["dupla", /passo para a Laura/], ["volta", /já volto para você com o valor/], ["medico", /já te apresento o valor/]] as const) {
    const q = P.normalizar({ ...p, ciclo: { ...p.ciclo, fecha: k } });
    assert.equal(q.ciclo.fecha, k);
    assert.match(M.roteiroTexto(q), re);
  }
  assert.match(P.avisoTecnico("Fazemos neuromodulação e analgesia")!.texto, /“neuromodulação” é palavra de médico/);
  assert.equal(P.avisoTecnico("A gente desliga o alarme da dor"), null);
  const passo9 = M.roteiro(p)[8];
  assert.equal(passo9.t, "Metodologia");
  assert.match(JSON.stringify(passo9.falas), /7 causas que andam juntas/);
});

test("o que a pessoa recusa sai da lista, fica gravado e volta se ela quiser", async () => {
  // @ts-ignore
  const B = await import("../../src/continuum/engine/balanca.js");
  const p = P.planoVazio();
  p.jornada = { ...p.jornada, meses: "3", consultas: "3", consultasC: "12" };
  Object.assign(p.calc, { consulta: "1000", hora: "1000", minCheck: "30", margem: "12" });
  p.parceiros = [{ ...P.VAZIO.parceiros, quem: "Fisioterapeuta", sessoes: "24", sessoesC: "36", valor: "150" }, { ...P.VAZIO.parceiros, quem: "Enfermeiro", sessoes: "6", sessoesC: "12", valor: "180" }];
  const eco = B.economias(p);
  const enf = eco.find((e: any) => /Enfermeiro/.test(e.texto));
  p.recusados = [enf.id, "complicar"];
  const q = P.normalizar(JSON.parse(JSON.stringify(p)));
  assert.deepEqual(q.recusados, [enf.id, "complicar"]);
  assert.ok(!B.economias(q).some((e: any) => /Enfermeiro/.test(e.texto)));
  assert.ok(B.economias(q).some((e: any) => /Fisioterapeuta/.test(e.texto)), "só sai a recusada");
  assert.ok(B.economias(q, true).some((e: any) => e.id === enf.id));
  assert.ok(!M.diagnostico(q).some((x: any) => /complicar/.test(x.texto)));
  assert.ok(M.diagnostico(q, true).some((x: any) => /complicar/.test(x.texto)));
  assert.ok(!/faltam/i.test(M.comentar(q, "preco").texto));
  for (const x of M.diagnostico(P.planoVazio())) assert.match(x.id, /^[a-z0-9:.-]{2,160}$/i, x.id);
  assert.equal(new Set(M.diagnostico(p, true).map((x: any) => x.id)).size, M.diagnostico(p, true).length);
  assert.deepEqual(P.normalizar({ ...q, recusados: ["<b>", 3, "ok-1", "ok-1"] }).recusados, ["ok-1"]);
  // 30 minutos é prontuário: cai pela metade com a secretária, não para 3
  assert.equal(P.calcular(B.enxugar(p, eco.find((e: any) => e.id === "eco:checkin")).p).semanas, 13);
  assert.equal(B.enxugar(p, eco.find((e: any) => e.id === "eco:checkin")).p.calc.minCheck, "15");
});

test("procedimento em branco já está no honorário; pela metade, avisa", () => {
  const p = P.planoVazio();
  p.procs = [{ ...P.VAZIO.procs, nome: "Ultrassom à beira-leito" }];
  assert.ok(!M.diagnostico(p).some((x: any) => /Ultrassom/i.test(x.texto)));
  p.procs = [{ ...P.VAZIO.procs, nome: "Ultrassom à beira-leito", qtd: "2" }];
  assert.ok(M.diagnostico(p).some((x: any) => /Ultrassom/i.test(x.texto)));
});

test("desenhos: corta a resposta sem mudar o sentido, escolhe o modelo e aceita a troca", async () => {
  // @ts-ignore
  const D = await import("../../src/continuum/engine/desenhos.js");
  assert.deepEqual(D.pontos("não teve acompanhamento, não teve equipe, não teve orientação"), ["Sem acompanhamento", "Sem equipe", "Sem orientação"]);
  assert.equal(D.pontos("Não quero que ele sinta dor, sofra"), null, "a negação vale para a frase inteira");
  assert.deepEqual(D.pontos("Fisioterapia, remédio, com pouca melhora"), ["Fisioterapia", "Remédio, com pouca melhora"]);
  assert.equal(D.pontos(""), null);
  for (const [pat, tipo] of [["Cuidado pós alta", "reserva"], ["Dor lombar crônica", "ciclo"], ["Fibromialgia", "ciclo"], ["Emagrecimento", "sanfona"], ["Melasma", "iceberg"]]) {
    const p = P.planoVazio(); p.pats = [pat]; p.causas = ["Sono", "Peso", "Estresse"].map((causa) => ({ causa, faz: "" }));
    assert.equal(D.mecanismoSugerido(p), tipo, pat);
    for (const m of D.MECANISMOS) assert.ok(!/undefined|\d+%|garant|cura\b/i.test(D.falaDoMecanismo(p, m.id)), m.id);
  }
  const p = P.normalizar({ ...P.planoVazio(), desenho: { tipo: "iceberg", fala: "Do meu jeito", nos: "a\nb\nc" } });
  assert.equal(D.mecanismo(p).tipo, "iceberg"); assert.equal(D.mecanismo(p).fala, "Do meu jeito.");
  assert.equal(P.normalizar({ ...p, desenho: { tipo: "<x>" } }).desenho.tipo, "");
  assert.equal(P.normalizar({ rxv: 6 }).desenho.fala, "", "plano gravado antes dos desenhos abre normal");
  assert.equal(D.quantos(P.planoVazio()), 1);
  assert.ok(D.quantos(P.planoExemplo()) >= 4);
  assert.equal(D.quebra("uma frase um pouco maior que a linha", 200, 30, 4).linhas.join(" "), "uma frase um pouco maior que a linha");
});

test("ponte: o que a pessoa deixou de viver não aparece como o que ela faz hoje", async () => {
  // @ts-ignore
  const D = await import("../../src/continuum/engine/desenhos.js");
  const p = P.planoVazio();
  p.problema.porque = "não teve orientação, não teve equipe"; p.paciente.desejo = "Voltar a correr"; p.problema.deixou = "Usar as roupas que gosta, sair com os amigos";
  assert.equal(D.ponte(p).tHoje, "O que deixou de viver");
  p.problema.queixa = "Dor no joelho";
  assert.equal(D.ponte(p).tHoje, "Hoje");
  assert.deepEqual(D.quebra("eixo hipotálamo-hipófise-adrenal", 270, 30, 4).linhas, ["eixo hipotálamo-", "hipófise-adrenal"]);
});
