import { describe, expect, test } from "bun:test";
import { sha256 } from "../../src/adapters/sha256";
import type { EditTask, JobReport, Warden } from "../../src/application/ports";
import { type RecheckDeps, recheckPr, runShift } from "../../src/application/recheck";
import type { NightEvent } from "../../src/domain/nightLog";
import { gateDecision, type SonarIssue } from "../../src/domain/sonar";
import { memoryLedger } from "../support/crewFakes";
import { at } from "../support/morning";

const job = { repo: "o/r", target: 24 };
const issue: SonarIssue = {
  key: "N1",
  rule: "githubactions:S7637",
  severity: "MAJOR",
  type: "VULNERABILITY",
  file: ".github/workflows/ci.yml",
  line: 9,
  message: "Use full commit SHA hash for this dependency.",
};
const red = gateDecision(
  { status: "ERROR", conditions: [] },
  { fixed: [], introduced: [issue], unchanged: [] },
);
const green = gateDecision(
  { status: "OK", conditions: [] },
  { fixed: ["N1"], introduced: [], unchanged: [] },
);
const report = {
  ...job,
  outcome: "gate-blocked",
  deadPins: 1,
  attempts: 3,
  failing: [],
  pr: "u/12",
};
const a = at("o/r");
const finished = () => [
  a.done("open-pr", { pr: "u/12", sha: "s1" }, 3),
  a.done("gate", red, 3),
  a.done("report", report),
];

function fakes(o: {
  gates: (typeof red)[];
  verifyPassed?: boolean;
  editThrows?: boolean;
  relocked?: string;
}) {
  const ledger = memoryLedger(finished());
  const calls: string[] = [];
  const edits: EditTask[] = [];
  const reports: JobReport[] = [];
  const events: NightEvent[] = [];
  const fixing: unknown[] = [];
  const earlier: unknown[] = [];
  const staged: unknown[] = [];
  const warden: Warden = {
    gate: async (j) => {
      calls.push(`gate ${j.pr} ${j.sha}`);
      earlier.push(j.earlier);
      return o.gates.shift() ?? red;
    },
    merge: async (j) => {
      calls.push(`merge ${j.pr}`);
      return { merged: true };
    },
    openPr: async (c) => {
      calls.push("open-pr");
      fixing.push(c.fixing);
      staged.push(c.files);
      return { pr: "u/12", sha: "s2" };
    },
  };
  const deps: RecheckDeps = {
    ledger,
    hash: sha256,
    warden,
    worker: {
      edit: async (t) => {
        calls.push("edit");
        edits.push(t);
        if (o.editThrows) throw new Error("tirion: timed out");
        return { changed: [".github/workflows/ci.yml"] };
      },
    },
    verifier: {
      verify: async () => {
        calls.push("verify");
        return { passed: o.verifyPassed ?? true, failing: [], relocked: o.relocked };
      },
    },
    scribe: { record: async (r) => void reports.push(r) },
    log: { record: async (e) => void events.push(e) },
  };
  return { deps, ledger, calls, edits, reports, events, fixing, earlier, staged };
}

