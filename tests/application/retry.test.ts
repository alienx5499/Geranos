import { expect, test } from "bun:test";
import { withRetries } from "../../src/application/retry";

const policy = (waits: number[], retried: [number, string][]) => ({
  attempts: 3,
  waitMs: 100,
  sleep: async (ms: number) => void waits.push(ms),
  onRetry: async (attempt: number, e: unknown) => void retried.push([attempt, String(e)]),
});

test("a call that fails twice is tried a third time, waiting longer each time", async () => {
  const waits: number[] = [];
  const retried: [number, string][] = [];
  let n = 0;
  const v = await withRetries(
    async () => {
      if (++n < 3) throw new Error(`HTTP 50${n}`);
      return "ok";
    },
    policy(waits, retried),
  );
  expect(v).toBe("ok");
  expect(waits).toEqual([100, 200]);
  expect(retried).toEqual([
    [1, "Error: HTTP 501"],
    [2, "Error: HTTP 502"],
  ]);
});

test("past the bound the last error is thrown, with no wait after it", async () => {
  const waits: number[] = [];
  let n = 0;
  const err = await withRetries(
    async () => {
      throw new Error(`fail ${++n}`);
    },
    policy(waits, []),
  ).catch((e: Error) => e);
  expect((err as Error).message).toBe("fail 3");
  expect(waits).toEqual([100, 200]);
});

test("a first success never waits", async () => {
  const waits: number[] = [];
  expect(await withRetries(async () => 1, policy(waits, []))).toBe(1);
  expect(waits).toEqual([]);
});
