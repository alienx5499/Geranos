import { prBody, prTitle, trailSection } from "../domain/prText";
import { gateDecision, issueTrail } from "../domain/sonar";
import type { CodeHost, Sonar, Warden } from "./ports";

export interface WardenDeps {
  host: CodeHost;
  sonar: Sonar;
  /** the fork's default branch: issues there are the "before" side of the trail */
  base: string;
}

export const branchFor = (target: number) => `geranos/node-${target}`;
/** PR number from a PR address such as `https://github.com/o/r/pull/12`. */
const prNumber = (pr: string) => /(\d+)\/?$/.exec(pr)?.[1] ?? pr;

/** The only role that merges, and only on an OK quality gate. */
export function warden({ host, sonar, base }: WardenDeps): Warden {
  return {
    async openPr(change) {
      const branch = branchFor(change.target);
      const { fork } = await host.fork(change.repo);
      await host.branch({ repo: change.repo, branch });
      await host.push({
        repo: change.repo,
        fork,
        branch,
        message: `chore: move to node ${change.target}`,
      });
      const body = prBody(change, null);
      return host.openPr({ fork, branch, base, title: prTitle(change.target), body });
    },
    async gate(job) {
      const [before, after, gate] = await Promise.all([
        sonar.issues(job.repo, { branch: base }),
        sonar.issues(job.repo, { branch: branchFor(job.target) }),
        sonar.gate(job.repo, { pullRequest: prNumber(job.pr) }),
      ]);
      const decision = gateDecision(gate, issueTrail(before, after));
      await host.comment({ pr: job.pr, body: trailSection(decision) });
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
