import { appendFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import type { NightLog } from "../application/ports";
import { type NightEvent, nightLogLine, type StepRef } from "../domain/nightLog";

/** A heartbeat every five minutes: a long Tirion edit shows the night is still alive. */
export const HEARTBEAT_MS = 5 * 60_000;

export interface NightLogFileOptions {
  now?: () => Date;
  heartbeatMs?: number;
  /** runs `fn` every `ms` until the returned stop is called */
  every?: (ms: number, fn: () => void) => () => void;
}

const interval = (ms: number, fn: () => void) => {
  const timer = setInterval(fn, ms);
  // the log must never keep a finished night running
  timer.unref();
  return () => clearInterval(timer);
};

/** `runs/night-<date>.log`: appends one line per event, plus a heartbeat for each step still running. */
export function nightLogFile(
  path: string,
  {
    now = () => new Date(),
    heartbeatMs = HEARTBEAT_MS,
    every = interval,
  }: NightLogFileOptions = {},
): NightLog & { close(): Promise<void> } {
  const running = new Map<string, StepRef & { since: number }>();
  let tail: Promise<void> = mkdir(dirname(path), { recursive: true }).then(() => {});
  const write = (event: NightEvent) => {
    const line = `${nightLogLine(now(), event)}\n`;
    const run = tail.then(() => appendFile(path, line));
    // one failed write is reported to its caller and does not block the lines after it
    tail = run.catch(() => {});
    return run;
  };
  const stop = every(heartbeatMs, () => {
    for (const { since, ...ref } of running.values())
      void write({ kind: "waiting", ...ref, sinceMs: now().getTime() - since }).catch(() => {});
  });
  return {
    record(event) {
      if (event.kind === "step") {
        const { repo, step, attempt, role } = event;
        if (event.phase === "started")
          running.set(repo, { repo, step, attempt, role, since: now().getTime() });
        else running.delete(repo);
      }
      return write(event);
    },
    async close() {
      stop();
      await tail;
    },
  };
}
