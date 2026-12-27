// Rotas das funções portadas:
//   /functions/:nome      — endereço antigo (webhook da Meta, scripts do Google Sheets)
//   /api/functions/:nome  — chamadas do navegador (equivalente a base44.functions.invoke)
//   /api/media            — arquivos de mídia por link assinado
import type { Context, Hono } from "hono";
import { csrfGuard } from "../auth-routes.ts";
import { HttpError } from "../errors.ts";
import { handleMeta } from "./handler.ts";
import { handleSheetSync } from "./sheetsync.ts";
import { handleReminders } from "./reminders.ts";
import { handleVoip } from "./prospect.ts";
import { serveMedia, type MediaStore } from "./media.ts";
import type { ServiceCtx } from "./runtime.ts";

const MAX_BODY = 2 * 1024 * 1024;
const MAX_UPLOAD = 16 * 1024 * 1024;

export interface FunctionsDeps {
  ctx: (c: Context) => ServiceCtx;
  media: (c: Context) => { store: MediaStore | null; secret: string };
}

export function mountFunctions<E extends object>(app: Hono<{ Bindings: E }>, deps: FunctionsDeps): void {
  const run = async (c: Context) => {
    const req = c.req.raw;
    if (req.method !== "GET" && req.method !== "POST") throw new HttpError(405, "method_not_allowed", "Método não permitido");
    if (req.method === "POST") {
      csrfGuard(c); // navegador de outro site não consegue agir pela sessão; Meta e Apps Script não enviam Origin
      if (Number(c.req.header("content-length") ?? 0) > MAX_BODY) throw new HttpError(413, "too_large", "Corpo grande demais");
    }
    const ctx = deps.ctx(c);
    switch (c.req.param("name")) {
      case "meta": return handleMeta(req, ctx);
      case "sheetSync": return handleSheetSync(req, ctx);
      case "checkAppointmentReminders": return handleReminders(req, ctx);
      case "voip": return handleVoip(req, ctx);
      default: throw new HttpError(404, "unknown_function", "Função desconhecida");
    }
  };
  app.all("/functions/:name", run);
  app.all("/api/functions/:name", run);

  app.get("/api/media", async (c) => {
    const m = deps.media(c);
    return serveMedia(m.store, m.secret, new URL(c.req.url));
  });

  // Envio de arquivo pelo Atendimento (equivale a base44.integrations.Core.UploadFile).
  // Devolve um link assinado de 24 h que a Meta consegue baixar na hora de enviar a mensagem.
  // Guarda no R2: sem bucket configurado responde 503 (e nada é cobrado).
  app.post("/api/upload", async (c) => {
    csrfGuard(c);
    const ctx = deps.ctx(c);
    let user: any;
    try { user = await ctx.auth.me(); } catch { throw new HttpError(401, "unauthenticated", "Faça login para continuar"); }
    const ids: string[] = user.clinic_ids || user.data?.clinic_ids || [];
    if (user.role !== "master" && ids.length === 0) throw new HttpError(403, "forbidden", "Acesso negado");
    const m = deps.media(c);
    if (!m.store) throw new HttpError(503, "storage_unavailable", "O armazenamento de arquivos ainda não foi ativado neste sistema. Por enquanto, envie só texto por aqui.");
    if (Number(c.req.header("content-length") ?? 0) > MAX_UPLOAD + 64 * 1024) throw new HttpError(413, "too_large", "O limite é 16 MB.");
    let file: unknown;
    try { file = (await c.req.formData()).get("file"); } catch { throw new HttpError(400, "invalid_form", "Envie o arquivo no campo \"file\"."); }
    if (!file || typeof file === "string" || typeof (file as Blob).arrayBuffer !== "function") throw new HttpError(400, "invalid_form", "Envie o arquivo no campo \"file\".");
    const blob = file as Blob & { name?: string };
    if (blob.size === 0) throw new HttpError(400, "empty_file", "Arquivo vazio.");
    if (blob.size > MAX_UPLOAD) throw new HttpError(413, "too_large", "O limite é 16 MB.");
    const core = ctx.asServiceRole.integrations.Core;
    const { file_uri } = await core.UploadPrivateFile({ file: blob });
    const { signed_url } = await core.CreateFileSignedUrl({ file_uri, expires_in: 86400 });
    return c.json({ file_url: signed_url });
  });
}
