import type { Context } from "hono";
import { getCookie } from "hono/cookie";
import type { Db } from "./db.ts";
import { createApp } from "./routes.ts";
import { SESSION_COOKIE } from "./auth-routes.ts";
import type { ServiceCtx } from "./meta/runtime.ts";
import { runScheduled } from "./scheduled.ts";
import { authFor, configFor, mediaSecret, mediaStore, serviceFor, type Env } from "./wiring.ts";

export type { Env };

const app = createApp<Env>({
  db: (env) => env.DB as unknown as Db,
  auth: authFor,
  functions: {
    ctx: (c: Context): ServiceCtx => {
      const env = c.env as Env;
      const auth = authFor(env);
      return {
        asServiceRole: serviceFor(env),
        appUrl: configFor(env).appUrl,
        auth: {
          // mesmo contrato do SDK antigo: lança erro se não houver sessão completa
          me: async () => {
            const info = await auth.sessionInfo(getCookie(c, SESSION_COOKIE));
            if (!info || info.mfaPending) throw new Error("401");
            const me = await auth.me(info.userId);
            if (!me) throw new Error("401");
            return me;
          },
        },
      };
    },
    media: (c: Context) => ({ store: mediaStore(c.env as Env), secret: mediaSecret(c.env as Env) }),
  },
});

export default {
  fetch: app.fetch,
  scheduled: (ev: ScheduledController, env: Env) => runScheduled(ev, env),
} satisfies ExportedHandler<Env>;
