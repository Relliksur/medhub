// Roda toda a suíte: testes da API e os testes portados da Base44 NOS DOIS modos de banco
// (mock = rápido; real = DataService + SQLite com as migrações de verdade).
import { spawnSync } from "node:child_process";

const base = ["--test", "--test-concurrency=1"];
const run = (label, files, env = {}) => {
  console.log(`\n=== ${label} ===`);
  const r = spawnSync(process.execPath, [...base, ...files], { stdio: "inherit", env: { ...process.env, ...env } });
  return r.status === 0;
};
const results = [
  run("API (RLS, dados, login)", ["test/rls.test.ts", "test/data.test.ts", "test/routes.test.ts", "test/auth.test.ts", "test/auth-http.test.ts", "test/scheduled.test.ts", "test/secrets.test.ts", "test/functions-http.test.ts", "test/realtime.test.ts", "test/client.test.ts", "test/importer.test.ts", "test/bootstrap.test.ts", "test/funil-import.test.ts", "test/prospect-engine.test.ts", "test/prospect-templates.test.ts", "test/calls-engine.test.ts", "test/prospect-voip.test.ts", "test/sdr-engine.test.ts", "test/flow-engine.test.ts", "test/prospect-hooks.test.ts", "test/continuum.test.ts", "test/continuum-engine.test.ts"]),
  run("Funções portadas — banco simulado", ["test/meta/meta.test.ts", "test/meta/automation.test.ts"], { META_TEST_DB: "mock" }),
  run("Funções portadas — banco REAL (DataService + SQLite)", ["test/meta/meta.test.ts", "test/meta/automation.test.ts"], { META_TEST_DB: "real" }),
];
process.exit(results.every(Boolean) ? 0 : 1);
