import { test } from "node:test";
import assert from "node:assert/strict";
import { NodeDb } from "./d1-node.ts";
import { SecretBox, sealLegacySecrets } from "../src/meta/secrets.ts";
import { serviceClient } from "../src/meta/service-client.ts";
import * as core from "../src/meta/core.ts";

const KEY = "chave-de-teste-com-mais-de-32-caracteres-ok";
const sql = (db: NodeDb, q: string, ...p: any[]) => db.raw.prepare(q).all(...p) as any[];

test("cifra: ida e volta, valores diferentes a cada vez, amarrado ao dono, chave errada falha", async () => {
  const box = new SecretBox(KEY);
  const a = await box.seal("EAAG-token-secreto", "app|A1|system_token");
  const b = await box.seal("EAAG-token-secreto", "app|A1|system_token");
  assert.match(a, /^enc:v1:/);
  assert.notEqual(a, b); // IV aleatório
  assert.ok(!a.includes("EAAG"));
  assert.equal(await box.open(a, "app|A1|system_token"), "EAAG-token-secreto");
  await assert.rejects(() => box.open(a, "app|A2|system_token")); // copiado para outra linha
  await assert.rejects(() => new SecretBox("outra-chave-também-com-mais-de-32-caracteres!").open(a, "app|A1|system_token"));
  await assert.rejects(() => box.open(a.slice(0, -3) + "AAA", "app|A1|system_token")); // adulterado
  assert.equal(await box.open("texto-simples-legado", "x"), "texto-simples-legado"); // importado sem cifra
  assert.throws(() => new SecretBox("curta"), /SECRETS_KEY/);
  assert.throws(() => new SecretBox(""), /SECRETS_KEY/);
});

test("ChannelSecret: no banco fica cifrado, o código de negócio continua lendo texto simples", async () => {
  const db = new NodeDb();
  const b: any = serviceClient(db, undefined, { secretsKey: KEY });

  // o caminho real do sistema: core.setSecret / channelToken
  await core.setSecret(b, "C1", "app", "APP1", "system_token", "SYS_TOKEN_ABC123");
  await core.setSecret(b, "C1", "app", "APP1", "app_secret", "o-app-secret");
  const raw = sql(db, `SELECT owner_type, owner_id, kind, value FROM "ChannelSecret" ORDER BY kind`);
  assert.equal(raw.length, 2);
  for (const r of raw) {
    assert.match(r.value, /^enc:v1:/);
    assert.ok(!r.value.includes("SYS_TOKEN") && !r.value.includes("o-app-secret"));
  }
  assert.equal((await b.entities.ChannelSecret.filter({ owner_id: "APP1", kind: "system_token" }))[0].value, "SYS_TOKEN_ABC123");
  assert.equal(await core.getAppSecretForVerify(b, { id: "APP1", clinic_id: "C1" }), "o-app-secret");

  // renovar o token regrava cifrado (e com novo IV)
  const before = sql(db, `SELECT value FROM "ChannelSecret" WHERE kind='system_token'`)[0].value;
  await core.setSecret(b, "C1", "app", "APP1", "system_token", "SYS_TOKEN_NOVO");
  const after = sql(db, `SELECT value FROM "ChannelSecret" WHERE kind='system_token'`)[0].value;
  assert.notEqual(before, after);
  assert.match(after, /^enc:v1:/);
  assert.equal((await b.entities.ChannelSecret.filter({ kind: "system_token" }))[0].value, "SYS_TOKEN_NOVO");

  // trocar o dono da linha no banco (ataque de copiar/colar) quebra a leitura
  db.raw.prepare(`UPDATE "ChannelSecret" SET owner_id = 'APP2' WHERE kind = 'app_secret'`).run();
  await assert.rejects(() => b.entities.ChannelSecret.filter({ owner_id: "APP2" }), /decifrar/);
});

test("lock do agendador não é cifrado; segredos legados em texto simples são cifrados pela rotina", async () => {
  const db = new NodeDb();
  const plain: any = serviceClient(db); // como se viessem importados da Base44
  const b: any = serviceClient(db, undefined, { secretsKey: KEY });
  await plain.entities.ChannelSecret.create({ clinic_id: "C1", owner_type: "app", owner_id: "A", kind: "system_token", value: "LEGADO_TOKEN" });
  await plain.entities.ChannelSecret.create({ clinic_id: "C1", owner_type: "channel", owner_id: "CH", kind: "access_token", value: "LEGADO_2" });
  await b.entities.ChannelSecret.create({ clinic_id: "system", owner_type: "system", owner_id: "automation_tick", kind: "lock", value: "2026-11-12T10:00:00.000Z" });

  // enquanto legados, continuam legíveis pelo cliente com cifra ligada
  assert.equal((await b.entities.ChannelSecret.filter({ owner_id: "A" }))[0].value, "LEGADO_TOKEN");
  const n = await sealLegacySecrets(plain.entities.ChannelSecret, new SecretBox(KEY));
  assert.equal(n, 2);
  const rows = sql(db, `SELECT kind, value FROM "ChannelSecret" ORDER BY kind`);
  assert.deepEqual(rows.map((r) => [r.kind, r.value.startsWith("enc:v1:")]), [["access_token", true], ["lock", false], ["system_token", true]]);
  assert.equal((await b.entities.ChannelSecret.filter({ owner_id: "A" }))[0].value, "LEGADO_TOKEN");
  assert.equal(await sealLegacySecrets(plain.entities.ChannelSecret, new SecretBox(KEY)), 0); // idempotente
});

test("o navegador nunca lê ChannelSecret nem MetaApp (RLS) — com ou sem cifra", async () => {
  const { DataService } = await import("../src/data.ts");
  const db = new NodeDb();
  const b: any = serviceClient(db, undefined, { secretsKey: KEY });
  await b.entities.ChannelSecret.create({ clinic_id: "C1", owner_type: "app", owner_id: "A", kind: "app_secret", value: "SEGREDO" });
  const user = { id: "u", email: "u@x.com", role: "master", data: { clinic_ids: ["C1"], holding_id: "H" } };
  assert.deepEqual(await new DataService(db).list({ user }, "ChannelSecret", {}), []); // nem master
});
