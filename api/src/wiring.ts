import type { Db } from "./db.ts";
import { AuthService, type AuthConfig } from "./auth.ts";
import { CloudflareEmailMailer, ResendMailer, UnconfiguredMailer, type CloudflareEmailBinding, type Mailer } from "./mailer.ts";
import { R2MediaStore, type MediaStore } from "./meta/media.ts";
import { ContinuumService } from "./continuum/service.ts";
import { serviceClient } from "./meta/service-client.ts";

export type Env = {
  DB: D1Database;
  // Bucket R2 de mídia. OPCIONAL e só existe depois que o bucket for criado (custo).
  MEDIA?: R2Bucket;
  // Binding nativo de e-mail (Cloudflare Email Service). OPCIONAL: só existe depois que o
  // domínio de MAIL_FROM for habilitado em Email Sending na conta (`wrangler email sending enable`).
  EMAIL?: CloudflareEmailBinding;
  // variáveis (wrangler.jsonc)
  APP_URL?: string; // endereço público do app, ex.: https://app.exemplo.com.br
  MFA_POLICY?: string; // "required" liga o 2º fator por e-mail
  ALLOW_SIGNUP?: string; // "false" fecha o cadastro por conta própria
  CONTINUUM_SIGNUP?: string; // "false" fecha o cadastro do Canvas Continuum
  MAIL_FROM?: string; // ex.: "RubroCRM <nao-responda@exemplo.com.br>"
  // segredos (wrangler secret put ...)
  AUTH_PEPPER?: string;
  SECRETS_KEY?: string; // chave que cifra os tokens da Meta no banco (≥ 32 caracteres, aleatória)
  RESEND_API_KEY?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
};

export function configFor(env: Env): AuthConfig {
  // Sem o pepper não há como proteger as senhas: falha fechado em vez de seguir sem segredo.
  if (!env.AUTH_PEPPER || env.AUTH_PEPPER.length < 24) throw new Error("AUTH_PEPPER não configurado");
  if (!env.APP_URL) throw new Error("APP_URL não configurado");
  return {
    pepper: env.AUTH_PEPPER,
    appUrl: env.APP_URL.replace(/\/+$/, ""),
    mfaPolicy: env.MFA_POLICY === "required" ? "required" : "off",
    allowSignup: env.ALLOW_SIGNUP !== "false",
    ...(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? { google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } } : {}),
  };
}

// `name` troca só o nome que aparece como remetente; o endereço é sempre o de MAIL_FROM.
function mailerFor(env: Env, name?: string): Mailer {
  if (!env.MAIL_FROM) return new UnconfiguredMailer();
  const from = name ? `${name} <${/<([^>]+)>/.exec(env.MAIL_FROM)?.[1] ?? env.MAIL_FROM}>` : env.MAIL_FROM;
  if (env.EMAIL) return new CloudflareEmailMailer(env.EMAIL, from);
  return env.RESEND_API_KEY ? new ResendMailer(env.RESEND_API_KEY, from) : new UnconfiguredMailer();
}

export function authFor(env: Env): AuthService {
  return new AuthService(env.DB as unknown as Db, mailerFor(env), configFor(env));
}

// Canvas Continuum: mesma infraestrutura, contas separadas. O pepper é derivado para que uma
// senha do Continuum nunca sirva como senha do CRM (nem o contrário).
export function continuumFor(env: Env): ContinuumService {
  const cfg = configFor(env);
  return new ContinuumService(env.DB as unknown as Db, mailerFor(env, "Continuum"), {
    pepper: `continuum|${cfg.pepper}`,
    url: `${cfg.appUrl}/continuum/`,
    allowSignup: env.CONTINUUM_SIGNUP !== "false",
  });
}

export const mediaStore = (env: Env): MediaStore | null => (env.MEDIA ? new R2MediaStore(env.MEDIA) : null);
export const mediaSecret = (env: Env) => `media|${configFor(env).pepper}`;

// Cliente de serviço (usado também pelo agendador): entidades sem RLS + mídia.
export function serviceFor(env: Env) {
  const cfg = configFor(env);
  // Sem SECRETS_KEY os tokens dos canais ficariam em texto simples: falha fechado.
  if (!env.SECRETS_KEY) throw new Error("SECRETS_KEY não configurada");
  return serviceClient(env.DB as unknown as Db, { store: mediaStore(env), appUrl: cfg.appUrl, secret: mediaSecret(env) }, { secretsKey: env.SECRETS_KEY });
}

