import type { CodeHost } from "../application/ports";
import { tailLines } from "../domain/testOutput";
import { withoutTrailingSlash } from "../domain/text";
import { SAFE_GIT } from "./agentGuard";
import { type RunProcess, runProcess } from "./process";

/** Runs one command (in `cwd` when given) and returns its stdout. */
export type Exec = (argv: string[], cwd?: string) => Promise<string>;
export type HostCall = { cwd?: string; argv: string[] };

const FIVE_MINUTES = 5 * 60 * 1000;
const DRY_RUN_PR = "dry-run://";

/** Fork and number from a PR address, live (`https://github.com/o/r/pull/12`) or dry run. */
function prAddress(pr: string): { fork: string; number: string } {
  const [owner, repo, pull, number] = withoutTrailingSlash(pr).split("/").slice(-4);
  const isPr = owner && repo && pull === "pull" && number && /^\d+$/.test(number);
  if (!isPr) throw new Error(`github: not a PR address: ${pr}`);
  return { fork: `${owner}/${repo}`, number };
}

/** gh and git for real; throws on a missing binary, a timeout or a non-zero exit. */
export const liveExec =
  (run: RunProcess = runProcess): Exec =>
  async (argv, cwd) => {
    const p = await run(argv, { cwd: cwd ?? process.cwd(), timeoutMs: FIVE_MINUTES });
    if (p.end.kind === "exit" && p.end.code === 0) return p.stdout;
    throw new Error(`github: ${argv.slice(0, 3).join(" ")} failed`, {
      cause: { end: p.end, stderr: tailLines(p.stderr, 20) },
    });
  };

/** Records each command instead of running it; `gh pr create` answers with a dry-run PR address. */
export function recordingExec(): { exec: Exec; calls: HostCall[] } {
  const calls: HostCall[] = [];
  let prs = 0;
  const exec: Exec = async (argv, cwd) => {
    calls.push(cwd === undefined ? { argv } : { cwd, argv });
    if (argv[1] !== "pr" || argv[2] !== "create") return "";
    return `${DRY_RUN_PR}${argv[argv.indexOf("--repo") + 1]}/pull/${++prs}`;
  };
  return { exec, calls };
}

export interface GithubOptions {
  /** the account that owns the night's forks */
  forkOwner: string;
  worktreeFor(repo: string): string;
  exec: Exec;
  /** merges are recorded, never reported as merged */
  dryRun: boolean;
}

/** CodeHost through `gh` and git. PRs are opened inside the fork, so upstream never sees a write. */
export function githubHost(o: GithubOptions): CodeHost {
  const { exec } = o;
  // dry-run memory of PRs opened per fork branch, since nothing on GitHub can answer `pr list`
  const opened = new Map<string, string>();
  return {
    async fork(repo) {
      await exec(["gh", "repo", "fork", repo, "--clone=false", "--default-branch-only"]);
      return { fork: `${o.forkOwner}/${repo.split("/").at(-1)}` };
    },
    async branch({ repo, branch }) {
      await exec([...SAFE_GIT, "checkout", "-B", branch], o.worktreeFor(repo));
    },
    async push({ repo, fork, branch, message, files }) {
      const cwd = o.worktreeFor(repo);
      // only the edit's files: the test run may have left output in the worktree.
      // update-index reads plain paths, so a file the agent named `*` cannot widen the set.
      if (files.length)
        await exec(
          // not `add`: it fails on a deletion that an earlier try already committed
          [...SAFE_GIT, "update-index", "--add", "--remove", "--replace", "--", ...files],
          cwd,
        );
      // a fix pass may change nothing; the push still has to happen so the gate re-reads the branch
      await exec([...SAFE_GIT, "commit", "--allow-empty", "-m", message], cwd);
      await exec(
        [
          ...SAFE_GIT,
          "push",
          "--force",
          `https://github.com/${fork}.git`,
          `HEAD:refs/heads/${branch}`,
        ],
        cwd,
      );
      // a dry run committed nothing, so it has no commit to name
      return { sha: (await exec([...SAFE_GIT, "rev-parse", "HEAD"], cwd)).trim() || null };
    },
    async prepareAnalysis({ fork, projectKey }) {
      // Account steps stay with a person: live mode lists them as prerequisites and runs neither.
      if (!o.dryRun) return;
      await exec(["gh", "secret", "set", "SONAR_TOKEN", "--repo", fork]);
      // not a real command: it names the by-hand import in SonarQube Cloud (Analyze new project)
      await exec(["sonarcloud", "import", projectKey]);
    },
    async openPr({ fork, branch, base, title, body }) {
      const listed = await exec([
        "gh",
        "pr",
        "list",
        "--repo",
        fork,
        "--head",
        branch,
        "--json",
        "url",
        "--jq",
        ".[0].url",
      ]);
      const existing = listed.trim() || opened.get(`${fork}:${branch}`);
      if (existing) return { pr: existing };
      const pr = (
        await exec([
          "gh",
          "pr",
          "create",
          "--repo",
          fork,
          "--base",
          base,
          "--head",
          branch,
          "--title",
          title,
          "--body",
          body,
        ])
      ).trim();
      opened.set(`${fork}:${branch}`, pr);
      return { pr };
    },
    async merge({ pr, sha }) {
      // Pin the analysed commit: GitHub refuses the merge if the head moved after the gate read.
      const pin = sha ? ["--match-head-commit", sha] : [];
      await exec(["gh", "pr", "merge", pr, "--squash", ...pin]);
      return o.dryRun
        ? { merged: false, reason: "dry run: merge recorded, not sent" }
        : { merged: true };
    },
    async comment({ pr, body }) {
      await exec(["gh", "pr", "comment", pr, "--body", body]);
    },
    async setLabels({ pr, labels }) {
      const { fork, number } = prAddress(pr);
      for (const l of labels)
        await exec([
          "gh",
          "label",
          "create",
          l.name,
          "--repo",
          fork,
          "--color",
          l.color,
          "--description",
          l.description,
          "--force",
        ]);
      // PUT replaces the set, so an old gate verdict never sits next to a new one
      await exec([
        "gh",
        "api",
        "-X",
        "PUT",
        `repos/${fork}/issues/${number}/labels`,
        ...labels.flatMap((l) => ["-f", `labels[]=${l.name}`]),
      ]);
    },
  };
}

/** Live GitHub writes need both `--live` and GERANOS_LIVE=1; anything else is a dry run. */
export function hostMode(
  args: readonly string[],
  env: Record<string, string | undefined>,
): "live" | "dry-run" {
  if (!args.includes("--live")) return "dry-run";
  if (env.GERANOS_LIVE !== "1")
    throw new Error("github: --live also needs GERANOS_LIVE=1 in the environment");
  return "live";
}
