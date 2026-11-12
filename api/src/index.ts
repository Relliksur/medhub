import type { Db } from "./db.ts";
import { createApp } from "./routes.ts";

export type Env = {
  DB: D1Database;
};

// FASE 2: a autenticação (fase 3) ainda não existe, então toda rota de dados responde 401.
// Isso é proposital: nenhum dado fica acessível antes de o login estar pronto e testado.
export default createApp<Env>({
  db: (env) => env.DB as unknown as Db,
  authenticate: async () => null,
});
