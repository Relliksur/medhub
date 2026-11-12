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
import { serveMedia, type MediaStore } from "./media.ts";
import type { ServiceCtx } from "./runtime.ts";

const MAX_BODY = 2 * 1024 * 1024;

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
      default: throw new HttpError(404, "unknown_function", "Função desconhecida");
    }
  };
  app.all("/functions/:name", run);
  app.all("/api/functions/:name", run);

  app.get("/api/media", async (c) => {
    const m = deps.media(c);
    return serveMedia(m.store, m.secret, new URL(c.req.url));
  });
}
