// Cliente "papel de serviço" com a mesma interface que as funções usavam na Base44:
//   b.entities.<Entidade>.filter / list / get / create / update / delete ...
// Por baixo, usa o DataService (mesmo motor da API, mesma validação), mas com o ator SERVICE
// (ignora RLS e travas, como o asServiceRole da Base44). Nunca é alcançável por uma requisição.
import type { Db } from "../db.ts";
import { DataService } from "../data.ts";
import { SERVICE } from "../actor.ts";
import { mediaIntegration, type MediaStore } from "./media.ts";
import { SecretBox, secretEntity } from "./secrets.ts";

type Rec = Record<string, unknown>;

export function serviceClient(db: Db, media?: { store: MediaStore | null; appUrl: string; secret: string }, opts: { preserve?: boolean; secretsKey?: string } = {}) {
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
  // Segredos dos canais ficam cifrados no banco quando há chave (sempre, em produção).
  const box = opts.secretsKey ? new SecretBox(opts.secretsKey) : null;
  const entities = new Proxy({} as Record<string, any>, {
    get: (_t, p) => {
      if (typeof p !== "string") return undefined;
      const e = entity(p);
      return box && p === "ChannelSecret" ? secretEntity(e, box) : e;
    },
  });
  return {
    entities,
    integrations: mediaIntegration(media?.store ?? null, media?.appUrl ?? "", media?.secret ?? ""),
  };
}
