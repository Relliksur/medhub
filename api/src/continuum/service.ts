// Canvas Continuum: contas, sessões e planos de acompanhamento.
// Sistema à parte: usa o mesmo banco e o mesmo Worker do CRM, mas nenhuma tabela, conta ou sessão
// dele. Cada consulta de plano leva o user_id da sessão, então ninguém lê nem grava plano alheio.
import type { Db } from "../db.ts";
import type { Mailer } from "../mailer.ts";
import { HttpError, badRequest, notFound } from "../errors.ts";
import { checkPassword, normEmail } from "../auth.ts";
import { hashPassword, randomToken, sha256Hex, verifyPassword } from "../crypto.ts";
import { hitRate } from "../rate.ts";
import { newId } from "../data.ts";
// @ts-ignore: motor em JS puro, o mesmo que o site usa
import { CONFIG_PADRAO, normalizar, planoDeModelo, planoVazio, resumo } from "../../../src/continuum/engine/plano.js";

export interface ContinuumConfig {
  pepper: string;
  url: string; // endereço do app, com barra no fim: https://.../continuum/
  allowSignup: boolean;
  now?: () => number;
}

export interface Conta {
  id: string;
  email: string;
  name: string;
  specialty: string;
  role: string; // medico | facilitador
  config: Record<string, string>;
}

type Rec = Record<string, any>;
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
export const SESSION_DAYS = 30;
const MAX_PLANOS = 200;
const CONVITE_DIAS = 14;
const MAX_VERSOES = 60;

const txt = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
function configDe(v: unknown): Record<string, string> {
  const e = v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : {};
  const out: Record<string, string> = {};
  for (const k of Object.keys(CONFIG_PADRAO)) out[k] = typeof e[k] === "string" && e[k].trim() ? e[k].trim().slice(0, 20) : CONFIG_PADRAO[k];
  return out;
}

export class ContinuumService {
  readonly db: Db;
  readonly mailer: Mailer;
  readonly cfg: ContinuumConfig;
  private dummy: Promise<string> | null = null;

  constructor(db: Db, mailer: Mailer, cfg: ContinuumConfig) {
    this.db = db;
    this.mailer = mailer;
    this.cfg = cfg;
  }
  private now() { return this.cfg.now ? this.cfg.now() : Date.now(); }
  // Os limites por IP são folgados de propósito: uma turma inteira pode estar no mesmo Wi-Fi.
  private hit(key: string, max: number, ms: number) { return hitRate(this.db, this.now(), `ct:${key}`, max, ms); }
  private conta(r: Rec): Conta {
    return { id: r.id, email: r.email, name: r.name, specialty: r.specialty, role: r.role ?? "medico", config: configDe(JSON.parse(r.config || "{}")) };
  }

  // ---------- contas ----------
  async cadastrar(b: Rec, ip: string, convidado = false): Promise<{ token: string; conta: Conta }> {
    if (!this.cfg.allowSignup && !convidado) throw new HttpError(403, "signup_disabled", "O cadastro está fechado no momento.");
    const email = normEmail(b.email);
    const name = txt(b.name, 120);
    if (name.length < 2) throw badRequest("invalid_name", "Escreva o seu nome.");
    checkPassword(b.password, email);
    await this.hit(`reg:${ip}`, 80, HOUR);
    const id = newId();
    const t = this.now();
    const hash = await hashPassword(b.password, this.cfg.pepper);
    const r = await this.db
      .prepare(`INSERT INTO continuum_user (id, email, name, specialty, password_hash, config, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING`)
      .bind(id, email, name, txt(b.specialty, 120), hash, JSON.stringify(configDe(b.config)), t, t)
      .run();
    if (r.meta.changes !== 1) throw new HttpError(409, "email_in_use", "Já existe uma conta com este e-mail. Entre com a sua senha ou recupere o acesso.");
    return { token: await this.abrirSessao(id), conta: (await this.porId(id))! };
  }

