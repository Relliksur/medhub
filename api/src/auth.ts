// Autenticação: cadastro com código por e-mail, login, 2º fator por e-mail, redefinição de
// senha, convites, login com Google e sessões.
//
// Princípios: nada de enumeração de contas (respostas iguais para e-mail existente ou não),
// tudo que é segredo é guardado só como hash, códigos/links valem uma única vez, tentativas
// são limitadas, e redefinir a senha derruba todas as sessões.
//
// Custo: poucas escritas no D1 (last_seen só a cada 10 min; limites só nos endpoints sensíveis).
import type { Db } from "./db.ts";
import type { Mailer } from "./mailer.ts";
import { tpl } from "./mailer.ts";
import { HttpError, RateLimitError, forbidden } from "./errors.ts";
import { newId } from "./data.ts";
import { loadRlsUser } from "./access.ts";
import type { RlsUser } from "./rls.ts";
import { hashPassword, hmacHex, randomDigits, randomToken, safeEqual, sha256Hex, verifyPassword } from "./crypto.ts";
import { GOOGLE_AUTH_URL, GOOGLE_TOKEN_URL, verifyGoogleIdToken } from "./google.ts";

type Rec = Record<string, unknown>;

export interface AuthConfig {
  pepper: string; // segredo do servidor (nunca no banco)
  appUrl: string; // ex.: https://app.exemplo.com.br
  mfaPolicy: "off" | "required";
  allowSignup: boolean;
  google?: { clientId: string; clientSecret: string };
  sessionDays?: number;
  now?: () => number;
  fetchFn?: typeof fetch;
}

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const LAST_SEEN_EVERY = 10 * MIN;

const COMMON_PASSWORDS = new Set([
  "12345678", "123456789", "1234567890", "password", "password1", "senha123", "senha1234", "qwertyui",
  "qwerty123", "abc12345", "11111111", "00000000", "iloveyou", "admin123", "medhub123", "mudar123",
]);

export const normEmail = (e: unknown): string => {
  const s = typeof e === "string" ? e.trim().toLowerCase() : "";
  if (s.length < 5 || s.length > 254 || !/^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/.test(s)) {
    throw new HttpError(400, "invalid_email", "E-mail inválido");
  }
  return s;
};

export function checkPassword(password: unknown, email?: string): string {
  if (typeof password !== "string" || password.length < 8) throw new HttpError(400, "weak_password", "A senha precisa ter pelo menos 8 caracteres");
  if (password.length > 128) throw new HttpError(400, "weak_password", "A senha pode ter no máximo 128 caracteres");
  if (COMMON_PASSWORDS.has(password.toLowerCase()) || /^(.)\1+$/.test(password)) throw new HttpError(400, "weak_password", "Escolha uma senha menos previsível");
  if (email && password.toLowerCase() === email.toLowerCase()) throw new HttpError(400, "weak_password", "A senha não pode ser igual ao e-mail");
  return password;
}

// Só caminhos internos do próprio app (evita redirecionamento para sites de terceiros).
export function safePath(p: unknown): string {
  if (typeof p !== "string" || !p.startsWith("/") || p.startsWith("//") || p.includes("\\") || p.length > 500 || /[\r\n]/.test(p)) return "/";
  return p;
}

export class AuthService {
  readonly db: Db;
  readonly mailer: Mailer;
  readonly cfg: AuthConfig;
  private dummyHash: Promise<string> | null = null;

  constructor(db: Db, mailer: Mailer, cfg: AuthConfig) {
    this.db = db;
    this.mailer = mailer;
    this.cfg = cfg;
  }

  private now(): number {
    return this.cfg.now ? this.cfg.now() : Date.now();
  }
  private iso(): string {
    return new Date(this.now()).toISOString();
  }
  private fetchFn(): typeof fetch {
    return this.cfg.fetchFn ?? fetch;
  }

