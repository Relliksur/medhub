// Regra efetiva de cada entidade/operação.
// Base: o RLS herdado da Base44 (entities.json). Exceções explícitas abaixo.
// Entidade sem regra = NEGADO (falha fechado).
import { META } from "./meta.ts";
import type { Op, Rule } from "./rls.ts";

// A entidade User é embutida na Base44 (sem RLS no arquivo). Política aqui:
//  - ler: o próprio usuário, master, ou usuários da mesma holding;
//  - criar/alterar/excluir: nunca pelo cliente. Perfil vai por /auth/me (só nome e
//    telefone); clinic_ids/holding_id são calculados pelo servidor; convites e papéis
//    passam por rotas próprias (fase 3).
const OVERRIDES: Record<string, Partial<Record<Op, Rule>>> = {
  User: {
    read: {
      $or: [
        { id: "{{user.id}}" },
        { "data.holding_id": "{{user.data.holding_id}}" },
        { user_condition: { role: "master" } },
      ],
    },
    create: false,
    update: false,
    delete: false,
  },
};

export function ruleFor(entity: string, op: Op): Rule {
  const o = OVERRIDES[entity]?.[op];
  if (o !== undefined) return o;
  const r = (META[entity]?.rls as Record<string, Rule> | null | undefined)?.[op];
  return r === undefined ? false : r;
}
