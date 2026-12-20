import { expect, test } from "bun:test";
import { realClock } from "../../src/adapters/clock";

test("the real clock sleeps for real", async () => {
  const before = realClock.now();
  await realClock.sleep(5);
  expect(realClock.now() - before).toBeGreaterThanOrEqual(4);
});