  async entrar(b: Rec, ip: string): Promise<{ token: string; conta: Conta }> {
    const fail = new HttpError(401, "invalid_credentials", "E-mail ou senha inválidos.");
    let email: string;
    try { email = normEmail(b.email); } catch { throw fail; }
    if (typeof b.password !== "string" || !b.password || b.password.length > 128) throw fail;
    await this.hit(`login:ip:${ip}`, 150, 15 * MIN);
    await this.hit(`login:e:${email}`, 8, 15 * MIN);
    const u = await this.db.prepare(`SELECT * FROM continuum_user WHERE email = ?`).bind(email).first<Rec>();
    // sem conta, gasta o mesmo tempo: a resposta não denuncia quais e-mails existem
    const v = await verifyPassword(b.password, u?.password_hash ?? (await (this.dummy ??= hashPassword(randomToken(12), this.cfg.pepper))), this.cfg.pepper);
    if (!u || !v.ok) throw fail;
    await this.db.prepare(`DELETE FROM auth_rate WHERE key = ?`).bind(`ct:login:e:${email}`).run();
    return { token: await this.abrirSessao(u.id), conta: this.conta(u) };
  }

  private async abrirSessao(userId: string): Promise<string> {
    const token = randomToken(32);
    const t = this.now();
    await this.db.prepare(`INSERT INTO continuum_session (id, user_id, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?)`)
      .bind(await sha256Hex(token), userId, t, t + SESSION_DAYS * DAY, t).run();
    return token;
  }
  private async porId(id: string): Promise<Conta | null> {
    const u = await this.db.prepare(`SELECT * FROM continuum_user WHERE id = ?`).bind(id).first<Rec>();
    return u ? this.conta(u) : null;
  }

  // Conta dona da sessão, ou null. Renova o prazo no máximo uma vez por dia (poupa escritas).
  async porSessao(token: string | undefined): Promise<Conta | null> {
    if (!token || token.length < 20 || token.length > 200) return null;
    const id = await sha256Hex(token);
    const t = this.now();
    const s = await this.db
      .prepare(`SELECT u.*, s.last_seen_at AS visto FROM continuum_session s JOIN continuum_user u ON u.id = s.user_id WHERE s.id = ? AND s.expires_at > ?`)
      .bind(id, t).first<Rec>();
    if (!s) return null;
    if (t - s.visto > DAY) await this.db.prepare(`UPDATE continuum_session SET last_seen_at = ?, expires_at = ? WHERE id = ?`).bind(t, t + SESSION_DAYS * DAY, id).run();
    return this.conta(s);
  }
  async sair(token: string | undefined): Promise<void> {
    if (token) await this.db.prepare(`DELETE FROM continuum_session WHERE id = ?`).bind(await sha256Hex(token)).run();
  }

  async atualizarConta(c: Conta, b: Rec): Promise<Conta> {
    const name = b.name === undefined ? c.name : txt(b.name, 120);
    if (name.length < 2) throw badRequest("invalid_name", "Escreva o seu nome.");
    const specialty = b.specialty === undefined ? c.specialty : txt(b.specialty, 120);
    const config = b.config === undefined ? c.config : configDe(b.config);
    await this.db.prepare(`UPDATE continuum_user SET name = ?, specialty = ?, config = ?, updated_at = ? WHERE id = ?`).bind(name, specialty, JSON.stringify(config), this.now(), c.id).run();
    return { ...c, name, specialty, config };
  }

