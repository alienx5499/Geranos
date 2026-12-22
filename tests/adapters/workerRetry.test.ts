import { describe, expect, test } from "bun:test";
import { retryStreamDrops } from "../../src/adapters/workerRetry";
import type { EditTask, Worker } from "../../src/application/ports";

const task = { key: "k1" } as EditTask;
const drop = new Error("tirion: provider stream failed: Claude Code stopped before it answered");

function flaky(failures: Error[]): { worker: Worker; keys: string[] } {
  const keys: string[] = [];
  return {
    keys,
    worker: {
      async edit(t) {
        keys.push(t.key);
        const e = failures.shift();
        if (e) throw e;
        return { changed: ["package.json"] };
      },
    },
  };
}

const waits: number[] = [];
const plan = (retries: number) => ({
  retries,
  waitMs: 60_000,
  maxWaitMs: 180_000,
  sleep: async (ms: number) => void waits.push(ms),
});

describe("retryStreamDrops", () => {
  test("a dropped model stream is tried again under a fresh session key", async () => {
    const { worker, keys } = flaky([drop, drop]);
    expect(await retryStreamDrops(worker, plan(2)).edit(task)).toEqual({
      changed: ["package.json"],
    });
    expect(keys).toEqual(["k1", "k1-retry1", "k1-retry2"]);
  });

  test("waits longer before each retry so a busy connection can recover", async () => {
    waits.length = 0;
    const { worker } = flaky([drop, drop, drop]);
    await retryStreamDrops(worker, plan(3)).edit(task);
    expect(waits).toEqual([60_000, 120_000, 180_000]);
  });

  test("gives up after the allowed retries with the last error", async () => {
    const { worker, keys } = flaky([drop, drop, drop]);
    await expect(retryStreamDrops(worker, plan(2)).edit(task)).rejects.toThrow(
      "provider stream failed",
    );
    await Bun.sleep(0);
    expect(keys).toHaveLength(3);
  });

  test("a session that ran out of recovery tries gets a fresh one", async () => {
    const { worker, keys } = flaky([
      new Error(
        "tirion: tirion exit 1 (incomplete-or-failed): incomplete, recovery_exhausted; stderr: x",
      ),
    ]);
    await retryStreamDrops(worker, plan(2)).edit(task);
    expect(keys).toEqual(["k1", "k1-retry1"]);
  });

  test("an exhausted session is retried twice at most, so one repo cannot eat the night", async () => {
    const spent = new Error("tirion exit 1 (incomplete-or-failed): incomplete, recovery_exhausted");
    const { worker, keys } = flaky([spent, spent, spent, spent]);
    await expect(retryStreamDrops(worker, plan(10)).edit(task)).rejects.toThrow("exhausted");
    expect(keys).toHaveLength(3);
  });

  test("a failure whose cause says retryable is tried again; one that says not is not", async () => {
    const down = (retryable: boolean) =>
      new Error("tirion: tirion exit 75 (provider-unreachable)", { cause: { retryable } });
    const yes = flaky([down(true)]);
    await retryStreamDrops(yes.worker, plan(2)).edit(task);
    expect(yes.keys).toEqual(["k1", "k1-retry1"]);
    const no = flaky([down(false)]);
    await expect(retryStreamDrops(no.worker, plan(2)).edit(task)).rejects.toThrow("exit 75");
    await Bun.sleep(0);
    expect(no.keys).toEqual(["k1"]);
  });

  test("any other failure is not retried", async () => {
    const { worker, keys } = flaky([
      new Error("tirion: the Worker made a git commit (HEAD moved)"),
    ]);
    await expect(retryStreamDrops(worker, plan(2)).edit(task)).rejects.toThrow("HEAD moved");
    await Bun.sleep(0);
    expect(keys).toEqual(["k1"]);
  });
});
