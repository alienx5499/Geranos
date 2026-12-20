import { basename } from "node:path";
import {
  createShellSubagentProfile,
  LocalSandbox,
  type SubagentSupervisor,
  type TraceSink,
} from "@future-agi/omega-core";
import type { RunProcess } from "./process";

/**
 * Runs `"$@"` and watches the pid in `$1`. If that process dies, even by SIGKILL, the watcher kills its own
 * process group, which holds the command and everything it started. macOS has no parent-death signal, and the
 * supervisor's sandbox starts each command in a group of its own, so nothing else would stop it.
 * The watch runs beside the command with no output streams, so the run ends the moment the command does.
 */
export const WATCHDOG =
  'p=$1; shift; "$@" & c=$!; { while kill -0 "$p" 2>/dev/null; do sleep 1; done; kill -KILL 0; } </dev/null >/dev/null 2>&1 & w=$!; wait "$c"; s=$?; kill "$w" 2>/dev/null; exit $s';

export interface SupervisedOptions {
  /** Omega's supervisor: one durable session per run, swept on the next start if the process died */
  supervisor: SubagentSupervisor;
  /** where the supervisor's `subagent.*` trace events go */
  trace?: TraceSink;
  /** the process the command must not outlive; Geranos itself by default */
  parentPid?: number;
  /** the only environment the command gets beyond PATH, HOME and TMPDIR */
  env?: Record<string, string>;
}

/** RunProcess through Omega's subagent supervisor, under a watcher that dies with Geranos. */
export const supervisedRun =
  ({ supervisor, trace, parentPid = process.pid, env = {} }: SupervisedOptions): RunProcess =>
  async (argv, { cwd, timeoutMs, env: extra, cleanEnv }) => {
    const bin = argv[0] ?? "";
    if (Bun.which(bin, { cwd }) === null) {
      return { end: { kind: "missing-binary", bin }, ms: 0, stdout: "", stderr: "" };
    }
    const started = performance.now();
    const session = await supervisor.start({
      task: `${basename(bin)}, run by Geranos`,
      profile: createShellSubagentProfile({
        id: basename(bin),
        name: basename(bin),
        command: "/bin/bash",
        args: ["-c", WATCHDOG, "geranos-worker", String(parentPid), ...argv],
        // a clean env is the caller's whole allowlist (the agent's), like runProcess
        env: cleanEnv ?? { ...env, ...extra },
        timeoutMs,
      }),
      sandbox: new LocalSandbox({ mode: "local", root: cwd, inheritEnv: false }),
      cwd,
      stdin: "",
      trace,
      // the trace names the program only: no paths or prompt text leave in it
      traceValueFree: true,
    });
    const done = await supervisor.wait(session.id);
    const r = done.result;
    if (r === undefined)
      throw new Error(`supervisor: ${done.message ?? done.error ?? done.status}`);
    const ms = Math.round(performance.now() - started);
    const end = r.timedOut
      ? ({ kind: "timeout" } as const)
      : r.cancelled
        ? ({ kind: "signal", signal: "cancelled" } as const)
        : ({ kind: "exit", code: r.exitCode } as const);
    return { end, ms, stdout: r.stdout, stderr: r.stderr };
  };
