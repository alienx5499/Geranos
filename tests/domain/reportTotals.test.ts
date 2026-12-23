import { describe, expect, test } from "bun:test";
import type { MorningReport, RepoReport } from "../../src/domain/morningReport";
import { outcomeText } from "../../src/domain/reportText";
import { latestPerRepo, nightTotals } from "../../src/domain/reportTotals";
import { REPORT } from "../support/morning";

const on = (date: string, repo: string, days = 1): MorningReport => ({
  ...REPORT,
  date,
  deadFor: [{ major: 16, eol: "2023-09-11", days }],
  repos: [{ ...(REPORT.repos[0] as RepoReport), repo }],
});

describe("nightTotals over several dates", () => {
  const t = nightTotals([on("2026-12-23", "a/b", 1199), on("2026-12-19", "c/d", 1195)]);
  test("dates the edition by the latest run and keeps every date in order", () => {
    expect(t.date).toBe("2026-12-23");
    expect(t.dates).toEqual(["2026-12-19", "2026-12-23"]);
  });
  test("counts a dead line's days as of the latest run", () =>
    expect(t.deadFor).toEqual([{ major: 16, eol: "2023-09-11", days: 1199 }]));
  test("a single date adds no list of dates", () =>
    expect(nightTotals([on("2026-12-19", "a/b"), on("2026-12-19", "c/d")]).dates).toBeUndefined());
});

describe("a repo stopped by a failed step", () => {
  const refused = on("2026-12-23", "a/croner");
  const [x] = refused.repos as [RepoReport];
  const reason =
    "verify: package-lock.json fetches from npm.jsr.io; only the npm and yarn registries are trusted";
  const stopped = { ...x, outcome: null, merge: null, failure: reason };
  test("counts as stopped before merge, not as unfinished", () => {
    const t = nightTotals([{ ...refused, repos: [stopped] }]);
    expect(t.counts).toEqual({ repos: 1, merged: 0, blocked: 1, nothingToDo: 0, unfinished: 0 });
  });
  test("says why in place of an outcome; a job cut off mid-step is still unfinished", () => {
    expect(outcomeText(stopped)).toBe("stopped: package-lock.json fetches from npm.jsr.io");
    expect(outcomeText({ outcome: null, failure: null })).toBe("unfinished: no report written");
  });
});

describe("latestPerRepo", () => {
  test("keeps the later folder's report when a repo ran twice", () => {
    const runs = [
      { run: "2026-12-23", report: on("2026-12-23", "a/b", 1) },
      { run: "2026-12-23-full", report: on("2026-12-23", "a/b", 2) },
      { run: "2026-12-19", report: on("2026-12-19", "c/d", 3) },
    ];
    const kept = latestPerRepo(runs);
    expect(kept.map((x) => x.run)).toEqual(["2026-12-19", "2026-12-23-full"]);
  });
});
