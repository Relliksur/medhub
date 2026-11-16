import { test } from "node:test";
import assert from "node:assert/strict";
import { NodeDb } from "./d1-node.ts";
import { MemoryMailer } from "../src/mailer.ts";
import { AuthService } from "../src/auth.ts";
import { HttpError } from "../src/errors.ts";
import { loadRlsUser } from "../src/access.ts";
import { ownerBootstrap } from "../src/bootstrap.ts";

const PEPPER = "pepper-de-teste-0123456789";
const PW = "Senha-Forte-123";
const EMAIL = "rubenscorteztrindade@gmail.com";

function mk(allowSignup = false) {
  const db = new NodeDb();
  const clock = { t: Date.now() };
  const svc = new AuthService(db, new MemoryMailer(), { pepper: PEPPER, appUrl: "https://app.test", mfaPolicy: "off", allowSignup, now: () => clock.t });
  return { db, svc, clock };
}
const run = (db: NodeDb, sql: string[]) => { for (const s of sql) db.raw.exec(s); };
const users = (db: NodeDb) => db.raw.prepare(`SELECT id, email, role, disabled FROM "User"`).all() as any[];

test("bootstrap: cria o master, o link define a senha e o login funciona (com cadastro público FECHADO)", async () => {
  const { db, svc } = mk(false);
  const b = await ownerBootstrap(" Rubenscorteztrindade@Gmail.com ");
  assert.equal(b.email, EMAIL);
  run(db, b.sql);
  const [u] = users(db);
  assert.equal(users(db).length, 1);
  assert.equal(u.email, EMAIL);
  assert.equal(u.role, "master");

  // antes do link não há como entrar
  await assert.rejects(svc.login(EMAIL, PW), (e: any) => e instanceof HttpError && e.status === 401);
  await svc.resetPassword(b.token, PW);
  const sess = await svc.login(EMAIL, PW);
  assert.ok(sess);
  const rls = await loadRlsUser(db, u.id);
  assert.equal(rls?.role, "master");

  // link de uso único
  await assert.rejects(svc.resetPassword(b.token, "Outra-Senha-456"), (e: any) => e.status === 400);
});

test("bootstrap: o token não fica no banco (só o hash) e a senha nunca é gravada", async () => {
  const { db } = mk();
  const b = await ownerBootstrap(EMAIL);
  run(db, b.sql);
  const dump = JSON.stringify(db.raw.prepare(`SELECT * FROM auth_code`).all()) + JSON.stringify(users(db));
  assert.ok(!dump.includes(b.token));
  assert.equal((db.raw.prepare(`SELECT count(*) c FROM auth_credential`).get() as any).c, 0);
});

test("bootstrap: repetir não duplica o usuário e invalida o link anterior", async () => {
  const { db, svc } = mk();
  const a = await ownerBootstrap(EMAIL);
  run(db, a.sql);
  const b = await ownerBootstrap(EMAIL);
  run(db, b.sql);
  assert.equal(users(db).length, 1);
  await assert.rejects(svc.resetPassword(a.token, PW), (e: any) => e.status === 400); // link velho morreu
  await svc.resetPassword(b.token, PW);
  assert.ok(await svc.login(EMAIL, PW));
});

test("bootstrap: reativa e promove usuário existente do mesmo e-mail (sem duplicar)", async () => {
  const { db } = mk();
  db.raw.exec(`INSERT INTO "User" (id, created_date, updated_date, email, role, disabled) VALUES ('x1', 'a', 'a', 'RubensCorteztrindade@gmail.com', 'user', 1)`);
  run(db, (await ownerBootstrap(EMAIL)).sql);
  const all = users(db);
  assert.equal(all.length, 1);
  assert.equal(all[0].id, "x1");
  assert.equal(all[0].role, "master");
  assert.equal(all[0].disabled, 0);
});

test("bootstrap: link expira em 7 dias e e-mail inválido é recusado", async () => {
  const { db, svc, clock } = mk();
  const b = await ownerBootstrap(EMAIL, { now: clock.t });
  run(db, b.sql);
  clock.t += 7 * 24 * 3600_000 + 1000;
  await assert.rejects(svc.resetPassword(b.token, PW), (e: any) => e.status === 400);
  for (const bad of ["", "x", "a@b", "a b@c.com", "'; DROP TABLE \"User\";--@x.com"]) await assert.rejects(ownerBootstrap(bad));
});

test("bootstrap: aspas no e-mail não quebram nem injetam SQL", async () => {
  const { db } = mk();
  const b = await ownerBootstrap("o'brien@clinica.com");
  run(db, b.sql);
  assert.equal(users(db)[0].email, "o'brien@clinica.com");
});
