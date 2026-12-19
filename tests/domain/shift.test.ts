import { describe, expect, test } from "bun:test";
import { openPullRequest, positive, roundFits } from "../../src/domain/shift";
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
      next: { survey: 1, edit: 3, verify: 1, "open-pr": 3, gate: 3, merge: 1, report: 2 },
    }));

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
