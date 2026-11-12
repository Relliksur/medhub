// Cliente "papel de serviço" com a mesma interface que as funções usavam na Base44:
//   b.entities.<Entidade>.filter / list / get / create / update / delete ...
// Por baixo, usa o DataService (mesmo motor da API, mesma validação), mas com o ator SERVICE
// (ignora RLS e travas, como o asServiceRole da Base44). Nunca é alcançável por uma requisição.
import type { Db } from "../db.ts";
import { DataService } from "../data.ts";
import { SERVICE } from "../actor.ts";
import { mediaIntegration, type MediaStore } from "./media.ts";

type Rec = Record<string, unknown>;

export function serviceClient(db: Db, media?: { store: MediaStore | null; appUrl: string; secret: string }, opts: { preserve?: boolean } = {}) {
  const svc = new DataService(db);
  const entity = (name: string) => ({
    filter: (query: Rec = {}, sort?: string, limit?: number, skip?: number) => svc.list(SERVICE, name, { query, sort, limit, skip }),
    list: (sort?: string, limit?: number, skip?: number) => svc.list(SERVICE, name, { sort, limit, skip }),
    get: (id: string) => svc.get(SERVICE, name, id),
    create: (data: Rec) => svc.create(SERVICE, name, data, { preserve: opts.preserve }),
    update: (id: string, data: Rec) => svc.update(SERVICE, name, id, data),
    delete: (id: string) => svc.remove(SERVICE, name, id),
    deleteMany: (query: Rec) => svc.deleteMany(SERVICE, name, query),
    updateMany: (query: Rec, data: Rec) => svc.updateMany(SERVICE, name, query, data),
    bulkCreate: (items: Rec[]) => svc.bulkCreate(SERVICE, name, items, { preserve: opts.preserve }),
    bulkUpdate: (items: Rec[]) => svc.bulkUpdate(SERVICE, name, items),
  });
  const entities = new Proxy({} as Record<string, ReturnType<typeof entity>>, {
    get: (_t, p) => (typeof p === "string" ? entity(p) : undefined),
  });
  return {
    entities,
    integrations: mediaIntegration(media?.store ?? null, media?.appUrl ?? "", media?.secret ?? ""),
  };
}
