import { test } from "node:test";
import assert from "node:assert/strict";
import { setup, ID } from "./fixtures.ts";
import { HttpError } from "../src/errors.ts";
import { loadRlsUser } from "../src/access.ts";

type Rec = Record<string, unknown>;

async function status(p: Promise<unknown>): Promise<number> {
  try { await p; return 200; } catch (e) {
    if (e instanceof HttpError) return e.status;
    throw e;
  }
}
const names = (rows: Rec[]) => rows.map((r) => r.name).sort();

test("acesso calculado pelo servidor: holding e clínicas de cada papel", async () => {
  const { actors } = await setup();
  assert.deepEqual(actors[ID.admin].user!.data.clinic_ids!.sort(), [ID.A, ID.B]);
  assert.equal(actors[ID.admin].user!.data.holding_id, ID.H1);
  assert.deepEqual(actors[ID.userA].user!.data.clinic_ids, [ID.A]);
  assert.deepEqual(actors[ID.outsider].user!.data.clinic_ids, [ID.C]);
  assert.deepEqual(actors[ID.nobody].user!.data.clinic_ids, []);
  assert.equal(actors[ID.nobody].user!.data.holding_id, null);
  // dono da holding sem vínculo ainda (onboarding): ganha a holding, nenhuma clínica
  assert.equal(actors[ID.owner].user!.data.holding_id, ID.H1);
  assert.deepEqual(actors[ID.owner].user!.data.clinic_ids, []);
});

test("leitura: cada papel enxerga só o que o RLS permite", async () => {
  const { svc, actors } = await setup();
  const q = { limit: 100 };
  assert.deepEqual(names(await svc.list(actors[ID.master], "Contact", q)), ["Ana", "Bia", "Caio", "Duda"]);
  assert.deepEqual(names(await svc.list(actors[ID.admin], "Contact", q)), ["Ana", "Bia", "Caio"]);
  assert.deepEqual(names(await svc.list(actors[ID.userA], "Contact", q)), ["Ana", "Bia"]);
  assert.deepEqual(names(await svc.list(actors[ID.userB], "Contact", q)), ["Caio"]);
  assert.deepEqual(names(await svc.list(actors[ID.outsider], "Contact", q)), ["Duda"]);
  assert.deepEqual(await svc.list(actors[ID.nobody], "Contact", q), []);
  // filtro do usuário NUNCA alarga o acesso
  assert.deepEqual(await svc.list(actors[ID.userA], "Contact", { query: { clinic_id: ID.C } }), []);
  assert.deepEqual(await svc.list(actors[ID.userA], "Contact", { query: { $or: [{ clinic_id: ID.A }, { clinic_id: ID.C }] } }).then(names), ["Ana", "Bia"]);
  // sem login
  assert.equal(await status(svc.list({ user: null }, "Contact")), 401);
});

test("get/update/delete de registro de outra clínica: 404 (não revela que existe)", async () => {
  const { svc, actors, S } = await setup();
  const duda = (await svc.list(S, "Contact", { query: { name: "Duda" } }))[0];
  const a = actors[ID.userA];
  assert.equal(await status(svc.get(a, "Contact", duda.id as string)), 404);
  assert.equal(await status(svc.update(a, "Contact", duda.id as string, { name: "X" })), 404);
  assert.equal(await status(svc.remove(a, "Contact", duda.id as string)), 404);
  assert.equal((await svc.get(S, "Contact", duda.id as string)).name, "Duda"); // intacto
});

test("criação: só na própria clínica; mover para clínica alheia é negado", async () => {
  const { svc, actors } = await setup();
  const a = actors[ID.userA];
  const ok = await svc.create(a, "Contact", { name: "Nova", clinic_id: ID.A });
  assert.equal(ok.created_by, "usera@x.com");
  assert.equal(ok.type, "lead"); // valor padrão aplicado
  assert.equal(ok.opted_out, false);
  assert.equal(await status(svc.create(a, "Contact", { name: "Invasor", clinic_id: ID.C })), 403);
  assert.equal(await status(svc.create(a, "Contact", { name: "Sem clínica" })), 422); // clinic_id é obrigatório
  assert.equal(await status(svc.update(a, "Contact", ok.id as string, { clinic_id: ID.C })), 403);
  assert.equal((await svc.get(a, "Contact", ok.id as string)).clinic_id, ID.A);
});

