import { describe, expect, test } from "bun:test";
import { createWorkflowCheckpointer, InMemoryWorkflowRunStore } from "@future-agi/omega-core";
import { type CrewDeps, runCrew } from "../../src/application/crew";
import type { NightEvent } from "../../src/domain/nightLog";
import { DEAD_DOCKERFILE, type FakeScript, fakeCrew, memoryLedger } from "../support/crewFakes";

const A = "acme/api";
const night = { repos: [A], target: 24 };
const NO_WAIT = { maxAttempts: 3, backoffMs: 0 };

function logged(
  script: FakeScript,
  ledger = memoryLedger(),
  checkpointer = createWorkflowCheckpointer({ store: new InMemoryWorkflowRunStore() }),
) {
  const events: NightEvent[] = [];
  const c = fakeCrew(script, ledger);
  const deps: CrewDeps = {
    ...c.deps,
    retry: NO_WAIT,
    checkpointer,
    log: { record: async (e) => void events.push(e) },
  };
  return { ...c, deps, events, ledger, checkpointer };
}
const lines = (events: NightEvent[]) =>
  events.map((e) =>
    e.kind === "step"
      ? `${e.step}#${e.attempt} ${e.role} ${e.phase}${e.detail ? `: ${e.detail}` : ""}`
      : e.kind,
  );

describe("night log from the crew", () => {
  test("one line per handoff: each role step started, then done with what it decided", async () => {
    const c = logged({ files: { [A]: DEAD_DOCKERFILE } });
    await runCrew(c.deps, night);
    expect(lines(c.events)).toEqual([
      "survey#1 Surveyor started",
      "survey#1 Surveyor done: 1 dead pins, target Node 24",
      "edit#1 Worker started",
      "edit#1 Worker done: changed Dockerfile",
      "verify#1 Verifier started",
      "verify#1 Verifier done: tests passed",
      "open-pr#1 Warden started",
      `open-pr#1 Warden done: PR ${A}#1`,
      "gate#1 Warden started",
      "gate#1 Warden done: gate OK; fixed 0, introduced 0, unchanged 0",
      "merge#1 Warden started",
      "merge#1 Warden done: merged",
      "report#1 Scribe started",
      "report#1 Scribe done: merged",
    ]);
  });

  test("a restart says which steps were already done and not run again", async () => {
    let fail = true;
    const first = logged({
      files: { [A]: DEAD_DOCKERFILE },
      beforeCall: (call) => {
        if (fail && call.endsWith(":verify")) throw new Error("runner crashed");
      },
    });
    await runCrew(first.deps, night);
    expect(lines(first.events).slice(-1)).toEqual(["verify#1 Verifier failed: runner crashed"]);
    fail = false;
    const again = logged({ files: { [A]: DEAD_DOCKERFILE } }, first.ledger, first.checkpointer);
    await runCrew(again.deps, night);
    // a run that failed on its own is not resumed: Omega starts a new one, and the ledger replays
    expect(again.events.some((e) => e.kind === "resumed")).toBe(false);
    expect(lines(again.events).slice(0, 3)).toEqual([
      "survey#1 Surveyor replayed: 1 dead pins, target Node 24",
      "edit#1 Worker replayed: changed Dockerfile",
      "verify#1 Verifier started",
    ]);
  });

  test("a job already finished is not run again, and the log says so", async () => {
    const c = logged({ files: { [A]: DEAD_DOCKERFILE } });
    await runCrew(c.deps, night);
    const again = logged({ files: { [A]: DEAD_DOCKERFILE } }, c.ledger);
    const run = await runCrew(again.deps, night);
    expect(run.jobs).toEqual([{ repo: A, status: "succeeded" }]);
    expect(again.events).toEqual([
      { kind: "night", text: `${A} finished in an earlier run; not run again` },
    ]);
  });
});

describe("retries", () => {
  test("a gate read that fails once is tried again; the log names the attempt", async () => {
    let gates = 0;
    const c = logged({
      files: { [A]: DEAD_DOCKERFILE },
      beforeCall: (call) => {
        if (call.endsWith(":gate") && ++gates === 1) throw new Error("sonar: HTTP 502");
      },
    });
    const run = await runCrew(c.deps, night);
    expect(run.jobs[0]?.status).toBe("succeeded");
    expect(c.events.filter((e) => e.kind === "retry")).toEqual([
      {
        kind: "retry",
        what: `${A} gate#1 Warden`,
        attempt: 1,
        maxAttempts: 3,
        error: "sonar: HTTP 502",
      },
    ]);
    const gate = c.ledger.entries.filter((e) => e.step === "gate");
    expect(gate.map((e) => e.phase)).toEqual(["started", "done"]);
  });

  test("open-pr gives up after its bound and writes the original error once", async () => {
    const c = logged({
      files: { [A]: DEAD_DOCKERFILE },
      beforeCall: (call) => {
        if (call.endsWith(":open-pr")) throw new Error("github: gh pr list failed");
      },
    });
    const run = await runCrew(c.deps, night);
    expect(run.jobs[0]?.status).toBe("failed");
    expect(
      c.events.filter((e) => e.kind === "retry").map((e) => e.kind === "retry" && e.attempt),
    ).toEqual([1, 2]);
    const failed = c.ledger.entries.filter((e) => e.phase === "failed");
    expect(failed.map((e) => [e.step, e.error])).toEqual([
      ["open-pr", "github: gh pr list failed"],
    ]);
    expect(lines(c.events).at(-1)).toBe("open-pr#1 Warden failed: github: gh pr list failed");
  });

  test("the Worker is never retried: a failed edit fails the step at once", async () => {
    let edits = 0;
    const c = logged({
      files: { [A]: DEAD_DOCKERFILE },
      beforeCall: (call) => {
        if (call.endsWith(":edit") && ++edits > 0) throw new Error("tirion: exit 1");
      },
    });
    await runCrew(c.deps, night);
    expect(edits).toBe(1);
    expect(c.events.some((e) => e.kind === "retry")).toBe(false);
  });
});

test("files the Worker changed outside the plan go to the Warden for the PR body", async () => {
  const c = fakeCrew({ files: { [A]: DEAD_DOCKERFILE } });
  const otherFiles = [{ file: "package-lock.json", reason: "npm install" }];
  await runCrew(
    {
      ...c.deps,
      worker: { edit: async (t) => ({ ...(await c.deps.worker.edit(t)), otherFiles }) },
    },
    night,
  );
  expect(c.opened[0]?.otherFiles).toEqual(otherFiles);
});