  // ---------- limites de tentativa ----------
  // Contador atômico em uma única instrução. Conta também as tentativas bloqueadas.
  private async hit(key: string, max: number, windowMs: number): Promise<void> {
    const t = this.now();
    const row = await this.db
      .prepare(
        `INSERT INTO auth_rate (key, count, reset_at) VALUES (?, 1, ?)
         ON CONFLICT(key) DO UPDATE SET
           count = CASE WHEN reset_at <= ? THEN 1 ELSE count + 1 END,
           reset_at = CASE WHEN reset_at <= ? THEN ? ELSE reset_at END
         RETURNING count, reset_at`,
      )
      .bind(key, t + windowMs, t, t, t + windowMs)
      .first<{ count: number; reset_at: number }>();
    if (row && row.count > max) throw new RateLimitError(Math.max(1, Math.ceil((row.reset_at - t) / 1000)));
  }
  private async clearHits(key: string): Promise<void> {
    await this.db.prepare(`DELETE FROM auth_rate WHERE key = ?`).bind(key).run();
  }

  // ---------- usuários ----------
  private async userByEmail(email: string): Promise<Rec | null> {
    return this.db.prepare(`SELECT * FROM "User" WHERE lower(email) = ?`).bind(email).first<Rec>();
  }
  private async hasCredential(userId: string): Promise<boolean> {
    return (await this.db.prepare(`SELECT 1 AS x FROM auth_credential WHERE user_id = ?`).bind(userId).first()) !== null;
  }
  private async createUser(email: string, role = "user", fullName?: string): Promise<Rec> {
    const id = newId();
    const now = this.iso();
    await this.db
      .prepare(`INSERT INTO "User" (id, created_date, updated_date, email, role, full_name) VALUES (?, ?, ?, ?, ?, ?)`)
      .bind(id, now, now, email, role, fullName ?? null)
      .run();
    return { id, email, role, full_name: fullName ?? null };
  }
  private async setPassword(userId: string, hash: string): Promise<void> {
    const t = this.now();
    await this.db
      .prepare(
        `INSERT INTO auth_credential (user_id, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET password_hash = excluded.password_hash, updated_at = excluded.updated_at`,
      )
      .bind(userId, hash, t, t)
      .run();
  }

  private async send(to: string, m: { subject: string; text: string }): Promise<void> {
    try {
      await this.mailer.send({ to, ...m });
    } catch (e) {
      console.error("falha ao enviar e-mail:", (e as Error).message);
      throw new HttpError(503, "mail_unavailable", "Não foi possível enviar o e-mail agora. Tente novamente em instantes.");
    }
  }

  // ---------- códigos e links de uso único ----------
  private async otpHash(purpose: string, email: string, code: string): Promise<string> {
    return hmacHex(this.cfg.pepper, `${purpose}:${email}:${code}`);
  }

