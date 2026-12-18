import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { omegaRuns } from "../../src/adapters/omegaRuns";

const dir = mkdtempSync(join(tmpdir(), "geranos-omega-runs-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const DATE = new Date("2026-12-19T21:00:00Z");

test("the night's Omega files live under the runs folder; OMEGA_TRACE_FILE moves the trace", async () => {
  const plain = omegaRuns(dir, {}, DATE);
  expect([plain.runStore, plain.sessionStore, plain.traceFile]).toEqual([
    join(dir, "workflow-runs.json"),
    join(dir, "subagent-sessions.json"),
    join(dir, "omega-trace-2026-12-19.json"),
  ]);
  expect(plain.futureAgi).toBe(false);
  await plain.close();
  const moved = omegaRuns(dir, { OMEGA_TRACE_FILE: join(dir, "t.json") }, DATE);
  expect(moved.traceFile).toBe(join(dir, "t.json"));
  await moved.close();
});

test("Future AGI Observe is on only with both keys", async () => {
  const half = omegaRuns(dir, { FI_API_KEY: "a" }, DATE);
  expect(half.futureAgi).toBe(false);
  await half.close();
  const both = omegaRuns(
    dir,
    { FI_API_KEY: "a", FI_SECRET_KEY: "b", FI_BASE_URL: "http://127.0.0.1:9" },
    DATE,
  );
  expect(both.futureAgi).toBe(true);
  await both.close();
});
