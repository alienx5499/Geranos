import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FileSubagentSessionStore, type SubagentSessionRecord } from "@future-agi/omega-core";
import { WORKER_SUPERVISOR_ID } from "../../src/adapters/omegaRuns";
import type { RunProcess } from "../../src/adapters/process";
import { runNight } from "../../src/night";
import { cycles, TODAY } from "../support/cycles";

const dir = mkdtempSync(join(tmpdir(), "geranos-omega-cli-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const green: RunProcess = async () => ({
  end: { kind: "exit", code: 0 },
  ms: 1,
  stdout: "",
  stderr: "",
});
const OMEGA = join(import.meta.dir, "../../node_modules/.bin/omega");

/** The Omega CLI from Geranos's own node_modules, with the same store key the night used (the test preload's). */
function omega(...args: string[]) {
  const r = Bun.spawnSync([OMEGA, ...args, "--json"], {
    env: { ...process.env, OMEGA_TELEMETRY: "0", OMEGA_NO_UPDATE_CHECK: "1" },
  });
  expect(r.exitCode).toBe(0);
  return JSON.parse(r.stdout.toString());
}

test("a dry-run night is in Omega's run store, and the Omega CLI reads it back", async () => {
  const root = mkdtempSync(join(dir, "repo-"));
  writeFileSync(join(root, "Dockerfile"), "FROM node:20-alpine\n");
  writeFileSync(join(root, "package.json"), '{"scripts":{"test":"node -e 0"}}');
  // a Worker session a killed night left running, under a supervisor process that is gone
  const dead = Bun.spawnSync(["/usr/bin/true"]).pid;
  await new FileSubagentSessionStore(join(root, "runs", "subagent-sessions.json")).save({
    id: "subagent_session_left",
    status: "running",
    supervisorId: WORKER_SUPERVISOR_ID,
    supervisorProcessId: dead,
    task: "tirion, run by Geranos",
    profileId: "tirion",
    profileName: "tirion",
    runtime: "shell",
    budget: { maxDurationMs: 60_000 },
    createdAt: "2026-12-18T01:00:00.000Z",
    updatedAt: "2026-12-18T01:00:00.000Z",
  } satisfies SubagentSessionRecord);
  let reads = 0;
  const waits: number[] = [];
  const r = await runNight({
    root,
    repo: "acme/api",
    mode: "dry-run",
    env: {},
    ledgerPath: join(root, "ledger.jsonl"),
    runsDir: join(root, "runs"),
    today: TODAY,
    // endoflife.date fails once; the night tries again
    cycles: {
      fetch: async () => {
        if (++reads === 1) throw new Error("endoflife.date: HTTP 503");
        return cycles;
      },
    },
    run: green,
    has: () => false,
    // the retry waits on the night's clock, so the test does not sleep
    clock: { now: () => Date.now(), sleep: async (ms) => void waits.push(ms) },
  });
  expect(waits).toEqual([2_000]);
  expect(r.omega.runStore).toBe(join(root, "runs", "workflow-runs.json"));
  expect(r.omega.futureAgi).toBe(false);

  const list = omega("workflow", "list", "--run-store", r.omega.runStore);
  const runs = list.runs;
  expect(runs).toHaveLength(1);
  const [run] = runs;
  expect(run.status).toBe("succeeded");
  expect(run.metadata.threadId).toBe("geranos:acme/api:node-24");
  expect(run.steps).toBe(8);

  const got = omega("workflow", "get", run.id, "--run-store", r.omega.runStore);
  const steps = got.record.run.steps.map((s: { nodeId: string }) => s.nodeId);
  expect(steps).toEqual(
    expect.arrayContaining(["survey", "plan", "edit", "verify", "open-pr", "gate", "report"]),
  );
  const evidence = omega("workflow", "evidence", run.id, "--run-store", r.omega.runStore);
  expect(JSON.stringify(evidence)).toContain(run.id);

  // the Omega trace file is written in library mode, with the workflow's own events
  const trace = JSON.parse(readFileSync(r.omega.traceFile, "utf8")) as { kind: string }[];
  const kinds = trace.map((e) => e.kind);
  expect(kinds).toContain("workflow.started");
  expect(kinds).toContain("workflow.step.started");
  expect(kinds).toContain("workflow.finished");

  const log = readFileSync(r.omega.nightLog, "utf8").trim().split("\n");
  expect(log.slice(0, 3).map((l) => l.slice(21))).toEqual([
    "night: 1 Worker sessions left by a killed run marked failed",
    "endoflife.date read: attempt 1 of 3 failed (Error: endoflife.date: HTTP 503), retrying",
    "night: started on acme/api, target Node 24, dry-run",
  ]);
  expect(log).toContainEqual(expect.stringMatching(/acme\/api edit#1 Worker: done, changed /));
  expect(log.at(-1)).toMatch(/night: finished: acme\/api succeeded$/);
}, 15_000);