test("deleteMany/updateMany só alcançam linhas permitidas; deleteMany vazio é recusado", async () => {
  const { svc, actors, S } = await setup();
  for (const c of [ID.A, ID.B, ID.C]) await svc.create(S, "Task", { title: "t", clinic_id: c, status: "pending", due_date: "2026-12-01" });
  const a = actors[ID.userA];
  assert.equal(await status(svc.deleteMany(a, "Task", {})), 400);
  assert.deepEqual(await svc.updateMany(a, "Task", { status: "pending" }, { status: "completed" }), { updated: 1 });
  assert.equal(await status(svc.updateMany(a, "Task", { status: "completed" }, { clinic_id: ID.C })), 403);
  assert.deepEqual(await svc.deleteMany(a, "Task", { status: "completed" }), { deleted: 1 });
  const left = await svc.list(S, "Task", { limit: 100 });
  assert.deepEqual(left.map((t) => t.clinic_id).sort(), [ID.B, ID.C]);
  assert.ok(left.every((t) => t.status === "pending")); // as de outras clínicas não foram tocadas
});

test("entidades só do servidor (RLS false): cliente lê, mas não escreve", async () => {
  const { svc, actors, S } = await setup();
  const a = actors[ID.userA];
  const auto = await svc.create(S, "Automation", { clinic_id: ID.A, name: "Boas-vindas", trigger_type: "new_lead" });
  assert.equal(await status(svc.create(a, "Automation", { clinic_id: ID.A, name: "x", trigger_type: "new_lead" })), 403);
  assert.equal(await status(svc.update(a, "Automation", auto.id as string, { name: "y" })), 403);
  assert.equal(await status(svc.remove(a, "Automation", auto.id as string)), 403);
  assert.equal((await svc.get(a, "Automation", auto.id as string)).name, "Boas-vindas");
  // segredos: nem leitura (nem para master — a regra original é false para todos)
  await svc.create(S, "ChannelSecret", { clinic_id: ID.A, owner_type: "channel", owner_id: "x", kind: "access_token", value: "segredo" });
  await svc.create(S, "MetaApp", { clinic_id: ID.A, app_id: "123", verify_token: "v" });
  for (const who of [ID.userA, ID.admin, ID.master]) {
    assert.deepEqual(await svc.list(actors[who], "ChannelSecret"), []);
    assert.deepEqual(await svc.list(actors[who], "MetaApp"), []);
  }
  assert.equal(await status(svc.create(actors[ID.master], "ChannelSecret", { clinic_id: ID.A, owner_type: "channel", owner_id: "x", kind: "access_token", value: "x" })), 403);
});

test("User: cada um vê a si mesmo e a própria holding; ninguém altera pelo cliente", async () => {
  const { svc, actors } = await setup();
  const seenByUserA = (await svc.list(actors[ID.userA], "User", { limit: 100 })).map((u) => u.id).sort();
  assert.deepEqual(seenByUserA, [ID.owner, ID.admin, ID.userA, ID.userB].sort()); // mesma holding
  assert.deepEqual((await svc.list(actors[ID.nobody], "User", { limit: 100 })).map((u) => u.id), [ID.nobody]);
  assert.equal((await svc.list(actors[ID.master], "User", { limit: 100 })).length, 7);
  // escalada de privilégio pelo próprio registro
  for (const who of [ID.userA, ID.admin, ID.master]) {
    assert.equal(await status(svc.update(actors[who], "User", ID.userA, { role: "master" })), 403);
    assert.equal(await status(svc.update(actors[who], "User", ID.userA, { clinic_ids: [ID.C], holding_id: ID.H2 })), 403);
  }
  assert.equal(await status(svc.create(actors[ID.userA], "User", { email: "x@x.com", role: "master" })), 403);
  assert.equal(await status(svc.remove(actors[ID.userA], "User", ID.userB)), 403);
});

