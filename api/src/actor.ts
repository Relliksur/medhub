import type { RlsUser } from "./rls.ts";

// Quem está pedindo. `service: true` é o papel de serviço (funções do servidor, cron,
// importação): ignora RLS. NUNCA é construído a partir de dados da requisição.
export interface Actor {
  user: RlsUser | null;
  service?: boolean;
}

export const SERVICE: Actor = { user: null, service: true };
