import type { EditTask, Worker } from "../application/ports";
import type { StepEnd } from "../domain/testRun";
import { type RunProcess, runProcess } from "./process";

/** What Geranos reads from `--format result-json`; every field is optional in what Tirion prints. */
export interface TirionResult {
  /** `outcome.status` */
  status: string | null;
  finalText: string;
  /** `exit_classification` */
  classification: string | null;
  /** set when `auto-approve-ask` skipped an approval; never expected under `fail-on-ask` */
  approvalBypass: boolean;
  /** `vortex.analysis.findings`, null when Vortex did not run */
  vortexFindings: number | null;
  usage: unknown;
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
  | {
      kind: "failed";
      exitCode: number;
      meaning: ExitMeaning;
      /** only a provider outage is worth the same call again */
      retryable: boolean;
      result: TirionResult | null;
    };

export type TirionOutcome = { ok: true; result: TirionResult } | { ok: false; error: TirionError };

// Documented exit codes: https://tirioncode.com/reference/cli/exit-codes/
const EXIT_MEANINGS: ReadonlyMap<number, ExitMeaning> = new Map([
  [1, "incomplete-or-failed"],
  [2, "bad-arguments"],
  [3, "unknown-session-or-command"],
  [75, "provider-unreachable"],
  [130, "interrupted"],
  [143, "terminated"],
]);
// `--prompt` treats a leading @ as a file, / as a slash command and ! as a shell line run outside the sandbox.
const SPECIAL_PROMPT = /^[@/!-]/;
const NEWLINE = /\r?\n/;
const RENAME = " -> ";
const HALF_HOUR = 30 * 60 * 1000;

export function tirionArgv(prompt: string, worktree: string, bin = "tirion"): string[] {
  if (SPECIAL_PROMPT.test(prompt)) throw new Error("tirion: prompt must start with plain text");
  return [
    bin,
    "--prompt",
    prompt,
    "-C",
    worktree,
    "--format",
    "result-json",
    "--prompt-permission-mode",
    "fail-on-ask",
  ];
}

export function editPrompt(task: EditTask): string {
  const edits = task.edits.map(
    (e) => `- ${e.file} line ${e.line}: ${e.raw} -> ${e.replacement ?? e.raw}`,
  );
  const failing = task.failing.length
    ? [
        `The last test run on Node ${task.target} failed these tests. Fix the cause; do not delete, skip or weaken tests:`,
        ...task.failing.map((t) => `- ${t}`),
      ]
    : [];
  const issues = task.issues.length
    ? [
        "The SonarQube quality gate failed on the pull request. Fix these at the cause; do not suppress or mark them as false positives:",
        ...task.issues.map((i) => `- ${i}`),
      ]
    : [];
  return [
    `Move this repository to Node ${task.target}. Make these version pin edits exactly, then fix anything they break:`,
    ...edits,
    ...failing,
    ...issues,
    "Add or update tests for any code you change. Do not commit, push or open a pull request.",
  ].join("\n");
}

const str = (v: unknown) => (typeof v === "string" ? v : null);
const obj = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};

function findings(v: unknown): number | null {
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

/** Tolerant: unknown or missing fields become null; output that holds no JSON object gives null. */
export function parseTirionResult(stdout: string): TirionResult | null {
  // A warning line before the JSON should not lose the result.
  const start = stdout.indexOf("{");
  const json = parseObject(stdout) ?? (start > 0 ? parseObject(stdout.slice(start)) : null);
  if (json === null) return null;
  const outcome = obj(json.outcome);
  return {
    status: str(outcome.status),
    finalText: str(json.final_text) ?? "",
    classification: str(json.exit_classification),
    approvalBypass: json.approval_bypass === true,
    vortexFindings: findings(obj(obj(json.vortex).analysis).findings),
    usage: json.usage ?? null,
  };
}

/** The exit code decides success; the JSON adds detail. */
export function interpretTirion(end: StepEnd, stdout: string): TirionOutcome {
  if (end.kind !== "exit") return { ok: false, error: end };
  const result = parseTirionResult(stdout);
  if (end.code === 0) {
    return result
      ? { ok: true, result }
      : { ok: false, error: { kind: "bad-output", exitCode: 0 } };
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

/** Paths from `git status --porcelain`; a rename reports its new name. */
export const changedFiles = (porcelain: string): string[] =>
  porcelain
    .split(NEWLINE)
    .filter((l) => l.length > 3)
    .map((l) => {
      const path = l.slice(3);
      const arrow = path.indexOf(RENAME);
      return arrow === -1 ? path : path.slice(arrow + RENAME.length);
    });

export interface TirionOptions {
  bin?: string;
  timeoutMs?: number;
  run?: RunProcess;
}

/** Runs Tirion headless in the worktree once per call. */
export async function runTirion(
  prompt: string,
  worktree: string,
  { bin = "tirion", timeoutMs = HALF_HOUR, run = runProcess }: TirionOptions = {},
): Promise<TirionOutcome> {
  const p = await run(tirionArgv(prompt, worktree, bin), { cwd: worktree, timeoutMs });
  return interpretTirion(p.end, p.stdout);
}

/** Worker port: Tirion edits the worktree; git reports what changed. Holds no merge tool. */
export const tirionWorker = (
  worktreeFor: (repo: string) => string,
  options: TirionOptions = {},
): Worker => ({
  async edit(task) {
    const worktree = worktreeFor(task.repo);
    const outcome = await runTirion(editPrompt(task), worktree, options);
    if (!outcome.ok) throw new Error(`tirion: ${outcome.error.kind}`, { cause: outcome.error });
    const run = options.run ?? runProcess;
    const git = await run(["git", "status", "--porcelain", "-uall"], {
      cwd: worktree,
      timeoutMs: 60_000,
    });
    if (git.end.kind !== "exit" || git.end.code !== 0) throw new Error("tirion: git status failed");
    return { changed: changedFiles(git.stdout) };
  },
});

/** Stands in when `tirion` is not installed: changes nothing, so the run shows the other roles only. */
export const tirionStub: Worker = { edit: async () => ({ changed: [] }) };
