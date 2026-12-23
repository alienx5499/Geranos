import { sha256 } from "../../src/adapters/sha256";
import type { CrewDeps } from "../../src/application/crew";
import type { EditTask, JobLedger, JobReport } from "../../src/application/ports";
import type { LedgerEntry } from "../../src/domain/ledger";
import { gateDecision, type SonarIssue } from "../../src/domain/sonar";
import { cycles, repoOf, TODAY } from "./cycles";

export const DEAD_DOCKERFILE = { Dockerfile: "FROM node:20-alpine\n" };

export const memoryLedger = (
  entries: LedgerEntry[] = [],
): JobLedger & { entries: LedgerEntry[] } => ({
  entries,
  load: async () => [...entries],
  append: async (e) => {
    entries.push(e);
  },
});

export interface FakeScript {
  files: Record<string, Record<string, string>>;
  /** Verifier fails this many times per repo before passing (default 0) */
  verifyFails?: Record<string, number>;
  /** Verifier runs so far per repo; share one map across nights, as a worktree on disk would be */
  verifyRuns?: Map<string, number>;
  /** the lockfile the Verifier refreshes, per repo */
  relocked?: Record<string, string>;
  /** gate result per repo (default pass); false fails with nothing named to fix */
  gate?: Record<string, boolean>;
  /** gate fails this many times per repo with one new issue, then passes */
  gateFails?: Record<string, number>;
  /** gate runs so far per repo; share across nights like `verifyRuns` */
  gateRuns?: Map<string, number>;
  /** called before every role call; throw here to pull the plug */
  beforeCall?: (call: string) => void;
}

const newIssue = (n: number): SonarIssue => ({
  key: `AX-${n}`,
  rule: "typescript:S1854",
  severity: "MAJOR",
  type: "CODE_SMELL",
  file: "src/a.ts",
  line: n,
  message: "Remove this useless assignment.",
});

/** Fake roles; `calls` lists each finished role call as `repo:step`. */
export function fakeCrew(script: FakeScript, ledger: JobLedger = memoryLedger()) {
  const calls: string[] = [];
  const edits: EditTask[] = [];
  const opened: Parameters<CrewDeps["warden"]["openPr"]>[0][] = [];
  const reports: JobReport[] = [];
  const verifies = script.verifyRuns ?? new Map<string, number>();
  const gates = script.gateRuns ?? new Map<string, number>();
  const role = async <T>(repo: string, step: string, run: () => T): Promise<T> => {
    script.beforeCall?.(`${repo}:${step}`);
    const out = run();
    calls.push(`${repo}:${step}`);
    return out;
  };
  const deps: CrewDeps = {
    filesFor: (repo) => repoOf(script.files[repo] ?? {}),
    cycles: { fetch: async () => cycles },
    today: TODAY,
    ledger,
    hash: sha256,
    worker: {
      edit: (t) =>
        role(t.repo, "edit", () => {
          edits.push(t);
          return { changed: t.edits.map((e) => e.file) };
        }),
    },
    verifier: {
      verify: (j) =>
        role(j.repo, "verify", () => {
          const n = (verifies.get(j.repo) ?? 0) + 1;
          verifies.set(j.repo, n);
          const passed = n > (script.verifyFails?.[j.repo] ?? 0);
          return {
            passed,
            failing: passed ? [] : [`test ${n} on node ${j.target}`],
            relocked: script.relocked?.[j.repo],
          };
        }),
    },
    warden: {
      openPr: (j) =>
        role(j.repo, "open-pr", () => {
          opened.push(j);
          return { pr: `${j.repo}#1` };
        }),
      gate: (j) =>
        role(j.repo, "gate", () => {
          const n = (gates.get(j.repo) ?? 0) + 1;
          gates.set(j.repo, n);
          const red = n <= (script.gateFails?.[j.repo] ?? 0);
          const introduced: SonarIssue[] = red ? [newIssue(n)] : [];
          const passed = !red && (script.gate?.[j.repo] ?? true);
          return gateDecision(
            { status: passed ? "OK" : "ERROR", conditions: [] },
            { fixed: [], introduced, unchanged: [] },
          );
        }),
      merge: (j) => role(j.repo, "merge", () => ({ merged: true })),
    },
    scribe: {
      record: (r) =>
        role(r.repo, "report", () => {
          reports.push(r);
        }),
    },
  };
  return { deps, calls, edits, opened, reports };
}
