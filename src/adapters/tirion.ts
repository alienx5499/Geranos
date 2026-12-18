import { mkdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import type { EditTask, Worker } from "../application/ports";
import { redact } from "../domain/redact";
import { otherFiles } from "../domain/workerNotes";
import { type RunProcess, runProcess } from "./process";
import { failureText, interpretTirion, permissionLines } from "./tirionResult";

// `--prompt` treats a leading @ as a file, / as a slash command and ! as a shell line run outside the sandbox.
const SPECIAL_PROMPT = /^[@/!-]/;
const NEWLINE = /\r?\n/;
const RENAME = " -> ";
/** Tirion's own wall-clock bound; it cancels cleanly, writes its result and exits 143. */
const TIRION_TIMEOUT_S = 25 * 60;
/** Geranos kills the process group only if Tirion overruns its own bound by this much. */
const OUTER_GRACE_S = 5 * 60;
// Package registries only: the same flag shuts every other host, so `git push` has no network.
const NETWORK = "registry.npmjs.org,registry.yarnpkg.com";
const GIT_TIMEOUT_MS = 60_000;

export interface TirionCall {
  prompt: string;
  worktree: string;
  /** caller-chosen session id; the same id reopens the same conversation after a restart */
  sessionId: string;
  resultFile: string;
  timeoutS: number;
  bin?: string;
}

/**
 * Headless run with only the permissions an unattended edit needs (flags as in `tirion --help`, 0.4.0).
 * Workspace access lets edits, shell and local git run and makes anything outside the worktree an ask.
 * allow-and-record allows an ordinary ask once and prints it, so one SonarQube or MCP ask does not
 * end the job the way fail-on-ask did, while network asks follow --allow-network and stay closed.
 */
export function tirionArgv(c: TirionCall): string[] {
  if (SPECIAL_PROMPT.test(c.prompt)) throw new Error("tirion: prompt must start with plain text");
  return [
    c.bin ?? "tirion",
    "--prompt",
    c.prompt,
    "-C",
    c.worktree,
    "--format",
    "result-json",
    "--result-file",
    c.resultFile,
    "--access",
    "workspace",
    "--prompt-permission-mode",
    "allow-and-record",
    `--allow-network=${NETWORK}`,
    "--shell-sandbox",
    "required",
    // the one built-in tool that writes to GitHub
    "--deny-tool",
    "publish_pr_review",
    "--timeout",
    String(c.timeoutS),
    "--session-id",
    c.sessionId,
    "--resume-existing",
    // in this process, not the background service, so a timeout or a kill also stops the agent
    "--in-process",
  ];
}

export function editPrompt(task: EditTask): string {
  const edits = task.edits.map(
    (e) => `- ${e.file} line ${e.line}: ${e.raw} -> ${e.replacement ?? e.raw}`,
  );
  const failing = task.failing.length
    ? [
        `The last test run on Node ${task.target} failed these tests. Fix the cause; do not delete, skip or weaken tests:`,
        ...task.failing.map((t) => `- ${t}`),
      ]
    : [];
  const setup = task.setup.length
    ? [
        "Geranos added these files so SonarQube analyses the pull request; leave them as they are:",
        ...task.setup.map((p) => `- ${p}`),
      ]
    : [];
  const issues = task.issues.length
    ? [
        "The SonarQube quality gate failed on the pull request. Fix these at the cause; do not suppress or mark them as false positives:",
        ...task.issues.map((i) => `- ${i}`),
      ]
    : [];
  return [
    `Move this repository to Node ${task.target}. Make the pin moves first, exactly as listed, then fix anything they break:`,
    ...edits,
    ...failing,
    ...setup,
    ...issues,
    "If SonarQube (Vortex) tools are available, check your changes with them and fix what they find.",
    "Only add or change tests when a move needs a guard or the tests broke. Do not commit, push or open a pull request.",
    "When you finish, list every file you changed other than the pin files and the SonarQube files above, one line each, under this heading:",
    "Other files:\n- path: one-line reason",
  ].join("\n");
}

/** Paths from `git status --porcelain`; a rename reports its new name. */
export const changedFiles = (porcelain: string): string[] =>
  porcelain
    .split(NEWLINE)
    .filter((l) => l.length > 3)
    .map((l) => {
      const path = l.slice(3);
      const arrow = path.indexOf(RENAME);
      return arrow === -1 ? path : path.slice(arrow + RENAME.length);
    });

export interface TirionOptions {
  bin?: string;
  /** Tirion's own `--timeout` */
  timeoutS?: number;
  run?: RunProcess;
  /** runs the Tirion call itself, e.g. under a supervisor; git calls stay on `run` */
  runAgent?: RunProcess;
  /** where each pass writes its `--result-file`; outside the worktree, so git never sees it */
  resultDir: string;
  /** values to mask in anything kept from Tirion's output */
  secrets?: readonly string[];
}

async function headOf(run: RunProcess, cwd: string): Promise<string | null> {
  const p = await run(["git", "rev-parse", "-q", "--verify", "HEAD"], {
    cwd,
    timeoutMs: GIT_TIMEOUT_MS,
  });
  return p.end.kind === "exit" && p.end.code === 0 ? p.stdout.trim() : null;
}

/** Worker port: Tirion edits the worktree; git reports what changed. Holds no merge tool. */
export const tirionWorker = (
  worktreeFor: (repo: string) => string,
  {
    bin,
    timeoutS = TIRION_TIMEOUT_S,
    run = runProcess,
    runAgent = run,
    resultDir,
    secrets = [],
  }: TirionOptions,
): Worker => ({
  async edit(task) {
    const worktree = worktreeFor(task.repo);
    const sessionId = `geranos-${task.key}`;
    const resultFile = join(resultDir, `${sessionId}.json`);
    await mkdir(resultDir, { recursive: true });
    // a result left by a killed earlier run of this pass must not be read as this run's
    await rm(resultFile, { force: true });
    const head = await headOf(run, worktree);
    const argv = tirionArgv({
      prompt: editPrompt(task),
      worktree,
      sessionId,
      resultFile,
      timeoutS,
      bin,
    });
    const p = await runAgent(argv, { cwd: worktree, timeoutMs: (timeoutS + OUTER_GRACE_S) * 1000 });
    const stderr = redact(p.stderr, secrets);
    const outcome = interpretTirion(
      p.end,
      p.stdout,
      await readFile(resultFile, "utf8").catch(() => ""),
    );
    if (!outcome.ok)
      throw new Error(`tirion: ${redact(failureText(outcome.error, stderr), secrets)}`, {
        cause: outcome.error,
      });
    // Tirion's workspace access lets it commit; only the Warden may, so a moved HEAD fails the pass.
    if ((await headOf(run, worktree)) !== head)
      throw new Error("tirion: the Worker made a git commit (HEAD moved); only the Warden commits");
    const git = await run(["git", "status", "--porcelain", "-uall"], {
      cwd: worktree,
      timeoutMs: GIT_TIMEOUT_MS,
    });
    if (git.end.kind !== "exit" || git.end.code !== 0) throw new Error("tirion: git status failed");
    const changed = changedFiles(git.stdout);
    const planned = [...task.edits.map((e) => e.file), ...task.setup];
    return {
      changed,
      vortex: outcome.result.vortex,
      asks: permissionLines(stderr),
      otherFiles: otherFiles(changed, planned, redact(outcome.result.finalText, secrets)),
    };
  },
});

/** Stands in when `tirion` is not installed: changes nothing, so the run shows the other roles only. */
export const tirionStub: Worker = { edit: async () => ({ changed: [] }) };
