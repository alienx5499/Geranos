import type { VortexCheck } from "../domain/sonar";
import { tailLines } from "../domain/testOutput";
import type { StepEnd } from "../domain/testRun";

/** What Geranos reads from Tirion's `result-json`; every field is optional in what Tirion writes. */
export interface TirionResult {
  /** `outcome.status`: completed, incomplete, failed or cancelled */
  status: string | null;
  /** `outcome.reason`, else `incomplete.reason`, e.g. `step_limit` or `fail_on_ask` */
  reason: string | null;
  /** `error`: the error text of a failed run */
  error: string | null;
  finalText: string;
  /** `exit_classification`: success, incomplete, failure, permission_fail, budget_cap, ... */
  classification: string | null;
  sessionId: string | null;
  /** set when `auto-approve-ask` skipped an approval; Geranos does not use that mode */
  approvalBypass: boolean;
  /** `vortex.analysis`; null when no analysis completed */
  vortex: VortexCheck | null;
  usage: unknown;
  /** Tirion's own cost estimate for the turn, in dollars; null when it gave none */
  usd: number | null;
}

export type ExitMeaning =
  | "incomplete-or-failed"
  | "bad-arguments"
  | "unknown-session-or-command"
  | "provider-unreachable"
  | "interrupted"
  | "terminated"
  | "unknown";

export type TirionError =
  | { kind: "missing-binary"; bin: string }
  | { kind: "timeout" }
  | { kind: "signal"; signal: string }
  | { kind: "bad-output"; exitCode: 0 }
  /** exit 0, but the result says the run did not succeed */
  | { kind: "unsuccessful"; classification: string; result: TirionResult }
  | {
      kind: "failed";
      exitCode: number;
      meaning: ExitMeaning;
      /** only a provider outage is worth the same call again */
      retryable: boolean;
      result: TirionResult | null;
    };

export type TirionOutcome = { ok: true; result: TirionResult } | { ok: false; error: TirionError };

// Documented exit codes: `tirion --help`, "Exit codes".
const EXIT_MEANINGS: ReadonlyMap<number, ExitMeaning> = new Map([
  [1, "incomplete-or-failed"],
  [2, "bad-arguments"],
  [3, "unknown-session-or-command"],
  [75, "provider-unreachable"],
  [130, "interrupted"],
  [143, "terminated"],
]);
const NEWLINE = /\r?\n/;
const PERMISSION_LINE = /^\s*permission:/;
// Tirion's own form only ("permission: shell · denied once"), so an allowed ask naming "denied" stays
const DENIED = /^\s*permission: [\w-]+ · denied /;
const STDERR_LINES = 8;

const str = (v: unknown) => (typeof v === "string" ? v : null);
const obj = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};

function count(v: unknown): number | null {
  if (typeof v === "number") return v;
  return Array.isArray(v) ? v.length : null;
}

function parseObject(text: string): Record<string, unknown> | null {
  try {
    const v: unknown = JSON.parse(text);
    return typeof v === "object" && v !== null && !Array.isArray(v)
      ? (v as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function vortexOf(v: unknown): VortexCheck | null {
  const analysis = obj(v).analysis;
  if (typeof analysis !== "object" || analysis === null) return null;
  const a = obj(analysis);
  return {
    changeStatus: str(a.change_status),
    scope: str(a.scope),
    findings: count(a.findings),
    coverageIncomplete: a.coverage_incomplete === true,
  };
}

function usdOf(usage: unknown): number | null {
  const micros = obj(obj(usage).turn).estimated_usd_micros;
  return typeof micros === "number" ? micros / 1e6 : null;
}

/** Tolerant: unknown or missing fields become null; output that holds no JSON object gives null. */
export function parseTirionResult(text: string): TirionResult | null {
  // A warning line before the JSON should not lose the result.
  const start = text.indexOf("{");
  const json = parseObject(text) ?? (start > 0 ? parseObject(text.slice(start)) : null);
  if (json === null) return null;
  const outcome = obj(json.outcome);
  return {
    status: str(outcome.status),
    reason: str(outcome.reason) ?? str(obj(json.incomplete).reason),
    error: str(json.error) ?? str(obj(json.error).message),
    finalText: str(json.final_text) ?? "",
    classification: str(json.exit_classification),
    sessionId: str(json.session_id),
    approvalBypass: json.approval_bypass === true,
    vortex: vortexOf(json.vortex),
    usage: json.usage ?? null,
    usd: usdOf(json.usage),
  };
}

/** The exit code and `exit_classification` decide; the result file wins over stdout, which a kill can cut. */
export function interpretTirion(end: StepEnd, stdout: string, resultFile = ""): TirionOutcome {
  if (end.kind !== "exit") return { ok: false, error: end };
  const result = parseTirionResult(resultFile) ?? parseTirionResult(stdout);
  if (end.code === 0) {
    if (result === null) return { ok: false, error: { kind: "bad-output", exitCode: 0 } };
    const { classification } = result;
    return classification === null || classification === "success"
      ? { ok: true, result }
      : { ok: false, error: { kind: "unsuccessful", classification, result } };
  }
  const meaning = EXIT_MEANINGS.get(end.code) ?? "unknown";
  return {
    ok: false,
    error: {
      kind: "failed",
      exitCode: end.code,
      meaning,
      retryable: meaning === "provider-unreachable",
      result,
    },
  };
}

function resultDetail(r: TirionResult | null): string {
  if (r === null) return "";
  const parts = [r.classification, r.reason, r.error].filter((p): p is string => !!p);
  return parts.length ? `: ${parts.join(", ")}` : "";
}

function headline(e: TirionError): string {
  switch (e.kind) {
    case "missing-binary":
      return `${e.bin} is not on PATH`;
    case "timeout":
      return "Geranos stopped tirion after its outer time limit";
    case "signal":
      return `tirion was killed by ${e.signal}`;
    case "bad-output":
      return "tirion exited 0 but wrote no result";
    case "unsuccessful":
      return `tirion exited 0 but did not succeed${resultDetail(e.result)}`;
    case "failed":
      return `tirion exit ${e.exitCode} (${e.meaning})${resultDetail(e.result)}`;
  }
}

/** One line for the ledger and the report: what Tirion said, then the end of its stderr. Redact before storing. */
export function failureText(e: TirionError, stderr: string): string {
  const tail = tailLines(stderr, STDERR_LINES)
    .split(NEWLINE)
    .map((l) => l.trim())
    .filter(Boolean)
    .join(" | ");
  return tail ? `${headline(e)}; stderr: ${tail}` : headline(e);
}

/** `permission:` lines: each request `allow-and-record` allowed or refused. */
export const permissionLines = (stderr: string): string[] =>
  stderr
    .split(NEWLINE)
    // a denied ask did nothing; only what was let through can have reached outside the worktree
    .filter((l) => PERMISSION_LINE.test(l) && !DENIED.test(l))
    .map((l) => l.trim());
