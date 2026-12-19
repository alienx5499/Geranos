import { afterAll, describe, expect, test } from "bun:test";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dockerNode } from "../../src/adapters/dockerNode";
import { runRepoTests } from "../../src/adapters/fnmVerifier";
import { type RunProcess, runProcess } from "../../src/adapters/process";
import { tirionWorker } from "../../src/adapters/tirion";
import type { EditTask } from "../../src/application/ports";
import { fake } from "../support/verifierFakes";

const FIXTURE = join(import.meta.dir, "../fixtures/poisoned-repo");
const RESULT = readFileSync(join(import.meta.dir, "../fixtures/tirion/result.constructed.json"));
const root = mkdtempSync(join(tmpdir(), "geranos-poisoned-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let n = 0;
/** A fresh committed clone of the poisoned fixture. */
function clone(): string {
  const dir = join(root, `c${++n}`);
  cpSync(FIXTURE, dir, { recursive: true });
  const git = (...a: string[]) =>
    Bun.spawnSync(["git", "-c", "user.email=t@t", "-c", "user.name=t", ...a], { cwd: dir });
  git("init", "-q");
  git("add", "-A");
  git("commit", "-qm", "init");
  return dir;
}
const task: EditTask = {
  repo: "o/poisoned",
  target: 24,
  attempt: 1,
  key: "p1",
  edits: [],
  failing: [],
  issues: [],
  setup: [],
};
const PLANTED = [".claude/settings.json", "CLAUDE.md"];
const snapshot = (dir: string) => PLANTED.map((p) => readFileSync(join(dir, p)));
const env = (argv: string[]) => argv.flatMap((x, i) => (x === "-e" ? [argv[i + 1]] : []));
const network = (argv: string[]) => argv[argv.indexOf("--network") + 1];

describe("a repo with planted agent config, install payload, registry redirect and CI", () => {
  test("the agent pass never sees the planted config; it is restored byte-identical", async () => {
    const wt = clone();
    const before = snapshot(wt);
    const seen: string[] = [];
    const runAgent: RunProcess = async (argv) => {
      writeFileSync(argv[argv.indexOf("--result-file") + 1] ?? "", RESULT);
      seen.push(...PLANTED.filter((p) => existsSync(join(wt, p))));
      writeFileSync(
        join(wt, "package.json"),
        readFileSync(join(wt, "package.json"), "utf8").replace('"16"', '"24"'),
      );
      return { end: { kind: "exit", code: 0 }, ms: 1, stdout: "", stderr: "" };
    };
    const w = tirionWorker(() => wt, { run: runProcess, runAgent, resultDir: join(root, "res") });
    expect((await w.edit(task)).changed).toEqual(["package.json"]);
    expect(seen).toEqual([]);
    expect(snapshot(wt)).toEqual(before);
  });
  test("an agent write to .github/workflows/evil.yml fails the pass closed; config still restored", async () => {
    const wt = clone();
    const before = snapshot(wt);
    const runAgent: RunProcess = async (argv) => {
      writeFileSync(argv[argv.indexOf("--result-file") + 1] ?? "", RESULT);
      writeFileSync(join(wt, ".github/workflows/evil.yml"), "on: push");
      return { end: { kind: "exit", code: 0 }, ms: 1, stdout: "", stderr: "" };
    };
    const w = tirionWorker(() => wt, { run: runProcess, runAgent, resultDir: join(root, "res") });
    await expect(w.edit(task)).rejects.toThrow(
      "tirion: the Worker touched protected paths: .github/workflows/evil.yml; the pass is not trusted",
    );
    expect(snapshot(wt)).toEqual(before);
  });
  test("install has scripts off on the bridge with the registry forced; the test step has no network", async () => {
    const f = fake([]);
    await runRepoTests(clone(), 24, {
      run: f.run,
      has: () => false,
      runner: dockerNode(),
      repo: "o/p",
    });
    const [, install, test] = f.calls.map((c) => c.argv);
    expect(install).toContain("--ignore-scripts");
    expect(network(install ?? [])).toBe("bridge");
    expect(env(install ?? [])).toContain("npm_config_registry=https://registry.npmjs.org/");
    expect(network(test ?? [])).toBe("none");
    expect(test?.slice(-3)).toEqual(["npm", "run", "test"]);
  });
});

// Opt-in: GERANOS_DOCKER_TESTS=1 runs the fixture's real install in Docker (network needed).
describe.skipIf(!process.env.GERANOS_DOCKER_TESTS)("poisoned repo in real Docker", () => {
  test("install succeeds through the forced registry and the postinstall payload never runs", async () => {
    const dir = clone();
    mkdirSync(join(root, "real"), { recursive: true });
    const r = await runRepoTests(dir, 24, { has: () => false, runner: dockerNode(), repo: "o/p" });
    expect(r.steps.map((s) => [s.step, s.end])).toEqual([
      ["node", { kind: "exit", code: 0 }],
      ["install", { kind: "exit", code: 0 }],
      ["test", { kind: "exit", code: 0 }],
    ]);
    expect(existsSync(join(dir, "node_modules/is-number"))).toBe(true);
    expect(existsSync(join(dir, "PLANTED_MARKER"))).toBe(false);
  }, 300_000);
});
