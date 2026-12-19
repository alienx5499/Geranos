import { prLabels } from "../domain/prLabels";
import { commitSubject, prBody, prTitle, trailSection } from "../domain/prText";
import { gateDecision, namedKeys, notAnalysed, prTrail } from "../domain/sonar";
import type { CodeHost, PullRequestAnalysis, Sonar, Warden } from "./ports";

/** How long the gate waits for SonarQube to analyse the PR's head commit; injected so tests do not sleep. */
export interface AnalysisWait {
  pollMs: number;
  maxWaitMs: number;
  sleep(ms: number): Promise<void>;
  now(): number;
}

// CI scans take minutes; a gate that has heard nothing after ten says so instead of guessing.
export const SONAR_WAIT: AnalysisWait = {
  pollMs: 30_000,
  maxWaitMs: 10 * 60_000,
  sleep: (ms) => Bun.sleep(ms),
  now: () => Date.now(),
};

export interface WardenDeps {
  host: CodeHost;
  sonar: Sonar;
  /** the fork's default branch: the free plan analyses it and PRs into it, nothing else */
  base: string;
  projectKeyFor(repo: string): string;
  wait: AnalysisWait;
  /** the crew line for the PR body; none when the Worker is a stand-in */
  crew?: string;
}

export const branchFor = (target: number) => `geranos/node-${target}`;
/** PR number from a PR address such as `https://github.com/o/r/pull/12`. */
const prNumber = (pr: string) => /(\d+)\/?$/.exec(pr)?.[1] ?? pr;

/** Polls until SonarQube has analysed `sha` (any commit when unknown); null when the wait runs out. */
async function analysed(
  read: () => Promise<PullRequestAnalysis | null>,
  sha: string | null,
  wait: AnalysisWait,
): Promise<PullRequestAnalysis | null> {
  const start = wait.now();
  for (;;) {
    const a = await read();
    if (a && (sha === null || a.sha === sha)) return a;
    if (wait.now() - start >= wait.maxWaitMs) return null;
    await wait.sleep(wait.pollMs);
  }
}

/** The only role that merges, and only on an OK quality gate. */
export function warden({ host, sonar, base, projectKeyFor, wait, crew }: WardenDeps): Warden {
  return {
    async openPr(change) {
      const branch = branchFor(change.target);
      const { fork } = await host.fork(change.repo);
      if (change.setup.length)
        await host.prepareAnalysis({ fork, projectKey: projectKeyFor(change.repo) });
      await host.branch({ repo: change.repo, branch });
      const { sha } = await host.push({
        repo: change.repo,
        fork,
        branch,
        message: commitSubject(change.target, change.fixing),
        files: change.files,
      });
      const body = prBody({ ...change, crew }, null);
      const { pr } = await host.openPr({ fork, branch, base, title: prTitle(change.target), body });
      await host.setLabels({ pr, labels: prLabels(change.target) });
      return { pr, sha };
    },
    async gate(job) {
      const pullRequest = prNumber(job.pr);
      const started = wait.now();
      const analysis = await analysed(
        () => sonar.pullRequestAnalysis(job.repo, pullRequest),
        job.sha ?? null,
        wait,
      );
      const decision = analysis
        ? await Promise.all([
            sonar.issues(job.repo, { branch: base }),
            sonar.issues(job.repo, { pullRequest }),
            sonar.gate(job.repo, { pullRequest }),
          ]).then(([main, pr, gate]) =>
            gateDecision(gate, prTrail(main, pr, namedKeys(job.earlier))),
          )
        : notAnalysed(pullRequest, wait.now() - started);
      await host.comment({ pr: job.pr, body: trailSection(decision) });
      await host.setLabels({ pr: job.pr, labels: prLabels(job.target, decision.status) });
      return decision;
    },
    async merge(job) {
      // Read again: a push or a new analysis since the gate step must not slip through.
      const { status } = await sonar.gate(job.repo, { pullRequest: prNumber(job.pr) });
      if (status !== "OK") return { merged: false, reason: `gate is ${status} at merge time` };
      return host.merge({ pr: job.pr });
    },
  };
}
