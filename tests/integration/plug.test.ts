import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createWorkflowCheckpointer, FileWorkflowRunStore } from "@future-agi/omega-core";
import { fileLedger } from "../../src/adapters/fileLedger";
import { sha256 } from "../../src/adapters/sha256";
import { runCrew, threadOf } from "../../src/application/crew";
import type { JobLedger } from "../../src/application/ports";
import { indexLedger, nextStep, resumeSummary } from "../../src/domain/ledger";
import type { NightEvent } from "../../src/domain/nightLog";
import { DEAD_DOCKERFILE, type FakeScript, fakeCrew } from "../support/crewFakes";

const A = "acme/api";
const B = "acme/web";
const script: FakeScript = {
  files: { [A]: DEAD_DOCKERFILE, [B]: { ".nvmrc": "v16.18.0\n" } },
  verifyFails: { [A]: 1 },
  gateFails: { [A]: 1 },
};
// A: edit, verify (red), edit, verify, open-pr, gate (red), edit, verify, open-pr, gate, merge,
// report = 12; B: edit, verify, open-pr, gate, merge, report = 6.
const ROLE_CALLS = 18;

const dir = mkdtempSync(join(tmpdir(), "geranos-plug-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** A killed process writes nothing after the plug; writes it had already handed to the OS still land. */
function killable(inner: JobLedger, plug: AbortSignal) {
  const accepted: Promise<void>[] = [];
  const ledger: JobLedger = {
    load: () => inner.load(),
    append: (e) => {
      if (plug.aborted) return Promise.reject(new Error("process is dead"));
      const write = inner.append(e);
      accepted.push(write);
      return write;
    },
  };
  return { ledger, settled: () => Promise.allSettled(accepted) };
}

const never = <T>() => new Promise<T>(() => {});
/**
 * Omega's run store as a killed process leaves it: a write after the plug never lands and never returns;
 * writes already handed to the OS still land, and `settled` waits for them.
 */
class DyingStore extends FileWorkflowRunStore {
  private readonly accepted: Promise<unknown>[] = [];
  constructor(
    path: string,
    private readonly plug: AbortSignal,
  ) {
    super(path);
  }
  private write<T>(go: () => Promise<T>): Promise<T> {
    if (this.plug.aborted) return never<T>();
    const p = go();
    this.accepted.push(p);
    return p;
  }
  settled = () => Promise.allSettled(this.accepted);
  override save(...a: Parameters<FileWorkflowRunStore["save"]>) {
    return this.write(() => super.save(...a));
  }
  override saveIf(...a: Parameters<FileWorkflowRunStore["saveIf"]>) {
    return this.write(() => super.saveIf(...a));
  }
  override appendCheckpoint(...a: Parameters<FileWorkflowRunStore["appendCheckpoint"]>) {
    return this.write(() => super.appendCheckpoint(...a));
  }
}

/** Night 1 dies on role call `killAt`; night 2 restarts on the same ledger and Omega run store files. */
async function pullThePlug(killAt: number) {
  const path = join(dir, `ledger-${killAt}.jsonl`);
  const storePath = join(dir, `runs-${killAt}.json`);
  const plug = new AbortController();
  const verifyRuns = new Map<string, number>();
  const gateRuns = new Map<string, number>();
  const dying = killable(fileLedger(path), plug.signal);
  let seen = 0;
  const first = fakeCrew(
    {
      ...script,
      verifyRuns,
      gateRuns,
      beforeCall: () => {
        if (++seen < killAt) return;
        plug.abort();
        throw new Error("plug pulled");
      },
    },
    dying.ledger,
  );
  const store = new DyingStore(storePath, plug.signal);
  const killed = new Promise<"killed">((done) =>
    plug.signal.addEventListener("abort", () => done("killed")),
  );
  const night1 = await Promise.race([
    runCrew(
      {
        ...first.deps,
        checkpointer: createWorkflowCheckpointer({ store }),
      },
      { repos: [A, B], target: 24, signal: plug.signal },
    ),
    killed,
  ]);
  await Promise.all([dying.settled(), store.settled()]);
  const afterKill = indexLedger(await fileLedger(path).load());
  const runsAfterKill = await new FileWorkflowRunStore(storePath).list();

  const second = fakeCrew({ ...script, verifyRuns, gateRuns }, fileLedger(path));
  const logged: NightEvent[] = [];
  const night2 = await runCrew(
    {
      ...second.deps,
      checkpointer: createWorkflowCheckpointer({ store: new FileWorkflowRunStore(storePath) }),
      log: { record: async (e) => void logged.push(e) },
    },
    { repos: [A, B], target: 24 },
  );
  const entries = await fileLedger(path).load();
  const runs = await new FileWorkflowRunStore(storePath).list();
  return { night1, night2, afterKill, first, second, entries, runsAfterKill, runs, logged };
}

describe("pull the plug", () => {
  for (let killAt = 1; killAt <= ROLE_CALLS; killAt++) {
    test(`killed at role call ${killAt}: restart finishes and no finished step runs twice`, async () => {
      const r = await pullThePlug(killAt);
      expect(r.night1).toBe("killed");

      const expected = resumeSummary(r.afterKill);
      expect(r.night2.resume).toEqual(expected);
      expect(expected.rerun).toBeGreaterThanOrEqual(1);
      expect(expected.skipped).toBeGreaterThanOrEqual(1);
      expect(r.night2.jobs.map((j) => j.status)).toEqual(["succeeded", "succeeded"]);

      // A finished step that ran again would write a second done entry for its key.
      const done = r.entries.filter((e) => e.phase === "done");
      expect(new Set(done.map((e) => e.key)).size).toBe(done.length);
      // Every role call on night 2 is for a key night 1 had not finished.
      const night2Done = done.filter((e) => !r.afterKill.get(e.key)?.done && e.step !== "survey");
      expect(r.second.calls).toHaveLength(night2Done.length);

      const finalIndex = indexLedger(r.entries);
      expect(nextStep(finalIndex, sha256, A, 24)).toBeNull();
      expect(nextStep(finalIndex, sha256, B, 24)).toBeNull();
      const reports = [...r.first.reports, ...r.second.reports];
      // the gate hand-back happened once, before or after the kill, never twice
      const gateDone = done.filter((e) => e.repo === A && e.step === "gate");
      expect(gateDone.map((e) => e.attempt)).toEqual([1, 2]);
      expect(reports.map((x) => [x.repo, x.outcome, x.attempts]).sort()).toEqual([
        [A, "merged", 3],
        [B, "merged", 1],
      ]);

      // Omega's own store: each job cut off mid-way was resumed in place from its last checkpoint,
      // so the store still holds one run per job, under the id it had before the kill, now succeeded.
      const cut = r.runsAfterKill.filter((x) => x.status === "failed");
      expect(cut.length).toBeGreaterThanOrEqual(1);
      expect(r.runs).toHaveLength(2);
      expect(r.runs.every((x) => x.status === "succeeded")).toBe(true);
      expect(r.runs.map((x) => x.id).sort()).toEqual(r.runsAfterKill.map((x) => x.id).sort());
      const resumed = r.logged.filter((e) => e.kind === "resumed");
      expect(resumed.map((e) => e.kind === "resumed" && e.runId).sort()).toEqual(
        cut.map((x) => x.id).sort(),
      );
      expect(r.runs.map((x) => x.metadata?.threadId).sort()).toEqual(
        [threadOf({ repo: A, target: 24 }), threadOf({ repo: B, target: 24 })].sort(),
      );
    });
  }
});