  private async issueOtp(purpose: string, email: string, userId: string | null, ttlMs: number, meta?: Rec): Promise<string> {
    const t = this.now();
    await this.db.prepare(`UPDATE auth_code SET consumed_at = ? WHERE purpose = ? AND email = ? AND consumed_at IS NULL`).bind(t, purpose, email).run();
    const code = randomDigits(6);
    await this.db
      .prepare(`INSERT INTO auth_code (id, purpose, email, user_id, code_hash, expires_at, created_at, meta) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(newId(), purpose, email, userId, await this.otpHash(purpose, email, code), t + ttlMs, t, meta ? JSON.stringify(meta) : null)
      .run();
    return code;
  }

  private async consumeOtp(purpose: string, email: string, code: unknown): Promise<Rec> {
    const invalid = new HttpError(400, "invalid_code", "Código inválido ou expirado");
    if (typeof code !== "string" || !/^\d{6}$/.test(code.trim())) throw invalid;
    const t = this.now();
    const row = await this.db
      .prepare(`SELECT * FROM auth_code WHERE purpose = ? AND email = ? AND consumed_at IS NULL ORDER BY created_at DESC LIMIT 1`)
      .bind(purpose, email)
      .first<Rec>();
    if (!row || (row.expires_at as number) <= t) throw invalid;
    // conta a tentativa ANTES de comparar (atômico); depois do limite o código morre
    const bumped = await this.db
      .prepare(`UPDATE auth_code SET attempts = attempts + 1 WHERE id = ? AND attempts < max_attempts`)
      .bind(row.id)
      .run();
    if (bumped.meta.changes !== 1) throw invalid;
    if (!safeEqual(await this.otpHash(purpose, email, code.trim()), String(row.code_hash))) throw invalid;
    const used = await this.db.prepare(`UPDATE auth_code SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL`).bind(t, row.id).run();
    if (used.meta.changes !== 1) throw invalid; // corrida: outro pedido já usou
    return row;
  }

  // Link com token aleatório (redefinição e convite). Só o hash fica no banco.
  private async issueToken(purpose: "reset" | "invite", email: string, userId: string, ttlMs: number): Promise<string> {
    const t = this.now();
    await this.db.prepare(`UPDATE auth_code SET consumed_at = ? WHERE purpose IN ('reset','invite') AND user_id = ? AND consumed_at IS NULL`).bind(t, userId).run();
    const token = randomToken(32);
    await this.db
      .prepare(`INSERT INTO auth_code (id, purpose, email, user_id, code_hash, max_attempts, expires_at, created_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)`)
      .bind(newId(), purpose, email, userId, await sha256Hex(token), t + ttlMs, t)
      .run();
    return token;
  }

  // ---------- sessões ----------
  async createSession(userId: string, opts: { mfaPending?: boolean; ip?: string; ua?: string } = {}): Promise<string> {
    const t = this.now();
    const token = randomToken(32);
    const ttl = (this.cfg.sessionDays ?? 30) * DAY;
    await this.db
      .prepare(`INSERT INTO auth_session (id, user_id, created_at, expires_at, last_seen_at, mfa_pending, ip, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(await sha256Hex(token), userId, t, t + (opts.mfaPending ? 15 * MIN : ttl), t, opts.mfaPending ? 1 : 0, opts.ip?.slice(0, 64) ?? null, opts.ua?.slice(0, 200) ?? null)
      .run();
    return token;
  }

  async sessionInfo(token: string | undefined): Promise<{ userId: string; mfaPending: boolean } | null> {
    if (!token || token.length < 20 || token.length > 200) return null;
    const id = await sha256Hex(token);
    const s = await this.db.prepare(`SELECT * FROM auth_session WHERE id = ?`).bind(id).first<Rec>();
    const t = this.now();
    if (!s || (s.expires_at as number) <= t) return null;
    const pending = s.mfa_pending === 1;
    // renova (deslizante) e registra último uso, no máximo a cada 10 min: poupa escritas
    if (!pending && t - (s.last_seen_at as number) > LAST_SEEN_EVERY) {
      await this.db.prepare(`UPDATE auth_session SET last_seen_at = ?, expires_at = ? WHERE id = ?`).bind(t, t + (this.cfg.sessionDays ?? 30) * DAY, id).run();
    }
    return { userId: String(s.user_id), mfaPending: pending };
  }

  // Ator autenticado (sessão completa, usuário ativo) com acesso calculado no servidor.
  async userForSession(token: string | undefined): Promise<RlsUser | null> {
    const s = await this.sessionInfo(token);
    if (!s || s.mfaPending) return null;
    return loadRlsUser(this.db, s.userId);
  }

  async logout(token: string | undefined): Promise<void> {
    if (!token) return;
    await this.db.prepare(`DELETE FROM auth_session WHERE id = ?`).bind(await sha256Hex(token)).run();
  }
  private async revokeAll(userId: string): Promise<void> {
    await this.db.prepare(`DELETE FROM auth_session WHERE user_id = ?`).bind(userId).run();
  }

  // Limpeza periódica (chamada pelo cron diário): evita o banco crescer à toa.
  async cleanup(): Promise<void> {
    const t = this.now();
    await this.db.batch([
      this.db.prepare(`DELETE FROM auth_session WHERE expires_at <= ?`).bind(t),
      this.db.prepare(`DELETE FROM auth_code WHERE expires_at <= ? OR consumed_at IS NOT NULL AND consumed_at <= ?`).bind(t - DAY, t - DAY),
      this.db.prepare(`DELETE FROM auth_rate WHERE reset_at <= ?`).bind(t),
    ]);
  }

  // ---------- cadastro ----------
  async register(emailRaw: unknown, password: unknown, ip = ""): Promise<void> {
    const email = normEmail(emailRaw);
    checkPassword(password, email);
    await this.hit(`reg:ip:${ip}`, 15, HOUR);
    await this.hit(`mail:${email}`, 5, HOUR);
    const existing = await this.userByEmail(email);
    if (!existing && !this.cfg.allowSignup) throw new HttpError(403, "signup_disabled", "Cadastro por conta própria está desativado. Peça um convite.");
    if (existing?.disabled === 1) return; // resposta igual, sem e-mail
    if (existing && (await this.hasCredential(String(existing.id)))) {
      await this.send(email, tpl.alreadyRegistered(`${this.cfg.appUrl}/forgot-password`));
      return;
    }
    // só gravamos o usuário/senha DEPOIS de o código ser confirmado
    const hash = await hashPassword(password as string, this.cfg.pepper);
    const code = await this.issueOtp("signup", email, existing ? String(existing.id) : null, 10 * MIN, { password_hash: hash });
    await this.send(email, tpl.signupCode(code));
  }

  async resendOtp(emailRaw: unknown, ip = ""): Promise<void> {
    const email = normEmail(emailRaw);
    await this.hit(`reg:ip:${ip}`, 15, HOUR);
    await this.hit(`mail:${email}`, 5, HOUR);
    const row = await this.db
      .prepare(`SELECT meta, user_id FROM auth_code WHERE purpose = 'signup' AND email = ? ORDER BY created_at DESC LIMIT 1`)
      .bind(email)
      .first<Rec>();
    if (!row || !row.meta) return; // sem cadastro pendente: resposta igual, sem e-mail
    const meta = JSON.parse(String(row.meta));
    const code = await this.issueOtp("signup", email, (row.user_id as string | null) ?? null, 10 * MIN, meta);
    await this.send(email, tpl.signupCode(code));
  }

  async verifySignup(emailRaw: unknown, code: unknown, ctx: { ip?: string; ua?: string } = {}): Promise<{ token: string; userId: string }> {
    const email = normEmail(emailRaw);
    await this.hit(`otp:ip:${ctx.ip ?? ""}`, 30, 15 * MIN);
    const row = await this.consumeOtp("signup", email, code);
    const meta = JSON.parse(String(row.meta ?? "{}")) as { password_hash?: string };
    if (!meta.password_hash) throw new HttpError(400, "invalid_code", "Código inválido ou expirado");
    let user = await this.userByEmail(email);
    if (user?.disabled === 1) throw new HttpError(400, "invalid_code", "Código inválido ou expirado");
    if (!user) {
      if (!this.cfg.allowSignup) throw new HttpError(403, "signup_disabled", "Cadastro por conta própria está desativado.");
      user = await this.createUser(email);
    }
    await this.setPassword(String(user.id), meta.password_hash);
    // e-mail comprovado: entra direto (o 2º fator só vale para logins futuros)
    return { token: await this.createSession(String(user.id), ctx), userId: String(user.id) };
  }

  // ---------- login ----------
  private dummy(): Promise<string> {
    // hash de uma senha qualquer, para gastar o mesmo tempo quando o e-mail não existe
    return (this.dummyHash ??= hashPassword("senha-inexistente-" + randomToken(8), this.cfg.pepper));
  }

  async login(emailRaw: unknown, password: unknown, ctx: { ip?: string; ua?: string } = {}): Promise<{ token: string; mfaRequired: boolean }> {
    const fail = new HttpError(401, "invalid_credentials", "E-mail ou senha inválidos");
    let email: string;
    try {
      email = normEmail(emailRaw);
    } catch {
      throw fail;
    }
    if (typeof password !== "string" || password.length === 0 || password.length > 128) throw fail;
    await this.hit(`login:ip:${ctx.ip ?? ""}`, 60, 15 * MIN);
    await this.hit(`login:e:${email}`, 8, 15 * MIN);

    const user = await this.userByEmail(email);
    const cred = user ? await this.db.prepare(`SELECT password_hash FROM auth_credential WHERE user_id = ?`).bind(user.id).first<{ password_hash: string }>() : null;
    const v = await verifyPassword(password, cred?.password_hash ?? (await this.dummy()), this.cfg.pepper);
    if (!user || !cred || !v.ok || user.disabled === 1) throw fail;

    if (v.needsRehash) await this.setPassword(String(user.id), await hashPassword(password, this.cfg.pepper));
    await this.clearHits(`login:e:${email}`);
    return this.startSession(user, ctx);
  }

  // Cria a sessão; com política de 2º fator, a sessão nasce "pendente" e um código é enviado.
  private async startSession(user: Rec, ctx: { ip?: string; ua?: string }): Promise<{ token: string; mfaRequired: boolean }> {
    if (this.cfg.mfaPolicy === "required") {
      const email = String(user.email).toLowerCase();
      await this.hit(`mail:${email}`, 8, HOUR);
      const code = await this.issueOtp("login_mfa", email, String(user.id), 10 * MIN);
      await this.send(email, tpl.mfaCode(code));
      return { token: await this.createSession(String(user.id), { ...ctx, mfaPending: true }), mfaRequired: true };
    }
    return { token: await this.createSession(String(user.id), ctx), mfaRequired: false };
  }

  async verifyMfa(pendingToken: string | undefined, code: unknown, ip = ""): Promise<string> {
    const s = await this.sessionInfo(pendingToken);
    if (!s || !s.mfaPending) throw new HttpError(401, "unauthenticated", "Faça login para continuar");
    await this.hit(`otp:ip:${ip}`, 30, 15 * MIN);
    const user = await this.db.prepare(`SELECT * FROM "User" WHERE id = ?`).bind(s.userId).first<Rec>();
    if (!user || user.disabled === 1) throw new HttpError(401, "unauthenticated", "Faça login para continuar");
    await this.consumeOtp("login_mfa", String(user.email).toLowerCase(), code);
    // troca o token: o da etapa pendente deixa de existir
    await this.logout(pendingToken);
    return this.createSession(s.userId);
  }

  async resendMfa(pendingToken: string | undefined): Promise<void> {
    const s = await this.sessionInfo(pendingToken);
    if (!s || !s.mfaPending) throw new HttpError(401, "unauthenticated", "Faça login para continuar");
    const user = await this.db.prepare(`SELECT * FROM "User" WHERE id = ?`).bind(s.userId).first<Rec>();
    if (!user) return;
    const email = String(user.email).toLowerCase();
    await this.hit(`mail:${email}`, 8, HOUR);
    await this.send(email, tpl.mfaCode(await this.issueOtp("login_mfa", email, String(user.id), 10 * MIN)));
  }

  // ---------- redefinição de senha ----------
  async resetPasswordRequest(emailRaw: unknown, ip = ""): Promise<void> {
    const email = normEmail(emailRaw);
    await this.hit(`reset:ip:${ip}`, 20, HOUR);
    await this.hit(`mail:${email}`, 5, HOUR);
    const user = await this.userByEmail(email);
    if (!user || user.disabled === 1) return; // resposta igual
    const token = await this.issueToken("reset", email, String(user.id), HOUR);
    await this.send(email, tpl.reset(`${this.cfg.appUrl}/reset-password?token=${encodeURIComponent(token)}`));
  }

  async resetPassword(tokenRaw: unknown, newPassword: unknown, ip = ""): Promise<void> {
    const invalid = new HttpError(400, "invalid_token", "Link inválido ou expirado. Peça um novo.");
    if (typeof tokenRaw !== "string" || tokenRaw.length < 20 || tokenRaw.length > 200) throw invalid;
    await this.hit(`resetpw:ip:${ip}`, 20, 15 * MIN);
    const hash = await sha256Hex(tokenRaw);
    const row = await this.db
      .prepare(`SELECT * FROM auth_code WHERE code_hash = ? AND purpose IN ('reset','invite') AND consumed_at IS NULL`)
      .bind(hash)
      .first<Rec>();
    const t = this.now();
    if (!row || (row.expires_at as number) <= t) throw invalid;
    const user = await this.db.prepare(`SELECT * FROM "User" WHERE id = ?`).bind(row.user_id).first<Rec>();
    if (!user || user.disabled === 1) throw invalid;
    checkPassword(newPassword, String(user.email)); // valida ANTES de gastar o link
    const used = await this.db.prepare(`UPDATE auth_code SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL`).bind(t, row.id).run();
    if (used.meta.changes !== 1) throw invalid;
    await this.setPassword(String(user.id), await hashPassword(newPassword as string, this.cfg.pepper));
    await this.revokeAll(String(user.id)); // quem tinha a senha antiga é desconectado
    await this.clearHits(`login:e:${String(user.email).toLowerCase()}`);
  }

  // ---------- convites ----------
  async inviteUser(actor: RlsUser, emailRaw: unknown, roleRaw: unknown): Promise<{ already_active: boolean }> {
    if (actor.role !== "master" && actor.role !== "admin") throw forbidden("Só administradores podem convidar");
    const email = normEmail(emailRaw);
    const role = roleRaw === "admin" ? "admin" : "user"; // ninguém convida master
    await this.hit(`invite:${actor.id}`, 60, HOUR);
    let user = await this.userByEmail(email);
    if (user?.disabled === 1) throw new HttpError(409, "user_disabled", "Este usuário está desativado");
    if (!user) {
      user = await this.createUser(email, role); // papel só é definido para conta NOVA
      // já nasce ligado à holding de quem convidou: assim os admins dela enxergam o nome do
      // convidado na tela de Equipe antes do primeiro login (a leitura de User depende desse campo)
      if (actor.role !== "master" && actor.data.holding_id) {
        await this.db.prepare(`UPDATE "User" SET holding_id = ? WHERE id = ? AND holding_id IS NULL`).bind(actor.data.holding_id, user.id).run();
      }
    }
    if (await this.hasCredential(String(user.id))) return { already_active: true };
    const token = await this.issueToken("invite", email, String(user.id), 7 * DAY);
    const who = String(actor.data.display_name || actor.email);
    await this.send(email, tpl.invite(`${this.cfg.appUrl}/reset-password?token=${encodeURIComponent(token)}`, who));
    return { already_active: false };
  }

  // ---------- perfil ----------
  async me(userId: string): Promise<Rec | null> {
    const u = await loadRlsUser(this.db, userId);
    if (!u) return null;
    const row = await this.db.prepare(`SELECT * FROM "User" WHERE id = ?`).bind(userId).first<Rec>();
    if (!row) return null;
    const data = { display_name: row.display_name ?? undefined, phone: row.phone ?? undefined, holding_id: u.data.holding_id ?? undefined, clinic_ids: u.data.clinic_ids ?? [] };
    return {
      id: row.id, email: row.email, full_name: row.full_name ?? undefined, role: row.role ?? "user",
      display_name: data.display_name, phone: data.phone, holding_id: data.holding_id, clinic_ids: data.clinic_ids,
      created_date: row.created_date, data,
    };
  }

  // O cliente só altera nome e telefone. Papel, holding e clínicas NUNCA vêm do cliente.
  async updateMe(userId: string, body: Rec): Promise<Rec | null> {
    const sets: string[] = [];
    const vals: unknown[] = [];
    const take = (key: "display_name" | "phone", max: number) => {
      if (!(key in body)) return;
      const v = body[key];
      if (v !== null && typeof v !== "string") throw new HttpError(422, "invalid_value", `Campo "${key}" precisa ser texto`);
      const s = typeof v === "string" ? v.trim().slice(0, max) : null;
      sets.push(`${key} = ?`);
      vals.push(s || null);
    };
    take("display_name", 120);
    take("phone", 40);
    if (sets.length > 0) {
      await this.db.prepare(`UPDATE "User" SET ${sets.join(", ")}, updated_date = ? WHERE id = ?`).bind(...vals, this.iso(), userId).run();
    }
    return this.me(userId);
  }

  // ---------- Google ----------
  async googleStart(returnTo: unknown): Promise<{ url: string; state: string }> {
    const g = this.cfg.google;
    if (!g) throw new HttpError(501, "google_not_configured", "Login com Google não está configurado");
    const state = randomToken(24);
    const nonce = randomToken(24);
    const verifier = randomToken(48);
    const challenge = await sha256B64(verifier);
    const t = this.now();
    await this.db
      .prepare(`INSERT INTO auth_code (id, purpose, code_hash, max_attempts, expires_at, created_at, meta) VALUES (?, 'oauth', ?, 1, ?, ?, ?)`)
      .bind(newId(), await sha256Hex(state), t + 10 * MIN, t, JSON.stringify({ nonce, verifier, returnTo: safePath(returnTo) }))
      .run();
    const q = new URLSearchParams({
      client_id: g.clientId, redirect_uri: `${this.cfg.appUrl}/api/auth/google/callback`, response_type: "code",
      scope: "openid email profile", state, nonce, code_challenge: challenge, code_challenge_method: "S256", prompt: "select_account",
    });
    return { url: `${GOOGLE_AUTH_URL}?${q}`, state };
  }

  async googleCallback(code: unknown, state: unknown, cookieState: string | undefined, ctx: { ip?: string; ua?: string } = {}): Promise<{ token: string; mfaRequired: boolean; returnTo: string }> {
    const g = this.cfg.google;
    if (!g) throw new HttpError(501, "google_not_configured", "Login com Google não está configurado");
    const bad = new HttpError(400, "invalid_oauth_state", "Sessão de login expirada. Tente de novo.");
    if (typeof code !== "string" || typeof state !== "string" || !cookieState || !safeEqual(state, cookieState)) throw bad;
    await this.hit(`otp:ip:${ctx.ip ?? ""}`, 30, 15 * MIN);
    const t = this.now();
    const row = await this.db
      .prepare(`SELECT * FROM auth_code WHERE code_hash = ? AND purpose = 'oauth' AND consumed_at IS NULL`)
      .bind(await sha256Hex(state))
      .first<Rec>();
    if (!row || (row.expires_at as number) <= t) throw bad;
    const used = await this.db.prepare(`UPDATE auth_code SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL`).bind(t, row.id).run();
    if (used.meta.changes !== 1) throw bad;
    const meta = JSON.parse(String(row.meta)) as { nonce: string; verifier: string; returnTo: string };

    const res = await this.fetchFn()(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code, client_id: g.clientId, client_secret: g.clientSecret, redirect_uri: `${this.cfg.appUrl}/api/auth/google/callback`,
        grant_type: "authorization_code", code_verifier: meta.verifier,
      }),
    });
    if (!res.ok) throw new HttpError(401, "google_exchange_failed", "O Google recusou o login. Tente de novo.");
    const tok = (await res.json()) as { id_token?: string };
    if (!tok.id_token) throw new HttpError(401, "google_exchange_failed", "O Google recusou o login. Tente de novo.");
    const claims = await verifyGoogleIdToken(tok.id_token, { clientId: g.clientId, nonce: meta.nonce, nowMs: t, fetchFn: this.fetchFn() });

