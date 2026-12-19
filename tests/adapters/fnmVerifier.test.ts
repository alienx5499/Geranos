import { describe, expect, test } from "bun:test";
import { dockerNode, NODE_IMAGES } from "../../src/adapters/dockerNode";
import { fnmVerifier, installArgv, runRepoTests, toolArgv } from "../../src/adapters/fnmVerifier";
import type { RunProcess } from "../../src/adapters/process";
import { exit, fake, opts, repo, WITH_TEST } from "../support/verifierFakes";

describe("argv builders", () => {
  test.each([
    ["npm", true, ["npm", "ci", "--ignore-scripts"]],
    ["npm", false, ["npm", "install", "--ignore-scripts"]],
    ["pnpm", true, ["pnpm", "install", "--frozen-lockfile", "--ignore-scripts"]],
    ["yarn", true, ["yarn", "install", "--frozen-lockfile", "--ignore-scripts"]],
    ["bun", true, ["bun", "install", "--frozen-lockfile", "--ignore-scripts"]],
  ] as const)("%p locked=%p: scripts off", (pm, locked, argv) =>
    expect(installArgv({ pm, berry: false }, locked, () => true)).toEqual([...argv]),
  );
  test("yarn 2+ skips builds with its own flag and relocks with --no-immutable", () => {
    const berry = { pm: "yarn", berry: true } as const;
    expect(installArgv(berry, true, () => true)).toEqual([
      "yarn",
      "install",
      "--immutable",
      "--mode=skip-build",
    ]);
    expect(installArgv(berry, false, () => true, true)).toEqual([
      "yarn",
      "install",
      "--no-immutable",
      "--mode=skip-build",
    ]);
  });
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
      [
        ...[
          "fnm",
          "exec",
          "--using=24",
          "--",
          "env",
          "npm_config_registry=https://registry.npmjs.org/",
        ],
        ...["pnpm", "install", "--frozen-lockfile", "--ignore-scripts"],
      ],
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
    const tool = (a: string[]) => a.slice(a.indexOf("corepack"), a.indexOf("corepack") + 3);
    expect(f.calls.slice(1).map((c) => tool(c.argv))).toEqual([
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

describe("runRepoTests in docker", () => {
  const docker = (run: RunProcess) => ({
    run,
    has: () => false,
    runner: dockerNode(),
    repo: "o/r",
  });
  test("pulls the image, then installs and tests inside named containers", async () => {
    const dir = repo({ "package.json": WITH_TEST, "pnpm-lock.yaml": "" });
    const f = fake([]);
    await runRepoTests(dir, 24, docker(f.run));
    expect(f.calls[0]?.argv).toEqual(["docker", "pull", "-q", NODE_IMAGES[24] ?? ""]);
    const install = f.calls[1]?.argv ?? [];
    expect(install.slice(0, 2)).toEqual(["docker", "run"]);
    expect(install[install.indexOf("-v") + 1]).toBe(`${dir}:/w`);
    expect(install.slice(-5)).toEqual([
      ...["corepack", "pnpm", "install", "--frozen-lockfile", "--ignore-scripts"],
    ]);
    expect(install[install.indexOf("--name") + 1]).toStartWith("geranos-o-r-install-");
    expect(f.calls[2]?.argv.slice(-4)).toEqual(["corepack", "pnpm", "run", "test"]);
  });
  test("a timed-out step removes its container", async () => {
    const dir = repo({ "package.json": WITH_TEST });
    const f = fake([exit(0), { end: { kind: "timeout" }, ms: 5, stdout: "", stderr: "" }]);
    await runRepoTests(dir, 24, docker(f.run));
    const name = f.calls[1]?.argv[(f.calls[1]?.argv.indexOf("--name") ?? 0) + 1];
    expect(f.calls[2]?.argv).toEqual(["docker", "rm", "-f", name ?? ""]);
    expect(f.calls).toHaveLength(3);
  });
  test("a step that exits never triggers removal", async () => {
    const f = fake([exit(0), exit(1)]);
    await runRepoTests(repo({ "package.json": WITH_TEST }), 24, docker(f.run));
    expect(f.calls.some((c) => c.argv[1] === "rm")).toBe(false);
  });
});

describe("stale lockfile", () => {
  const stale = exit(1, "", " ERR_PNPM_OUTDATED_LOCKFILE  Cannot install");
  test("a frozen install refused for a stale lockfile is retried unfrozen, then tests run", async () => {
    const f = fake([exit(0), stale, exit(0), exit(0)]);
    const r = await runRepoTests(
      repo({ "package.json": WITH_TEST, "pnpm-lock.yaml": "" }),
      24,
      opts(f.run),
    );
    expect(f.calls[2]?.argv).toContain("--no-frozen-lockfile");
    expect(r.steps.map((s) => s.step)).toEqual(["node", "install", "test"]);
    expect(r.steps[1]?.argv).toContain("--no-frozen-lockfile");
  });
  test("relock happens once; a second refusal stops the run", async () => {
    const f = fake([exit(0), stale, stale]);
    const r = await runRepoTests(
      repo({ "package.json": WITH_TEST, "pnpm-lock.yaml": "" }),
      24,
      opts(f.run),
    );
    expect(f.calls).toHaveLength(3);
    expect(r.steps.at(-1)?.end).toEqual({ kind: "exit", code: 1 });
  });
  test("any other install failure is not retried", async () => {
    const f = fake([exit(0), exit(1)]);
    await runRepoTests(repo({ "package.json": WITH_TEST }), 24, opts(f.run));
    expect(f.calls).toHaveLength(2);
  });
});
