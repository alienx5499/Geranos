import { describe, expect, test } from "bun:test";
import { endOfShift, endTime, openPullRequest, positive, roundFits } from "../../src/domain/shift";
import { gateDecision } from "../../src/domain/sonar";
import { at } from "../support/morning";

const H = 3_600_000;
const M = 60_000;

describe("stop rule", () => {
  test("a round fits only if it starts before the hours run out", () => {
    expect(roundFits({ startMs: 0, nowMs: 5 * H, hours: 6, everyMs: 30 * M })).toBe(true);
    expect(roundFits({ startMs: 0, nowMs: 5.5 * H, hours: 6, everyMs: 30 * M })).toBe(false);
    expect(roundFits({ startMs: 0, nowMs: 7 * H, hours: 6, everyMs: 30 * M })).toBe(false);
  });
});

describe("positive", () => {
  test("a positive number passes; anything else names the flag", () => {
    expect(positive("--hours", "6")).toBe(6);
    expect(positive("--hours", "0.5")).toBe(0.5);
    expect(positive("--hours", undefined)).toBeUndefined();
    for (const bad of ["0", "-1", "six", "", "Infinity"])
      expect(() => positive("--hours", bad)).toThrow(
        `--hours needs a positive number, got "${bad}"`,
      );
  });
});

describe("the night's end time", () => {
  const H = 3_600_000;
  test("cuts the shift short when it comes before the hours run out", () => {
    expect(endOfShift(0, 6, 2 * H)).toBe(2 * H);
    expect(endOfShift(0, 6, 9 * H)).toBe(6 * H);
    expect(endOfShift(0, 6)).toBe(6 * H);
  });
  test("no round starts that would begin past it", () =>
    expect(roundFits({ startMs: 0, nowMs: H, hours: 6, everyMs: 30 * 60_000, untilMs: H })).toBe(
      false,
    ));
  test("--until takes a date and time with its zone", () => {
    expect(endTime("2026-12-20T06:00:00+05:30")).toBe(Date.parse("2026-12-20T00:30:00Z"));
    expect(endTime(undefined)).toBeUndefined();
    for (const bad of ["", "tomorrow", "2026-12-20T06:00"])
      expect(() => endTime(bad)).toThrow(`--until needs a date and time with a zone, got "${bad}"`);
  });
});

describe("openPullRequest", () => {
  const a = at("o/r");
  const report = { repo: "o/r", target: 24, outcome: "gate-blocked", pr: "u/12" };
  const red = gateDecision(
    { status: "ERROR", conditions: [] },
    { fixed: [], introduced: [], unchanged: [] },
  );

  test("a finished job with an unmerged PR: its PR, last pushed sha, last gate and next passes", () =>
    expect(
      openPullRequest(
        [
          a.done("edit", {}, 1),
          a.done("open-pr", { pr: "u/12", sha: "s1" }, 1),
          a.done("gate", red, 1),
          a.done("edit", {}, 2),
          a.done("open-pr", { pr: "u/12", sha: "s2" }, 2),
          { ...a.started("gate", 2), phase: "failed", error: "x" },
          a.done("report", report),
        ],
        { repo: "o/r", target: 24 },
      ),
    ).toEqual({
      pr: "u/12",
      sha: "s2",
      gate: red,
      report,
      failing: [],
      unpushed: null,
      next: { survey: 1, edit: 3, verify: 1, "open-pr": 3, gate: 3, merge: 1, report: 2 },
    }));

  test("a push with no done line is still owed: it names the edit and the test run to push", () => {
    const entries = [
      a.done("open-pr", { pr: "u/12", sha: "s1" }, 1),
      a.done("report", report),
      a.done("edit", { changed: ["a"] }, 2),
      a.done("verify", { passed: true, failing: [] }, 2),
      a.started("open-pr", 2),
    ];
    const job = { repo: "o/r", target: 24 };
    expect(openPullRequest(entries, job)?.unpushed).toEqual({
      edit: { changed: ["a"] },
      verify: { passed: true, failing: [] },
    });
    entries.push(a.done("open-pr", { pr: "u/12", sha: "s2" }, 3));
    expect(openPullRequest(entries, job)?.unpushed).toBeNull();
  });

  test("tests still red from the last pass are named for the next one", () => {
    const entries = [
      a.done("open-pr", { pr: "u/12", sha: "s1" }, 1),
      a.done("report", report),
      a.done("verify", { passed: false, failing: ["t1"] }, 2),
    ];
    expect(openPullRequest(entries, { repo: "o/r", target: 24 })?.failing).toEqual(["t1"]);
  });

  test("no PR, a merged PR, an unfinished job or another repo: nothing to recheck", () => {
    const pr = a.done("open-pr", { pr: "u/12", sha: "s1" });
    const job = { repo: "o/r", target: 24 };
    expect(openPullRequest([a.done("report", report)], job)).toBeNull();
    expect(openPullRequest([pr], job)).toBeNull();
    expect(
      openPullRequest([pr, a.done("merge", { merged: true }), a.done("report", report)], job),
    ).toBeNull();
    expect(openPullRequest([pr, a.done("report", report)], { ...job, repo: "x/y" })).toBeNull();
  });
});
