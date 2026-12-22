import { prLabels } from "../domain/prLabels";
import { commitSubject, prBody, prTitle, trailSection } from "../domain/prText";
import { gateDecision, namedKeys, notAnalysed, prTrail } from "../domain/sonar";
import { trailingDigits, withoutTrailingSlash } from "../domain/text";
import type { CodeHost, NightLog, PullRequestAnalysis, ShiftClock, Sonar, Warden } from "./ports";

/** How long the gate waits for SonarQube to analyse the PR's head commit; injected so tests do not sleep. */
export interface AnalysisWait extends ShiftClock {
  pollMs: number;
  maxWaitMs: number;
}

// The scan waits for the test run with coverage (12 min at most); a gate that has heard nothing after 20 says so.
export const SONAR_WAIT = { pollMs: 30_000, maxWaitMs: 20 * 60_000 };
// an unchanged wait is logged again this often; a change is logged at once
const STILL_WAITING_MS = 5 * 60_000;

export interface WardenDeps {
  host: CodeHost;
  sonar: Sonar;
  /** the fork's default branch: the free plan analyses it and PRs into it, nothing else */
  base: string;
  projectKeyFor(repo: string): string;
  wait: AnalysisWait;
  log: NightLog;
  /** the crew line for the PR body; none when the Worker is a stand-in */
  crew?: string;
}

export const branchFor = (target: number) => `geranos/node-${target}`;
/** PR number from a PR address such as `https://github.com/o/r/pull/12`. */
const prNumber = (pr: string) => trailingDigits(withoutTrailingSlash(pr)) || pr;

/** Polls until SonarQube has analysed `sha` (any commit when unknown); null when the wait runs out. */
async function analysed(
  read: () => Promise<PullRequestAnalysis | null>,
  sha: string | null,
  wait: AnalysisWait,
  say: (seen: string, sinceMs: number) => Promise<void>,
): Promise<PullRequestAnalysis | null> {
  const start = wait.now();
  let said = "";
  let saidAt = start;
  for (;;) {
    const a = await read();
    if (a && (sha === null || a.sha === sha)) return a;
    const seen = a
      ? `analysis is of commit ${a.sha?.slice(0, 7) ?? "unknown"}, not the pushed ${sha?.slice(0, 7)}`
      : "no analysis yet";
    const now = wait.now();
    if (seen !== said || now - saidAt >= STILL_WAITING_MS) {
      await say(seen, now - start);
      [said, saidAt] = [seen, now];
    }
    if (now - start >= wait.maxWaitMs) return null;
    await wait.sleep(wait.pollMs);
  }
}

/** The only role that merges, and only on an OK quality gate. */
export function warden(deps: WardenDeps): Warden {
  const { host, sonar, base, projectKeyFor, wait, log, crew } = deps;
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
      const say = (seen: string, sinceMs: number) =>
        log.record({ kind: "sonar", repo: job.repo, pr: pullRequest, seen, sinceMs });
      const analysis = await analysed(
        () => sonar.pullRequestAnalysis(job.repo, pullRequest),
        job.sha ?? null,
        wait,
        say,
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
      if (analysis) {
        const of = job.sha ? "the pushed commit" : "the PR";
        await say(`analysis of ${of}, gate ${decision.status}`, wait.now() - started);
      }
      // labels first: they are safe to repeat, so a retry after a failed write comments once
      await host.setLabels({ pr: job.pr, labels: prLabels(job.target, decision.status) });
      await host.comment({ pr: job.pr, body: trailSection(decision) });
      return decision;
    },
    async merge(job) {
      // Read again: a push or a new analysis since the gate step must not slip through.
      const pullRequest = prNumber(job.pr);
      const { status } = await sonar.gate(job.repo, { pullRequest });
      if (status !== "OK") return { merged: false, reason: `gate is ${status} at merge time` };
      // that status belongs to the last analysis, which a late scan of an older commit can replace
      if (job.sha && (await sonar.pullRequestAnalysis(job.repo, pullRequest))?.sha !== job.sha)
        return {
          merged: false,
          reason: "the last analysis is not of the pushed commit at merge time",
        };
      return host.merge({ pr: job.pr, sha: job.sha });
    },
  };
}
