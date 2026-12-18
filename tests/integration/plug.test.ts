import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileLedger } from "../../src/adapters/fileLedger";
import { sha256 } from "../../src/adapters/sha256";
import { runCrew } from "../../src/application/crew";
import type { JobLedger } from "../../src/application/ports";
import { indexLedger, nextStep, resumeSummary } from "../../src/domain/ledger";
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

/** Night 1 dies on role call `killAt`; night 2 restarts on the same ledger file. */
async function pullThePlug(killAt: number) {
  const path = join(dir, `ledger-${killAt}.jsonl`);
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
  const night1 = await runCrew(first.deps, { repos: [A, B], target: 24, signal: plug.signal });
  await dying.settled();
  const afterKill = indexLedger(await fileLedger(path).load());

  const second = fakeCrew({ ...script, verifyRuns, gateRuns }, fileLedger(path));
  const night2 = await runCrew(second.deps, { repos: [A, B], target: 24 });
  const entries = await fileLedger(path).load();
  return { night1, night2, afterKill, first, second, entries };
}

describe("pull the plug", () => {
  for (let killAt = 1; killAt <= ROLE_CALLS; killAt++) {
    test(`killed at role call ${killAt}: restart finishes and no finished step runs twice`, async () => {
      const r = await pullThePlug(killAt);
      expect(r.night1.jobs.some((j) => j.status === "failed")).toBe(true);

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
    });
  }
});
