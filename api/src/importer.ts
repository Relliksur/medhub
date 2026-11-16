// Importação dos dados exportados da Base44 (fase 6).
//
// Entrada: um arquivo por entidade (JSON ou CSV), no formato que o painel/SDK da Base44 exporta.
// Saída: relatório + comandos SQL (INSERT OR IGNORE, então repetir a importação não duplica).
//
// Regras:
//  - passa pelas mesmas validações da API (enum, obrigatório, tipo), mas uma linha ruim NÃO derruba
//    as demais: vai para o relatório de rejeitadas;
//  - preserva id, created_date, updated_date e created_by (os vínculos entre entidades usam esses ids);
//  - ChannelSecret: tokens em texto simples são cifrados aqui (AES-GCM, chave SECRETS_KEY); linhas
//    "lock" (trava do agendador) são descartadas;
//  - User: e-mail normalizado; e-mails repetidos (mesmo e-mail com maiúsculas diferentes) são
//    fundidos no registro mais antigo e os demais ids são REMAPEADOS em ClinicMember.user_id;
//  - senhas não migram (a Base44 não as entrega): cada pessoa usa "Esqueci a senha" ou o Google.
import type { Db, Stmt } from "./db.ts";
import { DataService } from "./data.ts";
import { SERVICE } from "./actor.ts";
import { META, hasEntity, type FieldMeta } from "./meta.ts";
import { SecretBox } from "./meta/secrets.ts";

type Rec = Record<string, unknown>;

// ---------- leitura dos arquivos ----------
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (q) {
      if (ch === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else cell += ch;
  }
  if (cell !== "" || row.length) { row.push(cell); if (row.length > 1 || row[0] !== "") rows.push(row); }
  return rows;
}

// CSV só tem texto: devolve cada célula no tipo que o campo espera. Vazio = campo ausente.
function coerceCsv(f: FieldMeta | undefined, v: string): unknown {
  if (v === "") return undefined;
  if (!f) return v;
  if (f.kind === "bool") { const l = v.trim().toLowerCase(); return l === "true" || l === "1" || l === "sim" ? true : l === "false" || l === "0" || l === "não" || l === "nao" ? false : v; }
  if (f.kind === "number") { const n = Number(v); return Number.isFinite(n) ? n : v; }
  if (f.kind === "json") { try { return JSON.parse(v); } catch { return v; } }
  return v;
}

export function parseRecords(entity: string, text: string, format: "json" | "csv"): Rec[] {
  if (format === "json") {
    const j = JSON.parse(text.replace(/^﻿/, ""));
    const arr = Array.isArray(j) ? j : Array.isArray(j?.data) ? j.data : Array.isArray(j?.items) ? j.items : Array.isArray(j?.results) ? j.results : Array.isArray(j?.records) ? j.records : null;
    if (!arr) throw new Error(`${entity}: o JSON precisa ser uma lista de registros`);
    return arr.filter((x: unknown) => x && typeof x === "object") as Rec[];
  }
  const [head, ...body] = parseCsv(text);
  if (!head) return [];
  const fields = META[entity]?.fields ?? {};
  return body.map((cells) => {
    const r: Rec = {};
    head.forEach((h, i) => { const v = coerceCsv(fields[h], cells[i] ?? ""); if (v !== undefined) r[h] = v; });
    return r;
  });
}

// A Base44 exporta o id como `id` (JSON) ou `_id`/`id` (alguns painéis) e datas como created_date.
// Campos de sistema extras (`_id`, `app_id`, `is_sample`, `entity_name`...) não existem aqui.
function normalizeSystem(r: Rec): Rec {
  const o: Rec = { ...r };
  if (o.id == null && typeof o._id === "string") o.id = o._id;
  if (o.created_date == null && typeof o.created_at === "string") o.created_date = o.created_at;
  if (o.updated_date == null && typeof o.updated_at === "string") o.updated_date = o.updated_at;
  return o;
}

// ---------- captura de SQL ----------
const lit = (v: unknown): string => {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "NULL";
  if (typeof v === "boolean") return v ? "1" : "0";
  return `'${String(v).replace(/'/g, "''")}'`;
};

// Banco "de mentira" que só registra os INSERTs como texto SQL. Leituras (guardas) não acontecem
// com o ator de serviço, então não há o que responder.
export class SqlCaptureDb implements Db {
  readonly lines: string[] = [];
  prepare(sql: string): Stmt {
    const self = this;
    const mk = (params: unknown[]): Stmt => ({
      bind: (...v: unknown[]) => mk(v),
      async run() {
        let i = 0;
        self.lines.push(sql.replace(/^INSERT INTO/, "INSERT OR IGNORE INTO").replace(/\?/g, () => lit(params[i++])) + ";");
        return { meta: { changes: 1 } };
      },
      async all() { throw new Error("SqlCaptureDb não lê"); },
      async first() { throw new Error("SqlCaptureDb não lê"); },
    });
    return mk([]);
  }
  async batch(stmts: Stmt[]) { for (const s of stmts) await s.run(); return []; }
}

// ---------- importação ----------
export interface ImportInput { entity: string; records: Rec[] }
export interface Rejected { entity: string; id: string | null; reason: string }
export interface ImportReport {
  repaired: { entity: string; id: string | null; what: string }[];
  imported: Record<string, number>;
  rejected: Rejected[];
  unknownFields: Record<string, string[]>; // campos do export que não existem no esquema (ignorados)
  mergedUsers: { kept: string; dropped: string; email: string }[];
  sealedSecrets: number;
  droppedLocks: number;
  externalFiles: Record<string, number>; // campos com URL de arquivo hospedado na Base44
  sql: string;
}

