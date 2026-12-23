import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Verifier } from "../application/ports";
import {
  type Installer,
  ignoreScripts,
  installerOf,
  REBUILD_ALLOWLIST,
  rebuildCommand,
  registryEnv,
  relockGate,
} from "../domain/installPolicy";
import { addedPackages, foreignHosts, isParsedLockfile, lockPackages } from "../domain/supplyChain";
import { failingTests, staleLockfile, tailLines } from "../domain/testOutput";
import {
  ciBuilds,
  detectPackageManager,
  type PackageManager,
  prepareBuilds,
  type StepRun,
  type TestRun,
  verdictOf,
} from "../domain/testRun";
import { safeGit } from "./agentGuard";
import { containerName, fnmNode, type NodeRunner, type StepEnv } from "./dockerNode";
import { type RunProcess, runProcess } from "./process";

const TAIL_LINES = 40;
const TEN_MINUTES = 10 * 60 * 1000;
// CI=1 keeps runners like `vitest` out of watch mode and makes pnpm refuse lockfile drift.
const RUN_ENV = { CI: "1", NO_COLOR: "1", FORCE_COLOR: "0" };

export interface VerifierOptions {
  fnm?: string;
  /** where Node runs; default fnm on the host */
  runner?: NodeRunner;
  /** names the container of each step */
  repo?: string;
  /** per step */
  timeoutMs?: number;
  run?: RunProcess;
  /** is this binary on PATH */
  has?: (bin: string) => boolean;
  /** the clock the relock age gate counts back from */
  now?: () => Date;
}

const onPath = (bin: string) => Bun.which(bin) !== null;

/** pnpm and yarn fall back to corepack when not installed; npm ships with Node, bun has no shim. */
export const toolArgv = (pm: PackageManager, has: (bin: string) => boolean): string[] =>
  (pm === "pnpm" || pm === "yarn") && !has(pm) ? ["corepack", pm] : [pm];

/** Every install runs with dependency scripts off; the allowlisted rebuild runs the few that need them. */
export function installArgv(
  i: Installer,
  locked: boolean,
  has: (bin: string) => boolean,
  relock = false,
): string[] {
  const tool = toolArgv(i.pm, has);
  if (i.pm === "npm") return [...tool, locked ? "ci" : "install", ...ignoreScripts(i)];
  const lock = i.berry
    ? ["--immutable", "--no-immutable"]
    : ["--frozen-lockfile", "--no-frozen-lockfile"];
  return [...tool, "install", lock[relock ? 1 : 0] ?? "", ...ignoreScripts(i)];
}

async function readPackage(dir: string): Promise<{
  hasTestScript: boolean;
  hasBuildScript?: boolean;
  prepare?: string;
  packageManager?: string;
}> {
  try {
    const pkg = JSON.parse(await readFile(join(dir, "package.json"), "utf8"));
    const packageManager = typeof pkg?.packageManager === "string" ? pkg.packageManager : undefined;
    return {
      hasTestScript: typeof pkg?.scripts?.test === "string",
      hasBuildScript: typeof pkg?.scripts?.build === "string",
      prepare: typeof pkg?.scripts?.prepare === "string" ? pkg.scripts.prepare : undefined,
      packageManager,
    };
  } catch {
    return { hasTestScript: false };
  }
}

const readText = (path: string) => readFile(path, "utf8").catch(() => "");

async function readWorkflows(dir: string): Promise<string[]> {
  const folder = join(dir, ".github/workflows");
  const names = await readdir(folder).catch(() => []);
  return Promise.all(names.filter((n) => /\.ya?ml$/.test(n)).map((n) => readText(join(folder, n))));
}

/** Fails closed: a lockfile that fetches from anywhere but the npm or yarn registry is not trusted. */
function assertRegistryOnly(file: string, text: string) {
  const hosts = foreignHosts(text);
  if (hosts.length)
    throw new Error(
      `verify: ${file} fetches from ${hosts.join(", ")}; only the npm and yarn registries are trusted`,
    );
}

