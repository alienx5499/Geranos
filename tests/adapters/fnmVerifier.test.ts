import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fnmVerifier, installArgv, runRepoTests, toolArgv } from "../../src/adapters/fnmVerifier";
import type { ProcessResult, RunProcess } from "../../src/adapters/process";

const root = mkdtempSync(join(tmpdir(), "geranos-verify-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

let n = 0;
function repo(files: Record<string, string>): string {
  const dir = join(root, `r${++n}`);
  mkdirSync(dir);
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  return dir;
}
const WITH_TEST = JSON.stringify({ scripts: { test: "vitest run" } });

const exit = (code: number, stdout = "", stderr = ""): ProcessResult => ({
  end: { kind: "exit", code },
  ms: 5,
  stdout,
  stderr,
});
/** Fake process runner: answers by step in call order and records argv and cwd. */
function fake(results: ProcessResult[]) {
  const calls: { argv: string[]; cwd: string; env?: Record<string, string> }[] = [];
  const run: RunProcess = async (argv, o) => {
    calls.push({ argv, cwd: o.cwd, env: o.env });
    return results[calls.length - 1] ?? exit(0);
  };
  return { run, calls };
}
const has =
  (...bins: string[]) =>
  (bin: string) =>
    bins.includes(bin);
const opts = (run: RunProcess, bins = ["pnpm", "yarn", "bun"]) => ({
  run,
  fnm: "fnm",
  has: has(...bins),
});

describe("argv builders", () => {
  test.each([
    ["npm", true, ["npm", "ci"]],
    ["npm", false, ["npm", "install"]],
    ["pnpm", true, ["pnpm", "install", "--frozen-lockfile"]],
    ["yarn", true, ["yarn", "install", "--frozen-lockfile"]],
    ["bun", true, ["bun", "install", "--frozen-lockfile"]],
  ] as const)("%p locked=%p", (pm, locked, argv) =>
    expect(installArgv(pm, locked, () => true)).toEqual([...argv]),
  );
  test("pnpm or yarn not installed: through corepack", () => {
    expect(toolArgv("pnpm", () => false)).toEqual(["corepack", "pnpm"]);
    expect(toolArgv("yarn", () => false)).toEqual(["corepack", "yarn"]);
  });
  test("npm and bun never go through corepack", () => {
    expect(toolArgv("npm", () => false)).toEqual(["npm"]);
    expect(toolArgv("bun", () => false)).toEqual(["bun"]);
  });
});

describe("runRepoTests", () => {
  test("pnpm repo: node, install and test, each under fnm on the target", async () => {
    const dir = repo({ "package.json": WITH_TEST, "pnpm-lock.yaml": "" });
    const f = fake([exit(0), exit(0), exit(0, "ok")]);
    const r = await runRepoTests(dir, 24, opts(f.run));
    expect(f.calls.map((c) => c.argv)).toEqual([
      ["fnm", "install", "24"],
      ["fnm", "exec", "--using=24", "--", "pnpm", "install", "--frozen-lockfile"],
      ["fnm", "exec", "--using=24", "--", "pnpm", "run", "test"],
    ]);
    expect(f.calls.every((c) => c.cwd === dir)).toBe(true);
    expect(f.calls[2]?.env).toMatchObject({ CI: "1" });
    expect(r.packageManager).toBe("pnpm");
    expect(r.steps.map((s) => [s.step, s.end, s.stdoutTail])).toEqual([
      ["node", { kind: "exit", code: 0 }, ""],
      ["install", { kind: "exit", code: 0 }, ""],
      ["test", { kind: "exit", code: 0 }, "ok"],
    ]);
  });
  test("pnpm not installed: install and test both go through corepack", async () => {
    const dir = repo({ "package.json": WITH_TEST, "pnpm-lock.yaml": "" });
    const f = fake([]);
    await runRepoTests(dir, 24, opts(f.run, []));
    expect(f.calls.slice(1).map((c) => c.argv.slice(4, 7))).toEqual([
      ["corepack", "pnpm", "install"],
      ["corepack", "pnpm", "run"],
    ]);
  });
  test("failing names come from the test step's stdout and stderr", async () => {
    const dir = repo({ "package.json": WITH_TEST, "package-lock.json": "{}" });
    const f = fake([exit(0), exit(0), exit(1, " FAIL  a.test.ts > adds", "● b › subtracts")]);
    const r = await runRepoTests(dir, 24, opts(f.run));
    expect(r.failing).toEqual(["a.test.ts > adds", "b › subtracts"]);
  });
  test("a failed install stops the run before tests", async () => {
    const dir = repo({ "package.json": WITH_TEST, "yarn.lock": "" });
    const f = fake([exit(0), exit(1, "", "ERR")]);
    const r = await runRepoTests(dir, 24, opts(f.run));
    expect(r.steps.map((s) => s.step)).toEqual(["node", "install"]);
    expect(r.steps[1]?.stderrTail).toBe("ERR");
    expect(f.calls).toHaveLength(2);
  });
  test("no test script: nothing runs", async () => {
    const dir = repo({ "package.json": JSON.stringify({ scripts: { "test:unit": "x" } }) });
    const f = fake([]);
    const r = await runRepoTests(dir, 24, opts(f.run));
    expect([r.hasTestScript, r.steps, f.calls]).toEqual([false, [], []]);
  });
  test("no package.json: no test script", async () => {
    const f = fake([]);
    expect((await runRepoTests(repo({}), 24, opts(f.run))).hasTestScript).toBe(false);
  });
  test("tails are cut to the last lines", async () => {
    const dir = repo({ "package.json": WITH_TEST, "bun.lock": "" });
    const long = Array.from({ length: 100 }, (_, i) => `line ${i}`).join("\n");
    const f = fake([exit(0), exit(0), exit(0, long)]);
    const tail = (await runRepoTests(dir, 24, opts(f.run))).steps[2]?.stdoutTail ?? "";
    expect(tail.split("\n")).toHaveLength(40);
    expect(tail.endsWith("line 99")).toBe(true);
  });
});

describe("fnmVerifier", () => {
  test("pass or fail comes from the domain verdict", async () => {
    const dir = repo({ "package.json": WITH_TEST, "pnpm-lock.yaml": "" });
    const red = fake([exit(0), exit(0), exit(1, " FAIL  a.test.ts > adds")]);
    const v = fnmVerifier(() => dir, opts(red.run));
    expect(await v.verify({ repo: "o/r", target: 24 })).toEqual({
      passed: false,
      failing: ["a.test.ts > adds"],
    });
    const green = fnmVerifier(() => dir, opts(fake([]).run));
    expect(await green.verify({ repo: "o/r", target: 24 })).toEqual({ passed: true, failing: [] });
  });
});
