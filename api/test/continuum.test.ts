// Canvas Continuum: contas próprias, isolamento entre médicos e do CRM, gravação e versões.
import { test } from "node:test";
import assert from "node:assert/strict";
import { NodeDb } from "./d1-node.ts";
import { MemoryMailer } from "../src/mailer.ts";
import { AuthService } from "../src/auth.ts";
import { createApp } from "../src/routes.ts";
import { ContinuumService } from "../src/continuum/service.ts";

const BASE = "https://app.test";
const PW = "Plano-Forte-321";

function mk({ allowSignup = true } = {}) {
  const db = new NodeDb();
  const mailer = new MemoryMailer();
  const clock = { t: Date.UTC(2026, 11, 27, 12) };
  const now = () => clock.t;
  const app = createApp<object>({
    db: () => db,
    auth: () => new AuthService(db, mailer, { pepper: "pepper-crm-0123456789", appUrl: BASE, mfaPolicy: "off", allowSignup: true, now }),
    continuum: () => new ContinuumService(db, mailer, { pepper: "continuum|pepper", url: `${BASE}/continuum/`, allowSignup, now }),
  });
  // cada navegador tem os seus cookies, respeitando o caminho (Path)
  const browser = () => {
    const jar = new Map<string, { v: string; path: string }>();
    const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
      const h: Record<string, string> = { ...headers };
      if (body !== undefined) h["content-type"] ??= "application/json";
      const ck = [...jar].filter(([, c]) => path.startsWith(c.path)).map(([k, c]) => `${k}=${c.v}`).join("; ");
      if (ck) h.cookie = ck;
      const res = await app.request(BASE + path, { method, headers: h, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
      for (const sc of res.headers.getSetCookie()) {
        const [, k, v] = /^([^=]+)=([^;]*)/.exec(sc)!;
        if (!v || /max-age=0/i.test(sc)) jar.delete(k); else jar.set(k, { v, path: /path=([^;]+)/i.exec(sc)?.[1] ?? "/" });
      }
      const text = await res.text();
      return { status: res.status, raw: res, body: text ? JSON.parse(text) : null };
    };
    return { jar, call, post: (p: string, b: unknown = {}) => call("POST", `/api/continuum${p}`, b), get: (p: string) => call("GET", `/api/continuum${p}`), put: (p: string, b: unknown) => call("PUT", `/api/continuum${p}`, b), patch: (p: string, b: unknown) => call("PATCH", `/api/continuum${p}`, b), del: (p: string) => call("DELETE", `/api/continuum${p}`) };
  };
  return { db, mailer, clock, browser };
}
const cadastro = (email: string, x = {}) => ({ name: "Dra. Ana Souza", email, password: PW, specialty: "Dor", ...x });

test("médico cria a própria conta, entra, sai e a sessão fica num cookie restrito ao Continuum", async () => {
  const t = mk();
  const b = t.browser();
  const r = await b.post("/cadastro", cadastro("  Ana@Clinica.com ", { config: { consulta: "800", hora: "900", lixo: "x" } }));
  assert.equal(r.status, 200);
  assert.equal(r.body.email, "ana@clinica.com");
  assert.deepEqual(r.body.config, { consulta: "800", hora: "900", imp: "8", taxa: "12", parcelas: "12", desc: "10" });
  assert.ok(!JSON.stringify(r.body).includes("hash"));
  const sc = r.raw.headers.getSetCookie()[0];
  for (const re of [/^continuum_session=/, /HttpOnly/i, /Secure/i, /SameSite=Lax/i, /Path=\/api\/continuum/i]) assert.match(sc, re);
  assert.equal((await b.get("/eu")).body.name, "Dra. Ana Souza");
  await b.post("/sair");
  assert.equal((await b.get("/eu")).status, 401);
  assert.equal((await b.post("/entrar", { email: "ana@clinica.com", password: "errada-123" })).status, 401);
  assert.equal((await b.post("/entrar", { email: "naoexiste@x.com", password: PW })).body.message, "E-mail ou senha inválidos.");
  assert.equal((await b.post("/entrar", { email: "ANA@clinica.com", password: PW })).status, 200);
});

test("cadastro recusa e-mail repetido, senha fraca, nome vazio e cadastro fechado", async () => {
  const t = mk();
  const b = t.browser();
  assert.equal((await b.post("/cadastro", cadastro("a@x.com"))).status, 200);
  const rep = await t.browser().post("/cadastro", cadastro("A@x.com", { password: "Outra-Senha-9" }));
  assert.equal(rep.status, 409);
  assert.equal((await t.browser().post("/entrar", { email: "a@x.com", password: "Outra-Senha-9" })).status, 401); // não trocou a senha de ninguém
  assert.equal((await b.post("/cadastro", cadastro("b@x.com", { password: "12345678" }))).body.error, "weak_password");
  assert.equal((await b.post("/cadastro", cadastro("b@x.com", { name: " " }))).body.error, "invalid_name");
  assert.equal((await b.post("/cadastro", cadastro("sem-arroba"))).body.error, "invalid_email");
  assert.equal((await mk({ allowSignup: false }).browser().post("/cadastro", cadastro("c@x.com"))).status, 403);
});

test("a conta do Continuum não abre o CRM, e a do CRM não abre o Continuum", async () => {
  const t = mk();
  const med = t.browser();
  await med.post("/cadastro", cadastro("ana@x.com"));
  assert.equal((await med.call("GET", "/api/auth/me")).status, 401);
  assert.equal((await med.call("POST", "/api/entities/ProspectLead/list", {})).status, 401);
  assert.equal((await med.call("POST", "/api/auth/login", { email: "ana@x.com", password: PW })).status, 401);
  assert.equal(t.db.raw.prepare(`SELECT count(*) AS n FROM "User"`).get()!.n, 0);
  // levar o token de um sistema para o outro também não serve
  const tok = med.jar.get("continuum_session")!.v;
  assert.equal((await t.browser().call("GET", "/api/auth/me", undefined, { cookie: `medhub_session=${tok}` })).status, 401);
  const crm = t.browser();
  await crm.call("POST", "/api/auth/register", { email: "rub@x.com", password: PW });
  await crm.call("POST", "/api/auth/verify-otp", { email: "rub@x.com", otpCode: /\b(\d{6})\b/.exec(t.mailer.last()!.text)![1] });
  assert.equal((await crm.call("GET", "/api/auth/me")).status, 200);
  assert.equal((await crm.get("/planos")).status, 401);
  assert.equal((await t.browser().call("GET", "/api/continuum/planos", undefined, { cookie: `continuum_session=${crm.jar.get("medhub_session")!.v}` })).status, 401);
});

test("cada médico só vê e mexe nos próprios planos", async () => {
  const t = mk();
  const a = t.browser(), b = t.browser();
  await a.post("/cadastro", cadastro("a@x.com"));
  await b.post("/cadastro", cadastro("b@x.com"));
  const { body: p } = await a.post("/planos", { modelo: "coluna" });
  await a.post(`/planos/${p.id}/versoes`, { label: "v1" });
  assert.deepEqual((await b.get("/planos")).body, []);
  assert.equal((await b.get(`/planos/${p.id}`)).status, 404);
  assert.equal((await b.put(`/planos/${p.id}`, { data: p.data, rev: 1 })).status, 404);
  assert.equal((await b.del(`/planos/${p.id}`)).status, 404);
  assert.equal((await b.get(`/planos/${p.id}/versoes`)).status, 404);
  assert.equal((await b.get(`/planos/${p.id}/versoes/1`)).status, 404);
  assert.equal((await b.post(`/planos/${p.id}/versoes`)).status, 404);
  assert.equal((await t.browser().get(`/planos/${p.id}`)).status, 401);
  assert.equal((await a.get(`/planos/${p.id}`)).status, 200);
});

test("salvar: guarda, resume para a lista e não deixa uma aba apagar a outra", async () => {
  const t = mk();
  const b = t.browser();
  await b.post("/cadastro", cadastro("a@x.com"));
  const { body: p } = await b.post("/planos", { objetivo: "melhorar" });
  assert.equal(p.data.meta.medico, "Dra. Ana Souza");
  assert.equal(p.data.objetivo, "melhorar");
  p.data.promessa.nome = "Programa Leveza";
  p.data.jornada.consultas = "5";
  p.data.done = { paciente: true };
  p.data.invasor = { x: 1 };
  const s = await b.put(`/planos/${p.id}`, { data: p.data, rev: 1 });
  assert.equal(s.body.rev, 2);
  const [l] = (await b.get("/planos")).body;
  assert.equal(l.name, "Programa Leveza, 6 meses");
  assert.equal(l.done, 1);
  assert.ok(l.price > 0 && l.price % 1000 === 997);
  assert.equal(l.data, undefined); // a lista não carrega os planos inteiros
  const velho = await b.put(`/planos/${p.id}`, { data: { ...p.data, promessa: { nome: "Antigo" } }, rev: 1 });
  assert.equal(velho.status, 409);
  assert.equal(velho.body.plano.data.promessa.nome, "Programa Leveza");
  assert.equal(velho.body.plano.rev, 2);
  assert.equal((await b.get(`/planos/${p.id}`)).body.data.invasor, undefined);
  assert.equal((await b.put(`/planos/${p.id}`, { data: "x", rev: 2 })).status, 400);
  assert.equal((await b.put(`/planos/${p.id}`, `{"data":{"parcPag":"${"x".repeat(400_001)}"},"rev":2}`)).status, 413);
  assert.equal((await b.del(`/planos/${p.id}`)).status, 200);
  assert.deepEqual((await b.get("/planos")).body, []);
});

test("versões guardam a fotografia do plano", async () => {
  const t = mk();
  const b = t.browser();
  await b.post("/cadastro", cadastro("a@x.com"));
  const { body: p } = await b.post("/planos", { modelo: "coluna" });
  assert.equal((await b.post(`/planos/${p.id}/versoes`, { label: "Primeira" })).body.length, 1);
  p.data.promessa.nome = "Outro nome";
  await b.put(`/planos/${p.id}`, { data: p.data, rev: 1 });
  const v = (await b.post(`/planos/${p.id}/versoes`, {})).body;
  assert.deepEqual(v.map((x: any) => [x.number, x.label]), [[1, "Primeira"], [2, ""]]);
  assert.equal((await b.get(`/planos/${p.id}/versoes/1`)).body.data.promessa.nome, "Programa Coluna em Movimento");
  assert.equal((await b.get(`/planos/${p.id}/versoes/9`)).status, 404);
});

test("esqueci a senha: link vale uma vez, por 1 hora, e derruba as sessões antigas", async () => {
  const t = mk();
  const b = t.browser();
  await b.post("/cadastro", cadastro("a@x.com"));
  assert.equal((await b.post("/esqueci", { email: "ninguem@x.com" })).status, 200);
  assert.equal(t.mailer.sent.length, 0);
  await b.post("/esqueci", { email: "a@x.com" });
  const link = () => /#\/nova-senha\/(\S+)/.exec(t.mailer.last("a@x.com")!.text)![1];
  const velho = link();
  await b.post("/esqueci", { email: "a@x.com" });
  const novo = "Senha-Nova-777";
  assert.equal((await b.post("/nova-senha", { token: velho, password: novo })).status, 400); // só o último vale
  assert.equal((await b.post("/nova-senha", { token: link(), password: "123" })).body.error, "weak_password");
  assert.equal((await b.post("/nova-senha", { token: link(), password: novo })).status, 200);
  assert.equal((await b.post("/nova-senha", { token: link(), password: novo })).status, 400);
  assert.equal((await b.get("/eu")).status, 401);
  assert.equal((await b.post("/entrar", { email: "a@x.com", password: PW })).status, 401);
  assert.equal((await b.post("/entrar", { email: "a@x.com", password: novo })).status, 200);
  await b.post("/esqueci", { email: "a@x.com" });
  t.clock.t += 61 * 60_000;
  assert.equal((await b.post("/nova-senha", { token: link(), password: PW })).status, 400);
});

test("conta: editar dados, trocar senha e excluir tudo", async () => {
  const t = mk();
  const b = t.browser(), outro = t.browser();
  await b.post("/cadastro", cadastro("a@x.com"));
  await outro.post("/entrar", { email: "a@x.com", password: PW });
  const e = await b.patch("/eu", { specialty: "Coluna", config: { consulta: "1.200", imp: "10" } });
  assert.equal(e.body.specialty, "Coluna");
  assert.equal((await b.post("/planos", {})).body.data.calc.consulta, "1.200");
  assert.equal((await b.post("/eu/senha", { atual: "errada-000", nova: "Mudei-Agora-1" })).status, 403);
  assert.equal((await b.post("/eu/senha", { atual: PW, nova: "Mudei-Agora-1" })).status, 200);
  assert.equal((await b.get("/eu")).status, 200);
  assert.equal((await outro.get("/eu")).status, 401);
  assert.equal((await b.post("/eu/excluir", { senha: PW })).status, 403);
  assert.equal((await b.post("/eu/excluir", { senha: "Mudei-Agora-1" })).status, 200);
  for (const tb of ["continuum_user", "continuum_plan", "continuum_session", "continuum_version"]) assert.equal(t.db.raw.prepare(`SELECT count(*) AS n FROM ${tb}`).get()!.n, 0, tb);
});

test("proteções: força bruta, outra origem, corpo sem JSON e sessão vencida", async () => {
  const t = mk();
  const b = t.browser();
  await b.post("/cadastro", cadastro("a@x.com"));
  assert.equal((await b.call("POST", "/api/continuum/planos", {}, { origin: "https://mal.test" })).status, 403);
  assert.equal((await b.call("POST", "/api/continuum/planos", "a=1", { "content-type": "text/plain" })).status, 415);
  let st = 0;
  for (let i = 0; i < 9; i++) st = (await t.browser().post("/entrar", { email: "a@x.com", password: "chute-" + i })).status;
  assert.equal(st, 429);
  t.clock.t += 31 * 86400_000;
  assert.equal((await b.get("/eu")).status, 401);
});

test("convite: facilitador monta, o médico cria a conta e o plano passa para ele, com os dois vendo", async () => {
  const t = mk();
  const f = t.browser(), m = t.browser(), x = t.browser();
  await f.post("/cadastro", cadastro("facil@x.com", { name: "Rubens" }));
  await x.post("/cadastro", cadastro("curioso@x.com"));
  const { body: px } = await x.post("/planos", {});
  assert.equal((await x.post(`/planos/${px.id}/convite`, { email: "alvo@x.com" })).status, 403); // médico comum não manda e-mail a ninguém
  t.db.raw.exec(`UPDATE continuum_user SET role = 'facilitador' WHERE email = 'facil@x.com'`);
  assert.equal((await f.get("/eu")).body.role, "facilitador");
  assert.equal((await x.patch("/eu", { role: "facilitador" })).body.role, "medico");
  const { body: p } = await f.post("/planos", { medico: "Dr. Beto", esp: "Joelho" });
  assert.equal(p.data.meta.medico, "Dr. Beto");
  p.data.promessa.nome = "Método Volta ao Jogo";
  await f.put(`/planos/${p.id}`, { data: p.data, rev: 1 });
  const c1 = (await f.post(`/planos/${p.id}/convite`, { email: "Beto@x.com" })).body;
  assert.equal(c1.enviado, true);
  assert.match(t.mailer.last("beto@x.com")!.text, /Rubens montou com você o plano Método Volta ao Jogo/);
  const c2 = (await f.post(`/planos/${p.id}/convite`, { email: "beto@x.com" })).body; // reenviar invalida o anterior
  const tok = (l: string) => /convite\/(\S+)/.exec(l)![1];
  assert.equal((await m.get(`/convites/${tok(c1.link)}`)).status, 400);
  const v = (await m.get(`/convites/${tok(c2.link)}`)).body;
  assert.deepEqual([v.email, v.de, v.plano, v.medico, v.temConta], ["beto@x.com", "Rubens", "Método Volta ao Jogo, 6 meses", "Dr. Beto", false]);
  assert.equal((await m.post(`/convites/${tok(c2.link)}`, { name: "Dr. Beto", password: "123" })).status, 400); // senha fraca não gasta o convite
  const a = await m.post(`/convites/${tok(c2.link)}`, { name: "Dr. Beto", password: PW });
  assert.equal(a.status, 200);
  assert.equal(a.body.plano, p.id);
  assert.equal((await m.post(`/convites/${tok(c2.link)}`, {})).status, 400); // uma vez só
  assert.deepEqual((await m.get("/planos")).body.map((q: any) => [q.name, q.mine]), [["Método Volta ao Jogo, 6 meses", true]]);
  assert.deepEqual((await f.get("/planos")).body.map((q: any) => [q.dono, q.mine]), [["Dr. Beto", false]]);
  assert.equal((await m.get(`/planos/${p.id}`)).body.mentor, "Rubens");
  assert.equal((await x.get(`/planos/${p.id}`)).status, 404);
  const ab = (await f.get(`/planos/${p.id}`)).body; // o facilitador ainda edita
  assert.equal((await f.put(`/planos/${p.id}`, { data: ab.data, rev: ab.rev })).status, 200);
  assert.equal((await f.post(`/planos/${p.id}/convite`, { email: "outro@x.com" })).status, 409);
  await f.del(`/planos/${p.id}`); // sair não apaga o plano do médico
  assert.equal((await f.get(`/planos/${p.id}`)).status, 404);
  assert.equal((await m.get(`/planos/${p.id}`)).status, 200);
});

test("convite para quem já tem conta pede a senha dela; e-mail fora do ar devolve o link", async () => {
  const t = mk();
  const f = t.browser(), m = t.browser(), outro = t.browser();
  await f.post("/cadastro", cadastro("f@x.com"));
  await m.post("/cadastro", cadastro("m@x.com"));
  await outro.post("/cadastro", cadastro("o@x.com"));
  t.db.raw.exec(`UPDATE continuum_user SET role = 'facilitador' WHERE email = 'f@x.com'`);
  const { body: p } = await f.post("/planos", {});
  t.mailer.send = async () => { throw new Error("fora"); };
  const c = (await f.post(`/planos/${p.id}/convite`, { email: "m@x.com" })).body;
  assert.equal(c.enviado, false);
  const tok = /convite\/(\S+)/.exec(c.link)![1];
  assert.equal((await outro.get(`/convites/${tok}`)).body.temConta, true);
  assert.equal((await outro.post(`/convites/${tok}`, { password: "errada-999" })).status, 401); // logado em outra conta não leva o plano
  assert.equal((await m.post(`/convites/${tok}`, {})).status, 200); // já logado na conta certa: um toque
  assert.equal((await m.get("/planos")).body.length, 1);
  t.clock.t += 15 * 86400_000;
  const { body: p2 } = await f.post("/planos", {});
  const c2 = (await f.post(`/planos/${p2.id}/convite`, { email: "m@x.com" })).body;
  t.clock.t += 15 * 86400_000;
  assert.equal((await m.get(`/convites/${/convite\/(\S+)/.exec(c2.link)![1]}`)).status, 400);
});
