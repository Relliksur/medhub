// Adaptador de testes: implementa a interface Db sobre o SQLite embutido do Node (node:sqlite).
// Roda as migrações reais de migrations/, então os testes usam o mesmo esquema do D1.
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Db, Stmt } from "../src/db.ts";

// Auditoria de custo: com SQL_AUDIT_FILE definido, cada consulta executada é registrada.
const AUDIT = process.env.SQL_AUDIT_FILE;
function audit(sql: string, params: unknown[]) {
  if (AUDIT && /^\s*(SELECT|UPDATE|DELETE)/i.test(sql)) fs.appendFileSync(AUDIT, JSON.stringify({ sql, params }) + "\n");
}

const migrationsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "migrations");

class NodeStmt implements Stmt {
  private db: DatabaseSync;
  readonly sql: string;
  readonly params: unknown[];
  constructor(db: DatabaseSync, sql: string, params: unknown[] = []) {
    this.db = db;
    this.sql = sql;
    this.params = params;
  }
  bind(...values: unknown[]): Stmt {
    return new NodeStmt(this.db, this.sql, values);
  }
  private args(): any[] {
    return this.params.map((p) => {
      if (p === undefined) throw new Error("parâmetro undefined");
      if (typeof p === "boolean") throw new Error("boolean não pode ser vinculado (use 0/1)");
      return p;
    });
  }
  async all<T>() {
    audit(this.sql, this.params);
    return { results: this.db.prepare(this.sql).all(...this.args()) as T[] };
  }
  async first<T>() {
    audit(this.sql, this.params);
    return (this.db.prepare(this.sql).get(...this.args()) as T | undefined) ?? null;
  }
  async run() {
    audit(this.sql, this.params);
    const r = this.db.prepare(this.sql).run(...this.args());
    return { meta: { changes: Number(r.changes) } };
  }
}

export class NodeDb implements Db {
  readonly raw: DatabaseSync;
  constructor() {
    this.raw = new DatabaseSync(":memory:");
    for (const f of fs.readdirSync(migrationsDir).filter((x) => x.endsWith(".sql")).sort()) {
      this.raw.exec(fs.readFileSync(path.join(migrationsDir, f), "utf8"));
    }
  }
  prepare(sql: string): Stmt {
    return new NodeStmt(this.raw, sql);
  }
  async batch(stmts: Stmt[]) {
    this.raw.exec("BEGIN");
    try {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      this.raw.exec("COMMIT");
      return out;
    } catch (e) {
      this.raw.exec("ROLLBACK");
      throw e;
    }
  }
}
