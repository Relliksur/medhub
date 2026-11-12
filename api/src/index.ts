import type { Db } from "./db.ts";
import { createApp } from "./routes.ts";
import { AuthService, type AuthConfig } from "./auth.ts";
import { ResendMailer, UnconfiguredMailer } from "./mailer.ts";

export type Env = {
  DB: D1Database;
  // variáveis (wrangler.jsonc)
  APP_URL?: string; // endereço público do app, ex.: https://app.exemplo.com.br
  MFA_POLICY?: string; // "required" liga o 2º fator por e-mail
  ALLOW_SIGNUP?: string; // "false" fecha o cadastro por conta própria
  MAIL_FROM?: string; // ex.: "MedHub <nao-responda@exemplo.com.br>"
  // segredos (wrangler secret put ...)
  AUTH_PEPPER?: string;
  RESEND_API_KEY?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
};

function authFor(env: Env): AuthService {
  // Sem o pepper não há como proteger as senhas: falha fechado em vez de seguir sem segredo.
  if (!env.AUTH_PEPPER || env.AUTH_PEPPER.length < 24) throw new Error("AUTH_PEPPER não configurado");
  if (!env.APP_URL) throw new Error("APP_URL não configurado");
  const cfg: AuthConfig = {
    pepper: env.AUTH_PEPPER,
    appUrl: env.APP_URL.replace(/\/+$/, ""),
    mfaPolicy: env.MFA_POLICY === "required" ? "required" : "off",
    allowSignup: env.ALLOW_SIGNUP !== "false",
    ...(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? { google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } } : {}),
  };
  const mailer = env.RESEND_API_KEY && env.MAIL_FROM ? new ResendMailer(env.RESEND_API_KEY, env.MAIL_FROM) : new UnconfiguredMailer();
  return new AuthService(env.DB as unknown as Db, mailer, cfg);
}

const app = createApp<Env>({
  db: (env) => env.DB as unknown as Db,
  auth: authFor,
});

export default {
  fetch: app.fetch,
  // Uma vez por dia: apaga sessões/códigos vencidos (mantém o banco pequeno = leitura mais barata).
  async scheduled(_ev: ScheduledController, env: Env): Promise<void> {
    await authFor(env).cleanup();
  },
} satisfies ExportedHandler<Env>;
