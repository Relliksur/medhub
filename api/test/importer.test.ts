import { test } from "node:test";
import assert from "node:assert/strict";
import { NodeDb } from "./d1-node.ts";
import { DataService } from "../src/data.ts";
import { SERVICE } from "../src/actor.ts";
import { loadRlsUser } from "../src/access.ts";
import { SecretBox } from "../src/meta/secrets.ts";
import { parseCsv, parseRecords, runImport } from "../src/importer.ts";

const KEY = "k".repeat(40);
const T1 = "2025-01-05T10:00:00.000Z";
const T2 = "2025-03-09T11:30:00.000Z";

const exportSet = () => [
  { entity: "Holding", records: [{ id: "H1", created_date: T1, updated_date: T1, name: "Holding", master_user_id: "u1" }] },
  { entity: "Organization", records: [{ id: "C1", created_date: T1, updated_date: T1, name: "Clínica", holding_id: "H1", logo_url: "https://app.base44.com/api/apps/1/files/logo.png" }] },
  // dois ids para o mesmo e-mail (maiúsculas diferentes) e um usuário que só tem papel 'user'
  { entity: "User", records: [
    { id: "u2", created_date: T2, updated_date: T2, email: "Ana@Clinica.com ", role: "admin", full_name: "Ana (duplicada)" },
    { id: "u1", created_date: T1, updated_date: T1, email: "ana@clinica.com", role: "user", full_name: "Ana", _id: "ignorado", app_id: "x" },
    { id: "u3", created_date: T1, updated_date: T1, email: "bia@clinica.com", role: "user", full_name: "Bia" },
  ] },
  { entity: "ClinicMember", records: [
    { id: "M1", created_date: T1, updated_date: T1, email: "Ana@Clinica.com", user_id: "u2", holding_id: "H1", organization_id: "C1", role: "admin", status: "active" },
  ] },
  { entity: "Contact", records: [
    { id: "K1", created_date: T1, updated_date: T2, created_by: "ana@clinica.com", clinic_id: "C1", name: "Paciente 1", tags: ["vip"] },
    { id: "K2", created_date: T1, updated_date: T1, clinic_id: "C1" }, // sem nome (obrigatório) -> rejeitada
    { id: "K3", created_date: T1, updated_date: T1, clinic_id: "C1", name: "Paciente 3", campo_antigo: 1 },
  ] },
  { entity: "Message", records: [
    { id: "G1", created_date: T1, updated_date: T1, clinic_id: "C1", channel: "telegram", direction: "in", body: "x" }, // enum inválido
    { id: "G2", created_date: T1, updated_date: T1, clinic_id: "C1", channel: "whatsapp", direction: "in", body: "oi", media: { url: "https://x.base44.app/api/apps/1/files/a.jpg", type: "image" } },
  ] },
  { entity: "ChannelSecret", records: [
    { id: "S1", created_date: T1, updated_date: T1, clinic_id: "C1", owner_type: "app", owner_id: "A1", kind: "app_secret", value: "segredo-em-texto" },
    { id: "S2", created_date: T1, updated_date: T1, clinic_id: "C1", owner_type: "system", owner_id: "tick", kind: "lock", value: "123" },
  ] },
];

test("CSV: aspas, vírgulas, quebras de linha e tipos", () => {
  const rows = parseCsv('id,name,notes\r\n1,"Silva, João","linha 1\nlinha ""2"""\n2,Maria,\n');
  assert.deepEqual(rows, [["id", "name", "notes"], ["1", "Silva, João", 'linha 1\nlinha "2"'], ["2", "Maria", ""]]);
  const recs = parseRecords("Contact", 'id,name,tags,clinic_id\nK1,Ana,"[""a"",""b""]",C1\n', "csv");
  assert.deepEqual(recs, [{ id: "K1", name: "Ana", tags: ["a", "b"], clinic_id: "C1" }]);
  const b = parseRecords("User", "id,email,disabled\nu1,a@b.c,true\n", "csv");
  assert.equal(b[0].disabled, true);
});

test("JSON: aceita lista pura ou embrulhada em data/items", () => {
  assert.equal(parseRecords("Contact", JSON.stringify([{ id: "1" }]), "json").length, 1);
  assert.equal(parseRecords("Contact", JSON.stringify({ data: [{ id: "1" }, { id: "2" }] }), "json").length, 2);
  assert.throws(() => parseRecords("Contact", JSON.stringify({ x: 1 }), "json"));
});

