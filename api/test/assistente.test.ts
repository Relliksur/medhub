// Assistente por regras (src/lib/assistente.js): do texto solto às ações. Pessoas fictícias.
import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore: módulos do site (JS) usados só para testar regras puras
import * as A from "../../src/lib/assistente.js";

const HOJE = "2026-12-29"; // terça
const leads = [
  { id: "ana", full_name: "Dra. Ana Lúcia Prado", phase: "sdr", sdr_stage: "agendado", sdr_meeting_date: "2026-12-28" },
  { id: "bruno", full_name: "Dr. Bruno Martins", phase: "sdr", sdr_stage: "conversando" },
  { id: "carla", full_name: "Carla Nunes", phase: "sdr", sdr_stage: "cadencia" },
  { id: "carlos", full_name: "Carlos de Souza Lima", phase: "sdr", sdr_stage: "contrato" },
  { id: "paulo", full_name: "Paulo Reis", phase: "sdr", sdr_stage: "negociacao" },
  { id: "joao1", full_name: "João Pedro Alves", phase: "sdr", sdr_stage: "agendado", sdr_meeting_date: "2026-12-28", last_interaction: "2026-12-20" },
  { id: "joao2", full_name: "João Carvalho", phase: "ativacao" },
  { id: "livia", full_name: "Lívia Gonçalves", handle: "dra.liviag", phase: "mapeamento" },
  { id: "clin", full_name: "Clínica Quinta da Saúde", phase: "ativacao" },
] as any[];
const ler = (t: string, o = {}) => A.entender(t, { leads, hoje: HOJE, produtos: ["Mentoria", "Imersão"], ...o });
const so = (t: string, o = {}) => { const r = ler(t, o); assert.equal(r.acoes.length, 1, `${t}: ${JSON.stringify(r)}`); assert.equal(r.duvidas.length, 0, t); return r.acoes[0]; };
const eh = (t: string, esp: Record<string, unknown>, o = {}) => { const a = so(t, o); for (const [k, v] of Object.entries(esp)) assert.deepEqual(k === "id" ? a.lead.id : a[k], v, `${t} → ${k}`); };

test("datas em português", () => {
  const d = (t: string) => A.lerData(t, HOJE);
  for (const [t, v] of [
    ["amanhã", "2026-12-30"], ["depois de amanhã", "2026-12-31"], ["hoje", HOJE], ["quinta", "2026-12-31"], ["na terça-feira", "2027-01-05"], ["segunda que vem", "2027-01-04"],
    ["dia 10", "2027-01-10"], ["dia 30", "2026-12-30"], ["04/01", "2027-01-04"], ["4/1/27", "2027-01-04"], ["10 de janeiro", "2027-01-10"], ["daqui a 3 dias", "2027-01-01"], ["em duas semanas", "2027-01-12"],
    ["semana que vem", "2027-01-04"], ["a segunda vez", null], ["31/02", null], ["01/12/2026", null], ["nada", null],
  ] as [string, string | null][]) assert.equal(d(t), v, t);
});

test("horas, valores e telefone", () => {
  for (const [t, v] of [["14h", "14:00"], ["às 14h30", "14:30"], ["as 9", "09:00"], ["às 3 da tarde", "15:00"], ["às 2", "14:00"], ["9:15", "09:15"], ["meio-dia", "12:00"], ["às 8 e meia", "08:30"], ["dia 10", ""], ["99h", ""]]) assert.equal(A.lerHora(t), v, t);
  for (const [t, v] of [["por 25 mil", 25000], ["25k", 25000], ["R$ 12.997,00", 12997], ["12.997 reais", 12997], ["2,5 mil", 2500], ["às 14h do dia 10", null], ["11 98888-0000", null]] as [string, number | null][]) assert.equal(A.lerValor(t), v, t);
  assert.equal(A.lerTelefone("o número é (11) 98888-0000"), "5511988880000");
  assert.equal(A.lerTelefone("+55 11 98888-0000"), "5511988880000");
  assert.equal(A.lerTelefone("em 10/01/2027"), "");
});