    const email = normEmail(claims.email);
    const ident = await this.db.prepare(`SELECT user_id FROM auth_identity WHERE provider = 'google' AND subject = ?`).bind(claims.sub).first<{ user_id: string }>();
    let user: Rec | null = ident ? await this.db.prepare(`SELECT * FROM "User" WHERE id = ?`).bind(ident.user_id).first<Rec>() : null;
    if (!user) {
      user = await this.userByEmail(email); // convidado/cadastrado com este e-mail (já verificado pelo Google)
      if (!user) {
        if (!this.cfg.allowSignup) throw new HttpError(403, "signup_disabled", "Cadastro por conta própria está desativado. Peça um convite.");
        user = await this.createUser(email, "user", claims.name);
      }
      await this.db
        .prepare(`INSERT OR IGNORE INTO auth_identity (provider, subject, user_id, email, created_at) VALUES ('google', ?, ?, ?, ?)`)
        .bind(claims.sub, user.id, email, t)
        .run();
    }
    if (user.disabled === 1) throw forbidden("Conta desativada");
    const s = await this.startSession(user, ctx);
    return { ...s, returnTo: meta.returnTo };
  }
}

async function sha256B64(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  let b = "";
  for (const x of new Uint8Array(d)) b += String.fromCharCode(x);
  return btoa(b).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
