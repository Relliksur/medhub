// Substitui o SDK da Base44 nos testes: o "banco" e o usuário logado são controlados pelo teste.
import { handleMeta } from "../../src/meta/handler.ts";

export const __db: any = {};
let user: any = null;
export const __setUser = (u: any) => { user = u; };

export function createClientFromRequest(_req: Request) {
  return {
    asServiceRole: __db,
    auth: { me: async () => { if (!user) throw new Error("401"); return user; } },
    appUrl: "https://med-hub.base44.app", // endereço usado nas expectativas dos testes antigos
  };
}

// Mesma assinatura que a função tinha na Base44: handler(req)
export const handler = (req: Request) => handleMeta(req, createClientFromRequest(req));
