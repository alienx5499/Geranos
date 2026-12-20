import { contentOf, type LedgerEntry, type StepName } from "../domain/ledger";
import { type GateDecision, issueWhere } from "../domain/sonar";
import { ROLE_OF } from "./crewWorkflow";

type Content = Record<string, unknown>;

const list = (v: unknown) => (Array.isArray(v) ? (v as string[]) : []);

function gateLine(g: GateDecision): string {
  const { fixed, introduced, unchanged } = g.trail;
  const counts = `fixed ${fixed.length}, introduced ${introduced.length}, unchanged ${unchanged.length}`;
  if (g.passed) return `gate OK; ${counts}`;
  const named = [
    ...(introduced.length ? [`new: ${introduced.map(issueWhere).join(", ")}`] : []),
    ...(g.failedConditions?.length ? [`failed: ${g.failedConditions.join(", ")}`] : []),
  ];
  return [
    g.reason,
    counts,
    ...named,
    g.handBack ? "handed back to Worker" : "nothing to hand back",
  ].join("; ");
}

/** The Tirion session that made an edit, and its cost when Tirion reported one. */
function sessionLine(c: Content): string {
  const s = c.session as { id?: string; usd?: number | null } | undefined;
  if (!s?.id) return "";
  return `; Tirion session ${s.id}${typeof s.usd === "number" ? `, $${s.usd.toFixed(2)}` : ""}`;
}

const SUMMARY: Record<StepName, (c: Content) => string> = {
  survey: (c) => `${c.deadPins} dead pins, target Node ${c.target}`,
  edit: (c) => `changed ${list(c.changed).join(", ") || "nothing"}${sessionLine(c)}`,
  verify: (c) =>
    c.passed
      ? "tests passed"
      : `tests failed: ${list(c.failing).join(", ") || "no test names found"}`,
  "open-pr": (c) => `PR ${c.pr}`,
  gate: (c) => gateLine(c as unknown as GateDecision),
  merge: (c) => (c.merged ? "merged" : `not merged (${c.reason})`),
  report: (c) => String(c.outcome),
};

/** What a finished step decided, in a few words. */
export const stepSummary = (step: StepName, output: unknown): string =>
  SUMMARY[step]((contentOf(output) ?? {}) as Content);

/** One readable line per finished or failed ledger step: what each role decided, in run order. */
export const decisionLines = (entries: readonly LedgerEntry[]): string[] =>
  entries
    .filter((e) => e.phase !== "started")
    .map((e) => {
      const said =
        e.phase === "failed"
          ? `FAILED: ${e.error ?? "no reason recorded"}`
          : stepSummary(e.step, e.output);
      return `${e.repo} ${e.step}#${e.attempt} ${ROLE_OF[e.step]}: ${said}`;
    });