// Colunas que o export CSV do painel acrescenta e que não existem no esquema novo (sem perda de dado útil).
const BASE44_ONLY = ["created_by_id", "is_sample"];
const BASE44_HOST = /https?:\/\/[^\s"']*(base44\.(app|com)|supabase\.co\/storage)[^\s"']*/i;
// Entidades na ordem de importação (só importa quando há referência de unicidade a resolver: User primeiro).
const FIRST = ["User"];

export async function runImport(inputs: ImportInput[], opts: { secretsKey?: string } = {}): Promise<ImportReport> {
  const cap = new SqlCaptureDb();
  const svc = new DataService(cap);
  const report: ImportReport = { repaired: [], imported: {}, rejected: [], unknownFields: {}, mergedUsers: [], sealedSecrets: 0, droppedLocks: 0, externalFiles: {}, sql: "" };
  const box = opts.secretsKey ? new SecretBox(opts.secretsKey) : null;
  const ordered = [...inputs].sort((a, b) => Number(FIRST.includes(b.entity)) - Number(FIRST.includes(a.entity)));
  const userRemap = new Map<string, string>(); // id descartado -> id mantido

  for (const { entity, records } of ordered) {
    if (!hasEntity(entity)) { report.rejected.push({ entity, id: null, reason: "entidade desconhecida (arquivo ignorado)" }); continue; }
    const fields = META[entity].fields;
    const unknown = new Set<string>();
    let rows = records.map(normalizeSystem);

    if (entity === "User") {
      // fundir e-mails que só diferem em maiúsculas/espaços: fica o mais antigo
      const byEmail = new Map<string, Rec>();
      const sorted = [...rows].sort((a, b) => String(a.created_date ?? "").localeCompare(String(b.created_date ?? "")));
      for (const u of sorted) {
        const email = typeof u.email === "string" ? u.email.trim().toLowerCase() : "";
        if (!email) { report.rejected.push({ entity, id: String(u.id ?? ""), reason: "usuário sem e-mail" }); continue; }
        u.email = email;
        const kept = byEmail.get(email);
        if (!kept) byEmail.set(email, u);
        else {
          userRemap.set(String(u.id), String(kept.id));
          report.mergedUsers.push({ kept: String(kept.id), dropped: String(u.id), email });
          // se o duplicado tem papel mais alto, mantém o mais alto (nunca rebaixa por acidente de fusão)
          const rank: Record<string, number> = { user: 0, admin: 1, master: 2 };
          if ((rank[String(u.role)] ?? 0) > (rank[String(kept.role)] ?? 0)) kept.role = u.role;
        }
      }
      rows = [...byEmail.values()];
    }

    if (entity === "ClinicMember") {
      rows = rows.map((r) => (typeof r.user_id === "string" && userRemap.has(r.user_id) ? { ...r, user_id: userRemap.get(r.user_id) } : r));
    }

    for (const r of rows) {
      for (const k of Object.keys(r)) if (!fields[k] && !["id", "created_date", "updated_date", "created_by", ...BASE44_ONLY].includes(k)) unknown.add(k);
      // arquivos hospedados na Base44: só contamos (a cópia para o R2 é uma etapa separada)
      for (const [k, v] of Object.entries(r)) {
        const s = typeof v === "string" ? v : v && typeof v === "object" ? JSON.stringify(v) : "";
        if (s && BASE44_HOST.test(s)) report.externalFiles[`${entity}.${k}`] = (report.externalFiles[`${entity}.${k}`] ?? 0) + 1;
      }

      let item: Rec = r;
      if (entity === "Contact" && !(typeof r.name === "string" && r.name.trim())) {
        // a Base44 aceitou lead sem nome; aqui o nome é obrigatório. Não perder o lead (e as tarefas ligadas a ele).
        const alt = [r.phone, r.instagram, r.email].find((x) => typeof x === "string" && x.trim());
        item = { ...r, name: typeof alt === "string" ? alt.trim() : "(sem nome)" };
        report.repaired.push({ entity, id: r.id == null ? null : String(r.id), what: "lead sem nome: usado telefone/instagram/e-mail ou '(sem nome)'" });
      }
      if (entity === "ChannelSecret") {
        if (r.kind === "lock") { report.droppedLocks++; continue; }
        if (typeof r.value === "string" && !SecretBox.isSealed(r.value)) {
          if (!box) { report.rejected.push({ entity, id: String(r.id ?? ""), reason: "ChannelSecret em texto simples e SECRETS_KEY não informada" }); continue; }
          item = { ...r, value: await box.seal(r.value, `${r.owner_type}|${r.owner_id}|${r.kind}`) };
          report.sealedSecrets++;
        }
      }
      try {
        await svc.create(SERVICE, entity, item, { preserve: true });
        report.imported[entity] = (report.imported[entity] ?? 0) + 1;
      } catch (e: any) {
        report.rejected.push({ entity, id: r.id == null ? null : String(r.id), reason: e?.message ?? String(e) });
      }
    }
    if (unknown.size) report.unknownFields[entity] = [...unknown].sort();
  }
  report.sql = cap.lines.join("\n") + (cap.lines.length ? "\n" : "");
  return report;
}