  private async conferirSenha(c: Conta, senha: unknown): Promise<void> {
    await this.hit(`senha:${c.id}`, 10, 15 * MIN);
    const u = await this.db.prepare(`SELECT password_hash FROM continuum_user WHERE id = ?`).bind(c.id).first<{ password_hash: string }>();
    if (!u || typeof senha !== "string" || senha.length > 128 || !(await verifyPassword(senha, u.password_hash, this.cfg.pepper)).ok) throw new HttpError(403, "wrong_password", "A senha atual não confere.");
  }
  // Trocar a senha derruba as outras sessões e devolve uma nova para quem trocou.
  private async gravarSenha(id: string, email: string, senha: unknown): Promise<void> {
    checkPassword(senha, email);
    const hash = await hashPassword(senha as string, this.cfg.pepper);
    await this.db.batch([
      this.db.prepare(`UPDATE continuum_user SET password_hash = ?, updated_at = ? WHERE id = ?`).bind(hash, this.now(), id),
      this.db.prepare(`DELETE FROM continuum_session WHERE user_id = ?`).bind(id),
      this.db.prepare(`DELETE FROM continuum_reset WHERE user_id = ?`).bind(id),
      this.db.prepare(`DELETE FROM auth_rate WHERE key = ?`).bind(`ct:login:e:${email}`),
    ]);
  }
  async trocarSenha(c: Conta, atual: unknown, nova: unknown): Promise<string> {
    await this.conferirSenha(c, atual);
    await this.gravarSenha(c.id, c.email, nova);
    return this.abrirSessao(c.id);
  }

  async pedirNovaSenha(emailRaw: unknown, ip: string): Promise<void> {
    const email = normEmail(emailRaw);
    await this.hit(`reset:ip:${ip}`, 40, HOUR);
    await this.hit(`mail:${email}`, 5, HOUR);
    const u = await this.db.prepare(`SELECT id, name FROM continuum_user WHERE email = ?`).bind(email).first<Rec>();
    if (!u) return; // resposta igual para quem não tem conta
    const token = randomToken(32);
    await this.db
      .prepare(`INSERT INTO continuum_reset (user_id, token_hash, expires_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET token_hash = excluded.token_hash, expires_at = excluded.expires_at`)
      .bind(u.id, await sha256Hex(token), this.now() + HOUR).run();
    try {
      await this.mailer.send({
        to: email,
        subject: "Nova senha do Continuum",
        text: `Olá, ${u.name}.\n\nPara criar uma nova senha, abra o link (vale por 1 hora):\n${this.cfg.url}#/nova-senha/${token}\n\nSe não foi você que pediu, ignore este e-mail: a sua senha continua a mesma.\n\nContinuum`,
      });
    } catch (e) {
      console.error("continuum: falha ao enviar e-mail:", (e as Error).message);
      throw new HttpError(503, "mail_unavailable", "Não foi possível enviar o e-mail agora. Tente de novo em instantes.");
    }
  }
  async novaSenha(tokenRaw: unknown, senha: unknown, ip: string): Promise<void> {
    const invalid = badRequest("invalid_token", "Este link já foi usado ou venceu. Peça um novo.");
    if (typeof tokenRaw !== "string" || tokenRaw.length < 20 || tokenRaw.length > 200) throw invalid;
    await this.hit(`resetpw:${ip}`, 40, 15 * MIN);
    const h = await sha256Hex(tokenRaw);
    const r = await this.db.prepare(`SELECT r.user_id, u.email FROM continuum_reset r JOIN continuum_user u ON u.id = r.user_id WHERE r.token_hash = ? AND r.expires_at > ?`).bind(h, this.now()).first<Rec>();
    if (!r) throw invalid;
    checkPassword(senha, r.email); // valida antes de gastar o link
    const usado = await this.db.prepare(`DELETE FROM continuum_reset WHERE token_hash = ?`).bind(h).run();
    if (usado.meta.changes !== 1) throw invalid; // corrida: outro pedido já usou
    await this.gravarSenha(r.user_id, r.email, senha);
  }

  // Exclusão a pedido (LGPD): apaga a conta e tudo o que é dela.
  async excluirConta(c: Conta, senha: unknown): Promise<void> {
    await this.conferirSenha(c, senha);
    await this.db.batch([
      this.db.prepare(`DELETE FROM continuum_version WHERE plan_id IN (SELECT id FROM continuum_plan WHERE user_id = ?)`).bind(c.id),
      this.db.prepare(`DELETE FROM continuum_invite WHERE from_id = ? OR plan_id IN (SELECT id FROM continuum_plan WHERE user_id = ?)`).bind(c.id, c.id),
      this.db.prepare(`DELETE FROM continuum_plan WHERE user_id = ?`).bind(c.id),
      this.db.prepare(`UPDATE continuum_plan SET mentor_id = NULL WHERE mentor_id = ?`).bind(c.id),
      this.db.prepare(`DELETE FROM continuum_session WHERE user_id = ?`).bind(c.id),
      this.db.prepare(`DELETE FROM continuum_reset WHERE user_id = ?`).bind(c.id),
      this.db.prepare(`DELETE FROM continuum_user WHERE id = ?`).bind(c.id),
    ]);
  }

