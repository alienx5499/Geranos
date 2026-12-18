import { sha256 } from "../../src/adapters/sha256";
import type { CrewDeps } from "../../src/application/crew";
import type { EditTask, JobLedger, JobReport } from "../../src/application/ports";
import type { LedgerEntry } from "../../src/domain/ledger";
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
  /** gate result per repo (default pass) */
  gate?: Record<string, boolean>;
  /** called before every role call; throw here to pull the plug */
  beforeCall?: (call: string) => void;
}

/** Fake roles; `calls` lists each finished role call as `repo:step`. */
export function fakeCrew(script: FakeScript, ledger: JobLedger = memoryLedger()) {
  const calls: string[] = [];
  const edits: EditTask[] = [];
  const reports: JobReport[] = [];
  const verifies = script.verifyRuns ?? new Map<string, number>();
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
          return { passed, failing: passed ? [] : [`test ${n} on node ${j.target}`] };
        }),
    },
    warden: {
      openPr: (j) => role(j.repo, "open-pr", () => ({ pr: `${j.repo}#1` })),
      gate: (j) => role(j.repo, "gate", () => ({ passed: script.gate?.[j.repo] ?? true })),
      merge: (j) => role(j.repo, "merge", () => ({ merged: true })),
    },
    scribe: {
      record: (r) =>
        role(r.repo, "report", () => {
          reports.push(r);
        }),
    },
  };
  return { deps, calls, edits, reports };
}