describe("recheckPr", () => {
  test("a gate gone green merges and reports merged on top of the job's report", async () => {
    const f = fakes({ gates: [green] });
    await recheckPr(f.deps, job);
    expect(f.calls).toEqual(["gate u/12 s1", "merge u/12"]);
    expect(f.earlier).toEqual([red]);
    expect(f.reports).toEqual([{ ...report, outcome: "merged" }] as JobReport[]);
    const done = f.ledger.entries.filter((e) => e.phase === "done").slice(3);
    expect(done.map((e) => `${e.step}#${e.attempt}`)).toEqual(["gate#4", "merge#1", "report#2"]);
  });

  test("a red gate goes to a fix pass: the Worker gets the issues, the push answers the gate", async () => {
    const f = fakes({ gates: [red] });
    await recheckPr(f.deps, job);
    expect(f.calls).toEqual(["gate u/12 s1", "edit", "verify", "open-pr"]);
    expect(f.edits[0]).toMatchObject({ attempt: 1, issues: [expect.stringContaining("N1")] });
    expect(f.fixing).toEqual([red]);
    expect(f.staged).toEqual([[".github/workflows/ci.yml"]]);
    expect(f.reports).toEqual([]);
    const opened = f.ledger.entries.findLast((e) => e.step === "open-pr" && e.phase === "done");
    expect(opened).toMatchObject({ attempt: 4, output: { content: { pr: "u/12", sha: "s2" } } });
  });

  test("a lockfile the test run refreshed is pushed with the fix", async () => {
    const f = fakes({ gates: [red], relocked: "package-lock.json" });
    await recheckPr(f.deps, job);
    expect(f.staged).toEqual([[".github/workflows/ci.yml", "package-lock.json"]]);
  });

  test("the next round reads the gate on the commit the fix pass pushed", async () => {
    const f = fakes({ gates: [red, green] });
    await recheckPr(f.deps, job);
    await recheckPr(f.deps, job);
    expect(f.calls.slice(4)).toEqual(["gate u/12 s2", "merge u/12"]);
  });

  test("a push cut off before its done line is made again, and the gate reads the new commit", async () => {
    const f = fakes({ gates: [green] });
    f.ledger.entries.push(
      a.done("edit", { changed: ["x.js"] }, 4),
      a.done("verify", { passed: true, failing: [] }, 4),
      a.started("open-pr", 4),
    );
    await recheckPr(f.deps, job);
    expect(f.calls).toEqual(["open-pr", "gate u/12 s2", "merge u/12"]);
    expect(f.staged).toEqual([["x.js"]]);
    expect(f.fixing).toEqual([red]);
  });

  test("failing tests from the last round reach the next edit", async () => {
    const f = fakes({ gates: [red] });
    f.ledger.entries.push(a.done("verify", { passed: false, failing: ["t1"] }, 4));
    await recheckPr(f.deps, job);
    expect(f.edits[0]?.failing).toEqual(["t1"]);
  });

  test("the night log gets a start and a result for every re-check step", async () => {
    const f = fakes({ gates: [green] });
    await recheckPr(f.deps, job);
    const steps = f.events.flatMap((e) => (e.kind === "step" ? [e] : []));
    expect(steps.slice(0, 2).map((e) => e.phase)).toEqual(["started", "done"]);
    expect(steps[1]?.detail).toContain("gate OK");
  });

  test("tests red after the fix: nothing is pushed", async () => {
    const f = fakes({ gates: [red], verifyPassed: false });
    await recheckPr(f.deps, job);
    expect(f.calls).toEqual(["gate u/12 s1", "edit", "verify"]);
  });

  test("a failing role is written down and the night goes on", async () => {
    const f = fakes({ gates: [red], editThrows: true });
    await recheckPr(f.deps, job);
    expect(f.ledger.entries.at(-1)).toMatchObject({
      step: "edit",
      phase: "failed",
      error: "tirion: timed out",
    });
    expect(f.events.some((e) => e.kind === "step" && e.phase === "failed")).toBe(true);
  });

  test("fix passes stop at the cap", async () => {
    const f = fakes({ gates: [red] });
    for (let n = 1; n <= 6; n++) f.ledger.entries.push(a.done("edit", {}, n));
    await recheckPr(f.deps, job);
    expect(f.calls).toEqual(["gate u/12 s1"]);
  });

  test("no open PR: nothing is read", async () => {
    const f = fakes({ gates: [] });
    f.ledger.entries.push(a.done("merge", { merged: true }));
    await recheckPr(f.deps, job);
    expect(f.calls).toEqual([]);
  });
});

describe("runShift", () => {
  const M = 60_000;
  const clock = () => {
    const c = { t: 0, slept: [] as number[] };
    return {
      c,
      clock: {
        now: () => c.t,
        sleep: async (ms: number) => {
          c.slept.push(ms);
          c.t += ms;
        },
      },
    };
  };
  const log = { record: async () => {} };

  test("rounds every interval, then holds the slot until its hours run out", async () => {
    const { c, clock: k } = clock();
    let rounds = 0;
    const first = async () => {
      c.t += 10 * M;
    };
    await runShift(
      k,
      { hours: 2, everyMs: 30 * M },
      { first, round: async () => void rounds++ },
      log,
    );
    expect(c.slept).toEqual([30 * M, 30 * M, 30 * M, 20 * M]);
    expect(rounds).toBe(3);
    expect(c.t).toBe(120 * M);
  });

  test("a long first item leaves no time for a round: it only holds to the end", async () => {
    const { c, clock: k } = clock();
    let rounds = 0;
    const first = async () => {
      c.t += 100 * M;
    };
    await runShift(
      k,
      { hours: 2, everyMs: 30 * M },
      { first, round: async () => void rounds++ },
      log,
    );
    expect([rounds, c.slept, c.t]).toEqual([0, [20 * M], 120 * M]);
  });

  test("a first item past the hours ends at once, with no hold", async () => {
    const { c, clock: k } = clock();
    await runShift(
      k,
      { hours: 2, everyMs: 30 * M },
      {
        first: async () => {
          c.t += 130 * M;
        },
        round: async () => {},
      },
      log,
    );
    expect(c.slept).toEqual([]);
  });

  test("past the night's end time no new repo starts, and the log says why", async () => {
    const { c, clock: k } = clock();
    c.t = 5 * M;
    const lines: string[] = [];
    const started: string[] = [];
    await runShift(
      k,
      { hours: 2, everyMs: 30 * M, untilMs: 5 * M },
      { first: async () => void started.push("first"), round: async () => {} },
      { record: async (e: NightEvent) => void lines.push("text" in e ? e.text : "") },
    );
    expect([started, c.slept]).toEqual([[], []]);
    expect(lines).toEqual(["the night's end time has passed: no new repo starts"]);
  });

  test("the night's end time stops rounds and the hold before the hours run out", async () => {
    const { c, clock: k } = clock();
    let rounds = 0;
    await runShift(
      k,
      { hours: 2, everyMs: 30 * M, untilMs: 50 * M },
      { first: async () => {}, round: async () => void rounds++ },
      log,
    );
    expect([rounds, c.slept, c.t]).toEqual([1, [30 * M, 20 * M], 50 * M]);
  });

  test("without hours the night does its first item only", async () => {
    const { c, clock: k } = clock();
    let rounds = 0;
    await runShift(
      k,
      { everyMs: 30 * M },
      { first: async () => {}, round: async () => void rounds++ },
      log,
    );
    expect([rounds, c.slept]).toEqual([0, []]);
  });
});