  // ---------- planos ----------
  async listar(c: Conta): Promise<Rec[]> {
    const { results } = await this.db
      .prepare(`SELECT p.id, p.name, p.done, p.score, p.price, p.created_at, p.updated_at, (p.user_id = ?) AS mine, u.name AS dono, i.email AS convite
                FROM continuum_plan p JOIN continuum_user u ON u.id = p.user_id LEFT JOIN continuum_invite i ON i.plan_id = p.id
                WHERE p.id IN (SELECT id FROM continuum_plan WHERE user_id = ? UNION SELECT id FROM continuum_plan WHERE mentor_id = ?)`)
      .bind(c.id, c.id, c.id).all<Rec>();
    return (results.map((r) => ({ ...r, mine: r.mine === 1 })) as Rec[]).sort((a, b) => b.updated_at - a.updated_at);
  }
  async abrir(c: Conta, id: string): Promise<Rec> {
    const p = await this.db
      .prepare(`SELECT p.id, p.data, p.rev, p.created_at, p.updated_at, (p.user_id = ?) AS mine, p.user_id AS dono_id, u.name AS dono, m.name AS mentor, i.email AS convite
                FROM continuum_plan p JOIN continuum_user u ON u.id = p.user_id LEFT JOIN continuum_user m ON m.id = p.mentor_id LEFT JOIN continuum_invite i ON i.plan_id = p.id
                WHERE p.id = ? AND (p.user_id = ? OR p.mentor_id = ?)`)
      .bind(c.id, id, c.id, c.id).first<Rec>();
    if (!p) throw notFound("Plano não encontrado.");
    const { dono_id, ...resto } = p;
    return { ...resto, mine: p.mine === 1, data: normalizar(JSON.parse(p.data)) };
  }
  // Novo plano: em branco, a partir de um modelo ou de um arquivo (data).
  async criar(c: Conta, b: Rec): Promise<Rec> {
    // quem conduz o onboarding cria o plano em nome do médico que está na reunião
    const meta = c.role === "facilitador" ? { medico: txt(b.medico, 120), esp: txt(b.esp, 120) } : { medico: c.name, esp: c.specialty };
    const plano = b.data ? normalizar(b.data, c.config, meta) : b.modelo ? planoDeModelo(String(b.modelo), c.config, meta) : planoVazio(c.config, meta);
    if (["construir", "reestruturar", "melhorar"].includes(b.objetivo)) plano.objetivo = b.objetivo;
    const id = newId();
    const t = this.now();
    const r = resumo(plano);
    // o limite entra na própria instrução: dois cliques ao mesmo tempo não passam dele
    const ins = await this.db
      .prepare(`INSERT INTO continuum_plan (id, user_id, name, data, rev, done, score, price, created_at, updated_at)
                SELECT ?, ?, ?, ?, 1, ?, ?, ?, ?, ? WHERE (SELECT count(*) FROM continuum_plan WHERE user_id = ?) < ?`)
      .bind(id, c.id, r.nome, JSON.stringify(plano), r.prontos, r.nota, r.alvo, t, t, c.id, MAX_PLANOS).run();
    if (ins.meta.changes !== 1) throw new HttpError(409, "too_many_plans", `Você chegou ao limite de ${MAX_PLANOS} planos. Exclua um que não usa mais.`);
    return { id, mine: true, data: plano, rev: 1, created_at: t, updated_at: t };
  }
  // Grava só se ninguém gravou no meio-tempo (rev). Conflito devolve a versão que está no banco.
  async salvar(c: Conta, id: string, b: Rec): Promise<Rec> {
    if (!b.data || typeof b.data !== "object" || !Number.isInteger(b.rev)) throw badRequest("invalid_plan", "Plano inválido.");
    const plano = normalizar(b.data);
    const r = resumo(plano);
    const t = this.now();
    const u = await this.db
      .prepare(`UPDATE continuum_plan SET data = ?, name = ?, done = ?, score = ?, price = ?, rev = rev + 1, updated_at = ? WHERE id = ? AND (user_id = ? OR mentor_id = ?) AND rev = ?`)
      .bind(JSON.stringify(plano), r.nome, r.prontos, r.nota, r.alvo, t, id, c.id, c.id, b.rev).run();
    if (u.meta.changes === 1) return { rev: b.rev + 1, updated_at: t };
    return { conflito: true, plano: await this.abrir(c, id) }; // 404 se não é dela
  }
  async excluir(c: Conta, id: string): Promise<void> {
    const p = await this.abrir(c, id);
    if (!p.mine) { // o facilitador só sai do plano; quem apaga é o dono
      await this.db.prepare(`UPDATE continuum_plan SET mentor_id = NULL WHERE id = ? AND mentor_id = ?`).bind(id, c.id).run();
      return;
    }
    await this.db.batch([
      this.db.prepare(`DELETE FROM continuum_invite WHERE plan_id = ?`).bind(id),
      this.db.prepare(`DELETE FROM continuum_version WHERE plan_id = ?`).bind(id),
      this.db.prepare(`DELETE FROM continuum_plan WHERE id = ? AND user_id = ?`).bind(id, c.id),
    ]);
  }

