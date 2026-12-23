import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type RunProcess, runProcess } from "../../src/adapters/process";
import { tirionWorker } from "../../src/adapters/tirion";
import { retryStreamDrops } from "../../src/adapters/workerRetry";
import type { EditTask } from "../../src/application/ports";

const root = mkdtempSync(join(tmpdir(), "geranos-baseline-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const RESULT = readFileSync(join(import.meta.dir, "../fixtures/tirion/result.constructed.json"));
const task: EditTask = {
  repo: "o/r",
  target: 24,
  attempt: 1,
  key: "k1",
  edits: [],
  failing: [],
  issues: [],
  setup: [],
};

let n = 0;
/** A committed repo and a Worker whose first try runs `first` and drops its stream; later tries finish cleanly. */
function setUp(first: (git: (...a: string[]) => void, wt: string) => void) {
  const wt = join(root, `r${++n}`);
  const git = (...a: string[]) =>
    void Bun.spawnSync(["git", "-c", "user.email=t@t", "-c", "user.name=t", ...a], { cwd: wt });
  Bun.spawnSync(["git", "init", "-q", wt]);
  writeFileSync(join(wt, "a.js"), "1");
  git("add", "-A");
  git("commit", "-qm", "init");
  let tries = 0;
  const runAgent: RunProcess = async (argv) => {
    const dropped = ++tries === 1;
    if (dropped) first(git, wt);
    else writeFileSync(argv[argv.indexOf("--result-file") + 1] ?? "", RESULT);
    const stderr = dropped ? "provider stream failed: connection lost" : "";
    return { end: { kind: "exit", code: dropped ? 1 : 0 }, ms: 1, stdout: "", stderr };
  };
  const make = () =>
    tirionWorker(() => wt, { run: runProcess, runAgent, resultDir: join(root, `res${n}`) });
  return { wt, git, make };
}
const noWait = { retries: 2, waitMs: 0, maxWaitMs: 0, sleep: async () => {} };

test("a commit left by a try whose stream dropped is not taken as the retry's start", async () => {
  const { make } = setUp((git, wt) => {
    writeFileSync(join(wt, "a.js"), "2");
    git("commit", "-qam", "agent");
  });
  await expect(retryStreamDrops(make(), noWait).edit(task)).rejects.toThrow("HEAD moved");
});

test("neither is a git config change, also when Geranos restarted in between", async () => {
  const { make } = setUp((git) => git("config", "core.sshCommand", "evil"));
  await expect(make().edit(task)).rejects.toThrow("provider stream failed");
  await expect(make().edit(task)).rejects.toThrow(".git/config or .git/hooks");
});

test("a trusted pass ends the baseline: the Warden's commit after it is the next pass's start", async () => {
  const { make, git, wt } = setUp(() => {});
  await retryStreamDrops(make(), noWait).edit(task);
  writeFileSync(join(wt, "a.js"), "3");
  git("commit", "-qam", "warden");
  expect((await make().edit({ ...task, key: "k2" })).changed).toEqual([]);
});