test("vínculos (ClinicMember): usuário comum não consegue dar acesso a si mesmo", async () => {
  const { svc, db, actors } = await setup();
  const a = actors[ID.userA];
  const evil = (over: Rec) => svc.create(a, "ClinicMember", { email: "usera@x.com", user_id: ID.userA, role: "admin", status: "active", ...over });
  // outra holding / outra clínica / clínica de uma holding mas com o holding_id de outra
  assert.equal(await status(evil({ holding_id: ID.H2, organization_id: ID.C })), 403);
  assert.equal(await status(evil({ holding_id: ID.H1, organization_id: ID.C })), 403);
  assert.equal(await status(evil({ holding_id: ID.H1, organization_id: ID.B })), 403); // mesma holding, mas não é admin
  assert.equal(await status(evil({ holding_id: ID.H2, organization_id: ID.A })), 403);
  // virar admin alterando o próprio vínculo
  const mine = (await svc.list(a, "ClinicMember", { query: { user_id: ID.userA } }))[0];
  assert.equal(await status(svc.update(a, "ClinicMember", mine.id as string, { role: "admin" })), 403);
  assert.equal(await status(svc.update(a, "ClinicMember", mine.id as string, { organization_id: ID.B })), 403);
  assert.equal(await status(svc.update(a, "ClinicMember", mine.id as string, { holding_id: ID.H2 })), 403);
  // nada vazou para o acesso calculado
  assert.deepEqual((await loadRlsUser(db, ID.userA))!.data.clinic_ids, [ID.A]);
});

test("convite: admin da holding convida; convidado só vincula a própria linha", async () => {
  const { svc, db, actors, S } = await setup();
  const admin = actors[ID.admin];
  // admin convida alguém para a clínica B
  const invite = await svc.create(admin, "ClinicMember", { email: "Novo@X.com ", holding_id: ID.H1, organization_id: ID.B, role: "user", status: "invited" });
  // admin NÃO convida para clínica de outra holding
  assert.equal(await status(svc.create(admin, "ClinicMember", { email: "z@x.com", holding_id: ID.H1, organization_id: ID.C, role: "user" })), 403);
  assert.equal(await status(svc.create(admin, "ClinicMember", { email: "z@x.com", holding_id: ID.H2, organization_id: ID.C, role: "user" })), 403);

  // o convidado entra (conta criada com o e-mail convidado, caixa diferente)
  await svc.create(S, "User", { id: "uNovo", email: "novo@x.com", role: "user" }, { preserve: true });
  const novo = { user: await loadRlsUser(db, "uNovo") };
  assert.deepEqual(novo.user!.data.clinic_ids, [ID.B]); // vínculo por e-mail sem diferenciar caixa
  assert.equal(novo.user!.data.holding_id, ID.H1);
  // só consegue ler/vincular a própria linha
  assert.equal(await status(svc.update(novo, "ClinicMember", invite.id as string, { role: "admin" })), 403);
  assert.equal(await status(svc.update(novo, "ClinicMember", invite.id as string, { user_id: ID.admin })), 403);
  assert.equal(await status(svc.update(novo, "ClinicMember", invite.id as string, { organization_id: ID.A })), 403);
  const linked = await svc.update(novo, "ClinicMember", invite.id as string, { user_id: "uNovo", status: "active" });
  assert.equal(linked.status, "active");
  // ... e outra pessoa não consegue sequestrar o convite
  const other = actors[ID.userB];
  assert.equal(await status(svc.update(other, "ClinicMember", invite.id as string, { user_id: ID.userB, status: "active" })), 403); // enxerga (é da clínica B) mas não é dele
});

