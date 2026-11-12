// Monta as dependências das rotas /functions/* a partir de "construtores" (produção usa o
// ambiente do Cloudflare; os testes usam bancos e relógios de teste).
import type { Context } from "hono";
import { getCookie } from "hono/cookie";
import type { AuthService } from "./auth.ts";
import { SESSION_COOKIE } from "./auth-routes.ts";
import type { FunctionsDeps } from "./meta/routes.ts";
import type { MediaStore } from "./meta/media.ts";

export interface FunctionsBuild {
  auth: (c: Context) => AuthService;
  service: (c: Context) => any; // cliente de serviço (entidades + integrações)
  appUrl: (c: Context) => string;
  media: (c: Context) => { store: MediaStore | null; secret: string };
}

export function makeFunctionsDeps(p: FunctionsBuild): FunctionsDeps {
  return {
    ctx: (c) => {
      const auth = p.auth(c);
      return {
        asServiceRole: p.service(c),
        appUrl: p.appUrl(c),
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
    media: (c) => p.media(c),
  };
}
