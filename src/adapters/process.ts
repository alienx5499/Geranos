import type { StepEnd } from "../domain/testRun";

export interface ProcessResult {
  end: StepEnd;
  ms: number;
  stdout: string;
  stderr: string;
}

export interface ProcessOptions {
  cwd: string;
  timeoutMs: number;
  /** added to the parent's environment */
  env?: Record<string, string>;
  /** replaces the parent's environment instead of adding to it */
  cleanEnv?: Record<string, string>;
}

export type RunProcess = (argv: string[], options: ProcessOptions) => Promise<ProcessResult>;

function killGroup(pid: number) {
  try {
    process.kill(-pid, "SIGKILL");
  } catch {
    // the group already exited
  }
}

/** Runs argv to completion; never throws for a missing binary, a timeout or a non-zero exit. */
export const runProcess: RunProcess = async (argv, { cwd, timeoutMs, env, cleanEnv }) => {
  const bin = argv[0] ?? "";
  if (Bun.which(bin, { cwd }) === null) {
    return { end: { kind: "missing-binary", bin }, ms: 0, stdout: "", stderr: "" };
  }
  const started = performance.now();
  // Own process group, so a timeout also kills the test runner's workers, not just the shell above them.
  const proc = Bun.spawn(argv, {
    cwd,
    env: cleanEnv ?? { ...process.env, ...env },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
    detached: true,
  });
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    killGroup(proc.pid);
  }, timeoutMs);
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]).finally(() => clearTimeout(timer));
  const ms = Math.round(performance.now() - started);
  const end: StepEnd = timedOut
    ? { kind: "timeout" }
    : proc.signalCode
      ? { kind: "signal", signal: String(proc.signalCode) }
      : { kind: "exit", code };
  return { end, ms, stdout, stderr };
};
