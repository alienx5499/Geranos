import { day, type NodeCycle } from "./cycles";
import { contentOf, type JobOutcome, type LedgerEntry, type StepName } from "./ledger";
import type { Pin } from "./pin";
import type { GateDecision } from "./sonar";

/** Everything one night left behind; the report is built from this and nothing else. */
export interface NightRecord {
  /** the run date, passed in */
  date: Date;
  target: number;
  repos: string[];
  entries: readonly LedgerEntry[];
  /** what the Scribe was handed this run; a resumed job that replayed its report is only in the ledger */
  reports: readonly { repo: string; outcome: JobOutcome }[];
  /** roles that ran as stand-ins, and why */
  stubs: readonly string[];
  cycles: readonly NodeCycle[];
}

export interface PinMove {
  file: string;
  line: number;
  /** the dead major the pin was on */
  major: number;
  from: string;
  to: string;
  /** the Worker reported changing this file */
  changed: boolean;
}
export type DeadPin = Pick<Pin, "file" | "line" | "raw" | "major">;
export interface TestRun {
  attempt: number;
  passed: boolean;
  failing: string[];
}
export interface GatePass {
  attempt: number;
  status: string;
  passed: boolean;
  reason: string;
  failedConditions: string[];
  fixed: string[];
  introduced: string[];
  unchanged: string[];
}

export interface RepoReport {
  repo: string;
  /** null: no report was written */
  outcome: JobOutcome | null;
  /** null: no survey recorded */
  moves: PinMove[] | null;
  /** dead pins Geranos had no rewrite for */
  deadLeft: DeadPin[];
  tests: TestRun[];
  gates: GatePass[];
  pr: string | null;
  /** null: merge never ran */
  merge: { merged: boolean; reason: string | null } | null;
  /** Worker passes recorded as done */
  workerPasses: number;
  /** extra Worker passes after a failed test run or gate */
  handBacks: number;
  /** steps started again after the run was killed mid-step */
  rerunAfterKill: number;
  /** the last ledger line for the repo, e.g. `edit#1 started`; null when there is none */
  lastStep: string | null;
}

export interface MorningReport {
  date: string;
  target: number;
  counts: {
    repos: number;
    merged: number;
    blocked: number;
    nothingToDo: number;
    unfinished: number;
  };
  /** dead pins with a rewrite: planned, changed by the Worker, and changed in a merged PR */
  pins: { planned: number; changed: number; merged: number };
  gateBlocked: { repo: string; reason: string }[];
  /** dead Node lines found in the pins, newest first; null when the cycle data has no EOL date */
  deadFor: { major: number; eol: string | null; days: number | null }[];
  untrusted: string[];
  caught: string[];
  stubs: string[];
  repos: RepoReport[];
}

type SurveyPin = Pin & { dead?: boolean; replacement?: string | null };
type Content = Record<string, unknown>;

const DAY_MS = 86_400_000;
const BLOCKED: ReadonlySet<JobOutcome> = new Set(["tests-failed", "gate-blocked", "merge-refused"]);
const texts = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Done outputs of one step, by attempt; a replayed step keeps the last one written. */
function stepOutputs(entries: readonly LedgerEntry[]) {
  const byStep = new Map<StepName, Map<number, Content>>();
  for (const e of entries) {
    if (e.phase !== "done") continue;
    const passes = byStep.get(e.step) ?? new Map<number, Content>();
    passes.set(e.attempt, (contentOf(e.output) ?? {}) as Content);
    byStep.set(e.step, passes);
  }
  return (step: StepName) =>
    [...(byStep.get(step) ?? new Map<number, Content>())]
      .sort(([a], [b]) => a - b)
      .map(([attempt, c]) => ({ attempt, c }));
}

function rerunCount(entries: readonly LedgerEntry[]): number {
  const starts = new Map<string, number>();
  for (const e of entries)
    if (e.phase === "started") starts.set(e.key, (starts.get(e.key) ?? 0) + 1);
  let rerun = 0;
  for (const n of starts.values()) rerun += n - 1;
  return rerun;
}

function repoReport(repo: string, entries: readonly LedgerEntry[], given?: JobOutcome): RepoReport {
  const of = stepOutputs(entries);
  const survey = of("survey").at(-1)?.c;
  const edits = of("edit");
  const changed = new Set(edits.flatMap(({ c }) => texts(c.changed)));
  const pins = survey ? ((survey.pins ?? []) as SurveyPin[]).filter((p) => p.dead) : [];
  const merge = of("merge").at(-1)?.c;
  const last = entries.at(-1);
  return {
    repo,
    outcome: given ?? ((of("report").at(-1)?.c.outcome as JobOutcome | undefined) || null),
    moves: survey
      ? pins
          .filter((p) => p.replacement)
          .map((p) => ({
            file: p.file,
            line: p.line,
            major: p.major,
            from: p.raw,
            to: String(p.replacement),
            changed: changed.has(p.file),
          }))
      : null,
    deadLeft: pins
      .filter((p) => !p.replacement)
      .map(({ file, line, raw, major }) => ({ file, line, raw, major })),
    tests: of("verify").map(({ attempt, c }) => ({
      attempt,
      passed: c.passed === true,
      failing: texts(c.failing),
    })),
    gates: of("gate").map(({ attempt, c }) => {
      const g = c as unknown as Partial<GateDecision>;
      return {
        attempt,
        status: String(g.status ?? "unknown"),
        passed: g.passed === true,
        reason: String(g.reason ?? ""),
        failedConditions: texts(g.failedConditions),
        fixed: texts(g.trail?.fixed),
        introduced: (g.trail?.introduced ?? []).map((i) => i.key),
        unchanged: texts(g.trail?.unchanged),
      };
    }),
    pr: (of("open-pr").at(-1)?.c.pr as string | undefined) ?? null,
    merge: merge
      ? { merged: merge.merged === true, reason: (merge.reason as string | undefined) ?? null }
      : null,
    workerPasses: edits.length,
    handBacks: Math.max(0, (edits.at(-1)?.attempt ?? 1) - 1),
    rerunAfterKill: rerunCount(entries),
    lastStep: last ? `${last.step}#${last.attempt} ${last.phase}` : null,
  };
}

