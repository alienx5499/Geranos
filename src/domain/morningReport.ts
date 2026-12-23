import { day, type NodeCycle } from "./cycles";
import { contentOf, type JobOutcome, type LedgerEntry, type StepName } from "./ledger";
import type { Pin } from "./pin";
import { caughtLines, untrustedLines } from "./reportFlags";
import type { GateDecision, VortexCheck } from "./sonar";
import { byCodeUnit } from "./text";
import type { OtherFile } from "./workerNotes";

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
  /** who built and ran the night, naming the build model; none with a stand-in Worker */
  crew?: string;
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
  /** why the job stopped, when its last ledger line is a failed step */
  failure: string | null;
  /** Tirion's own SonarQube check, per Worker pass that ran one */
  vortex: { attempt: number; check: VortexCheck }[];
  /** approval requests Tirion allowed with nobody there to approve them */
  asks: string[];
  /** files the Worker changed outside the plan, as its last pass saw the worktree */
  otherFiles: OtherFile[];
  /** packages a verify install added that the lockfile before it lacked, over every pass */
  newPackages: string[];
}

export interface MorningReport {
  date: string;
  /** every run date, oldest first, when an edition covers more than one */
  dates?: string[];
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
  crew?: string;
}

type SurveyPin = Pin & { dead?: boolean; replacement?: string | null };
type Content = Record<string, unknown>;

const DAY_MS = 86_400_000;
const BLOCKED: ReadonlySet<JobOutcome> = new Set(["tests-failed", "gate-blocked", "merge-refused"]);
const texts = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);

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
    outcome:
      merge?.merged === true
        ? "merged"
        : (given ?? ((of("report").at(-1)?.c.outcome as JobOutcome | undefined) || null)),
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
    failure: last?.phase === "failed" ? (last.error ?? "no reason recorded") : null,
    vortex: edits.flatMap(({ attempt, c }) =>
      c.vortex ? [{ attempt, check: c.vortex as VortexCheck }] : [],
    ),
    asks: edits.flatMap(({ c }) => texts(c.asks)),
    newPackages: [...new Set(of("verify").flatMap(({ c }) => texts(c.newPackages)))].sort(
      byCodeUnit,
    ),
    otherFiles: (edits.at(-1)?.c.otherFiles as OtherFile[] | undefined) ?? [],
  };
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

/** How the repos ended. A job that a failed step ended was stopped; only one cut off mid-step is unfinished. */
export function tally(repos: readonly RepoReport[]): MorningReport["counts"] {
  const count = (test: (r: RepoReport) => boolean) => repos.filter(test).length;
  return {
    repos: repos.length,
    merged: count((r) => r.outcome === "merged"),
    blocked: count((r) => (r.outcome ? BLOCKED.has(r.outcome) : r.failure !== null)),
    nothingToDo: count((r) => r.outcome === "nothing-to-do"),
    unfinished: count((r) => r.outcome === null && r.failure === null),
  };
}

/** The morning report: every line traces back to a ledger entry, a Scribe report, a stub notice or the cycle data. */
export function buildMorningReport(night: NightRecord): MorningReport {
  const byRepo = new Map<string, LedgerEntry[]>(night.repos.map((r) => [r, []]));
  for (const e of night.entries) if (e.target === night.target) byRepo.get(e.repo)?.push(e);
  const given = new Map(night.reports.map((r) => [r.repo, r.outcome]));
  const repos = night.repos.map((r) => repoReport(r, byRepo.get(r) ?? [], given.get(r)));

  const moves = repos.flatMap((r) => (r.moves ?? []).map((m) => ({ m, merged: r.merge?.merged })));
  return {
    date: day(night.date),
    target: night.target,
    counts: tally(repos),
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
    ...(night.crew ? { crew: night.crew } : {}),
  };
}
