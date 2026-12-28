// Rotas HTTP da API de dados. Espelham os métodos do SDK da Base44:
//   POST /api/entities/:entidade/:operacao   (corpo JSON)
// A autenticação é injetada (`authenticate`): quem devolve o Actor é a camada de login
// (fase 3). O papel de serviço nunca sai de uma requisição.
import { Hono, type Context } from "hono";
import type { Db } from "./db.ts";
import type { Actor } from "./actor.ts";
import { DataService } from "./data.ts";
import { META } from "./meta.ts";
import { HttpError, RateLimitError } from "./errors.ts";
import type { AuthService } from "./auth.ts";
import { SESSION_COOKIE, csrfGuard, mountAuth } from "./auth-routes.ts";
import { getCookie } from "hono/cookie";
import { mountFunctions, type FunctionsDeps } from "./meta/routes.ts";
import type { ContinuumService } from "./continuum/service.ts";
import { mountContinuum } from "./continuum/routes.ts";

export interface Deps<E extends object> {
  db: (env: E) => Db;
  // Serviço de autenticação. Com ele, as rotas /api/auth/* existem e, se `authenticate`
  // não for informado, o ator vem do cookie de sessão.
  auth?: (env: E) => AuthService;
  authenticate?: (c: Context<{ Bindings: E }>) => Promise<Actor | null>;
  // Funções portadas da Base44 (webhook da Meta, planilhas, lembretes, mídia).
  functions?: FunctionsDeps;
  // Canvas Continuum (planos de acompanhamento): contas e dados próprios, fora do CRM.
  continuum?: (env: E) => ContinuumService;
}

const MAX_BODY = 6 * 1024 * 1024;

export function createApp<E extends object>(deps: Deps<E>) {
  const app = new Hono<{ Bindings: E }>();

  const authenticate = async (c: Context<{ Bindings: E }>): Promise<Actor | null> => {
    if (deps.authenticate) return deps.authenticate(c);
    if (!deps.auth) return null;
    const user = await deps.auth(c.env).userForSession(getCookie(c, SESSION_COOKIE));
    return user ? { user } : null;
  };

  app.onError((err, c) => {
    if (err instanceof RateLimitError) {
      c.header("Retry-After", String(err.retryAfter));
      return c.json({ error: err.code, message: err.message }, 429);
    }
    if (err instanceof HttpError) return c.json({ error: err.code, message: err.message }, err.status as 400);
    console.error("erro inesperado:", err);
    return c.json({ error: "internal", message: "Erro interno" }, 500);
  });

  // Saúde do serviço: confere se o banco responde e se todas as tabelas esperadas existem.
  app.get("/api/health", async (c) => {
    const db = deps.db(c.env);
    const expected = Object.keys(META);
    const { results } = await db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name <> 'd1_migrations'")
      .all<{ name: string }>();
    const present = new Set(results.map((r) => r.name));
    const missing = expected.filter((n) => !present.has(n));
    return c.json({ ok: missing.length === 0, service: "rubro-crm-api", entities: expected.length, missing });
  });

  if (deps.functions) mountFunctions(app, deps.functions);
  if (deps.auth) mountAuth(app, (c) => deps.auth!((c as Context<{ Bindings: E }>).env));

  if (deps.continuum) mountContinuum(app, (c) => deps.continuum!((c as Context<{ Bindings: E }>).env));

  app.post("/api/entities/:entity/:op", async (c) => {
    csrfGuard(c);
    const actor = await authenticate(c);
    if (!actor) throw new HttpError(401, "unauthenticated", "Faça login para continuar");

    // exige JSON (barra formulários cross-site) e limita o tamanho
    if (!(c.req.header("content-type") ?? "").toLowerCase().startsWith("application/json")) {
      throw new HttpError(415, "json_required", "Content-Type deve ser application/json");
    }
    if (Number(c.req.header("content-length") ?? 0) > MAX_BODY) throw new HttpError(413, "too_large", "Corpo grande demais");
    let body: Record<string, any>;
    try {
      body = (await c.req.json()) ?? {};
    } catch {
      throw new HttpError(400, "invalid_json", "JSON inválido");
    }
    if (typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "invalid_json", "Corpo precisa ser um objeto");

    const svc = new DataService(deps.db(c.env));
    const entity = c.req.param("entity");
    switch (c.req.param("op")) {
      case "list":
      case "filter":
        return c.json(await svc.list(actor, entity, body));
      case "get":
        return c.json(await svc.get(actor, entity, String(body.id ?? "")));
      case "create":
        return c.json(await svc.create(actor, entity, body.data ?? {}));
      case "update":
        return c.json(await svc.update(actor, entity, String(body.id ?? ""), body.data ?? {}));
      case "delete":
        return c.json(await svc.remove(actor, entity, String(body.id ?? "")));
      case "bulkCreate":
        return c.json(await svc.bulkCreate(actor, entity, body.items));
      case "bulkUpdate":
        return c.json(await svc.bulkUpdate(actor, entity, body.items));
      case "updateMany":
        return c.json(await svc.updateMany(actor, entity, body.query, body.data ?? {}));
      case "changes":
        return c.json(await svc.changes(actor, entity, body));
      case "deleteMany":
        return c.json(await svc.deleteMany(actor, entity, body.query));
      default:
        throw new HttpError(404, "unknown_op", "Operação desconhecida");
    }
  });

  app.notFound((c) => c.json({ error: "not_found" }, 404));
  return app;
}
