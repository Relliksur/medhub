#!/usr/bin/env node
// Agente de teste visual do RubroCRM: loga, visita as telas principais, tira screenshot de
// cada uma, testa o fluxo de "Novo Lead" e (se master) o novo menu de usuário, e reporta
// qualquer erro de console/página. Serve para pegar regressões de layout automaticamente
// (o motivo de existir: os bugs de --radius/linha do fluxo que o Rubens reportou por print).
//
// Uso:
//   npx playwright install chromium   (uma vez, se ainda não tiver os browsers baixados)
//   node scripts/visual-crawl.mjs
//
// Variáveis (mesma convenção do scripts/crm_funil.py da skill de prospecção):
//   RUBROCRM_URL            (padrão: https://crm.rubrostudios.com.br)
//   RUBROCRM_EMAIL / RUBROCRM_PASSWORD   (login por formulário, se não houver sessão salva)
//   RUBROCRM_COOKIE_FILE    (padrão: ~/.cache/rubrocrm_session.json — reaproveita a sessão
//                            já aberta pelo crm_funil.py, evitando passar pelo MFA de novo)
//   VISUAL_CRAWL_OUT        (padrão: ./screenshots/<timestamp>/)
import { chromium } from "playwright";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const BASE_URL = (process.env.RUBROCRM_URL || "https://crm.rubrostudios.com.br").replace(/\/$/, "");
const EMAIL = process.env.RUBROCRM_EMAIL || "";
const PASSWORD = process.env.RUBROCRM_PASSWORD || "";
const COOKIE_FILE = process.env.RUBROCRM_COOKIE_FILE || path.join(os.homedir(), ".cache", "rubrocrm_session.json");
const OUT_DIR = process.env.VISUAL_CRAWL_OUT || path.join("screenshots", new Date().toISOString().replace(/[:.]/g, "-"));
const SESSION_COOKIE_NAME = "medhub_session";

// Rotas a visitar: as do menu principal (as mesmas que o Rubens reportou com problema de
// layout) + /crm (para testar o modal "Novo Lead") + /holdings (só aparece pra master).
const ROUTES = [
  { path: "/", name: "dashboard" },
  { path: "/inbox", name: "conversas" },
  { path: "/schedule", name: "agenda" },
  { path: "/social", name: "fluxo-social" },
  { path: "/atendimento", name: "fluxo-atendimento" },
  { path: "/vendas", name: "fluxo-vendas" },
  { path: "/pos-vendas", name: "fluxo-pos-vendas" },
  { path: "/crm", name: "crm" },
  { path: "/holdings", name: "holdings" },
  { path: "/profile", name: "perfil" },
];

function readSavedCookie() {
  try {
    const saved = JSON.parse(fs.readFileSync(COOKIE_FILE, "utf8"));
    const raw = saved?.cookie;
    if (!raw || !raw.startsWith(SESSION_COOKIE_NAME + "=")) return null;
    return raw.slice(SESSION_COOKIE_NAME.length + 1);
  } catch {
    return null;
  }
}

