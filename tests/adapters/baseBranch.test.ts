import { expect, test } from "bun:test";
import { baseBranch } from "../../src/adapters/baseBranch";
import type { RunProcess } from "../../src/adapters/process";

const answer =
  (stdout: string, code = 0): RunProcess =>
  async () => ({ end: { kind: "exit", code }, ms: 1, stdout, stderr: "" });

test("the clone's origin/HEAD names the base", async () => {
  expect(await baseBranch(answer("origin/master\n"), "/r")).toBe("master");
});
test("no origin/HEAD falls back to main", async () => {
  expect(await baseBranch(answer("", 128), "/r")).toBe("main");
});
