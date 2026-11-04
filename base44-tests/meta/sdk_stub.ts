// Substitui o SDK do Base44 nos testes: o "banco" e o usuário logado são controlados pelo teste.
export const __db: any = {};
let user: any = null;
export const __setUser = (u: any) => { user = u; };
export function createClientFromRequest(_req: Request) {
  return {
    asServiceRole: __db,
    auth: { me: async () => { if (!user) throw new Error('401'); return user; } },
  };
}