test("resultado da reunião", () => {
  eh("A Ana compareceu, vai pensar. Ligar na quinta", { id: "ana", tipo: "compareceu", resultado: "negociacao", data: "2026-12-31", acao: "Ligar" });
  eh("O Paulo fechou a mentoria por 25 mil", { id: "paulo", tipo: "compareceu", resultado: "fechou", produto: "Mentoria", valor: 25000 });
  eh("A Ana não quis porque achou caro", { id: "ana", tipo: "compareceu", resultado: "nao-quis" });
  eh("A Carla não quis", { id: "carla", tipo: "perdeu" });
  eh("Mandei o contrato para o Paulo", { id: "paulo", tipo: "compareceu", resultado: "contrato" });
  eh("o Paulo ainda não fechou, chamar sexta", { tipo: "compareceu", resultado: "negociacao", data: "2027-01-01" });
  eh("A Ana não veio, chamar amanhã", { id: "ana", tipo: "faltou", data: "2026-12-30", acao: "Chamar para remarcar" });
  eh("A Ana compareceu na segunda", { tipo: "compareceu", data: undefined });
});

test("reunião, ligação, mensagem e retorno", () => {
  eh("Marquei reunião com o Bruno amanhã às 14h30", { id: "bruno", tipo: "reuniao", data: "2026-12-30", hora: "14:30" });
  eh("A Ana remarcou para segunda às 10", { id: "ana", tipo: "reuniao", data: "2027-01-04", hora: "10:00" });
  eh("Falei com o Bruno hoje e marquei a reunião para sexta às 9h", { id: "bruno", tipo: "reuniao", data: "2027-01-01", hora: "09:00" });
  eh("Liguei para a Carla e não atendeu", { id: "carla", tipo: "nao-atendeu" });
  eh("Liguei pra Carla. Não atendeu.", { id: "carla", tipo: "nao-atendeu" });
  assert.ok(so("Liguei para a Carla").confere, "sem dizer se atendeu, pede para conferir");
  eh("O Bruno respondeu no WhatsApp", { id: "bruno", tipo: "respondeu" });
  eh("Bruno respondeu, pediu pra ligar na quinta", { tipo: "respondeu", data: "2026-12-31", acao: "Ligar" });
  eh("Mandei mensagem para @dra.liviag", { id: "livia", tipo: "falei" });
  eh("Ligar para o Bruno dia 10", { id: "bruno", tipo: "remarcar", data: "2027-01-10", acao: "Ligar" });
  eh("Chamar a Ana amanhã para remarcar", { tipo: "remarcar", data: "2026-12-30" });
  eh("manda a Carla para o follow infinito", { id: "carla", tipo: "follow" });
});

test("anotação não vira ação, mesmo com palavra de venda no meio", () => {
  eh("Anota que a Carla fechou o consultório antigo", { id: "carla", tipo: "nota", texto: "a Carla fechou o consultório antigo" });
  eh("anota aí: Bruno prefere ligação à tarde", { id: "bruno", tipo: "nota", texto: "Bruno prefere ligação à tarde" });
  assert.equal(ler("A Carla fechou a agenda dela").acoes.length, 0);
});

test("várias pessoas de uma vez", () => {
  const r = ler("Falei com a Ana e o Bruno não atendeu. Carlos assinou! A Lívia respondeu");
  assert.deepEqual(r.acoes.map((a: any) => [a.lead.id, a.tipo]), [["ana", "falei"], ["bruno", "nao-atendeu"], ["carlos", "compareceu"], ["livia", "respondeu"]]);
  assert.deepEqual(ler("A Carla e o Bruno não atenderam").acoes.map((a: any) => [a.lead.id, a.tipo]), [["carla", "nao-atendeu"], ["bruno", "nao-atendeu"]]);
});

test("nomes: homônimo pede confirmação, nome completo não, desconhecido vira dúvida", () => {
  const a = so("O João não veio, chamar amanhã");
  assert.equal(a.incerto, true); assert.equal(a.lead.id, "joao1"); assert.deepEqual(a.outros.map((x: any) => x.id), ["joao2"]);
  assert.equal(so("o joão carvalho respondeu").incerto, false);
  eh("Dr. Martins respondeu", { id: "bruno" });
  assert.equal(so("A Ana Beatriz respondeu").incerto, true, "sobrenome que não é o da ficha");
  eh("carla nunes respondeu", { id: "carla" });
  const r = ler("A Fernanda respondeu"); assert.equal(r.acoes.length, 0); assert.equal(r.duvidas.length, 1);
  assert.equal(ler("ligar na quinta").acoes.length, 0, "dia da semana não é pessoa");
});

