// Compatibilidade: os testes foram escritos para o Deno (jsr:@std/assert + Deno.test).
// Aqui viram node:test + node:assert, sem mexer no corpo dos testes.
import nodeTest from "node:test";
import assertMod from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

export const test = nodeTest;
export function assert(cond: unknown, msg?: string): asserts cond {
  if (!cond) assertMod.fail(msg ?? "asserção falhou");
}
export function assertEquals(actual: unknown, expected: unknown, msg?: string) {
  assertMod.deepEqual(actual, expected, msg as string);
}
export async function assertRejects(fn: () => Promise<unknown> | unknown, ...rest: unknown[]) {
  // aceita (fn), (fn, ErrorClass), (fn, ErrorClass, msgIncludes) e (fn, msg)
  let thrown: unknown;
  try { await fn(); } catch (e) { thrown = e; }
  assertMod.ok(thrown !== undefined, "esperava que a função rejeitasse");
  const [a, b] = rest;
  if (typeof a === "function") assertMod.ok(thrown instanceof (a as new (...x: any[]) => unknown), "classe de erro diferente");
  const needle = typeof b === "string" ? b : undefined;
  if (needle !== undefined) assertMod.ok(String((thrown as Error)?.message).includes(needle), `mensagem não contém "${needle}"`);
  return thrown;
}
export const Deno = {
  readTextFile: async (p: string | URL) => fs.promises.readFile(typeof p === "string" ? p : fileURLToPath(p as any), "utf8"),
};
