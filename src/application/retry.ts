/** A bounded retry for a read outside the crew's workflow, where Omega's step retry does not reach. */
export interface RetryPolicy {
  /** attempts in all, the first included */
  attempts: number;
  /** wait before the second attempt, doubled for each one after */
  waitMs: number;
  sleep(ms: number): Promise<void>;
  /** told about each failed attempt that will be tried again */
  onRetry?(attempt: number, error: unknown): Promise<void>;
}

export async function withRetries<T>(
  call: () => Promise<T>,
  p: RetryPolicy,
  attempt = 1,
): Promise<T> {
  try {
    return await call();
  } catch (e) {
    if (attempt >= p.attempts) throw e;
    await p.onRetry?.(attempt, e);
    await p.sleep(p.waitMs * 2 ** (attempt - 1));
    return withRetries(call, p, attempt + 1);
  }
}
