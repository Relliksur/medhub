import { Hono } from "hono";
import entities from "./generated/entities.json";

export type Env = {
  DB: D1Database;
};

const app = new Hono<{ Bindings: Env }>();

// Saúde do serviço: confere se o banco responde e lista as tabelas esperadas.
app.get("/api/health", async (c) => {
  const expected = Object.keys(entities);
  const { results } = await c.env.DB.prepare(
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name <> 'd1_migrations'",
  ).all<{ name: string }>();
  const present = new Set(results.map((r) => r.name));
  const missing = expected.filter((n) => !present.has(n));
  return c.json({
    ok: missing.length === 0,
    service: "medhub-api",
    entities: expected.length,
    missing,
  });
});

app.notFound((c) => c.json({ error: "not_found" }, 404));

export default app;
