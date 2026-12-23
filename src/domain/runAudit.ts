import type { LedgerEntry } from "./ledger";
import { plural } from "./reportStory";

/** What a night's own files show about it: how long it ran, its quietest stretch, restarts and repeated work. */
export interface RunAudit {
  first: string | null;
  last: string | null;
  hours: number;
  longestQuietMinutes: number;
  quietFrom: string | null;
  resumes: number;
  replayed: number;
  /** ledger keys with more than one `done` entry: work a restart should have skipped */
  doneTwice: string[];
}

const STAMP = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z) /;

/** Reads night log lines (`runs/night-<date>.log`, any order) and the ledger; lines without a stamp are ignored. */
export function auditRun(logLines: readonly string[], ledger: readonly LedgerEntry[]): RunAudit {
  const stamped = logLines
    .map((line) => ({ line, at: STAMP.exec(line)?.[1] }))
    .filter((s): s is { line: string; at: string } => s.at !== undefined)
    .sort((a, b) => a.at.localeCompare(b.at));
  let longest = 0;
  let quietFrom: string | null = null;
  stamped.forEach((s, i) => {
    const prev = stamped[i - 1];
    if (!prev) return;
    const gap = Date.parse(s.at) - Date.parse(prev.at);
    if (gap > longest) [longest, quietFrom] = [gap, prev.at];
  });
  const doneCount = new Map<string, number>();
  for (const e of ledger)
    if (e.phase === "done") doneCount.set(e.key, (doneCount.get(e.key) ?? 0) + 1);
  const first = stamped[0]?.at ?? null;
  const last = stamped.at(-1)?.at ?? null;
  return {
    first,
    last,
    hours: first && last ? (Date.parse(last) - Date.parse(first)) / 3_600_000 : 0,
    longestQuietMinutes: Math.floor(longest / 60_000),
    quietFrom,
    resumes: stamped.filter((s) => s.line.includes(" resumed run ")).length,
    replayed: stamped.filter((s) => s.line.includes("already done before the restart")).length,
    doneTwice: [...doneCount].filter(([, n]) => n > 1).map(([k]) => k),
  };
}

/** The audit as a few plain lines for a terminal. */
export const auditLines = (a: RunAudit): string[] => [
  `log: ${a.first ?? "none"} to ${a.last ?? "none"}, ${a.hours.toFixed(2)} h`,
  `longest quiet stretch: ${a.longestQuietMinutes} min, from ${a.quietFrom ?? "none"}`,
  `restarts resumed: ${a.resumes}; steps skipped as already done: ${a.replayed}`,
  a.doneTwice.length
    ? `REPEATED WORK: ${plural(a.doneTwice.length, "step")} done twice: ${a.doneTwice.join(", ")}`
    : "no step was done twice",
];