test("onboarding: dono da holding cria clínica e o próprio vínculo", async () => {
  const { svc, db, actors } = await setup();
  const owner = actors[ID.owner]; // role user, holding H1 por ser dono, sem clínicas
  // clínica na própria holding: ok; na holding alheia: negado
  const org = await svc.create(owner, "Organization", { name: "Minha clínica", holding_id: ID.H1, status: "active" });
  assert.equal(await status(svc.create(owner, "Organization", { name: "Invasora", holding_id: ID.H2 })), 403);
  const cm = await svc.create(owner, "ClinicMember", { email: "owner@x.com", user_id: ID.owner, holding_id: ID.H1, organization_id: org.id, role: "admin", status: "active" });
  assert.ok(cm.id);
  const after = await loadRlsUser(db, ID.owner);
  assert.deepEqual(after!.data.clinic_ids, [org.id]);
  // mas não pode se vincular à clínica A (existente, de outro vínculo) só por ser dono da holding
  assert.equal(await status(svc.create(owner, "ClinicMember", { email: "owner@x.com", user_id: ID.owner, holding_id: ID.H2, organization_id: ID.C, role: "admin" })), 403);
});

test("exclusão de vínculos: só admin da holding ou master", async () => {
  const { svc, actors } = await setup();
  const m = (await svc.list(actors[ID.master], "ClinicMember", { query: { user_id: ID.userB } }))[0];
  assert.equal(await status(svc.remove(actors[ID.userB], "ClinicMember", m.id as string)), 403); // enxerga, mas não exclui
  assert.equal(await status(svc.remove(actors[ID.outsider], "ClinicMember", m.id as string)), 404);
  assert.deepEqual(await svc.remove(actors[ID.admin], "ClinicMember", m.id as string), { deleted: 1 });
});

test("consultas: operadores, ordenação, paginação e regex simples", async () => {
  const { svc, actors } = await setup();
  const m = actors[ID.master];
  const f = (query: Rec, extra: Rec = {}) => svc.list(m, "Contact", { query, limit: 100, ...extra });
  assert.deepEqual(names(await f({ name: { $in: ["Ana", "Caio"] } })), ["Ana", "Caio"]);
  assert.deepEqual(names(await f({ name: { $nin: ["Ana", "Caio"] } })), ["Bia", "Duda"]);
  assert.deepEqual(names(await f({ $or: [{ name: "Ana" }, { email: "duda@x.com" }] })), ["Ana", "Duda"]);
  assert.deepEqual(names(await f({ name: { $ne: "Ana" } })), ["Bia", "Caio", "Duda"]);
  assert.deepEqual(names(await f({ email: { $regex: "^ANA@X\\.COM$", $options: "i" } })), ["Ana"]);
  assert.deepEqual(names(await f({ email: { $regex: "^ana@x\\.com$" } })), ["Ana"]);
  assert.deepEqual(names(await f({ email: { $regex: "^ANA@X\\.COM$" } })), []); // sem 'i' diferencia caixa
  // regex complexa é recusada (400) em vez de ser interpretada errado
  assert.equal(await status(f({ email: { $regex: "x.com$" } })), 400);
  assert.equal(await status(f({ email: { $regex: "(a|b)" } })), 400);

  // ordenação, limite e paginação
  assert.deepEqual((await f({}, { sort: "name" })).map((r) => r.name), ["Ana", "Bia", "Caio", "Duda"]);
  assert.deepEqual((await f({}, { sort: "-name" })).map((r) => r.name), ["Duda", "Caio", "Bia", "Ana"]);
  assert.deepEqual((await f({}, { sort: "name", limit: 2, skip: 1 })).map((r) => r.name), ["Bia", "Caio"]);
  assert.equal((await svc.list(m, "Contact")).length, 4); // limite padrão 50
  assert.equal((await svc.list(m, "Contact", { limit: 1 })).length, 1);
  // projeção de campos
  const proj = await svc.list(m, "Contact", { query: { name: "Ana" }, fields: ["name"] });
  assert.deepEqual(Object.keys(proj[0]).sort(), ["id", "name"]);
});

