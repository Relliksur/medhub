// Helpers shared by the Integrações wizard and the Formulários report page.
// The heavy lifting (reading the sheet, creating leads) lives in base44/functions/sheetSync.

export const TARGET_FIELDS = [
  { value: "", label: "Só guardar (não vira campo do lead)" },
  { value: "name", label: "Nome" },
  { value: "phone", label: "Telefone / WhatsApp" },
  { value: "instagram", label: "Instagram" },
  { value: "email", label: "E-mail" },
  { value: "submitted_at", label: "Data/hora do envio" },
];

export function extractSheetRef(url) {
  const id = String(url || "").match(/spreadsheets\/d\/([a-zA-Z0-9-_]+)/)?.[1] || null;
  const gid = String(url || "").match(/[#&?]gid=(\d+)/)?.[1] || "0";
  return { sheetId: id, gid };
}

// "Seu @ do instagram (short-text)" -> "Seu @ do instagram"
export function cleanHeader(header) {
  return String(header || "")
    .replace(/\s*\((short-text|long-text|multiple-choice|email|phone|calendly|url|number|date|dropdown|checkbox)\)\s*$/i, "")
    .trim();
}

const strip = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

const TARGET_PATTERNS = [
  ["submitted_at", /(submitted|enviado em|data (do )?(envio|resposta)|timestamp|carimbo)/],
  ["instagram", /(instagram|\binsta\b)/],
  ["email", /(e-?mail)/],
  ["phone", /(whats|telefone|celular|\bfone\b|phone)/],
  ["name", /(\bnome\b|\bname\b)/],
];

export function suggestMapping(headers) {
  const mapping = {};
  const used = new Set();
  headers.forEach((h) => {
    const n = strip(h);
    for (const [target, re] of TARGET_PATTERNS) {
      if (!used.has(target) && re.test(n)) {
        mapping[h] = target;
        used.add(target);
        return;
      }
    }
    mapping[h] = "";
  });
  return mapping;
}

export function suggestKeyColumn(headers) {
  return headers.find((h) => /(response.?id|identificador|^id$|\bid\b)/.test(strip(h))) || "";
}

export function generateToken() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function webhookUrl() {
  return `${window.location.origin}/functions/sheetSync`;
}

// Google Apps Script pasted once into the spreadsheet (Extensões > Apps Script). It sends
// the most recent rows whenever the sheet changes; the server ignores rows it already has,
// so resending is always safe.
export function buildAppsScript({ token, endpoint, gid }) {
  return `// Med Hub — envia novas linhas desta planilha para o CRM (Triagem)
const ENDPOINT = '${endpoint}';
const TOKEN = '${token}';
const GID = ${Number(gid) || 0};

function enviarNovasLinhas() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheets().filter(function (s) { return s.getSheetId() === GID; })[0] || ss.getSheets()[0];
  const values = sheet.getDataRange().getDisplayValues();
  if (values.length < 2) return;
  const headers = values[0].map(function (h) { return String(h).trim(); });
  const rows = values.slice(Math.max(1, values.length - 50)).map(function (r) {
    const o = {};
    headers.forEach(function (h, i) { if (h) o[h] = r[i]; });
    return o;
  });
  UrlFetchApp.fetch(ENDPOINT, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({ action: 'push', token: TOKEN, rows: rows }),
    muteHttpExceptions: true
  });
}

// Rode esta função UMA vez (menu Executar) para ativar o envio automático.
function ativarEnvioAutomatico() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('enviarNovasLinhas').forSpreadsheet(SpreadsheetApp.getActive()).onChange().create();
  enviarNovasLinhas();
}
`;
}

const NON_INSIGHT_HEADER = /(latitude|longitude|zip|cep|response ?id|\bid\b|utm|timezone|continent|ai feedback|started at|submitted at|calendly|agenda)/i;
const DATE_LIKE = /^(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{4})/;

// Looks at the stored answers and decides, per column, how to show it: multiple-choice style
// columns become distributions, numeric columns become an average, long text stays in the
// per-response detail. Works for any sheet — nothing here knows about a specific form.
export function analyzeColumns(records, headers, excluded = new Set()) {
  const out = [];
  for (const h of headers) {
    if (excluded.has(h)) continue;
    const values = records.map((r) => String(r.data?.[h] ?? "").trim()).filter(Boolean);
    if (values.length === 0) continue;
    const label = cleanHeader(h);
    if (values.every((v) => DATE_LIKE.test(v) || /^https?:\/\//.test(v))) continue;

    if (/score|pontua|nota\b/i.test(h) && values.every((v) => !isNaN(Number(String(v).replace(",", "."))))) {
      const nums = values.map((v) => Number(String(v).replace(",", ".")));
      out.push({ header: h, label, kind: "number", avg: nums.reduce((a, b) => a + b, 0) / nums.length, min: Math.min(...nums), max: Math.max(...nums), n: nums.length });
      continue;
    }
    if (NON_INSIGHT_HEADER.test(h)) continue;

    const counts = {};
    values.forEach((v) => { counts[v] = (counts[v] || 0) + 1; });
    const distinct = Object.keys(counts).length;
    const maxLen = Math.max(...values.map((v) => v.length));
    if (distinct <= 12 && maxLen <= 90 && !(distinct === 1 && values.length > 3)) {
      const items = Object.entries(counts).map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count);
      out.push({ header: h, label, kind: "choice", items, n: values.length });
    }
  }
  return out;
}
