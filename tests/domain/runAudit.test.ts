import { describe, expect, test } from "bun:test";
import type { LedgerEntry } from "../../src/domain/ledger";
import { nightLogLine } from "../../src/domain/nightLog";
import { auditLines, auditRun } from "../../src/domain/runAudit";

const entry = (key: string, phase: LedgerEntry["phase"]): LedgerEntry => ({
  key,
  repo: "acme/api",
  target: 24,
  step: "edit",
  attempt: 1,
  phase,
});

const LOG = [
  "2026-12-22T06:00:00Z night: started on acme/api, target Node 24, live",
  "2026-12-22T06:00:05Z acme/api edit#1 Worker: started",
  "2026-12-22T06:40:05Z acme/api edit#1 Worker: done, changed Dockerfile",
  "2026-12-22T06:41:00Z acme/api resumed run r1: skipped 2 finished steps, re-running verify#1",
  "2026-12-22T06:41:00Z acme/api edit#1 Worker: already done before the restart, not run again (x)",
  "not a log line",
  "2026-12-22T09:00:00Z acme/api gate#1 Warden: done, gate OK",
];

describe("auditRun", () => {
  test("span, longest quiet stretch, restarts and steps done twice", () => {
    const a = auditRun(LOG, [
      entry("e1", "started"),
      entry("e1", "done"),
      entry("e2", "done"),
      entry("e2", "done"),
      entry("e3", "failed"),
      entry("e3", "done"),
    ]);
    expect(a).toEqual({
      first: "2026-12-22T06:00:00Z",
      last: "2026-12-22T09:00:00Z",
      hours: 3,
      longestQuietMinutes: 139,
      quietFrom: "2026-12-22T06:41:00Z",
      resumes: 1,
      replayed: 1,
      doneTwice: ["e2"],
    });
  });
  test("an empty log gives no span rather than a made-up one", () =>
    expect(auditRun([], [])).toEqual({
      first: null,
      last: null,
      hours: 0,
      longestQuietMinutes: 0,
      quietFrom: null,
      resumes: 0,
      replayed: 0,
      doneTwice: [],
    }));
  test("readable lines; repeated work is called out", () => {
    expect(auditLines(auditRun(LOG, [entry("e2", "done"), entry("e2", "done")]))).toEqual([
      "log: 2026-12-22T06:00:00Z to 2026-12-22T09:00:00Z, 3.00 h",
      "longest quiet stretch: 139 min, from 2026-12-22T06:41:00Z",
      "restarts resumed: 1; steps skipped as already done: 1",
      "REPEATED WORK: 1 step done twice: e2",
    ]);
    expect(auditLines(auditRun(LOG, [entry("e1", "done")])).at(-1)).toBe("no step was done twice");
  });
});

test("a restart is counted from the line the night log writes, and only from that line", () => {
  const at = new Date("2026-12-22T06:41:00Z");
  const written = nightLogLine(at, {
    kind: "resumed",
    repo: "acme/api",
    runId: "r1",
    skipped: 2,
    rerunning: "verify#1",
  });
  const other = nightLogLine(at, { kind: "night", text: "nothing to be resumed" });
  expect(auditRun([written, other], []).resumes).toBe(1);
});