test("entrada hostil: campos/ordenação desconhecidos e injeção de SQL são recusados", async () => {
  const { svc, actors, db } = await setup();
  const m = actors[ID.master];
  assert.equal(await status(svc.list(m, "Contact", { query: { 'name" OR 1=1 --': "x" } })), 400);
  assert.equal(await status(svc.list(m, "Contact", { query: { campo_inexistente: "x" } })), 400);
  assert.equal(await status(svc.list(m, "Contact", { sort: "name; DROP TABLE Contact" })), 400);
  assert.equal(await status(svc.list(m, "Contact", { sort: "-tags" })), 400); // campo estruturado
  assert.equal(await status(svc.list(m, "Contact", { query: { tags: "x" } })), 400);
  assert.equal(await status(svc.list(m, "Contact", { query: { name: { $where: "1" } } })), 400);
  assert.equal(await status(svc.list(m, "Contact", { query: { $where: "1" } })), 400);
  assert.equal(await status(svc.list(m, "NaoExiste")), 404);
  assert.equal(await status(svc.list(m, "sqlite_master")), 404);
  // valor malicioso é só texto: não casa com ninguém e a tabela segue de pé
  assert.deepEqual(await svc.list(m, "Contact", { query: { name: "x' OR '1'='1" } }), []);
  assert.equal((await svc.list(m, "Contact", { limit: 100 })).length, 4);
  assert.ok(db.raw.prepare(`SELECT count(*) AS n FROM "Contact"`).get());
});

test("muitas clínicas no acesso do usuário não estouram o limite de parâmetros do D1", async () => {
  const { svc, db, S } = await setup();
  const many = Array.from({ length: 600 }, (_, i) => `org${i}`);
  await svc.create(S, "Contact", { name: "Longe", clinic_id: "org599" });
  const user = { id: "uMany", email: "many@x.com", role: "user", data: { clinic_ids: many, holding_id: ID.H1 } };
  const rows = await svc.list({ user }, "Contact", { limit: 100 });
  assert.deepEqual(rows.map((r) => r.name), ["Longe"]);
  void db;
});

test("tipos: JSON, booleanos, números, enum e obrigatórios", async () => {
  const { svc, actors } = await setup();
  const a = actors[ID.userA];
  const c = await svc.create(a, "Contact", {
    name: "Tipos", clinic_id: ID.A, tags: ["vip", "retorno"], custom_fields: { cor: "azul", n: 3 },
    opted_out: true, history: [{ event: "criado" }],
  });
  const back = await svc.get(a, "Contact", c.id as string);
  assert.deepEqual(back.tags, ["vip", "retorno"]);
  assert.deepEqual(back.custom_fields, { cor: "azul", n: 3 });
  assert.equal(back.opted_out, true);
  assert.equal(typeof back.opted_out, "boolean");
  const t = await svc.create(a, "Transaction", { clinic_id: ID.A, amount: "150.5", type: "income", date: "2026-11-01" });
  assert.equal((await svc.get(a, "Transaction", t.id as string)).amount, 150.5);
  assert.equal(await status(svc.create(a, "Contact", { name: "x", clinic_id: ID.A, type: "alienigena" })), 422); // enum
  assert.equal(await status(svc.create(a, "Contact", { clinic_id: ID.A })), 422); // nome obrigatório
  assert.equal(await status(svc.create(a, "Transaction", { clinic_id: ID.A, amount: "abc", date: "2026-11-01" })), 422);
  assert.equal(await status(svc.create(a, "Contact", { name: "x", clinic_id: ID.A, opted_out: "sim" })), 422);
  // campos desconhecidos e de sistema são ignorados (id/created_by não se forjam)
  const forged = await svc.create(a, "Contact", { name: "F", clinic_id: ID.A, lixo: 1, id: "forjado", created_by: "outro@x.com", created_date: "2000-01-01" });
  assert.notEqual(forged.id, "forjado");
  assert.equal(forged.created_by, "usera@x.com");
  assert.equal(forged.lixo, undefined);
  assert.notEqual(forged.created_date, "2000-01-01");
  // limpar um campo com null
  const cleared = await svc.update(a, "Contact", c.id as string, { tags: null, notes: "oi" });
  assert.equal(cleared.tags, undefined);
  assert.equal((await svc.get(a, "Contact", c.id as string)).notes, "oi");
  // update muda updated_date e preserva created_date
  assert.equal(cleared.created_date, c.created_date);
});

