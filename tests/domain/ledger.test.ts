import { describe, expect, test } from "bun:test";
import { sha256 } from "../../src/adapters/sha256";
import {
  failureOf,
  indexLedger,
  isDone,
  jobKey,
  type LedgerEntry,
  nextStep,
  outcomeOf,
  resumeSummary,
  STEPS,
  type StepName,
} from "../../src/domain/ledger";

const R = "owner/repo";
const started = (step: StepName, attempt = 1): LedgerEntry => ({
  key: jobKey(sha256, R, 22, step, attempt),
  repo: R,
  target: 22,
  step,
  attempt,
  phase: "started",
});
const done = (step: StepName, attempt = 1, output: unknown = { ok: true }): LedgerEntry => ({
  ...started(step, attempt),
  phase: "done",
  output,
});

describe("jobKey", () => {
  test("is stable and short hex", () => {
    expect(jobKey(sha256, R, 22, "edit")).toBe(jobKey(sha256, R, 22, "edit"));
    expect(jobKey(sha256, R, 22, "edit")).toMatch(/^[0-9a-f]{16}$/);
  });
  test("sha256 keys are unchanged from earlier ledgers", () => {
    expect(jobKey(sha256, R, 22, "edit")).toBe("00e630cb4bec07f4");
    expect(jobKey(sha256, R, 22, "edit", 2)).toBe("c8998e99c8ee4814");
  });
  test("hashes repo|target|step#attempt with the hash it is given", () => {
    const seen: string[] = [];
    jobKey(
      (t) => {
        seen.push(t);
        return "0";
      },
      R,
      22,
      "edit",
      3,
    );
    expect(seen).toEqual(["owner/repo|22|edit#3"]);
  });
  test("differs by repo, target, step and attempt", () => {
    const keys = new Set([
      jobKey(sha256, R, 22, "edit"),
      jobKey(sha256, "other/repo", 22, "edit"),
      jobKey(sha256, R, 24, "edit"),
      jobKey(sha256, R, 22, "verify"),
      jobKey(sha256, R, 22, "edit", 2),
    ]);
    expect(keys.size).toBe(5);
  });
  test("attempt 1 is the plain repo|target|step hash", () =>
    expect(jobKey(sha256, R, 22, "edit", 1)).toBe(jobKey(sha256, R, 22, "edit")));
});

describe("indexLedger and isDone", () => {
  test("started only is not done", () =>
    expect(isDone(indexLedger([started("survey")]), jobKey(sha256, R, 22, "survey"))).toBe(false));
  test("done keeps the output", () => {
    const index = indexLedger([started("survey"), done("survey", 1, { pins: 3 })]);
    expect(isDone(index, jobKey(sha256, R, 22, "survey"))).toBe(true);
    expect(index.get(jobKey(sha256, R, 22, "survey"))?.output).toEqual({ pins: 3 });
  });
  test("a later started entry never undoes done", () =>
    expect(
      isDone(indexLedger([done("survey"), started("survey")]), jobKey(sha256, R, 22, "survey")),
    ).toBe(true));
  test("unknown key is not done", () => expect(isDone(indexLedger([]), "nope")).toBe(false));
});

describe("nextStep", () => {
  test("fresh repo starts with survey", () =>
    expect(nextStep(indexLedger([]), sha256, R, 22)).toBe("survey"));
  test("first step without a done entry, in order", () =>
    expect(
      nextStep(indexLedger([done("survey"), done("edit"), started("verify")]), sha256, R, 22),
    ).toBe("verify"));
  test("a finished report ends the job even when middle steps were skipped", () =>
    expect(nextStep(indexLedger([done("survey"), done("report")]), sha256, R, 22)).toBeNull());
  test("other repos do not count", () =>
    expect(nextStep(indexLedger([done("survey")]), sha256, "other/repo", 22)).toBe("survey"));
  test("all steps are listed in run order", () =>
    expect(STEPS).toEqual(["survey", "edit", "verify", "open-pr", "gate", "merge", "report"]));
});

describe("resumeSummary", () => {
  test("done keys are skipped, started-but-unfinished keys re-run", () =>
    expect(
      resumeSummary(
        indexLedger([
          started("survey"),
          done("survey"),
          started("edit"),
          done("edit"),
          started("verify"),
        ]),
      ),
    ).toEqual({ skipped: 2, rerun: 1 }));
  test("empty ledger", () =>
    expect(resumeSummary(indexLedger([]))).toEqual({ skipped: 0, rerun: 0 }));
});

describe("outcomeOf", () => {
  test("no dead pins", () =>
    expect(outcomeOf({ deadPins: 0, testsPassed: false, gatePassed: false, merged: false })).toBe(
      "nothing-to-do",
    ));
  test("tests never passed", () =>
    expect(outcomeOf({ deadPins: 2, testsPassed: false, gatePassed: false, merged: false })).toBe(
      "tests-failed",
    ));
  test("gate blocked", () =>
    expect(outcomeOf({ deadPins: 2, testsPassed: true, gatePassed: false, merged: false })).toBe(
      "gate-blocked",
    ));
  test("merged", () =>
    expect(outcomeOf({ deadPins: 2, testsPassed: true, gatePassed: true, merged: true })).toBe(
      "merged",
    ));
  test("gate passed but merge refused", () =>
    expect(outcomeOf({ deadPins: 2, testsPassed: true, gatePassed: true, merged: false })).toBe(
      "merge-refused",
    ));
});

describe("failureOf", () => {
  test("an error's message, or the thrown value as text", () => {
    expect(failureOf(new Error("tirion: exit 1"))).toBe("tirion: exit 1");
    expect(failureOf("plain")).toBe("plain");
  });
  test("long text is cut to 1000 characters", () => {
    const text = failureOf(new Error("x".repeat(1200)));
    expect(text).toHaveLength(1000);
    expect(text.endsWith("...")).toBe(true);
    expect(failureOf("y".repeat(1000))).toBe("y".repeat(1000));
  });
  test("a failed entry is not done, so a restart runs it again", () => {
    const e = { key: "k", repo: "r", target: 24, step: "edit", attempt: 1 } as const;
    const index = indexLedger([
      { ...e, phase: "started" },
      { ...e, phase: "failed", error: "boom" },
    ]);
    expect(index.get("k")).toEqual({ done: false });
  });
});
