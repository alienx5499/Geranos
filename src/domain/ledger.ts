/** Run order of one repo job. Planner is pure and re-derived on resume, so it has no ledger step. */
export const STEPS = ["survey", "edit", "verify", "open-pr", "gate", "merge", "report"] as const;
export type StepName = (typeof STEPS)[number];

/** Verifier fail hands back to Worker at most this many times. */
export const MAX_FIX_LOOPS = 2;

export interface LedgerEntry {
  key: string;
  repo: string;
  target: number;
  step: StepName;
  /** 1 on the first pass; edit and verify count up on each fix loop */
  attempt: number;
  /** a failed step stays not done, so a restart runs it again */
  phase: "started" | "done" | "failed";
  /** the step's output, on done entries only */
  output?: unknown;
  /** why the step stopped, on failed entries only */
  error?: string;
}

const MAX_ERROR = 1000;

/** One line a person can read for a thrown value; long text is cut. */
export function failureOf(e: unknown): string {
  const text = e instanceof Error ? e.message : String(e);
  return text.length <= MAX_ERROR ? text : `${text.slice(0, MAX_ERROR - 3)}...`;
}

/** A done entry's output is the role tool's result; the role's own value sits under `content`. */
export const contentOf = (output: unknown): unknown =>
  (output as { content?: unknown } | null | undefined)?.content;

export interface KeyState {
  done: boolean;
  output?: unknown;
}
export type LedgerIndex = ReadonlyMap<string, KeyState>;

/** Hex digest of a text; passed in so the ledger rules hold no crypto library. */
export type Hash = (text: string) => string;

/** hash(repo|target|step); a fix-loop pass adds `#attempt` so each pass is its own key. */
export function jobKey(
  hash: Hash,
  repo: string,
  target: number,
  step: StepName,
  attempt = 1,
): string {
  const name = attempt === 1 ? step : `${step}#${attempt}`;
  return hash(`${repo}|${target}|${name}`).slice(0, 16);
}

export function indexLedger(entries: readonly LedgerEntry[]): LedgerIndex {
  const index = new Map<string, KeyState>();
  for (const e of entries) {
    if (e.phase === "done") index.set(e.key, { done: true, output: e.output });
    else if (!index.has(e.key)) index.set(e.key, { done: false });
  }
  return index;
}

export const isDone = (index: LedgerIndex, key: string): boolean => index.get(key)?.done === true;

/** First step whose first pass is not done; null once the report is written. */
export function nextStep(
  index: LedgerIndex,
  hash: Hash,
  repo: string,
  target: number,
): StepName | null {
  if (isDone(index, jobKey(hash, repo, target, "report"))) return null;
  return STEPS.find((s) => !isDone(index, jobKey(hash, repo, target, s))) ?? null;
}

export interface ResumeSummary {
  skipped: number;
  rerun: number;
}

/** What a restart on this ledger does: done keys are skipped, keys cut off mid-step run again. */
export function resumeSummary(index: LedgerIndex): ResumeSummary {
  let skipped = 0;
  for (const s of index.values()) if (s.done) skipped++;
  return { skipped, rerun: index.size - skipped };
}

export type JobOutcome =
  "nothing-to-do" | "tests-failed" | "gate-blocked" | "merge-refused" | "merged";

export function outcomeOf(job: {
  deadPins: number;
  testsPassed: boolean;
  gatePassed: boolean;
  merged: boolean;
}): JobOutcome {
  if (job.deadPins === 0) return "nothing-to-do";
  if (!job.testsPassed) return "tests-failed";
  if (!job.gatePassed) return "gate-blocked";
  return job.merged ? "merged" : "merge-refused";
}
