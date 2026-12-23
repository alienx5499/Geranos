import { describe, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { dockerNode } from "../../src/adapters/dockerNode";
import { fnmVerifier, runRepoTests } from "../../src/adapters/fnmVerifier";
import type { RunProcess } from "../../src/adapters/process";
import { exit, fake, repo, WITH_TEST } from "../support/verifierFakes";

const NOW = new Date("2026-12-18T10:00:00.000Z");
const docker = (run: RunProcess) => ({
  run,
  has: () => false,
  runner: dockerNode(),
  repo: "o/r",
  now: () => NOW,
});
const net = (a: string[] = []) => a[a.indexOf("--network") + 1];
const envOf = (a: string[] = []) => a.flatMap((x, i) => (x === "-e" ? [a[i + 1] ?? ""] : []));
const PNPM_LOCK = (...pkgs: string[]) =>
  [
    "lockfileVersion: '9.0'",
    "",
    "packages:",
    "",
    ...pkgs.flatMap((p) => [`  ${p}:`, "    resolution: {integrity: sha512-x}", ""]),
  ].join("\n");
const stale = exit(1, "", " ERR_PNPM_OUTDATED_LOCKFILE  Cannot install");

describe("two network phases", () => {
  test("install fetches on bridge with the registry forced; tests run with no network", async () => {
    const dir = repo({ "package.json": WITH_TEST, "package-lock.json": "{}" });
    const f = fake([]);
    await runRepoTests(dir, 24, docker(f.run));
    const [install, testStep] = [f.calls[1]?.argv, f.calls[2]?.argv];
    expect(net(install)).toBe("bridge");
    expect(envOf(install)).toContain("npm_config_registry=https://registry.npmjs.org/");
    expect(install?.slice(-2)).toEqual(["ci", "--ignore-scripts"]);
    expect(net(testStep)).toBe("none");
    expect(testStep?.slice(-3)).toEqual(["npm", "run", "test"]);
  });
});

describe("relock age gate", () => {
  test("pnpm relock accepts only versions a day old; the frozen install has no gate", async () => {
    const dir = repo({ "package.json": WITH_TEST, "pnpm-lock.yaml": PNPM_LOCK() });
    const f = fake([exit(0), stale]);
    await runRepoTests(dir, 24, docker(f.run));
    expect(f.calls[1]?.argv).not.toContain("--config.minimum-release-age=1440");
    expect(f.calls[2]?.argv).toContain("--config.minimum-release-age=1440");
    expect(net(f.calls[2]?.argv)).toBe("bridge");
  });
  test("npm without a lockfile resolves fresh, so it gets --before one day back", async () => {
    const f = fake([]);
    await runRepoTests(repo({ "package.json": WITH_TEST }), 24, docker(f.run));
    expect(f.calls[1]?.argv).toContain("--before=2026-12-17T10:00:00.000Z");
  });
});

describe("allowlisted rebuild", () => {
  test("after a scripts-off install, only allowlisted packages rebuild, on bridge, before tests", async () => {
    const lock = PNPM_LOCK("esbuild@0.25.0", "evil@1.0.0");
    const dir = repo({ "package.json": WITH_TEST, "pnpm-lock.yaml": lock });
    const f = fake([]);
    const r = await runRepoTests(dir, 24, docker(f.run));
    const rebuild = f.calls[2]?.argv ?? [];
    expect(rebuild.slice(-4)).toEqual([
      "pnpm",
      "rebuild",
      "--config.dangerously-allow-all-builds=true",
      "esbuild",
    ]);
    expect(rebuild).not.toContain("evil");
    expect(net(rebuild)).toBe("bridge");
    expect(r.steps.map((s) => s.step)).toEqual(["node", "install", "install", "test"]);
  });
  test("nothing allowlisted installed: no rebuild step", async () => {
    const f = fake([]);
    await runRepoTests(
      repo({ "package.json": WITH_TEST, "package-lock.json": "{}" }),
      24,
      docker(f.run),
    );
    expect(f.calls.map((c) => c.argv.includes("rebuild"))).toEqual([false, false, false]);
  });
});

describe("lockfile hosts and new packages", () => {
  test("a lockfile fetching from a foreign host fails closed before anything installs", async () => {
    const lock = JSON.stringify({
      packages: { "node_modules/x": { resolved: "https://evil.example/x.tgz" } },
    });
    const f = fake([]);
    const dir = repo({ "package.json": WITH_TEST, "package-lock.json": lock });
    await expect(runRepoTests(dir, 24, docker(f.run))).rejects.toThrow("evil.example");
    expect(f.calls).toHaveLength(0);
  });
  test("a relock that pulls from a foreign host fails closed before tests run", async () => {
    const dir = repo({ "package.json": WITH_TEST, "pnpm-lock.yaml": PNPM_LOCK() });
    const poisoned = `${PNPM_LOCK()}\n  x@1.0.0:\n    resolution: {tarball: https://evil.example/x.tgz}\n`;
    const f = fake([exit(0), stale], (argv) => {
      if (argv.includes("--no-frozen-lockfile"))
        writeFileSync(join(dir, "pnpm-lock.yaml"), poisoned);
    });
    await expect(runRepoTests(dir, 24, docker(f.run))).rejects.toThrow("evil.example");
    expect(f.calls.some((c) => c.argv.includes("test"))).toBe(false);
  });
  test("packages the relock added are returned for the report; the run still passes", async () => {
    const dir = repo({ "package.json": WITH_TEST, "pnpm-lock.yaml": PNPM_LOCK("a@1.0.0") });
    // docker ps, image pull, install, relock, test, git ls-files
    const tracked = exit(0, "pnpm-lock.yaml\n");
    const f = fake([exit(0), exit(0), stale, exit(0), exit(0), tracked], (argv) => {
      if (argv.includes("--no-frozen-lockfile"))
        writeFileSync(join(dir, "pnpm-lock.yaml"), PNPM_LOCK("a@1.0.0", "brand-new@0.0.1"));
    });
    const v = fnmVerifier(() => dir, docker(f.run));
    expect(await v.verify({ repo: "o/r", target: 24 })).toEqual({
      passed: true,
      failing: [],
      newPackages: ["brand-new"],
      relocked: "pnpm-lock.yaml",
    });
  });
});
