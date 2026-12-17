import { describe, expect, test } from "bun:test";
import {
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
  key: jobKey(R, 22, step, attempt),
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
    expect(jobKey(R, 22, "edit")).toBe(jobKey(R, 22, "edit"));
    expect(jobKey(R, 22, "edit")).toMatch(/^[0-9a-f]{16}$/);
  });
  test("differs by repo, target, step and attempt", () => {
    const keys = new Set([
      jobKey(R, 22, "edit"),
      jobKey("other/repo", 22, "edit"),
      jobKey(R, 24, "edit"),
      jobKey(R, 22, "verify"),
      jobKey(R, 22, "edit", 2),
    ]);
    expect(keys.size).toBe(5);
  });
  test("attempt 1 is the plain repo|target|step hash", () =>
    expect(jobKey(R, 22, "edit", 1)).toBe(jobKey(R, 22, "edit")));
});

describe("indexLedger and isDone", () => {
  test("started only is not done", () =>
    expect(isDone(indexLedger([started("survey")]), jobKey(R, 22, "survey"))).toBe(false));
  test("done keeps the output", () => {
    const index = indexLedger([started("survey"), done("survey", 1, { pins: 3 })]);
    expect(isDone(index, jobKey(R, 22, "survey"))).toBe(true);
    expect(index.get(jobKey(R, 22, "survey"))?.output).toEqual({ pins: 3 });
  });
  test("a later started entry never undoes done", () =>
    expect(isDone(indexLedger([done("survey"), started("survey")]), jobKey(R, 22, "survey"))).toBe(
      true,
    ));
  test("unknown key is not done", () => expect(isDone(indexLedger([]), "nope")).toBe(false));
});

describe("nextStep", () => {
  test("fresh repo starts with survey", () =>
    expect(nextStep(indexLedger([]), R, 22)).toBe("survey"));
  test("first step without a done entry, in order", () =>
    expect(nextStep(indexLedger([done("survey"), done("edit"), started("verify")]), R, 22)).toBe(
      "verify",
    ));
  test("a finished report ends the job even when middle steps were skipped", () =>
    expect(nextStep(indexLedger([done("survey"), done("report")]), R, 22)).toBeNull());
  test("other repos do not count", () =>
    expect(nextStep(indexLedger([done("survey")]), "other/repo", 22)).toBe("survey"));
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
