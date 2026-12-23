import type { JobOutcome } from "./ledger";
import type { GatePass, MorningReport, RepoReport, TestRun } from "./morningReport";

/** Plain-text phrasing both report renderers share; they only add their own markup. */

const OUTCOME: Record<JobOutcome, string> = {
  merged: "merged",
  "gate-blocked": "blocked by the quality gate",
  "tests-failed": "tests failed on the target Node",
  "merge-refused": "gate passed, merge refused",
  "nothing-to-do": "no dead pins, nothing to do",
};

/** `verify: a; b` is a step's name, what it found and the rule behind it; an outcome line has room for the finding. */
const finding = (failure: string) => failure.replace(/^[\w-]+: /, "").split("; ")[0];

export function outcomeText({ outcome, failure }: Pick<RepoReport, "outcome" | "failure">): string {
  if (outcome) return OUTCOME[outcome];
  return failure ? `stopped: ${finding(failure)}` : "unfinished: no report written";
}

export function deadLines(r: MorningReport): string[] {
  if (r.deadFor.length === 0) return ["No dead Node line was found in the pins."];
  return r.deadFor.map((d) =>
    d.eol === null || d.days === null
      ? `Node ${d.major}: no end-of-life date in the cycle data.`
      : `Node ${d.major} has been dead ${d.days} days (end of life ${d.eol}).`,
  );
}

/** Front-page numbers, in reading order. */
export const headlineNumbers = (r: MorningReport): [string, number][] => [
  [r.counts.repos === 1 ? "repo" : "repos", r.counts.repos],
  ["merged", r.counts.merged],
  ["blocked", r.counts.blocked],
  ["nothing to do", r.counts.nothingToDo],
  ["unfinished", r.counts.unfinished],
  ["dead pins removed (merged)", r.pins.merged],
];

export const pinsSummary = (r: MorningReport) =>
  `Dead pins: ${r.pins.planned} planned, ${r.pins.changed} changed by the Worker, ${r.pins.merged} in merged PRs.`;

/** The honest sections, each with what to say when it is empty. */
export const honestSections = (r: MorningReport) => [
  {
    title: "Blocked by the gate",
    items: r.gateBlocked.map((g) => `${g.repo}: ${g.reason}`),
    empty: "No repo was blocked by the gate.",
  },
  { title: "Caught red-handed", items: r.caught, empty: "Nothing caught tonight." },
  { title: "Things I would not trust", items: r.untrusted, empty: "Nothing flagged." },
];

const testText = (t: TestRun) =>
  t.passed
    ? `pass ${t.attempt} passed`
    : `pass ${t.attempt} failed (${t.failing.join(", ") || "no test names found"})`;

const gateText = (g: GatePass) =>
  `pass ${g.attempt} ${g.status}${g.reason ? ` (${g.reason})` : ""}: fixed ${g.fixed.length}, introduced ${g.introduced.length}${g.introduced.length ? ` [${g.introduced.join(", ")}]` : ""}, unchanged ${g.unchanged.length}`;

function mergeText(r: RepoReport): string {
  if (r.merge === null) return "never ran";
  return r.merge.merged ? "merged" : `not merged: ${r.merge.reason ?? "no reason recorded"}`;
}

/** Label and value lines for one repo, after its pin table. */
export const repoFacts = (r: RepoReport, target: number): [string, string][] => [
  [`Tests on Node ${target}`, r.tests.map(testText).join("; ") || "no test run recorded"],
  ["Quality gate", r.gates.map(gateText).join("; ") || "no gate read recorded"],
  ["PR", r.pr ?? "none opened"],
  ["Merge", mergeText(r)],
  ["Worker passes handed back", String(r.handBacks)],
  ["Steps re-run after a kill", String(r.rerunAfterKill)],
  ...(r.failure ? ([["Stopped because", r.failure]] as [string, string][]) : []),
  ...(r.otherFiles.length
    ? ([
        [
          "Other files the Worker changed",
          r.otherFiles.map((f) => `${f.file} (${f.reason})`).join("; "),
        ],
      ] as [string, string][])
    : []),
];

export const NO_SURVEY = "No survey recorded, so the pins are unknown.";
export const NO_MOVES = "No dead pin with a rewrite.";

/** Stamp on a repo card: the last gate read decides. */
export function gateStamp(r: RepoReport): { tone: "ok" | "bad" | "none"; text: string } {
  const last = r.gates.at(-1);
  if (!last) return { tone: "none", text: "No gate read" };
  return { tone: last.passed ? "ok" : "bad", text: `Gate ${last.status}` };
}