  // ---------- convite: passar o plano para o médico ----------
  async convidar(c: Conta, id: string, emailRaw: unknown): Promise<Rec> {
    if (c.role !== "facilitador") throw new HttpError(403, "forbidden", "Só quem conduz o onboarding envia convites.");
    const email = normEmail(emailRaw);
    const p = await this.abrir(c, id);
    if (!p.mine) throw new HttpError(409, "already_shared", `Este plano já está com ${p.dono}.`);
    if (email === c.email) throw badRequest("invalid_email", "Use o e-mail do médico, não o seu.");
    await this.hit(`convite:${c.id}`, 60, HOUR);
    const token = randomToken(32);
    const t = this.now();
    await this.db
      .prepare(`INSERT INTO continuum_invite (plan_id, token_hash, from_id, email, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(plan_id) DO UPDATE SET token_hash = excluded.token_hash, from_id = excluded.from_id, email = excluded.email, created_at = excluded.created_at, expires_at = excluded.expires_at`)
      .bind(id, await sha256Hex(token), c.id, email, t, t + CONVITE_DIAS * DAY).run();
    const link = `${this.cfg.url}#/convite/${token}`;
    const nome = p.data.promessa.nome.trim();
    let enviado = true;
    try {
      await this.mailer.send({
        to: email,
        subject: nome ? `Seu plano está pronto: ${nome}` : "Seu plano de acompanhamento está no Continuum",
        text: `Olá${p.data.meta.medico ? `, ${p.data.meta.medico}` : ""}.\n\n${c.name} montou com você ${nome ? `o plano ${nome}` : "o seu plano de acompanhamento"} e está passando ele para a sua conta no Continuum.\n\nAbra o link, crie a sua senha e o plano já estará lá (vale por ${CONVITE_DIAS} dias):\n${link}\n\nContinuum`,
      });
    } catch (e) {
      // o convite vale do mesmo jeito: a tela mostra o link para mandar pelo WhatsApp
      console.error("continuum: convite sem e-mail:", (e as Error).message);
      enviado = false;
    }
    return { email, enviado, link };
  }
  private async convitePorToken(token: unknown, ip: string): Promise<Rec> {
    const invalid = badRequest("invalid_token", "Este convite já foi usado ou venceu. Peça um novo a quem enviou.");
    if (typeof token !== "string" || token.length < 20 || token.length > 200) throw invalid;
    await this.hit(`convite:ip:${ip}`, 120, HOUR);
    const i = await this.db
      .prepare(`SELECT i.plan_id, i.token_hash, i.from_id, i.email, f.name AS de, p.name AS plano, p.data, u.id AS conta_id
                FROM continuum_invite i JOIN continuum_user f ON f.id = i.from_id JOIN continuum_plan p ON p.id = i.plan_id LEFT JOIN continuum_user u ON u.email = i.email
                WHERE i.token_hash = ? AND i.expires_at > ?`)
      .bind(await sha256Hex(token), this.now()).first<Rec>();
    if (!i) throw invalid;
    return i;
  }
  async verConvite(token: unknown, ip: string): Promise<Rec> {
    const i = await this.convitePorToken(token, ip);
    const meta = JSON.parse(i.data).meta ?? {};
    return { email: i.email, de: i.de, plano: i.plano, medico: meta.medico ?? "", esp: meta.esp ?? "", temConta: !!i.conta_id };
  }
  // Aceita com a conta do e-mail convidado: já logada, entrando com a senha, ou criada agora.
  async aceitarConvite(token: unknown, b: Rec, logada: Conta | null, ip: string): Promise<{ conta: Conta; token: string | null; plano: string }> {
    const i = await this.convitePorToken(token, ip);
    let conta = logada?.email === i.email ? logada : null;
    let sessao: string | null = null;
    if (!conta) {
      const r = i.conta_id ? await this.entrar({ email: i.email, password: b.password }, ip) : await this.cadastrar({ ...b, email: i.email }, ip, true);
      conta = r.conta;
      sessao = r.token;
    }
    // apagar o convite é o que decide a corrida: só um pedido passa
    const usado = await this.db.prepare(`DELETE FROM continuum_invite WHERE token_hash = ?`).bind(i.token_hash).run();
    if (usado.meta.changes !== 1) throw badRequest("invalid_token", "Este convite já foi usado.");
    await this.db.prepare(`UPDATE continuum_plan SET user_id = ?, mentor_id = ? WHERE id = ? AND user_id = ?`).bind(conta!.id, i.from_id, i.plan_id, i.from_id).run();
    return { conta: conta!, token: sessao, plano: i.plan_id };
  }