async function login(page, context) {
  const tokenFromFile = readSavedCookie();
  if (tokenFromFile) {
    const { hostname } = new URL(BASE_URL);
    await context.addCookies([
      { name: SESSION_COOKIE_NAME, value: tokenFromFile, domain: hostname, path: "/", httpOnly: true, secure: true, sameSite: "Lax" },
    ]);
    await page.goto(BASE_URL + "/", { waitUntil: "networkidle" });
    if (!page.url().includes("/login")) {
      console.log("Sessão reaproveitada de " + COOKIE_FILE);
      return true;
    }
    console.log("Sessão salva expirou ou é inválida; caindo para login por formulário.");
  }

  if (!EMAIL || !PASSWORD) {
    console.error(
      "Sem sessão válida em " + COOKIE_FILE + " e sem RUBROCRM_EMAIL/RUBROCRM_PASSWORD no ambiente.\n" +
      "Rode primeiro `python3 crm_funil.py login` (mesma skill de prospecção) para gerar uma sessão,\n" +
      "ou defina RUBROCRM_EMAIL/RUBROCRM_PASSWORD (não funciona se a conta tiver MFA por e-mail ativo)."
    );
    return false;
  }

  await page.goto(BASE_URL + "/login", { waitUntil: "networkidle" });
  await page.fill("#email", EMAIL);
  await page.fill("#password", PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForLoadState("networkidle");
  if (page.url().includes("mfa=1") || (await page.locator("#mfa-code").count()) > 0) {
    console.error("Login pediu código de MFA por e-mail — este script não lê e-mail. Gere a sessão com `crm_funil.py login` e rode de novo.");
    return false;
  }
  return true;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
    args: ["--no-sandbox"],
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  const report = { base_url: BASE_URL, out_dir: OUT_DIR, pages: [], errors: [] };
  page.on("pageerror", (err) => report.errors.push({ where: page.url(), kind: "pageerror", message: String(err) }));
  page.on("console", (msg) => {
    if (msg.type() === "error") report.errors.push({ where: page.url(), kind: "console.error", message: msg.text() });
  });

  const ok = await login(page, context);
  if (!ok) {
    await browser.close();
    process.exit(1);
  }

  for (const r of ROUTES) {
    try {
      await page.goto(BASE_URL + r.path, { waitUntil: "networkidle", timeout: 20000 });
      await page.waitForTimeout(400); // deixa animações/menus assentarem antes do print
      const file = path.join(OUT_DIR, `${r.name}.png`);
      await page.screenshot({ path: file, fullPage: true });
      report.pages.push({ path: r.path, screenshot: file, ok: true });
      console.log(`✓ ${r.path} -> ${file}`);
    } catch (e) {
      report.pages.push({ path: r.path, ok: false, error: String(e) });
      console.log(`✗ ${r.path}: ${e}`);
    }
  }

  // Fluxo de criação: /crm -> botão "Novo Lead" -> modal -> screenshot -> fecha com Esc.
  try {
    await page.goto(BASE_URL + "/crm", { waitUntil: "networkidle" });
    const newLeadBtn = page.getByRole("button", { name: /novo lead/i }).first();
    if (await newLeadBtn.count()) {
      await newLeadBtn.click();
      await page.waitForSelector('text="Novo Lead"', { timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(300);
      const file = path.join(OUT_DIR, "crm-novo-lead-modal.png");
      await page.screenshot({ path: file, fullPage: true });
      report.pages.push({ path: "/crm (modal Novo Lead)", screenshot: file, ok: true });
      console.log(`✓ modal Novo Lead -> ${file}`);
      await page.keyboard.press("Escape");
    } else {
      console.log("( botão 'Novo Lead' não encontrado — usuário sem permissão add_lead, ou rota mudou )");
    }
  } catch (e) {
    report.pages.push({ path: "/crm (modal Novo Lead)", ok: false, error: String(e) });
    console.log(`✗ modal Novo Lead: ${e}`);
  }

  // Menu de usuário (só master): clica no bloco do usuário na base da sidebar e tira print
  // do menu "visualizar como empresa / simular papel" aberto.
  try {
    await page.goto(BASE_URL + "/", { waitUntil: "networkidle" });
    const userBtn = page.locator("aside button").last();
    await userBtn.click();
    await page.waitForTimeout(300);
    const file = path.join(OUT_DIR, "menu-usuario-master.png");
    await page.screenshot({ path: file, fullPage: true });
    report.pages.push({ path: "menu de usuário (master)", screenshot: file, ok: true });
    console.log(`✓ menu de usuário -> ${file}`);
  } catch (e) {
    report.pages.push({ path: "menu de usuário (master)", ok: false, error: String(e) });
    console.log(`✗ menu de usuário: ${e}`);
  }

  await browser.close();

  const reportFile = path.join(OUT_DIR, "report.json");
  fs.writeFileSync(reportFile, JSON.stringify(report, null, 2));

  const failedPages = report.pages.filter((p) => !p.ok);
  console.log(`\n${report.pages.length} telas visitadas, ${failedPages.length} falharam, ${report.errors.length} erros de console/página.`);
  console.log(`Relatório completo: ${reportFile}`);
  if (report.errors.length) {
    console.log("\nErros capturados:");
    for (const e of report.errors.slice(0, 20)) console.log(`  [${e.kind}] ${e.where}: ${e.message}`);
  }
  process.exit(failedPages.length || report.errors.length ? 1 : 0);
}

main();
