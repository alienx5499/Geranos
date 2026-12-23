import { errorLines } from "./testOutput";

export type PackageManager = "npm" | "pnpm" | "yarn" | "bun";

/** Lockfile to package manager, in precedence order for repos that carry more than one. */
const LOCKFILES: readonly (readonly [string, PackageManager])[] = [
  ["bun.lock", "bun"],
  ["bun.lockb", "bun"],
  ["pnpm-lock.yaml", "pnpm"],
  ["yarn.lock", "yarn"],
  ["package-lock.json", "npm"],
  ["npm-shrinkwrap.json", "npm"],
];

/** `names`: file names at the repo root. No lockfile means npm with a plain install. */
export function detectPackageManager(names: ReadonlySet<string>): {
  pm: PackageManager;
  locked: boolean;
  lockfile: string | null;
} {
  const hit = LOCKFILES.find(([file]) => names.has(file));
  return hit
    ? { pm: hit[1], locked: true, lockfile: hit[0] }
    : { pm: "npm", locked: false, lockfile: null };
}

export type StepEnd =
  | { kind: "exit"; code: number }
  | { kind: "signal"; signal: string }
  | { kind: "timeout" }
  | { kind: "missing-binary"; bin: string };

export interface StepRun {
  step: "node" | "install" | "build" | "test";
  argv: string[];
  end: StepEnd;
  ms: number;
  stdoutTail: string;
  stderrTail: string;
}

/** Facts from one Verifier run; no judgement in here. */
export interface TestRun {
  packageManager: PackageManager;
  hasTestScript: boolean;
  /** in the order they ran; the run stops at the first step that does not exit 0 */
  steps: StepRun[];
  /** names the runner printed as failing, if it printed any */
  failing: string[];
  /** packages the install added that the lockfile before it lacked */
  newPackages?: string[];
  /** the lockfile this run refreshed, if the frozen install refused it */
  relocked?: string;
}

export type VerifyReason =
  | "passed"
  | "no-test-script"
  | "missing-binary"
  | "timed-out"
  | "node-failed"
  | "install-failed"
  | "build-failed"
  | "test-failed";

export interface Verdict {
  passed: boolean;
  reason: VerifyReason;
  failing: string[];
}

/** Drops `#` comments, so a commented-out line does not count. */
const uncommented = (text: string): string => text.replace(/#.*/g, "");
const PR_TRIGGER = /\bpull_request\b/;
const BUILD_COMMAND = /\b(?:(?:npm|pnpm|yarn|bun) run|pnpm|yarn) build(?![\w:-])/;

/** Does the repo's own pull request CI build it? Then its tests may need the build output. */
export const ciBuilds = (workflows: readonly string[]): boolean =>
  workflows.map(uncommented).some((w) => PR_TRIGGER.test(w) && BUILD_COMMAND.test(w));

/** Does `prepare` run the build? npm runs it on a plain install; the Verifier's install runs no scripts. */
export const prepareBuilds = (prepare: string | undefined): boolean =>
  BUILD_COMMAND.test(uncommented(prepare ?? ""));

const isGreen = (s: StepRun) => s.end.kind === "exit" && s.end.code === 0;

function reasonOf(s: StepRun): VerifyReason {
  if (s.end.kind === "timeout") return "timed-out";
  if (s.end.kind === "missing-binary") return "missing-binary";
  return `${s.step}-failed`;
}

/** Pass means the repo's own test script exited 0 on the target Node; nothing else counts. */
export function verdictOf(run: TestRun): Verdict {
  const red = run.steps.find((s) => !isGreen(s));
  // no test names (install broke, or the runner died): pass the step's error lines on instead
  const failing =
    run.failing.length || !red
      ? run.failing
      : [
          ...(red.end.kind === "timeout" ? ["timed out"] : []),
          ...errorLines(`${red.stdoutTail}\n${red.stderrTail}`),
        ].map((l) => `${red.step}: ${l}`);
  const fail = (reason: VerifyReason): Verdict => ({ passed: false, reason, failing });
  if (!run.hasTestScript) return fail("no-test-script");
  if (red) return fail(reasonOf(red));
  return run.steps.some((s) => s.step === "test")
    ? { passed: true, reason: "passed", failing: [] }
    : fail("test-failed");
}