test("quem faz a reunião não é o lead", () => {
  const o = { leads: [...leads, { id: "raf", full_name: "Rafael Dias", phase: "ativacao" }], closers: ["Rafael"] };
  eh("Marquei a reunião da Ana com o Rafael amanhã às 15h", { id: "ana", tipo: "reuniao", closer: "Rafael", hora: "15:00" }, o);
  eh("O Rafael respondeu", { id: "raf", tipo: "respondeu" }, o);
});

test("lead novo e abrir telas", () => {
  const a = so("novo lead Dr. Pedro Lima, ortopedista, 11 98888-0000");
  assert.deepEqual(a.dados, { full_name: "Dr. Pedro Lima", sdr_phone: "5511988880000", specialty: "Ortopedista" });
  assert.equal(so("cadastra a marina costa 11988880000").dados.full_name, "Marina Costa");
  assert.equal(ler("abre a ficha da Carla").ir.lead.id, "carla");
  assert.equal(ler("abre a ficha do João").ir.outros.length, 1);
  assert.equal(ler("abrir a agenda").ir.path, "/schedule");
  assert.deepEqual(ler(""), { acoes: [], duvidas: [], ir: null });
});

test("quem não está nas fichas vira pergunta e nunca cai na pessoa anterior", () => {
  for (const [t, n] of [["A Ana não atendeu. Zulmira respondeu", 1], ["A Ana não atendeu e a Zulmira respondeu", 1], ["A Ana não atendeu. Falei com o Zenóbio", 1], ["a Ana não atendeu. zulmira prates não veio", 1], ["Zulmira respondeu e a Ana não atendeu", 1]] as [string, number][]) {
    const r = ler(t); assert.deepEqual([r.acoes.length, r.acoes[0]?.lead.id, r.acoes[0]?.tipo, r.duvidas.length], [1, "ana", "nao-atendeu", n], t);
  }
  assert.equal(ler("Zulmira respondeu", { pessoa: leads[1] }).acoes.length, 0);
  for (const t of ["Liguei para a Ana. Não atendeu", "Falei com a Ana. Pediu para ligar na quinta", "A Ana respondeu. Ela quer saber mais", "A Ana compareceu. Vai pensar com o marido", "Falei com a Ana. A secretária pediu para ligar na sexta", "A Ana respondeu no Instagram. Mandei a proposta", "Falei com a Ana. Ficou de ver a agenda"]) assert.equal(ler(t).acoes.length + ler(t).duvidas.length, 1, t);
});

test("aberto pela ficha: frase sem nome é daquela pessoa", () => {
  eh("Não atendeu. Ligar amanhã", { id: "bruno", tipo: "nao-atendeu", data: "2026-12-30", acao: "Ligar" }, { pessoa: leads[1] });
  eh("A Carla respondeu", { id: "carla" }, { pessoa: leads[1] });
});

test("pessoa e tipo escolhidos à mão", () => {
  const bruno = leads[1];
  const a = A.acaoPara("A Fernanda não atendeu", bruno, { hoje: HOJE }); assert.deepEqual([a.lead.id, a.tipo, a.incerto], ["bruno", "nao-atendeu", false]);
  assert.equal(A.acaoPara("xis", bruno, { hoje: HOJE }), null);
  const r = A.acaoPara("sexta às 10h", bruno, { tipo: "reuniao", hoje: HOJE }); assert.deepEqual([r.data, r.hora], ["2027-01-01", "10:00"]);
});

test("4 mil fichas: índice e leitura em menos de meio segundo", () => {
  const muitos = Array.from({ length: 4000 }, (_, i) => ({ id: `l${i}`, full_name: `Dr. Nome${i % 500} Sobrenome${i}`, phase: "ativacao" }));
  const t = Date.now(); const idx = A.indice([...muitos, ...leads]);
  const r = A.entender("Falei com a Ana e o Bruno não atendeu. Carlos assinou!", { idx, hoje: HOJE });
  assert.equal(r.acoes.length, 3); assert.ok(Date.now() - t < 500);
});
