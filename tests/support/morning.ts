import type { LedgerEntry, StepName } from "../../src/domain/ledger";
import type { MorningReport, NightRecord } from "../../src/domain/morningReport";
import { cycles } from "./cycles";

/** Ledger lines for one repo, as the crew writes them. */
export const at = (repo: string) => ({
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
export const pin = (file: string, line: number, raw: string, major: number, to: string | null) => ({
  file,
  line,
  raw,
  major,
  kind: "dockerfile",
  dead: true,
  replacement: to,
});
export const night = (over: Partial<NightRecord>): NightRecord => ({
  date: new Date("2026-12-18"),
  target: 24,
  repos: ["acme/api"],
  entries: [],
  reports: [],
  stubs: [],
  cycles,
  ...over,
});

/** A fixed two-repo night: one merged after hand-backs, one blocked by a gate with no result. */
export const REPORT: MorningReport = {
  date: "2026-12-18",
  target: 24,
  counts: { repos: 2, merged: 1, blocked: 1, nothingToDo: 0, unfinished: 0 },
  pins: { planned: 3, changed: 3, merged: 2 },
  gateBlocked: [{ repo: "acme/web", reason: "no quality gate result yet (status NONE)" }],
  deadFor: [
    { major: 20, eol: "2026-04-30", days: 232 },
    { major: 16, eol: "2023-09-11", days: 1194 },
  ],
  untrusted: [
    "Stand-in: Worker: tirion is not on PATH",
    "acme/web: gate pass 1 had no result (status NONE), so code quality after the change is unknown",
  ],
  caught: [
    "acme/api: the Verifier caught 1 failing test on pass 1: auth > logs in",
    "acme/api: the gate caught 1 new issue on pass 1: AX-1",
  ],
  stubs: ["Worker: tirion is not on PATH"],
  repos: [
    {
      repo: "acme/api",
      outcome: "merged",
      moves: [
        {
          file: "Dockerfile",
          line: 1,
          major: 20,
          from: "node:20-alpine",
          to: "node:24-alpine",
          changed: true,
        },
        { file: ".nvmrc", line: 1, major: 16, from: "v16.18.0", to: "v24", changed: true },
      ],
      deadLeft: [],
      tests: [
        { attempt: 1, passed: false, failing: ["auth > logs in"] },
        { attempt: 2, passed: true, failing: [] },
      ],
      gates: [
        {
          attempt: 1,
          status: "ERROR",
          passed: false,
          reason: "gate status ERROR: 0 failed conditions, 1 new issues",
          failedConditions: [],
          fixed: [],
          introduced: ["AX-1"],
          unchanged: ["U1"],
        },
        {
          attempt: 2,
          status: "OK",
          passed: true,
          reason: "",
          failedConditions: [],
          fixed: ["AX-1"],
          introduced: [],
          unchanged: ["U1"],
        },
      ],
      pr: "https://github.com/me/api/pull/7",
      merge: { merged: true, reason: null },
      workerPasses: 3,
      handBacks: 2,
      rerunAfterKill: 1,
      lastStep: "report#1 done",
      failure: null,
      vortex: [],
      asks: [],
      newPackages: [],
      otherFiles: [],
    },
    {
      repo: "acme/web",
      outcome: "gate-blocked",
      moves: [
        {
          file: "package.json",
          line: 5,
          major: 20,
          from: "^20 || ^22",
          to: "^24",
          changed: true,
        },
      ],
      deadLeft: [],
      tests: [{ attempt: 1, passed: true, failing: [] }],
      gates: [
        {
          attempt: 1,
          status: "NONE",
          passed: false,
          reason: "no quality gate result yet (status NONE)",
          failedConditions: [],
          fixed: [],
          introduced: [],
          unchanged: [],
        },
      ],
      pr: "dry-run://me/web/pull/1",
      merge: null,
      workerPasses: 1,
      handBacks: 0,
      rerunAfterKill: 0,
      lastStep: "report#1 done",
      failure: null,
      vortex: [],
      asks: [],
      newPackages: [],
      otherFiles: [],
    },
  ],
};
