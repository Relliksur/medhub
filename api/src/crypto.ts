// Primitivas de criptografia (Web Crypto: igual no Workers e no Node).
const enc = new TextEncoder();

export function randomBytes(n: number): Uint8Array {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return b;
}

export function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const x of bytes) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromB64url(s: string): Uint8Array {
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + pad);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (x) => x.toString(16).padStart(2, "0")).join("");

export const randomToken = (bytes = 32) => b64url(randomBytes(bytes));

export async function sha256Hex(s: string): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
}

export async function hmacHex(key: string, msg: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, enc.encode(msg)));
}

// Comparação em tempo constante (para hashes/códigos do mesmo tamanho).
export function safeEqual(a: string, b: string): boolean {
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

// Código numérico de N dígitos sem viés (rejeita valores que enviesariam o módulo).
export function randomDigits(n = 6): string {
  let out = "";
  while (out.length < n) {
    const v = randomBytes(1)[0];
    if (v < 250) out += String(v % 10);
  }
  return out;
}

// ---------- senhas ----------
// PBKDF2-HMAC-SHA256. O Workers limita a 100.000 iterações; compensamos com um "pepper"
// (segredo do servidor, fora do banco): o hash gravado é inútil sem ele, mesmo com o banco vazado.
// Formato: pbkdf2-sha256$<iterações>$<salt>$<hash>. Mudou o custo? verifyPassword avisa (needsRehash).
export const PBKDF2_ITERATIONS = 100_000;

async function pbkdf2(password: string, pepper: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const prehashed = await hmacHex(pepper, password);
  const key = await crypto.subtle.importKey("raw", enc.encode(prehashed), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations }, key, 256);
  return new Uint8Array(bits);
}

export async function hashPassword(password: string, pepper: string, iterations = PBKDF2_ITERATIONS): Promise<string> {
  const salt = randomBytes(16);
  const h = await pbkdf2(password, pepper, salt, iterations);
  return `pbkdf2-sha256$${iterations}$${b64url(salt)}$${b64url(h)}`;
}

export async function verifyPassword(password: string, stored: string, pepper: string): Promise<{ ok: boolean; needsRehash: boolean }> {
  const [alg, it, salt, hash] = stored.split("$");
  const iterations = Number(it);
  if (alg !== "pbkdf2-sha256" || !Number.isInteger(iterations) || iterations < 1 || !salt || !hash) return { ok: false, needsRehash: false };
  const h = await pbkdf2(password, pepper, fromB64url(salt), iterations);
  return { ok: safeEqual(b64url(h), hash), needsRehash: iterations < PBKDF2_ITERATIONS };
}
