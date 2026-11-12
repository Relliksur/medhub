// Verificação do id_token do Google (login com Google), sem bibliotecas:
// assinatura RS256 contra as chaves públicas do Google + checagem de emissor, público,
// validade, nonce e e-mail verificado.
import { fromB64url } from "./crypto.ts";
import { HttpError } from "./errors.ts";

export const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";

export interface GoogleClaims {
  sub: string;
  email: string;
  name?: string;
}

const bad = (why: string) => new HttpError(401, "invalid_google_token", `Login com Google inválido (${why})`);
const dec = new TextDecoder();
const parse = (s: string) => JSON.parse(dec.decode(fromB64url(s)));

export async function verifyGoogleIdToken(
  idToken: string,
  o: { clientId: string; nonce: string; nowMs: number; fetchFn: typeof fetch },
): Promise<GoogleClaims> {
  const parts = idToken.split(".");
  if (parts.length !== 3) throw bad("formato");
  let header: any, payload: any;
  try {
    header = parse(parts[0]);
    payload = parse(parts[1]);
  } catch {
    throw bad("formato");
  }
  if (header.alg !== "RS256" || typeof header.kid !== "string") throw bad("algoritmo");

  const res = await o.fetchFn(GOOGLE_JWKS_URL);
  if (!res.ok) throw new HttpError(502, "google_unavailable", "Não foi possível falar com o Google agora");
  const jwks = (await res.json()) as { keys?: any[] };
  const jwk = jwks.keys?.find((k) => k.kid === header.kid && k.kty === "RSA");
  if (!jwk) throw bad("chave");
  const key = await crypto.subtle.importKey("jwk", { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, fromB64url(parts[2]) as BufferSource, new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  if (!ok) throw bad("assinatura");

  if (payload.iss !== "https://accounts.google.com" && payload.iss !== "accounts.google.com") throw bad("emissor");
  if (payload.aud !== o.clientId) throw bad("público");
  if (typeof payload.exp !== "number" || payload.exp * 1000 <= o.nowMs) throw bad("expirado");
  if (payload.nonce !== o.nonce) throw bad("nonce");
  if (typeof payload.sub !== "string" || !payload.sub) throw bad("sub");
  if (payload.email_verified !== true || typeof payload.email !== "string") throw new HttpError(403, "email_not_verified", "O e-mail da conta Google não está verificado");
  return { sub: payload.sub, email: payload.email, ...(typeof payload.name === "string" ? { name: payload.name } : {}) };
}