function caughtLines(r: RepoReport): string[] {
  const lines: string[] = [];
  for (const t of r.tests.filter((t) => !t.passed)) {
    lines.push(
      t.failing.length
        ? `${r.repo}: the Verifier caught ${plural(t.failing.length, "failing test")} on pass ${t.attempt}: ${t.failing.join(", ")}`
        : `${r.repo}: the Verifier caught a failing test run on pass ${t.attempt} (no test names found)`,
    );
  }
  for (const g of r.gates) {
    if (g.introduced.length)
      lines.push(
        `${r.repo}: the gate caught ${plural(g.introduced.length, "new issue")} on pass ${g.attempt}: ${g.introduced.join(", ")}`,
      );
    if (g.failedConditions.length)
      lines.push(`${r.repo}: gate pass ${g.attempt} failed on: ${g.failedConditions.join("; ")}`);
  }
  return lines;
}

function untrustedLines(r: RepoReport): string[] {
  const lines: string[] = [];
  const say = (text: string) => lines.push(`${r.repo}: ${text}`);
  if (r.outcome === null)
    say(`the run stopped before the report; last step recorded: ${r.lastStep ?? "none"}`);
  if (r.moves === null) say("no survey recorded, so its pins are unknown");
  const unchanged = (r.moves ?? []).filter((m) => !m.changed);
  // only once the Worker ran: a job cut off before the edit has not had its chance yet
  if (unchanged.length && r.workerPasses > 0) {
    const n = unchanged.length;
    say(
      `the Worker changed none of the files for ${plural(n, "planned pin move")} (${unchanged.map((m) => m.file).join(", ")}), so the ${n === 1 ? "move is" : "moves are"} planned, not made`,
    );
  }
  for (const d of r.deadLeft)
    say(
      `${d.file}:${d.line} \`${d.raw}\` is on dead Node but Geranos has no rewrite for it, so it was left alone`,
    );
  if (r.moves?.length && r.tests.length === 0)
    say("pins were planned but no test run was recorded");
  for (const t of r.tests)
    if (!t.passed && t.failing.length === 0)
      say(`test pass ${t.attempt} failed but no test names were found in the output`);
  for (const g of r.gates)
    if (g.status === "NONE")
      say(
        `gate pass ${g.attempt} had no result (status NONE), so code quality after the change is unknown`,
      );
  if (r.merge && !r.merge.merged) say(`not merged: ${r.merge.reason ?? "no reason recorded"}`);
  return lines;
}

function deadFor(repos: readonly RepoReport[], night: NightRecord) {
  const majors = new Set(
    repos.flatMap((r) => [...(r.moves ?? []), ...r.deadLeft].map((p) => p.major)),
  );
  const eolOf = new Map(night.cycles.map((c) => [c.cycle, c.eol]));
  const today = Date.parse(day(night.date));
  return [...majors]
    .sort((a, b) => b - a)
    .map((major) => {
      const eol = eolOf.get(major) ?? null;
      return {
        major,
        eol,
        days: eol === null ? null : Math.round((today - Date.parse(eol)) / DAY_MS),
      };
    });
}

/** The morning report: every line traces back to a ledger entry, a Scribe report, a stub notice or the cycle data. */
export function buildMorningReport(night: NightRecord): MorningReport {
  const byRepo = new Map<string, LedgerEntry[]>(night.repos.map((r) => [r, []]));
  for (const e of night.entries) if (e.target === night.target) byRepo.get(e.repo)?.push(e);
  const given = new Map(night.reports.map((r) => [r.repo, r.outcome]));
  const repos = night.repos.map((r) => repoReport(r, byRepo.get(r) ?? [], given.get(r)));

  const count = (test: (r: RepoReport) => boolean) => repos.filter(test).length;
  const moves = repos.flatMap((r) => (r.moves ?? []).map((m) => ({ m, merged: r.merge?.merged })));
  return {
    date: day(night.date),
    target: night.target,
    counts: {
      repos: repos.length,
      merged: count((r) => r.outcome === "merged"),
      blocked: count((r) => r.outcome !== null && BLOCKED.has(r.outcome)),
      nothingToDo: count((r) => r.outcome === "nothing-to-do"),
      unfinished: count((r) => r.outcome === null),
    },
    pins: {
      planned: moves.length,
      changed: moves.filter(({ m }) => m.changed).length,
      merged: moves.filter(({ m, merged }) => m.changed && merged).length,
    },
    gateBlocked: repos
      .filter((r) => r.outcome === "gate-blocked")
      .map((r) => ({ repo: r.repo, reason: r.gates.at(-1)?.reason || "no gate result recorded" })),
    deadFor: deadFor(repos, night),
    untrusted: [...night.stubs.map((s) => `Stand-in: ${s}`), ...repos.flatMap(untrustedLines)],
    caught: repos.flatMap(caughtLines),
    stubs: [...night.stubs],
    repos,
  };
}
