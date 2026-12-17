import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Verifier } from "../application/ports";
import { failingTests, tailLines } from "../domain/testOutput";
import {
  detectPackageManager,
  type PackageManager,
  type StepRun,
  type TestRun,
  verdictOf,
} from "../domain/testRun";
import { type RunProcess, runProcess } from "./process";

const TAIL_LINES = 40;
const TEN_MINUTES = 10 * 60 * 1000;
// CI=1 keeps runners like `vitest` out of watch mode and makes pnpm refuse lockfile drift.
const RUN_ENV = { CI: "1", NO_COLOR: "1", FORCE_COLOR: "0" };

export interface VerifierOptions {
  fnm?: string;
  /** per step */
  timeoutMs?: number;
  run?: RunProcess;
  /** is this binary on PATH */
  has?: (bin: string) => boolean;
}

const onPath = (bin: string) => Bun.which(bin) !== null;

/** pnpm and yarn fall back to corepack when not installed; npm ships with Node, bun has no shim. */
export const toolArgv = (pm: PackageManager, has: (bin: string) => boolean): string[] =>
  (pm === "pnpm" || pm === "yarn") && !has(pm) ? ["corepack", pm] : [pm];

export function installArgv(
  pm: PackageManager,
  locked: boolean,
  has: (bin: string) => boolean,
): string[] {
  const tool = toolArgv(pm, has);
  if (pm === "npm") return [...tool, locked ? "ci" : "install"];
  return [...tool, "install", "--frozen-lockfile"];
}

async function readTestScript(dir: string): Promise<boolean> {
  try {
    const pkg = JSON.parse(await readFile(join(dir, "package.json"), "utf8"));
    return typeof pkg?.scripts?.test === "string";
  } catch {
    return false;
  }
}

/** Installs and runs the repo's own `test` script on Node `major` through fnm. Facts only, no verdict. */
export async function runRepoTests(
  dir: string,
  major: number,
  options: VerifierOptions = {},
): Promise<TestRun> {
  const { fnm = "fnm", timeoutMs = TEN_MINUTES, run = runProcess, has = onPath } = options;
  const [names, hasTestScript] = await Promise.all([readdir(dir), readTestScript(dir)]);
  const { pm, locked } = detectPackageManager(new Set(names));
  const result: TestRun = { packageManager: pm, hasTestScript, steps: [], failing: [] };
  if (!hasTestScript) return result;

  const using = [fnm, "exec", `--using=${major}`, "--"];
  const plan: [StepRun["step"], string[]][] = [
    ["node", [fnm, "install", String(major)]],
    ["install", [...using, ...installArgv(pm, locked, has)]],
    ["test", [...using, ...toolArgv(pm, has), "run", "test"]],
  ];
  // Sequential on purpose: each step needs the one before it.
  for (const [step, argv] of plan) {
    const p = await run(argv, { cwd: dir, timeoutMs, env: RUN_ENV });
    result.steps.push({
      step,
      argv,
      end: p.end,
      ms: p.ms,
      stdoutTail: tailLines(p.stdout, TAIL_LINES),
      stderrTail: tailLines(p.stderr, TAIL_LINES),
    });
    if (step === "test") result.failing = failingTests(`${p.stdout}\n${p.stderr}`);
    if (p.end.kind !== "exit" || p.end.code !== 0) break;
  }
  return result;
}

/** Verifier port: runs the tests in the repo's worktree; the domain verdict decides pass or fail. */
export const fnmVerifier = (
  worktreeFor: (repo: string) => string,
  options: VerifierOptions = {},
): Verifier => ({
  async verify(job) {
    const { passed, failing } = verdictOf(
      await runRepoTests(worktreeFor(job.repo), job.target, options),
    );
    return { passed, failing };
  },
});
