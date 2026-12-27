// Armazenamento de mídia (imagens/áudios/documentos recebidos pelo WhatsApp etc.).
//
// CUSTO: usa o R2. Só funciona quando o Worker tem o binding MEDIA (bucket criado). Sem ele,
// as demais funções seguem normais e só a visualização de mídia avisa que não está configurada.
// Os arquivos são servidos por links assinados que expiram; o conteúdo é servido "isolado"
// (sandbox + nosniff) porque quem envia o arquivo é um terceiro (o cliente no WhatsApp).
import { hmacHex, randomToken, safeEqual } from "../crypto.ts";

export interface MediaStore {
  put(key: string, data: ArrayBuffer, contentType: string): Promise<void>;
  get(key: string): Promise<{ body: ReadableStream; contentType: string; size: number } | null>;
}

export class R2MediaStore implements MediaStore {
  private bucket: R2Bucket;
  constructor(bucket: R2Bucket) {
    this.bucket = bucket;
  }
  async put(key: string, data: ArrayBuffer, contentType: string): Promise<void> {
    await this.bucket.put(key, data, { httpMetadata: { contentType } });
  }
  async get(key: string) {
    const o = await this.bucket.get(key);
    if (!o) return null;
    return { body: o.body, contentType: o.httpMetadata?.contentType || "application/octet-stream", size: o.size };
  }
}

export class MediaUnavailable extends Error {}

// Faz o papel de b.integrations.Core.* que as funções usavam na Base44.
export function mediaIntegration(store: MediaStore | null, appUrl: string, secret: string) {
  return {
    Core: {
      available: !!store,
      async UploadPrivateFile({ file }: { file: Blob & { name?: string } }): Promise<{ file_uri: string }> {
        if (!store) throw new MediaUnavailable("O armazenamento de arquivos ainda não foi ativado neste sistema. Por enquanto, só mensagens de texto.");
        const key = `media/${randomToken(18)}`;
        await store.put(key, await file.arrayBuffer(), file.type || "application/octet-stream");
        return { file_uri: key };
      },
      async CreateFileSignedUrl({ file_uri, expires_in = 3600 }: { file_uri: string; expires_in?: number }): Promise<{ signed_url: string }> {
        const exp = Math.floor(Date.now() / 1000) + Math.min(Math.max(expires_in, 60), 86400);
        const sig = await hmacHex(secret, `media:${file_uri}:${exp}`);
        return { signed_url: `${appUrl}/api/media?k=${encodeURIComponent(file_uri)}&exp=${exp}&sig=${sig}` };
      },
    },
  };
}

// GET /api/media?k=&exp=&sig=
export async function serveMedia(store: MediaStore | null, secret: string, url: URL, nowSec = Math.floor(Date.now() / 1000)): Promise<Response> {
  const key = url.searchParams.get("k") ?? "";
  const exp = Number(url.searchParams.get("exp"));
  const sig = url.searchParams.get("sig") ?? "";
  if (!store || !key.startsWith("media/") || key.includes("..") || !Number.isFinite(exp) || exp <= nowSec) return new Response("Not found", { status: 404 });
  if (!safeEqual(await hmacHex(secret, `media:${key}:${exp}`), sig)) return new Response("Not found", { status: 404 });
  const obj = await store.get(key);
  if (!obj) return new Response("Not found", { status: 404 });
  return new Response(obj.body, {
    headers: {
      "Content-Type": obj.contentType,
      "Content-Length": String(obj.size),
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox; default-src 'none'",
      // só mídia comum abre no navegador; qualquer outro tipo (html, svg, scripts...) é baixado
      "Content-Disposition": /^(image\/(png|jpe?g|gif|webp)|audio\/|video\/|application\/pdf$)/i.test(obj.contentType) ? "inline" : "attachment",
    },
  });
}

