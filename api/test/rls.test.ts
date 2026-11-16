import { test } from "node:test";
import assert from "node:assert/strict";
import { META, entityNames } from "../src/meta.ts";
import { evalRule, ruleToSql, quoteId, RuleError, type RlsUser, type Rule } from "../src/rls.ts";
import { NodeDb } from "./d1-node.ts";

const A = "clinicA", B = "clinicB", C = "clinicC";
const H1 = "hold1", H2 = "hold2";

const USERS: Record<string, RlsUser> = {
  master: { id: "m1", email: "m@x", role: "master", data: { clinic_ids: [], holding_id: null } },
  adminH1: { id: "u1", email: "e1@x", role: "admin", data: { clinic_ids: [A, B], holding_id: H1 } },
  userA: { id: "u2", email: "e2@x", role: "user", data: { clinic_ids: [A], holding_id: H1 } },
  userNone: { id: "u3", email: "e3@x", role: "user", data: { clinic_ids: [], holding_id: null } },
  noData: { id: "u4", email: "e4@x", role: "user", data: {} },
  outsider: { id: "u5", email: "e5@x", role: "admin", data: { clinic_ids: [C], holding_id: H2 } },
};

// Valores possíveis por coluna (inclui null = campo vazio).
const POOL: Record<string, unknown[]> = {
  clinic_id: [A, B, C, null],
  holding_id: [H1, H2, null],
  user_id: ["u1", "u2", null],
  email: ["e1@x", "e2@x", null],
  organization_id: [A, B, null],
  master_user_id: ["u1", "m1", null],
  id: [H1, H2, "outro"],
};

function referencedColumns(rule: unknown): string[] {
  const s = JSON.stringify(rule);
  return Object.keys(POOL).filter((c) => (c === "id" ? s.includes('"id"') : s.includes(`"data.${c}"`)));
}

function* combos(cols: string[]): Generator<Record<string, unknown>> {
  if (cols.length === 0) { yield {}; return; }
  const [first, ...rest] = cols;
  for (const v of POOL[first]) for (const r of combos(rest)) yield { [first]: v, ...r };
}

test("paridade: evalRule (memória) == ruleToSql (SQL) em todas as regras de todas as entidades", async () => {
  const db = new NodeDb();
  let checks = 0;
  for (const entity of entityNames()) {
    const rls = META[entity].rls as Record<string, Rule> | null;
    if (!rls) continue;
    for (const [op, rule] of Object.entries(rls)) {
      const cols = referencedColumns(rule).filter((c) => c === "id" || c in META[entity].fields);
      for (const rec of combos(cols)) {
        // grava o registro de verdade na tabela da entidade
        const id = typeof rec.id === "string" ? (rec.id as string) : "rec1";
        const row: Record<string, unknown> = { ...rec, id, created_date: "2026-01-01", updated_date: "2026-01-01" };
        const names = Object.keys(row);
        db.raw.prepare(`INSERT INTO ${quoteId(entity)} (${names.map(quoteId).join(",")}) VALUES (${names.map(() => "?").join(",")})`).run(...(names.map((n) => row[n]) as any[]));
        for (const [uname, user] of Object.entries(USERS)) {
          const mem = evalRule(rule, user, row);
          const sql = ruleToSql(rule, user, entity);
          let viaSql: boolean;
          if (sql.kind === "true") viaSql = true;
          else if (sql.kind === "false") viaSql = false;
          else viaSql = db.raw.prepare(`SELECT 1 FROM ${quoteId(entity)} WHERE id = ? AND (${sql.sql})`).get(id, ...(sql.params as any[])) !== undefined;
          assert.equal(viaSql, mem, `${entity}.${op} user=${uname} rec=${JSON.stringify(rec)}`);
          checks++;
        }
        db.raw.prepare(`DELETE FROM ${quoteId(entity)} WHERE id = ?`).run(id);
      }
    }
  }
  assert.ok(checks > 3000, `poucos casos verificados: ${checks}`);
  console.log(`  ${checks} combinações regra×usuário×registro conferidas`);
});

test("falha fechado: campo vazio nunca casa com usuário sem holding/clinicas", () => {
  const rule: Rule = { "data.holding_id": "{{user.data.holding_id}}" };
  assert.equal(evalRule(rule, USERS.userNone, { holding_id: null }), false);
  assert.equal(evalRule(rule, USERS.userNone, {}), false);
  assert.equal(evalRule(rule, USERS.noData, { holding_id: undefined }), false);
  const inRule: Rule = { "data.clinic_id": { $in: "{{user.data.clinic_ids}}" } };
  assert.equal(evalRule(inRule, USERS.userNone, { clinic_id: null }), false);
  assert.equal(evalRule(inRule, USERS.noData, { clinic_id: A }), false);
  assert.equal(ruleToSql(inRule, USERS.userNone, "Contact").kind, "false");
  assert.equal(ruleToSql(inRule, USERS.noData, "Contact").kind, "false");
});

test("falha fechado: regras malformadas ou desconhecidas lançam erro", () => {
  const u = USERS.adminH1;
  assert.throws(() => evalRule({}, u, {}), RuleError);
  assert.throws(() => evalRule({ $or: [] }, u, {}), RuleError);
  assert.throws(() => evalRule({ "data.x": { $regex: "a" } }, u, { x: "a" }), RuleError);
  assert.throws(() => evalRule({ "data.x": "{{secrets.token}}" }, u, { x: "a" }), RuleError);
  assert.throws(() => evalRule({ campo_solto: 1 }, u, {}), RuleError);
  assert.throws(() => ruleToSql({ "data.nao_existe": "x" }, u, "Contact"), RuleError);
});

test("master vira SQL sem restrição; usuário comum com muitas clínicas usa um só parâmetro", () => {
  const rule = META.Contact.rls!.read as Rule;
  assert.equal(ruleToSql(rule, USERS.master, "Contact").kind, "true");
  const big: RlsUser = { ...USERS.userA, data: { clinic_ids: Array.from({ length: 500 }, (_, i) => `c${i}`), holding_id: H1 } };
  const sql = ruleToSql(rule, big, "Contact");
  assert.equal(sql.kind, "expr");
  if (sql.kind === "expr") assert.equal(sql.params.length, 1); // limite do D1: 100 parâmetros por consulta
});

test("todas as regras das 39 entidades com RLS são compiláveis", () => {
  let n = 0;
  for (const entity of entityNames()) {
    const rls = META[entity].rls as Record<string, Rule> | null;
    if (!rls) continue;
    for (const rule of Object.values(rls)) {
      for (const u of Object.values(USERS)) ruleToSql(rule, u, entity);
      n++;
    }
  }
  assert.equal(n, 39 * 4);
});
