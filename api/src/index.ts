import type { Db } from "./db.ts";
import { createApp } from "./routes.ts";
import { makeFunctionsDeps } from "./functions-deps.ts";
import { runScheduled } from "./scheduled.ts";
import { authFor, configFor, continuumFor, mediaSecret, mediaStore, serviceFor, type Env } from "./wiring.ts";

export type { Env };

const app = createApp<Env>({
  db: (env) => env.DB as unknown as Db,
  auth: authFor,
  continuum: continuumFor,
  functions: makeFunctionsDeps({
    auth: (c) => authFor(c.env as Env),
    service: (c) => serviceFor(c.env as Env),
    appUrl: (c) => configFor(c.env as Env).appUrl,
    media: (c) => ({ store: mediaStore(c.env as Env), secret: mediaSecret(c.env as Env) }),
  }),
});

export default {
  fetch: app.fetch,
  scheduled: (ev: ScheduledController, env: Env) => runScheduled(ev, env),
} satisfies ExportedHandler<Env>;
