import type { Worker } from "../application/ports";

/** Tirion's words when the model connection dropped mid-answer; the edit itself never ran to a verdict. */
const STREAM_DROP = /provider stream failed/;

/** A session that used up its own recovery tries before finishing; each one costs minutes, so few fresh ones. */
const EXHAUSTED = /\(incomplete-or-failed\): incomplete, recovery_exhausted/;
const EXHAUSTED_RETRIES = 2;

/** A dropped stream, or a failure whose cause Tirion marked retryable (provider unreachable). */
const retryable = (e: unknown) =>
  STREAM_DROP.test(String((e as Error)?.message)) ||
  (e as { cause?: { retryable?: unknown } })?.cause?.retryable === true;

/** How many fresh tries a dropped stream gets, and the first wait; each later wait doubles. */
export type StreamDropRetry = {
  retries: number;
  waitMs: number;
  /** the doubling stops here, so many retries stay inside a repo's slot */
  maxWaitMs: number;
  sleep: (ms: number) => Promise<void>;
};

/**
 * Tries an edit again when the model stream dropped, up to `retries` more times, waiting `waitMs`, then
 * twice that, and so on, so a busy connection has time to recover. Each try gets its own
 * session key, so Tirion starts a fresh session on the worktree as the last try left it. A failure whose
 * cause is marked retryable is tried the same way. Any other failure
 * (a trust check, a timeout, a bad result) goes straight back to the crew.
 */
export const retryStreamDrops = (
  worker: Worker,
  { retries, waitMs, maxWaitMs, sleep }: StreamDropRetry,
): Worker => ({
  async edit(task) {
    for (let attempt = 0; ; attempt++) {
      const key = attempt === 0 ? task.key : `${task.key}-retry${attempt}`;
      try {
        return await worker.edit({ ...task, key });
      } catch (e) {
        const spent = EXHAUSTED.test(String((e as Error)?.message));
        const allowed = spent ? Math.min(retries, EXHAUSTED_RETRIES) : retries;
        if (attempt >= allowed || !(spent || retryable(e))) throw e;
        await sleep(Math.min(waitMs * 2 ** attempt, maxWaitMs));
      }
    }
  },
});