test("importação: preserva ids/datas, rejeita só a linha ruim e relata", async () => {
  const r = await runImport(exportSet(), { secretsKey: KEY });
  assert.deepEqual(r.imported, { User: 2, Holding: 1, Organization: 1, ClinicMember: 1, Contact: 3, Message: 1, ChannelSecret: 1 });
  assert.deepEqual(r.rejected.map((x) => `${x.entity}:${x.id}`).sort(), ["Message:G1"]);
  assert.deepEqual(r.repaired.map((x) => x.id), ["K2"]); // lead sem nome é reparado, não perdido
  assert.match(r.rejected.find((x) => x.id === "G1")!.reason, /lista/i);
  assert.deepEqual(r.unknownFields.Contact, ["campo_antigo"]);
  assert.deepEqual(r.unknownFields.User, ["_id", "app_id"]);
  assert.deepEqual(r.externalFiles, { "Organization.logo_url": 1, "Message.media": 1 });
  assert.equal(r.droppedLocks, 1);
  assert.equal(r.sealedSecrets, 1);
});

test("usuários duplicados por e-mail são fundidos e os vínculos remapeados", async () => {
  const r = await runImport(exportSet(), { secretsKey: KEY });
  assert.deepEqual(r.mergedUsers, [{ kept: "u1", dropped: "u2", email: "ana@clinica.com" }]);
  const db = new NodeDb();
  db.raw.exec(r.sql);
  const users = db.raw.prepare(`SELECT id, email, role FROM "User" ORDER BY id`).all() as any[];
  assert.deepEqual(users.map((u) => u.id), ["u1", "u3"]);
  assert.equal(users[0].email, "ana@clinica.com");
  assert.equal(users[0].role, "admin", "mantém o papel mais alto entre os duplicados");
  const m = db.raw.prepare(`SELECT user_id FROM "ClinicMember" WHERE id = 'M1'`).get() as any;
  assert.equal(m.user_id, "u1");
});

test("o SQL gerado recria os dados com id/datas originais e é repetível", async () => {
  const r = await runImport(exportSet(), { secretsKey: KEY });
  const db = new NodeDb();
  db.raw.exec(r.sql);
  db.raw.exec(r.sql); // segunda vez: INSERT OR IGNORE, nada duplica
  const k = db.raw.prepare(`SELECT * FROM "Contact" WHERE id = 'K1'`).get() as any;
  assert.equal(k.created_date, T1);
  assert.equal(k.updated_date, T2);
  assert.equal(k.created_by, "ana@clinica.com");
  assert.equal((db.raw.prepare(`SELECT count(*) c FROM "Contact"`).get() as any).c, 3);
  assert.equal((db.raw.prepare(`SELECT name FROM "Contact" WHERE id = 'K2'`).get() as any).name, "(sem nome)");
  assert.equal(k.tags, '["vip"]');
});

test("tokens: nunca entram em texto simples e decifram com a mesma chave", async () => {
  const r = await runImport(exportSet(), { secretsKey: KEY });
  assert.ok(!r.sql.includes("segredo-em-texto"));
  assert.ok(!r.sql.includes("'lock'"), "linha de trava do agendador não é importada");
  const db = new NodeDb();
  db.raw.exec(r.sql);
  const row = db.raw.prepare(`SELECT value FROM "ChannelSecret" WHERE id = 'S1'`).get() as any;
  assert.ok(SecretBox.isSealed(row.value));
  assert.equal(await new SecretBox(KEY).open(row.value, "app|A1|app_secret"), "segredo-em-texto");
  await assert.rejects(new SecretBox("z".repeat(40)).open(row.value, "app|A1|app_secret"));
  await assert.rejects(new SecretBox(KEY).open(row.value, "app|OUTRO|app_secret"));
});

test("segredo em texto simples sem SECRETS_KEY é rejeitado (nada vaza para o SQL)", async () => {
  const r = await runImport(exportSet());
  assert.ok(r.rejected.some((x) => x.entity === "ChannelSecret" && x.id === "S1"));
  assert.ok(!r.sql.includes("segredo-em-texto"));
});

test("depois de importar, o RLS vale: o usuário fundido enxerga só a sua clínica", async () => {
  const r = await runImport([...exportSet(),
    { entity: "Organization", records: [{ id: "C2", created_date: T1, updated_date: T1, name: "Outra", holding_id: "H9" }] },
    { entity: "Contact", records: [{ id: "K9", created_date: T1, updated_date: T1, clinic_id: "C2", name: "Alheio" }] },
  ], { secretsKey: KEY });
  const db = new NodeDb();
  db.raw.exec(r.sql);
  const svc = new DataService(db);
  const ana = await loadRlsUser(db, "u1");
  const ids = (await svc.list({ user: ana }, "Contact", {})).map((c: any) => c.id).sort();
  assert.deepEqual(ids, ["K1", "K2", "K3"]);
  const all = (await svc.list(SERVICE, "Contact", {})).map((c: any) => c.id).sort();
  assert.deepEqual(all, ["K1", "K2", "K3", "K9"]);
});

test("entidade desconhecida é ignorada com aviso, sem derrubar a importação", async () => {
  const r = await runImport([{ entity: "Coisa", records: [{ id: "1" }] }, ...exportSet().slice(0, 1)]);
  assert.equal(r.rejected[0].entity, "Coisa");
  assert.equal(r.imported.Holding, 1);
});
