// Rotas /api/auth/*. A sessão vai num cookie HttpOnly (o JavaScript da página não enxerga o
// token, então um XSS não consegue roubá-lo). Proteção contra CSRF: exige JSON, confere a
// origem da requisição e usa SameSite=Lax.
import type { Context, Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { AuthService } from "./auth.ts";
import { safePath } from "./auth.ts";
import { HttpError } from "./errors.ts";

export const SESSION_COOKIE = "medhub_session";
const OAUTH_COOKIE = "medhub_oauth";

type Rec = Record<string, any>;

function cookieOpts(c: Context, maxAgeSec: number) {
  return { httpOnly: true, secure: new URL(c.req.url).protocol === "https:", sameSite: "Lax" as const, path: "/", maxAge: maxAgeSec };
}

const ipOf = (c: Context) => c.req.header("cf-connecting-ip") ?? "";
const uaOf = (c: Context) => c.req.header("user-agent") ?? "";

// Barra requisições feitas por outro site em nome do usuário logado.
export function csrfGuard(c: Context): void {
  if (c.req.method === "GET" || c.req.method === "HEAD" || c.req.method === "OPTIONS") return;
  const origin = c.req.header("origin");
  if (origin) {
    let ok = false;
    try { ok = new URL(origin).host === new URL(c.req.url).host; } catch { /* inválida */ }
    if (!ok) throw new HttpError(403, "bad_origin", "Origem não permitida");
  } else {
    const site = c.req.header("sec-fetch-site");
    if (site && site !== "same-origin" && site !== "none") throw new HttpError(403, "bad_origin", "Origem não permitida");
  }
}

async function jsonBody(c: Context): Promise<Rec> {
  if (!(c.req.header("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    throw new HttpError(415, "json_required", "Content-Type deve ser application/json");
  }
  if (Number(c.req.header("content-length") ?? 0) > 20_000) throw new HttpError(413, "too_large", "Corpo grande demais");
  try {
    const b = await c.req.json();
    if (b === null || typeof b !== "object" || Array.isArray(b)) throw new Error();
    return b as Rec;
  } catch {
    throw new HttpError(400, "invalid_json", "JSON inválido");
  }
}

export function mountAuth<E extends object>(app: Hono<{ Bindings: E }>, svc: (c: Context) => AuthService, sessionDays = 30): void {
  const A = (c: Context) => svc(c);
  const setSession = (c: Context, token: string, pending = false) =>
    setCookie(c, SESSION_COOKIE, token, cookieOpts(c, pending ? 15 * 60 : sessionDays * 86400));

  // configuração pública (o front decide o que mostrar)
  app.get("/api/auth/config", (c) => {
    const a = A(c);
    return c.json({ google: !!a.cfg.google, mfa_policy: a.cfg.mfaPolicy, allow_signup: a.cfg.allowSignup });
  });

  app.post("/api/auth/register", async (c) => {
    csrfGuard(c);
    const b = await jsonBody(c);
    await A(c).register(b.email, b.password, ipOf(c));
    return c.json({ ok: true });
  });

  app.post("/api/auth/resend-otp", async (c) => {
    csrfGuard(c);
    const b = await jsonBody(c);
    await A(c).resendOtp(b.email, ipOf(c));
    return c.json({ ok: true });
  });

  app.post("/api/auth/verify-otp", async (c) => {
    csrfGuard(c);
    const b = await jsonBody(c);
    const { token } = await A(c).verifySignup(b.email, b.otpCode ?? b.code, { ip: ipOf(c), ua: uaOf(c) });
    setSession(c, token);
    return c.json({ ok: true });
  });

  app.post("/api/auth/login", async (c) => {
    csrfGuard(c);
    const b = await jsonBody(c);
    const r = await A(c).login(b.email, b.password, { ip: ipOf(c), ua: uaOf(c) });
    setSession(c, r.token, r.mfaRequired);
    return c.json({ ok: true, mfa_required: r.mfaRequired });
  });

  app.post("/api/auth/mfa/verify", async (c) => {
    csrfGuard(c);
    const b = await jsonBody(c);
    const token = await A(c).verifyMfa(getCookie(c, SESSION_COOKIE), b.code, ipOf(c));
    setSession(c, token);
    return c.json({ ok: true });
  });

  app.post("/api/auth/mfa/resend", async (c) => {
    csrfGuard(c);
    await A(c).resendMfa(getCookie(c, SESSION_COOKIE));
    return c.json({ ok: true });
  });

  app.post("/api/auth/logout", async (c) => {
    csrfGuard(c);
    await A(c).logout(getCookie(c, SESSION_COOKIE));
    deleteCookie(c, SESSION_COOKIE, { path: "/" });
    return c.json({ ok: true });
  });

  app.post("/api/auth/reset-password-request", async (c) => {
    csrfGuard(c);
    const b = await jsonBody(c);
    await A(c).resetPasswordRequest(b.email, ipOf(c));
    return c.json({ ok: true });
  });

  app.post("/api/auth/reset-password", async (c) => {
    csrfGuard(c);
    const b = await jsonBody(c);
    await A(c).resetPassword(b.resetToken ?? b.token, b.newPassword, ipOf(c));
    return c.json({ ok: true });
  });

  app.get("/api/auth/me", async (c) => {
    const a = A(c);
    const info = await a.sessionInfo(getCookie(c, SESSION_COOKIE));
    if (!info) throw new HttpError(401, "unauthenticated", "Faça login para continuar");
    if (info.mfaPending) throw new HttpError(401, "mfa_required", "Confirme o código enviado ao seu e-mail");
    const me = await a.me(info.userId);
    if (!me) throw new HttpError(401, "unauthenticated", "Faça login para continuar");
    return c.json(me);
  });

  app.post("/api/auth/me", async (c) => {
    csrfGuard(c);
    const a = A(c);
    const info = await a.sessionInfo(getCookie(c, SESSION_COOKIE));
    if (!info || info.mfaPending) throw new HttpError(401, "unauthenticated", "Faça login para continuar");
    const me = await a.updateMe(info.userId, await jsonBody(c));
    if (!me) throw new HttpError(401, "unauthenticated", "Faça login para continuar");
    return c.json(me);
  });

  app.post("/api/auth/invite", async (c) => {
    csrfGuard(c);
    const a = A(c);
    const actor = await a.userForSession(getCookie(c, SESSION_COOKIE));
    if (!actor) throw new HttpError(401, "unauthenticated", "Faça login para continuar");
    const b = await jsonBody(c);
    const r = await a.inviteUser(actor, b.email, b.role);
    return c.json({ ok: true, ...r });
  });

  // Login com Google: início (redireciona) e retorno.
  app.get("/api/auth/google/start", async (c) => {
    const { url, state } = await A(c).googleStart(c.req.query("returnTo"));
    setCookie(c, OAUTH_COOKIE, state, cookieOpts(c, 600));
    return c.redirect(url, 302);
  });

  app.get("/api/auth/google/callback", async (c) => {
    const a = A(c);
    const cookieState = getCookie(c, OAUTH_COOKIE);
    deleteCookie(c, OAUTH_COOKIE, { path: "/" });
    if (c.req.query("error")) return c.redirect("/login?error=google_denied", 302);
    try {
      const r = await a.googleCallback(c.req.query("code"), c.req.query("state"), cookieState, { ip: ipOf(c), ua: uaOf(c) });
      setSession(c, r.token, r.mfaRequired);
      return c.redirect(r.mfaRequired ? `/login?mfa=1&returnTo=${encodeURIComponent(safePath(r.returnTo))}` : safePath(r.returnTo), 302);
    } catch (e) {
      if (e instanceof HttpError) return c.redirect(`/login?error=${encodeURIComponent(e.code)}`, 302);
      throw e;
    }
  });
}