  // ---------- versões ----------
  async versoes(c: Conta, id: string): Promise<Rec[]> {
    await this.abrir(c, id);
    return (await this.db.prepare(`SELECT number, label, score, price, created_at FROM continuum_version WHERE plan_id = ? ORDER BY number`).bind(id).all<Rec>()).results;
  }
  async salvarVersao(c: Conta, id: string, label: unknown): Promise<Rec[]> {
    const p = await this.abrir(c, id);
    const r = resumo(p.data);
    await this.db
      .prepare(`INSERT INTO continuum_version (plan_id, number, label, score, price, data, created_at)
                SELECT ?, COALESCE((SELECT max(number) FROM continuum_version WHERE plan_id = ?), 0) + 1, ?, ?, ?, ?, ?`)
      .bind(id, id, txt(label, 80), r.nota, r.alvo, JSON.stringify(p.data), this.now()).run();
    await this.db.prepare(`DELETE FROM continuum_version WHERE plan_id = ? AND number <= (SELECT max(number) FROM continuum_version WHERE plan_id = ?) - ?`).bind(id, id, MAX_VERSOES).run();
    return this.versoes(c, id);
  }
  async abrirVersao(c: Conta, id: string, n: number): Promise<Rec> {
    await this.abrir(c, id);
    const v = await this.db.prepare(`SELECT number, label, score, price, data, created_at FROM continuum_version WHERE plan_id = ? AND number = ?`).bind(id, n).first<Rec>();
    if (!v) throw notFound("Versão não encontrada.");
    return { ...v, data: normalizar(JSON.parse(v.data)) };
  }

  async cleanup(): Promise<void> {
    const t = this.now();
    await this.db.batch([
      this.db.prepare(`DELETE FROM continuum_session WHERE expires_at <= ?`).bind(t),
      this.db.prepare(`DELETE FROM continuum_reset WHERE expires_at <= ?`).bind(t),
      this.db.prepare(`DELETE FROM continuum_invite WHERE expires_at <= ?`).bind(t),
    ]);
  }
}
