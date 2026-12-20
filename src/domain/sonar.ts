/** One SonarQube issue as Geranos keeps it; the key is what the trail and the PR text cite. */
export interface SonarIssue {
  key: string;
  rule: string;
  severity: string | null;
  type: string | null;
  /** repo-relative path, null for project-level issues */
  file: string | null;
  line: number | null;
  message: string;
}

export type GateStatus = "OK" | "WARN" | "ERROR" | "NONE";

export interface GateCondition {
  metric: string;
  status: string;
  actual: string | null;
  threshold: string | null;
}

export interface QualityGate {
  status: GateStatus;
  conditions: GateCondition[];
}

/** Issues before vs after one change, matched by issue key. */
export interface IssueTrail {
  fixed: string[];
  introduced: SonarIssue[];
  unchanged: string[];
}

export interface GateDecision {
  /** true only for status OK */
  passed: boolean;
  status: GateStatus;
  /** the Worker gets another pass: the gate failed and there is something named to fix */
  handBack: boolean;
  /** why it did not pass, empty when it did */
  reason: string;
  failedConditions: string[];
  trail: IssueTrail;
}

export function issueTrail(
  before: readonly SonarIssue[],
  after: readonly SonarIssue[],
): IssueTrail {
  const beforeKeys = new Set(before.map((i) => i.key));
  const afterKeys = new Set(after.map((i) => i.key));
  const introduced = new Map<string, SonarIssue>();
  for (const i of after) if (!beforeKeys.has(i.key)) introduced.set(i.key, i);
  return {
    fixed: [...beforeKeys].filter((k) => !afterKeys.has(k)),
    introduced: [...introduced.values()],
    unchanged: [...afterKeys].filter((k) => beforeKeys.has(k)),
  };
}

const conditionText = (c: GateCondition) =>
  `${c.metric} is ${c.actual ?? "unknown"}, limit ${c.threshold ?? "unknown"}`;

/** Warden rule: merge only on OK; hand back to the Worker only when the gate names something to fix. */
export function gateDecision(gate: QualityGate, trail: IssueTrail): GateDecision {
  const passed = gate.status === "OK";
  const failedConditions = gate.conditions.filter((c) => c.status === "ERROR").map(conditionText);
  const reason = passed
    ? ""
    : gate.status === "NONE"
      ? "no quality gate result yet (status NONE)"
      : `gate status ${gate.status}: ${failedConditions.length} failed conditions, ${trail.introduced.length} new issues`;
  const handBack = !passed && (trail.introduced.length > 0 || failedConditions.length > 0);
  return { passed, status: gate.status, handBack, reason, failedConditions, trail };
}

/** An issue's rule and where it sits, e.g. `docker:S8543 at Dockerfile:3`. */
export const issueWhere = (i: Pick<SonarIssue, "rule" | "file" | "line">): string =>
  `${i.rule}${i.file === null ? "" : ` at ${i.file}${i.line === null ? "" : `:${i.line}`}`}`;

const issueText = (i: SonarIssue) => `${i.key} ${issueWhere(i)}: ${i.message}`;

/** What the Worker is asked to fix after a failed gate: new issues first, then failed conditions. */
export const fixRequests = (d: GateDecision): string[] => [
  ...d.trail.introduced.map(issueText),
  ...d.failedConditions.map((c) => `quality gate: ${c}`),
];

/**
 * Trail for one PR on the free plan, which analyses only main and PRs into main.
 * A PR analysis lists only issues on the PR's new code, so a main issue missing from it is not
 * proof of a fix: only keys an earlier gate on this same PR named can count as fixed.
 */
export const prTrail = (
  main: readonly SonarIssue[],
  pr: readonly SonarIssue[],
  /** keys an earlier gate on this PR named; the ones this view no longer lists were fixed by a pass */
  earlier: readonly string[] = [],
): IssueTrail => {
  const now = new Set(pr.map((i) => i.key));
  return { ...issueTrail(main, pr), fixed: [...new Set(earlier)].filter((k) => !now.has(k)) };
};

/** Every key a gate decision named as introduced or fixed, for the next gate on the same PR. */
export const namedKeys = (d: GateDecision | null | undefined): string[] =>
  d ? [...d.trail.fixed, ...d.trail.introduced.map((i) => i.key)] : [];

/** The PR had no analysis of its head commit within the wait: nothing is known, so nothing passes. */
export function notAnalysed(pr: string, waitedMs: number): GateDecision {
  const waited = Math.round(waitedMs / 60_000);
  return {
    ...gateDecision(
      { status: "NONE", conditions: [] },
      { fixed: [], introduced: [], unchanged: [] },
    ),
    reason: `SonarQube has not analysed PR ${pr} yet (waited ${waited} min)`,
  };
}

/** Tirion's own SonarQube check of its edits (`vortex.analysis` in its result), when it ran. */
export interface VortexCheck {
  /** `clean` passes; `findings`, `partial`, `stale`, `failed`, `cancelled`, `not_run` do not */
  changeStatus: string | null;
  scope: string | null;
  findings: number | null;
  coverageIncomplete: boolean;
}
