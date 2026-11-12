// Criptografia dos segredos dos canais (App Secret e tokens da Meta/Instagram) em repouso.
//
// Na Base44 esses valores ficavam em texto simples na entidade ChannelSecret. Aqui o valor é
// gravado como "enc:v1:<iv>:<texto cifrado>" (AES-256-GCM). A chave vem de um segredo do
// servidor (SECRETS_KEY) que NÃO está no banco: quem obtiver só o banco (backup, exportação,
// vazamento) não consegue ler os tokens. O "AAD" amarra o texto cifrado ao seu dono/tipo, então
// copiar o valor de uma linha para outra não funciona.
import { b64url, fromB64url, randomBytes } from "../crypto.ts";

const PREFIX = "enc:v1:";
const te = new TextEncoder();
const td = new TextDecoder();

export class SecretBox {
  private key: Promise<CryptoKey>;
  constructor(secret: string) {
    if (!secret || secret.length < 32) throw new Error("SECRETS_KEY ausente ou curta demais (mínimo 32 caracteres)");
    this.key = crypto.subtle.digest("SHA-256", te.encode(secret)).then((raw) => crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]));
  }

  static isSealed(v: unknown): boolean {
    return typeof v === "string" && v.startsWith(PREFIX);
  }

  async seal(plain: string, aad: string): Promise<string> {
    const iv = randomBytes(12);
    const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource, additionalData: te.encode(aad) as BufferSource }, await this.key, te.encode(plain));
    return `${PREFIX}${b64url(iv)}:${b64url(new Uint8Array(ct))}`;
  }

  // Valor sem o prefixo é "legado" (texto simples importado): devolvido como está.
  async open(stored: string, aad: string): Promise<string> {
    if (!SecretBox.isSealed(stored)) return stored;
    const [iv, ct] = stored.slice(PREFIX.length).split(":");
    try {
      const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64url(iv) as BufferSource, additionalData: te.encode(aad) as BufferSource }, await this.key, fromB64url(ct) as BufferSource);
      return td.decode(pt);
    } catch {
      throw new Error("Não foi possível decifrar o segredo (chave errada ou registro alterado)");
    }
  }
}

type Rec = Record<string, any>;
// O "lock" do agendador guarda só um horário: não precisa de cifra.
const skip = (r: Rec) => r.kind === "lock";
const aadOf = (r: Rec) => `${r.owner_type}|${r.owner_id}|${r.kind}`;

// Envolve a entidade ChannelSecret: cifra na escrita e decifra na leitura, de forma transparente.
export function secretEntity(inner: any, box: SecretBox) {
  const dec = async (r: Rec | null) => (r && typeof r.value === "string" && !skip(r) ? { ...r, value: await box.open(r.value, aadOf(r)) } : r);
  const enc = async (d: Rec, base: Rec = {}) => {
    const m = { ...base, ...d };
    if (!("value" in d) || typeof d.value !== "string" || skip(m)) return d;
    return { ...d, value: await box.seal(d.value, aadOf(m)) };
  };
  return {
    ...inner,
    filter: async (...a: any[]) => Promise.all((await inner.filter(...a)).map(dec)),
    list: async (...a: any[]) => Promise.all((await inner.list(...a)).map(dec)),
    get: async (id: string) => dec(await inner.get(id)),
    create: async (d: Rec) => dec(await inner.create(await enc(d))),
    update: async (id: string, d: Rec) => dec(await inner.update(id, await enc(d, await inner.get(id)))),
  };
}

// Usado na importação (fase 6) e como rotina de manutenção: cifra o que ainda estiver em texto simples.
export async function sealLegacySecrets(rawEntity: any, box: SecretBox): Promise<number> {
  let n = 0;
  const rows: Rec[] = await rawEntity.filter({}, undefined, 5000);
  for (const r of rows) {
    if (typeof r.value !== "string" || skip(r) || SecretBox.isSealed(r.value)) continue;
    await rawEntity.update(r.id, { value: await box.seal(r.value, aadOf(r)) });
    n++;
  }
  return n;
}
