import { describe, expect, test } from "bun:test";
import type { LedgerEntry, StepName } from "../../src/domain/ledger";
import { buildMorningReport, type NightRecord } from "../../src/domain/morningReport";
import { cycles } from "../support/cycles";

const at = (repo: string) => ({
  done: (step: StepName, content: unknown, attempt = 1): LedgerEntry => ({
    key: `${repo}${step}${attempt}`,
    repo,
    target: 24,
    step,
    attempt,
    phase: "done",
    output: { content },
  }),
  started: (step: StepName, attempt = 1): LedgerEntry => ({
    key: `${repo}${step}${attempt}`,
    repo,
    target: 24,
    step,
    attempt,
    phase: "started",
  }),
});
const pin = (file: string, line: number, raw: string, major: number, to: string | null) => ({
  file,
  line,
  raw,
  major,
  kind: "dockerfile",
  dead: true,
  replacement: to,
});
const trail = (introduced: string[] = []) => ({
  fixed: ["F1"],
  introduced: introduced.map((key) => ({ key })),
  unchanged: ["U1"],
});
const night = (over: Partial<NightRecord>): NightRecord => ({
  date: new Date("2026-12-18"),
  target: 24,
  repos: ["acme/api"],
  entries: [],
  reports: [],
  stubs: [],
  cycles,
  ...over,
});

const api = at("acme/api");
const merged = [
  api.started("survey"),
  api.done("survey", {
    target: 24,
    deadPins: 3,
    pins: [
      pin("Dockerfile", 1, "node:20-alpine", 20, "node:24-alpine"),
      pin(".nvmrc", 1, "v16.18.0", 16, "v24"),
      pin("weird.yml", 4, "node-twenty", 20, null),
      { ...pin("package.json", 9, ">=22", 22, null), dead: false },
    ],
  }),
  api.done("edit", { changed: ["Dockerfile"] }),
  api.done("verify", { passed: false, failing: ["auth > logs in"] }),
  api.done("edit", { changed: [".nvmrc"] }, 2),
  api.done("verify", { passed: true, failing: [] }, 2),
  api.done("open-pr", { pr: "https://github.com/me/api/pull/7" }),
  api.done("gate", {
    passed: false,
    status: "ERROR",
    handBack: true,
    reason: "gate status ERROR: 1 failed conditions, 1 new issues",
    failedConditions: ["new_bugs is 1, limit 0"],
    trail: trail(["AX-1"]),
  }),
  api.done("edit", { changed: ["src/a.ts"] }, 3),
  api.done("verify", { passed: true, failing: [] }, 3),
  api.done("gate", { passed: true, status: "OK", handBack: false, reason: "", trail: trail() }, 2),
  api.done("merge", { merged: true }),
];

