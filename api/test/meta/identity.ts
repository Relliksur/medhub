// O banco simulado devolve SEMPRE o mesmo objeto para o mesmo registro, e os testes antigos
// dependem disso (seguram o objeto devolvido por create e esperam vê-lo atualizado depois).
// O banco real devolve cópias; este invólucro reproduz a identidade de objetos só para os testes.
export function makeIdentity(svc: any): { entities: any; track: (name: string, rec: any) => any } {
  const seen = new Map<string, any>();
  const track = (name: string, rec: any) => {
    if (!rec || typeof rec !== "object" || !rec.id) return rec;
    const key = name + ":" + rec.id;
    const cur = seen.get(key);
    if (!cur) { seen.set(key, rec); return rec; }
    for (const k of Object.keys(cur)) if (!(k in rec)) delete cur[k];
    Object.assign(cur, rec);
    return cur;
  };
  const entities = new Proxy({} as any, {
    get: (_t, name: string) => {
      const e = svc.entities[name];
      return {
        ...e,
        filter: async (...a: any[]) => (await e.filter(...a)).map((r: any) => track(name, r)),
        list: async (...a: any[]) => (await e.list(...a)).map((r: any) => track(name, r)),
        get: async (id: string) => track(name, await e.get(id)),
        create: async (d: any) => track(name, await e.create(d)),
        update: async (id: string, d: any) => track(name, await e.update(id, d)),
        delete: async (id: string) => { seen.delete(name + ":" + id); return e.delete(id); },
      };
    },
  });
  return { entities, track };
}
