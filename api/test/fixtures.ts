// Cenário de teste: 2 holdings, 3 clínicas e usuários de todos os papéis.
import { NodeDb } from "./d1-node.ts";
import { DataService } from "../src/data.ts";
import { SERVICE, type Actor } from "../src/actor.ts";
import { loadRlsUser } from "../src/access.ts";

export const ID = {
  H1: "h1h1h1h1h1h1h1h1h1h1h1h1",
  H2: "h2h2h2h2h2h2h2h2h2h2h2h2",
  A: "orgAAAAAAAAAAAAAAAAAAAAA",
  B: "orgBBBBBBBBBBBBBBBBBBBBB",
  C: "orgCCCCCCCCCCCCCCCCCCCCC",
  master: "uMaster",
  owner: "uOwner", // dono da holding H1 (role user, ainda sem vínculo)
  admin: "uAdmin", // admin da holding H1, vinculado a A e B
  userA: "uUserA", // usuário comum, clínica A
  userB: "uUserB", // usuário comum, clínica B
  outsider: "uOutsider", // admin da holding H2, clínica C
  nobody: "uNobody", // sem nenhum vínculo
};

export async function setup() {
  const db = new NodeDb();
  const svc = new DataService(db);
  const S = SERVICE;
  const keep = { preserve: true };

  await svc.create(S, "Holding", { id: ID.H1, name: "Holding 1", master_user_id: ID.owner }, keep);
  await svc.create(S, "Holding", { id: ID.H2, name: "Holding 2", master_user_id: ID.outsider }, keep);
  for (const [id, name, h] of [[ID.A, "Clínica A", ID.H1], [ID.B, "Clínica B", ID.H1], [ID.C, "Clínica C", ID.H2]]) {
    await svc.create(S, "Organization", { id, name, holding_id: h }, keep);
  }
  // usuários (a tabela User só é gravada pelo servidor)
  const users: [string, string, string][] = [
    [ID.master, "master@x.com", "master"],
    [ID.owner, "owner@x.com", "user"],
    [ID.admin, "admin@x.com", "admin"],
    [ID.userA, "usera@x.com", "user"],
    [ID.userB, "userb@x.com", "user"],
    [ID.outsider, "outsider@x.com", "admin"],
    [ID.nobody, "nobody@x.com", "user"],
  ];
  for (const [id, email, role] of users) await svc.create(S, "User", { id, email, role, full_name: id }, keep);
  const members: [string, string, string, string, string][] = [
    [ID.admin, "admin@x.com", ID.H1, ID.A, "admin"],
    [ID.admin, "admin@x.com", ID.H1, ID.B, "admin"],
    [ID.userA, "usera@x.com", ID.H1, ID.A, "user"],
    [ID.userB, "userb@x.com", ID.H1, ID.B, "user"],
    [ID.outsider, "outsider@x.com", ID.H2, ID.C, "admin"],
  ];
  for (const [uid, email, h, org, role] of members) {
    await svc.create(S, "ClinicMember", { user_id: uid, email, holding_id: h, organization_id: org, role, status: "active" });
  }
  // contatos: 2 na A, 1 na B, 1 na C
  const contacts: [string, string, string][] = [
    ["Ana", ID.A, "ana@x.com"], ["Bia", ID.A, "bia@x.com"], ["Caio", ID.B, "caio@x.com"], ["Duda", ID.C, "duda@x.com"],
  ];
  for (const [name, clinic_id, email] of contacts) await svc.create(S, "Contact", { name, clinic_id, email });

  const actors: Record<string, Actor> = {};
  for (const [, id] of Object.entries(ID)) {
    if (!id.startsWith("u")) continue;
    const u = await loadRlsUser(db, id);
    actors[id] = { user: u };
  }
  return { db, svc, actors, S };
}