describe("buildMorningReport", () => {
  test("a merged repo: pins, tests, gate passes, hand-backs, PR", () => {
    const r = buildMorningReport(
      night({ entries: merged, reports: [{ repo: "acme/api", outcome: "merged" }] }),
    );
    const repo = r.repos[0]!;
    expect(repo.outcome).toBe("merged");
    expect(repo.moves).toEqual([
      {
        file: "Dockerfile",
        line: 1,
        major: 20,
        from: "node:20-alpine",
        to: "node:24-alpine",
        changed: true,
      },
      { file: ".nvmrc", line: 1, major: 16, from: "v16.18.0", to: "v24", changed: true },
    ]);
    expect(repo.deadLeft).toEqual([{ file: "weird.yml", line: 4, raw: "node-twenty", major: 20 }]);
    expect(repo.tests).toEqual([
      { attempt: 1, passed: false, failing: ["auth > logs in"] },
      { attempt: 2, passed: true, failing: [] },
      { attempt: 3, passed: true, failing: [] },
    ]);
    expect(repo.gates.map((g) => [g.attempt, g.status, g.introduced])).toEqual([
      [1, "ERROR", ["AX-1"]],
      [2, "OK", []],
    ]);
    expect(repo.gates[0]!.unchanged).toEqual(["U1"]);
    expect(repo.gates[0]!.fixed).toEqual(["F1"]);
    expect(repo.handBacks).toBe(2);
    expect(repo.pr).toBe("https://github.com/me/api/pull/7");
    expect(repo.merge).toEqual({ merged: true, reason: null });
    expect(repo.rerunAfterKill).toBe(0);
    expect(r.counts).toEqual({ repos: 1, merged: 1, blocked: 0, nothingToDo: 0, unfinished: 0 });
    expect(r.pins).toEqual({ planned: 2, changed: 2, merged: 2 });
    expect(r.caught).toEqual([
      "acme/api: the Verifier caught 1 failing test on pass 1: auth > logs in",
      "acme/api: the gate caught 1 new issue on pass 1: AX-1",
      "acme/api: gate pass 1 failed on: new_bugs is 1, limit 0",
    ]);
    expect(r.untrusted).toEqual([
      "acme/api: weird.yml:4 `node-twenty` is on dead Node but Geranos has no rewrite for it, so it was left alone",
    ]);
  });

  test("days dead come from the cycle data and the run date, newest dead line first", () => {
    const r = buildMorningReport(night({ entries: merged }));
    expect(r.deadFor).toEqual([
      { major: 20, eol: "2026-04-30", days: 232 },
      { major: 16, eol: "2023-09-11", days: 1194 },
    ]);
  });

  test("a gate-blocked dry run: stubs, NONE, unchanged files and a refused merge are all called out", () => {
    const entries = [
      api.done("survey", {
        target: 24,
        pins: [pin("Dockerfile", 1, "node:20-alpine", 20, "node:24-alpine")],
      }),
      api.done("edit", { changed: [] }),
      api.done("verify", { passed: true, failing: [] }),
      api.done("open-pr", { pr: "dry-run://me/api/pull/1" }),
      api.done("gate", {
        passed: false,
        status: "NONE",
        handBack: false,
        reason: "no quality gate result yet (status NONE)",
        failedConditions: [],
        trail: { fixed: [], introduced: [], unchanged: [] },
      }),
      api.done("report", { outcome: "gate-blocked" }),
    ];
    const r = buildMorningReport(night({ entries, stubs: ["Sonar: no token"] }));
    expect(r.repos[0]!.outcome).toBe("gate-blocked");
    expect(r.repos[0]!.merge).toBeNull();
    expect(r.counts.blocked).toBe(1);
    expect(r.gateBlocked).toEqual([
      { repo: "acme/api", reason: "no quality gate result yet (status NONE)" },
    ]);
    expect(r.pins).toEqual({ planned: 1, changed: 0, merged: 0 });
    expect(r.caught).toEqual([]);
    expect(r.untrusted).toEqual([
      "Stand-in: Sonar: no token",
      "acme/api: the Worker changed none of the files for 1 planned pin move (Dockerfile), so the move is planned, not made",
      "acme/api: gate pass 1 had no result (status NONE), so code quality after the change is unknown",
    ]);
  });

  test("failed tests with no names and a refused merge", () => {
    const entries = [
      api.done("survey", { pins: [pin("Dockerfile", 1, "node:20", 20, "node:24")] }),
      api.done("edit", { changed: ["Dockerfile"] }),
      api.done("verify", { passed: false, failing: [] }),
    ];
    const r = buildMorningReport(
      night({ entries, reports: [{ repo: "acme/api", outcome: "tests-failed" }] }),
    );
    expect(r.counts.blocked).toBe(1);
    expect(r.pins).toEqual({ planned: 1, changed: 1, merged: 0 });
    expect(r.caught).toEqual([
      "acme/api: the Verifier caught a failing test run on pass 1 (no test names found)",
    ]);
    expect(r.untrusted).toEqual([
      "acme/api: test pass 1 failed but no test names were found in the output",
    ]);
    const refused = buildMorningReport(
      night({
        entries: [...entries.slice(0, 2), api.done("merge", { merged: false, reason: "dry run" })],
      }),
    );
    expect(refused.repos[0]!.merge).toEqual({ merged: false, reason: "dry run" });
    const notMerged = buildMorningReport(
      night({ entries, reports: [{ repo: "acme/api", outcome: "merge-refused" }] }),
    );
    expect(notMerged.counts.blocked).toBe(1);
    expect(refused.untrusted).toContain("acme/api: not merged: dry run");
  });

  test("missing data is reported as missing, never filled in", () => {
    const killed = [
      api.started("survey"),
      api.started("survey"),
      api.done("survey", { pins: [pin("Dockerfile", 1, "node:20", 20, "node:24")] }),
      api.started("edit"),
    ];
    const r = buildMorningReport(night({ entries: killed, repos: ["acme/api", "acme/web"] }));
    const [a, w] = r.repos;
    expect(a!.outcome).toBeNull();
    expect(a!.rerunAfterKill).toBe(1);
    expect(a!.lastStep).toBe("edit#1 started");
    expect(a!.tests).toEqual([]);
    expect(a!.pr).toBeNull();
    expect(w!.moves).toBeNull();
    expect(w!.lastStep).toBeNull();
    expect(r.counts).toEqual({ repos: 2, merged: 0, blocked: 0, nothingToDo: 0, unfinished: 2 });
    expect(r.untrusted).toEqual([
      "acme/api: the run stopped before the report; last step recorded: edit#1 started",
      "acme/api: pins were planned but no test run was recorded",
      "acme/web: the run stopped before the report; last step recorded: none",
      "acme/web: no survey recorded, so its pins are unknown",
    ]);
  });

  test("a report passed in wins over the ledger, other repos and targets are ignored", () => {
    const other = at("acme/other");
    const r = buildMorningReport(
      night({
        entries: [
          { ...api.done("report", { outcome: "gate-blocked" }) },
          { ...api.done("survey", { pins: [] }), target: 22 },
          other.done("report", { outcome: "merged" }),
        ],
        reports: [{ repo: "acme/api", outcome: "nothing-to-do" }],
      }),
    );
    expect(r.repos.map((x) => [x.repo, x.outcome, x.moves])).toEqual([
      ["acme/api", "nothing-to-do", null],
    ]);
    expect(r.counts.nothingToDo).toBe(1);
  });

  test("a dead major missing from the cycle data is said, not guessed", () => {
    const r = buildMorningReport(
      night({
        entries: [api.done("survey", { pins: [pin("Dockerfile", 1, "node:3", 3, "node:24")] })],
      }),
    );
    expect(r.deadFor).toEqual([{ major: 3, eol: null, days: null }]);
  });
});
