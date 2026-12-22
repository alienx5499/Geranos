import { describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runRepoTests } from "../../src/adapters/fnmVerifier";
import { ciBuilds, verdictOf } from "../../src/domain/testRun";
import { exit, fake, opts, repo } from "../support/verifierFakes";

const CI = "on:\n  pull_request:\njobs:\n  t:\n    steps:\n      - run: npm run build\n";
const PKG = JSON.stringify({ scripts: { build: "tsc", test: "jest" } });

function repoWithCi(workflow: string, pkg = PKG): string {
  const dir = repo({ "package.json": pkg, "package-lock.json": "{}" });
  mkdirSync(join(dir, ".github/workflows"), { recursive: true });
  writeFileSync(join(dir, ".github/workflows/ci.yml"), workflow);
  return dir;
}
const stepsOf = async (dir: string, results = [exit(0)]) =>
  runRepoTests(dir, 24, opts(fake(results).run));

describe("building before the tests", () => {
  test("a repo whose pull request CI builds is built first", async () => {
    const r = await stepsOf(repoWithCi(CI));
    expect(r.steps.map((s) => s.step)).toEqual(["node", "install", "build", "test"]);
    expect(r.steps[2]?.argv.slice(-3)).toEqual(["npm", "run", "build"]);
    expect(verdictOf(r).passed).toBe(true);
  });
  test("no build in CI, or no build script: straight to the tests", async () => {
    const plain = await stepsOf(repoWithCi(CI.replace("run build", "test")));
    const noScript = JSON.stringify({ scripts: { test: "jest" } });
    const missing = await stepsOf(repoWithCi(CI, noScript));
    for (const r of [plain, missing])
      expect(r.steps.map((s) => s.step)).toEqual(["node", "install", "test"]);
  });
  test("a repo that builds in its prepare script is built, since the install runs no scripts", async () => {
    const withPrepare = (prepare: string) =>
      JSON.stringify({ scripts: { build: "tsc", test: "ava", prepare } });
    const noBuildInCi = CI.replace("run build", "test");
    const built = await stepsOf(repoWithCi(noBuildInCi, withPrepare("npm run build")));
    expect(built.steps.map((s) => s.step)).toEqual(["node", "install", "build", "test"]);
    const hooks = await stepsOf(repoWithCi(noBuildInCi, withPrepare("husky install")));
    expect(hooks.steps.map((s) => s.step)).toEqual(["node", "install", "test"]);
  });
  test("a failed build is red and the tests do not run", async () => {
    const r = await stepsOf(repoWithCi(CI), [exit(0), exit(0), exit(1, "", "Error: boom")]);
    expect(r.steps.map((s) => s.step)).toEqual(["node", "install", "build"]);
    expect(verdictOf(r)).toMatchObject({ passed: false, reason: "build-failed" });
  });
  test.each([
    ["push only", CI.replace("pull_request", "push"), false],
    ["commented out", CI.replace("- run", "# - run"), false],
    ["another script", CI.replace("run build", "run build:docs"), false],
    ["yarn build", CI.replace("npm run build", "yarn build"), true],
  ])("%s", (_name, workflow, builds) => expect(ciBuilds([workflow])).toBe(builds));
});

test("a step that ran out of time says so instead of giving no reason", async () => {
  const late = { ...exit(0), end: { kind: "timeout" as const } };
  const r = await stepsOf(repoWithCi(CI), [exit(0), exit(0), exit(0), late]);
  expect(verdictOf(r)).toMatchObject({ reason: "timed-out", failing: ["test: timed out"] });
});