/** Installs and runs the repo's own `test` script on Node `major` through the runner. Facts only, no verdict. */
export async function runRepoTests(
  dir: string,
  major: number,
  options: VerifierOptions = {},
): Promise<TestRun> {
  const { fnm = "fnm", timeoutMs = TEN_MINUTES, run = runProcess, has = onPath } = options;
  const { runner = fnmNode(fnm), repo = "repo", now = () => new Date() } = options;
  const [names, pkg] = await Promise.all([readdir(dir), readPackage(dir)]);
  const { pm, locked, lockfile } = detectPackageManager(new Set(names));
  const { hasTestScript } = pkg;
  const result: TestRun = { packageManager: pm, hasTestScript, steps: [], failing: [] };
  if (!hasTestScript) return result;
  const before = lockfile ? await readText(join(dir, lockfile)) : "";
  // the agent pass may have edited the lockfile; nothing installs from it unchecked
  if (lockfile) assertRegistryOnly(lockfile, before);

  const installer = installerOf(pm, new Set(names), pkg.packageManager);
  const gate = relockGate(installer, pkg.packageManager, now());
  const fetching = (env: string[] = []): StepEnv => ({
    network: "bridge",
    env: [...registryEnv(installer), ...env],
  });
  const stamp = Date.now();
  // no StepEnv means no network: the test step runs offline
  const on = (step: string, cmd: string[], env?: StepEnv) =>
    runner.argv(major, cmd, dir, containerName(repo, step, stamp), env);
  const install = [...installArgv(installer, locked, has), ...(locked ? [] : gate.args)];
  const builds =
    pkg.hasBuildScript === true &&
    (prepareBuilds(pkg.prepare) || ciBuilds(await readWorkflows(dir)));
  const plan: [StepRun["step"], string[], string][] = [
    ["node", runner.prepare(major), ""],
    [
      "install",
      on("install", install, fetching(locked ? [] : gate.env)),
      containerName(repo, "install", stamp),
    ],
    ...(builds
      ? [
          [
            "build",
            on("build", [...toolArgv(pm, has), "run", "build"]),
            containerName(repo, "build", stamp),
          ] as [StepRun["step"], string[], string],
        ]
      : []),
    ["test", on("test", [...toolArgv(pm, has), "run", "test"]), containerName(repo, "test", stamp)],
  ];
  // A moved pin can change package.json; the agent has no network, so the lockfile is refreshed here.
  const relock: [StepRun["step"], string[], string] = [
    "install",
    on("relock", [...installArgv(installer, false, has, true), ...gate.args], fetching(gate.env)),
    containerName(repo, "relock", stamp),
  ];
  /** Checks the lockfile the install left, records new packages, and returns the allowlisted rebuild. */
  const afterInstall = async (): Promise<string[] | null> => {
    const { lockfile: file } = detectPackageManager(new Set(await readdir(dir)));
    const text = file ? await readText(join(dir, file)) : "";
    if (file) assertRegistryOnly(file, text);
    const parsed = file && isParsedLockfile(file) ? file : null;
    if (parsed) result.newPackages = addedPackages(parsed, before, text);
    const installed = new Set([
      ...(parsed ? lockPackages(parsed, text) : []),
      // bun.lock is not parsed; a top-level install still shows
      ...REBUILD_ALLOWLIST.filter((n) => existsSync(join(dir, "node_modules", n))),
    ]);
    const cmd = rebuildCommand(installer, installed);
    if (!cmd) return null;
    return [...(cmd.tool === "npm" ? ["npm"] : toolArgv(pm, has)), ...cmd.args];
  };
  let installChecked = false;
  // Sequential on purpose: each step needs the one before it.
  for (let i = 0; i < plan.length; i++) {
    const [step, argv, name] = plan[i] as [StepRun["step"], string[], string];
    const p = await run(argv, { cwd: dir, timeoutMs, env: RUN_ENV });
    const cleanup = name ? runner.cleanup(name) : [];
    if (p.end.kind !== "exit" && cleanup.length)
      await run(cleanup, { cwd: dir, timeoutMs, env: RUN_ENV });
    result.steps.push({
      step,
      argv,
      end: p.end,
      ms: p.ms,
      stdoutTail: tailLines(p.stdout, TAIL_LINES),
      stderrTail: tailLines(p.stderr, TAIL_LINES),
    });
    if (step === "test") result.failing = failingTests(`${p.stdout}\n${p.stderr}`);
    const failed = p.end.kind !== "exit" || p.end.code !== 0;
    if (
      failed &&
      step === "install" &&
      argv !== relock[1] &&
      staleLockfile(`${p.stdout}\n${p.stderr}`)
    ) {
      // the relock step replaces this one in the record; its argv shows the lockfile was refreshed
      result.steps.pop();
      plan.splice(i + 1, 0, relock);
      result.relocked = lockfile ?? undefined;
      continue;
    }
    if (failed) break;
    if (step === "install" && !installChecked) {
      installChecked = true;
      const rebuild = await afterInstall();
      if (rebuild)
        plan.splice(i + 1, 0, [
          "install",
          on("rebuild", rebuild, fetching()),
          containerName(repo, "rebuild", stamp),
        ]);
    }
  }
  return result;
}

async function removeLeftovers(
  dir: string,
  repo: string,
  { runner, run = runProcess }: VerifierOptions,
) {
  const list = runner?.leftovers(repo) ?? [];
  if (!runner || !list.length) return;
  const at = { cwd: dir, timeoutMs: 60_000, env: RUN_ENV };
  const ids = (await run(list, at)).stdout.split("\n").filter(Boolean);
  await Promise.all(ids.map((id) => run(runner.cleanup(id), at)));
}

/** Verifier port: runs the tests in the repo's worktree; the domain verdict decides pass or fail. */
export const fnmVerifier = (
  worktreeFor: (repo: string) => string,
  options: VerifierOptions = {},
): Verifier => ({
  async verify(job) {
    const dir = worktreeFor(job.repo);
    await removeLeftovers(dir, job.repo, options);
    const run = await runRepoTests(dir, job.target, {
      repo: job.repo,
      ...options,
    });
    const { passed, failing } = verdictOf(run);
    // a lockfile the repo does not track is not the Warden's to commit
    const tracked =
      run.relocked &&
      (await safeGit(options.run ?? runProcess, dir, ["ls-files", "--", run.relocked]));
    return {
      passed,
      failing,
      ...(run.newPackages?.length ? { newPackages: run.newPackages } : {}),
      ...(tracked ? { relocked: run.relocked } : {}),
    };
  },
});
