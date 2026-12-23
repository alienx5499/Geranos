import { contentOf, type LedgerEntry, STEPS, type StepName } from "./ledger";
import type { GateDecision } from "./sonar";

const HOUR_MS = 3_600_000;

/** Re-check rounds start this often unless the run says otherwise. */
export const RECHECK_MS = 30 * 60_000;

/** The night picks no new work once its hours have passed: the next round must start before then. */
export const roundFits = (o: {
  startMs: number;
  nowMs: number;
  hours: number;
  everyMs: number;
  untilMs?: number;
}) => o.nowMs + o.everyMs < endOfShift(o.startMs, o.hours, o.untilMs);

/** When a shift that started at `startMs` with `hours` to run is over; the night's end time cuts it short. */
export const endOfShift = (startMs: number, hours: number, untilMs = Infinity) =>
  Math.min(startMs + hours * HOUR_MS, untilMs);

/** The night's end time from `--until`, an ISO date and time with its zone; undefined when absent. */
export function endTime(text: string | undefined): number | undefined {
  if (text === undefined) return undefined;
  const ms = Date.parse(text);
  if (!/(Z|[+-]\d\d:\d\d)$/.test(text) || !Number.isFinite(ms))
    throw new Error(`--until needs a date and time with a zone, got "${text}"`);
  return ms;
}

/** A flag's value as a positive finite number; undefined when the flag is absent. */
export function positive(flag: string, text: string | undefined): number | undefined {
  if (text === undefined) return undefined;
  const n = Number(text);
  if (text.trim() === "" || !Number.isFinite(n) || n <= 0)
    throw new Error(`${flag} needs a positive number, got "${text}"`);
  return n;
}

export interface OpenPullRequest {
  pr: string;
  sha: string | null;
  /** the last gate read on this PR */
  gate: GateDecision | null;
  /** the job's last report, so a later merge reports on top of it */
  report: Record<string, unknown>;
  /** tests still red after the last pass, for the next one to fix */
  failing: string[];
  /** a tested edit whose push has no done line: it may or may not have reached GitHub, so it is owed */
  unpushed: { edit: Record<string, unknown>; verify: Record<string, unknown> } | null;
  /** the attempt number each step's next pass takes, so its ledger key is new */
  next: Record<StepName, number>;
}

/**
 * The PR a finished job left open, from the ledger. Only finished jobs: an unfinished one belongs to
 * the crew's own resume, and passes added here would collide with its keys.
 */
export function openPullRequest(
  entries: readonly LedgerEntry[],
  job: { repo: string; target: number },
): OpenPullRequest | null {
  const mine = entries.filter((e) => e.repo === job.repo && e.target === job.target);
  const last = (step: StepName) =>
    contentOf(mine.findLast((e) => e.step === step && e.phase === "done")?.output) as
      | Record<string, unknown>
      | undefined;
  const opened = last("open-pr");
  const report = last("report");
  if (!opened || !report || last("merge")?.merged === true) return null;
  const next = Object.fromEntries(STEPS.map((s) => [s, 1])) as Record<StepName, number>;
  for (const e of mine) next[e.step] = Math.max(next[e.step], e.attempt + 1);
  const [edit, verify] = [last("edit"), last("verify")];
  const pushCutOff = mine.findLast((e) => e.step === "open-pr")?.phase !== "done";
  return {
    pr: String(opened.pr),
    sha: typeof opened.sha === "string" ? opened.sha : null,
    gate: (last("gate") as GateDecision | undefined) ?? null,
    report,
    failing: (verify?.failing as string[] | undefined) ?? [],
    unpushed: pushCutOff && edit && verify?.passed === true ? { edit, verify } : null,
    next,
  };
}
