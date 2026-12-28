// Rotas /api/continuum/*. Cookie próprio, com caminho restrito a /api/continuum: ele nem é enviado
// às rotas do CRM, e o cookie do CRM não vale aqui.
import type { Context, Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { csrfGuard } from "../auth-routes.ts";
import { HttpError } from "../errors.ts";
import { SESSION_DAYS, type Conta, type ContinuumService } from "./service.ts";

export const CONTINUUM_COOKIE = "continuum_session";
const PATH = "/api/continuum";
const MAX_BODY = 400_000;

async function corpo(c: Context): Promise<Record<string, any>> {
  if (!(c.req.header("content-type") ?? "").toLowerCase().startsWith("application/json")) throw new HttpError(415, "json_required", "Content-Type deve ser application/json");
  const raw = await c.req.text();
  if (raw.length > MAX_BODY) throw new HttpError(413, "too_large", "Plano grande demais.");
  try {
    const b = JSON.parse(raw);
    if (b === null || typeof b !== "object" || Array.isArray(b)) throw new Error();
    return b;
  } catch {
    throw new HttpError(400, "invalid_json", "JSON inválido");
  }
}

export function mountContinuum<E extends object>(app: Hono<{ Bindings: E }>, svc: (c: Context) => ContinuumService): void {
  const ip = (c: Context) => c.req.header("cf-connecting-ip") ?? "";
  const gravaCookie = (c: Context, token: string) =>
    setCookie(c, CONTINUUM_COOKIE, token, { httpOnly: true, secure: new URL(c.req.url).protocol === "https:", sameSite: "Lax", path: PATH, maxAge: SESSION_DAYS * 86400 });
  const dono = async (c: Context): Promise<Conta> => {
    csrfGuard(c);
    const u = await svc(c).porSessao(getCookie(c, CONTINUUM_COOKIE));
    if (!u) throw new HttpError(401, "unauthenticated", "Entre na sua conta para continuar.");
    return u;
  };

  app.use(`${PATH}/*`, async (c, next) => { await next(); c.header("Cache-Control", "no-store"); });

  app.post(`${PATH}/cadastro`, async (c) => {
    csrfGuard(c);
    const r = await svc(c).cadastrar(await corpo(c), ip(c));
    gravaCookie(c, r.token);
    return c.json(r.conta);
  });
  app.post(`${PATH}/entrar`, async (c) => {
    csrfGuard(c);
    const r = await svc(c).entrar(await corpo(c), ip(c));
    gravaCookie(c, r.token);
    return c.json(r.conta);
  });
  app.post(`${PATH}/sair`, async (c) => {
    csrfGuard(c);
    await svc(c).sair(getCookie(c, CONTINUUM_COOKIE));
    deleteCookie(c, CONTINUUM_COOKIE, { path: PATH });
    return c.json({ ok: true });
  });
  app.post(`${PATH}/esqueci`, async (c) => {
    csrfGuard(c);
    await svc(c).pedirNovaSenha((await corpo(c)).email, ip(c));
    return c.json({ ok: true });
  });
  app.post(`${PATH}/nova-senha`, async (c) => {
    csrfGuard(c);
    const b = await corpo(c);
    await svc(c).novaSenha(b.token, b.password, ip(c));
    return c.json({ ok: true });
  });

  app.get(`${PATH}/eu`, async (c) => c.json(await dono(c)));
  app.patch(`${PATH}/eu`, async (c) => { const u = await dono(c); return c.json(await svc(c).atualizarConta(u, await corpo(c))); });
  app.post(`${PATH}/eu/senha`, async (c) => {
    const u = await dono(c);
    const b = await corpo(c);
    gravaCookie(c, await svc(c).trocarSenha(u, b.atual, b.nova));
    return c.json({ ok: true });
  });
  app.post(`${PATH}/eu/excluir`, async (c) => {
    const u = await dono(c);
    await svc(c).excluirConta(u, (await corpo(c)).senha);
    deleteCookie(c, CONTINUUM_COOKIE, { path: PATH });
    return c.json({ ok: true });
  });

  app.get(`${PATH}/planos`, async (c) => c.json(await svc(c).listar(await dono(c))));
  app.post(`${PATH}/planos`, async (c) => { const u = await dono(c); return c.json(await svc(c).criar(u, await corpo(c))); });
  app.get(`${PATH}/planos/:id`, async (c) => c.json(await svc(c).abrir(await dono(c), c.req.param("id"))));
  app.put(`${PATH}/planos/:id`, async (c) => {
    const u = await dono(c);
    const r = await svc(c).salvar(u, c.req.param("id"), await corpo(c));
    return c.json(r, r.conflito ? 409 : 200);
  });
  app.delete(`${PATH}/planos/:id`, async (c) => { await svc(c).excluir(await dono(c), c.req.param("id")); return c.json({ ok: true }); });
  app.post(`${PATH}/planos/:id/convite`, async (c) => { const u = await dono(c); return c.json(await svc(c).convidar(u, c.req.param("id"), (await corpo(c)).email)); });
  app.get(`${PATH}/convites/:token`, async (c) => c.json(await svc(c).verConvite(c.req.param("token"), ip(c))));
  app.post(`${PATH}/convites/:token`, async (c) => {
    csrfGuard(c);
    const logada = await svc(c).porSessao(getCookie(c, CONTINUUM_COOKIE));
    const r = await svc(c).aceitarConvite(c.req.param("token"), await corpo(c), logada, ip(c));
    if (r.token) gravaCookie(c, r.token);
    return c.json({ conta: r.conta, plano: r.plano });
  });
  app.get(`${PATH}/planos/:id/versoes`, async (c) => c.json(await svc(c).versoes(await dono(c), c.req.param("id"))));
  app.post(`${PATH}/planos/:id/versoes`, async (c) => { const u = await dono(c); return c.json(await svc(c).salvarVersao(u, c.req.param("id"), (await corpo(c)).label)); });
  app.get(`${PATH}/planos/:id/versoes/:n`, async (c) => c.json(await svc(c).abrirVersao(await dono(c), c.req.param("id"), Number(c.req.param("n")))));
}