test("lote: bulkCreate/bulkUpdate são tudo-ou-nada", async () => {
  const { svc, actors } = await setup();
  const a = actors[ID.userA];
  const before = (await svc.list(a, "Task")).length;
  assert.equal(await status(svc.bulkCreate(a, "Task", [
    { title: "ok", clinic_id: ID.A, due_date: "2026-12-01" }, { title: "ok2", clinic_id: ID.A, due_date: "2026-12-01" }, { title: "invasor", clinic_id: ID.C, due_date: "2026-12-01" },
  ])), 403);
  assert.equal((await svc.list(a, "Task")).length, before); // nada foi gravado
  const made = await svc.bulkCreate(a, "Task", [{ title: "t1", clinic_id: ID.A, due_date: "2026-12-01" }, { title: "t2", clinic_id: ID.A, due_date: "2026-12-01" }]);
  assert.equal(made.length, 2);
  assert.equal(await status(svc.bulkUpdate(a, "Task", [{ id: made[0].id, status: "completed" }, { id: made[1].id, clinic_id: ID.C }])), 403);
  assert.ok((await svc.list(a, "Task", { query: { status: "completed" } })).length === 0); // primeiro item também não foi aplicado
  const upd = await svc.bulkUpdate(a, "Task", [{ id: made[0].id, status: "completed" }, { id: made[1].id, status: "completed" }]);
  assert.equal(upd.length, 2);
  // a mesma ficha duas vezes: a segunda parte do resultado da primeira
  const id = String(made[0].id);
  await svc.bulkUpdate(a, "Task", [{ id, title: "novo" }, { id, status: "pending" }]);
  const t = await svc.get(a, "Task", id);
  assert.deepEqual([t.title, t.status], ["novo", "pending"]);
  // ficha de outra empresa ou que não existe: nada é gravado e a existência não vaza
  const alheia = await svc.create(actors[ID.outsider], "Task", { title: "x", clinic_id: ID.C, due_date: "2026-12-01" });
  assert.equal(await status(svc.bulkUpdate(a, "Task", [{ id, title: "não" }, { id: String(alheia.id), title: "não" }])), 404);
  assert.equal(await status(svc.bulkUpdate(a, "Task", [{ id: "nada", title: "não" }])), 404);
  assert.equal((await svc.get(a, "Task", id)).title, "novo");
});

test("papel de serviço ignora RLS e permite importar preservando ids e datas", async () => {
  const { svc, actors, S } = await setup();
  const rec = await svc.create(S, "Contact", { id: "idDaBase44", name: "Importado", clinic_id: ID.C, created_date: "2025-05-05T10:00:00.000Z", created_by: "antigo@x.com" }, { preserve: true });
  assert.equal(rec.id, "idDaBase44");
  assert.equal(rec.created_date, "2025-05-05T10:00:00.000Z");
  assert.equal(rec.created_by, "antigo@x.com");
  assert.equal((await svc.get(actors[ID.outsider], "Contact", "idDaBase44")).name, "Importado");
  // um usuário comum NÃO consegue usar preserve (ignorado)
  const forged = await svc.create(actors[ID.userA], "Contact", { id: "meuId", name: "F", clinic_id: ID.A }, { preserve: true });
  assert.notEqual(forged.id, "meuId");
});

test("vínculo de administrador vale para a holding inteira, e só quem administra consegue concedê-lo", async () => {
  const { db, svc, actors } = await setup();
  await db.prepare(`UPDATE "ClinicMember" SET role = 'user' WHERE user_id = ?`).bind(ID.userA).run();
  assert.equal((await loadRlsUser(db, ID.userA))!.role, "user");
  const mine = await db.prepare(`SELECT id FROM "ClinicMember" WHERE user_id = ?`).bind(ID.userA).first<{ id: string }>();
  // a própria pessoa não consegue se promover
  assert.equal(await status(svc.update({ user: (await loadRlsUser(db, ID.userA))! } as never, "ClinicMember", mine!.id, { role: "admin" })), 403);
  await svc.update(actors[ID.master], "ClinicMember", mine!.id, { role: "admin" });
  assert.equal((await loadRlsUser(db, ID.userA))!.role, "admin");
  await svc.update(actors[ID.master], "ClinicMember", mine!.id, { role: "user" });
  assert.equal((await loadRlsUser(db, ID.userA))!.role, "user");
});
