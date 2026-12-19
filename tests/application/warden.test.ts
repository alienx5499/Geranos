import { describe, expect, test } from "bun:test";
import type { CodeHost, PullRequestAnalysis, Sonar, SonarRef } from "../../src/application/ports";
import { type AnalysisWait, SONAR_WAIT, warden } from "../../src/application/warden";
import type { GateStatus, SonarIssue } from "../../src/domain/sonar";

const issue = (key: string): SonarIssue => ({
  key,
  rule: "r",
  severity: null,
  type: null,
  file: "a.ts",
  line: 1,
  message: "m",
});
const job = { repo: "acme/api", target: 24 };
const edit = {
  file: "Dockerfile",
  kind: "dockerfile" as const,
  line: 1,
  raw: "node:20",
  major: 20,
  dead: true,
  replacement: "node:24",
};

const PR = "https://github.com/night/api/pull/12";
const analysis = (sha: string | null): PullRequestAnalysis => ({
  sha,
  analysedAt: "2026-12-19T01:00:00+0000",
});

/** A clock that only moves when the Warden sleeps. */
function clock(maxWaitMs = 600_000) {
  let t = 0;
  const slept: number[] = [];
  const wait: AnalysisWait = {
    pollMs: 30_000,
    maxWaitMs,
    sleep: async (ms) => {
      slept.push(ms);
      t += ms;
    },
    now: () => t,
  };
  return { wait, slept };
}

function fakes(
  gates: GateStatus[],
  o: {
    main?: SonarIssue[];
    pr?: SonarIssue[];
    /** what each analysis read returns, in turn; the last one repeats */
    analyses?: (PullRequestAnalysis | null)[];
    maxWaitMs?: number;
    crew?: string;
  } = {},
) {
  const { main = [issue("A"), issue("B")], pr = [issue("B"), issue("C")] } = o;
  const analyses = [...(o.analyses ?? [analysis(null)])];
  const log: string[] = [];
  const reads: SonarRef[] = [];
  const bodies: string[] = [];
  const staged: string[][] = [];
  const t = clock(o.maxWaitMs);
  const sonar: Sonar = {
    pullRequestAnalysis: async (_repo, n) => {
      log.push(`analysis? ${n}`);
      return (analyses.length > 1 ? analyses.shift() : analyses[0]) ?? null;
    },
    issues: async (_repo, ref) => {
      reads.push(ref);
      return "branch" in ref && ref.branch === "main" ? main : pr;
    },
    gate: async (_repo, ref) => {
      reads.push(ref);
      const status = gates.shift() ?? "NONE";
      return {
        status,
        conditions:
          status === "ERROR"
            ? [{ metric: "new_bugs", status: "ERROR", actual: "1", threshold: "0" }]
            : [],
      };
    },
  };
  const note = <T>(line: string, out: T) => {
    log.push(line);
    return out;
  };
  const host: CodeHost = {
    fork: async (repo) => note(`fork ${repo}`, { fork: "night/api" }),
    branch: async (o) => note(`branch ${o.branch}`, undefined),
    push: async (o) => {
      staged.push(o.files);
      return note(`push ${o.fork} ${o.branch} ${o.message}`, { sha: "head1" });
    },
    prepareAnalysis: async (o) => note(`prepare ${o.fork} ${o.projectKey}`, undefined),
    openPr: async (o) => {
      bodies.push(o.body);
      return note(`open ${o.fork} ${o.base}<-${o.branch} ${o.title}`, {
        pr: "https://github.com/night/api/pull/12",
      });
    },
    merge: async (o) => note(`merge ${o.pr}`, { merged: true }),
    comment: async (o) => note(`comment ${o.body.split("\n")[0]}`, undefined),
    setLabels: async (o) => note(`labels ${o.labels.map((l) => l.name).join(",")}`, undefined),
  };
  return {
    log,
    staged,
    reads,
    slept: t.slept,
    bodies,
    w: warden({
      host,
      sonar,
      base: "main",
      projectKeyFor: (r) => `org_${r}`,
      wait: t.wait,
      crew: o.crew,
    }),
  };
}

describe("warden", () => {
  test("the push stages exactly the files the edit changed", async () => {
    const f = fakes([]);
    await f.w.openPr({ ...job, edits: [edit], setup: [], files: ["Dockerfile"] });
    expect(f.staged).toEqual([["Dockerfile"]]);
  });

  test("openPr forks, branches, pushes and opens a PR in the fork with the pin edits", async () => {
    const f = fakes([]);
    expect(await f.w.openPr({ ...job, edits: [edit], setup: [], files: [] })).toEqual({
      pr: PR,
      sha: "head1",
    });
    expect(f.log).toEqual([
      "fork acme/api",
      "branch geranos/node-24",
      "push night/api geranos/node-24 chore: move to node 24",
      "open night/api main<-geranos/node-24 Move to Node 24",
      "labels geranos,node-24",
    ]);
  });

  test("openPr with SonarQube setup files asks for the account steps first", async () => {
    const f = fakes([]);
    await f.w.openPr({ ...job, edits: [edit], setup: ["sonar-project.properties"], files: [] });
    expect(f.log.slice(0, 2)).toEqual(["fork acme/api", "prepare night/api org_acme/api"]);
  });

  test("gate: PR issues against main by key, PR gate by number, comment with the verdict", async () => {
    const f = fakes(["ERROR"]);
    const d = await f.w.gate({ ...job, pr: PR });
    // the free plan's PR view lists only new code, so nothing is claimed fixed
    expect(d.trail).toEqual({ fixed: [], introduced: [issue("C")], unchanged: ["B"] });
    expect(d).toMatchObject({
      passed: false,
      handBack: true,
      failedConditions: ["new_bugs is 1, limit 0"],
    });
    expect(f.reads).toEqual([{ branch: "main" }, { pullRequest: "12" }, { pullRequest: "12" }]);
    expect(f.log).toEqual([
      "analysis? 12",
      `comment Quality gate: **ERROR** (${d.reason})`,
      "labels geranos,node-24,sonar-gate-failed",
    ]);
    expect(f.slept).toEqual([]);
  });

  test("gate waits for the analysis of the pushed commit, not an older one", async () => {
    const f = fakes(["OK"], { analyses: [null, analysis("old"), analysis("head1")] });
    const d = await f.w.gate({ ...job, pr: PR, sha: "head1" });
    expect(d.passed).toBe(true);
    expect(f.slept).toEqual([30_000, 30_000]);
    expect(f.log.filter((l) => l.startsWith("analysis?"))).toHaveLength(3);
  });

  test("no analysis within the wait: NONE with the reason, and no issue read", async () => {
    const f = fakes(["OK"], { analyses: [null], maxWaitMs: 90_000 });
    const d = await f.w.gate({ ...job, pr: PR, sha: "head1" });
    expect(d).toMatchObject({
      passed: false,
      status: "NONE",
      handBack: false,
      reason: "SonarQube has not analysed PR 12 yet (waited 2 min)",
    });
    expect(f.slept).toEqual([30_000, 30_000, 30_000]);
    expect(f.reads).toEqual([]);
    expect(f.log.slice(-2)).toEqual([
      `comment Quality gate: **NONE** (${d.reason})`,
      "labels geranos,node-24,sonar-not-analysed",
    ]);
  });

  test("no wait at all reads once and gives up", async () => {
    const f = fakes([], { analyses: [null], maxWaitMs: 0 });
    expect((await f.w.gate({ ...job, pr: PR })).status).toBe("NONE");
    expect(f.slept).toEqual([]);
  });

  test("a fix pass commits under a subject that names the Sonar rule it answers", async () => {
    const f = fakes(["ERROR"]);
    const red = await f.w.gate({ ...job, pr: PR });
    await f.w.openPr({ ...job, edits: [], setup: [], files: [], fixing: red });
    expect(f.log).toContain("push night/api geranos/node-24 fix: m (r)");
  });

  test("the PR body names the crew", async () => {
    const crew = "Built by Tirion with Claude (claude-sonnet-5-5), run by Omega.";
    const f = fakes([], { crew });
    await f.w.openPr({ ...job, edits: [edit], setup: [], files: [] });
    expect(f.bodies[0]).toContain(crew);
  });

  test("keys an earlier gate named and the PR no longer lists show as fixed", async () => {
    const f = fakes(["ERROR", "OK"], { pr: [issue("B")] });
    const earlier = await fakes(["ERROR"]).w.gate({ ...job, pr: PR });
    const d = await f.w.gate({ ...job, pr: PR, earlier });
    expect(d.trail.fixed).toEqual(["C"]);
    expect(f.log).toContain(`comment Quality gate: **ERROR** (${d.reason})`);
  });

  test("merge only when the gate is OK at merge time", async () => {
    const ok = fakes(["OK"]);
    expect(await ok.w.merge({ ...job, pr: PR })).toEqual({ merged: true });
    expect(ok.log).toEqual([`merge ${PR}`]);
    for (const status of ["ERROR", "WARN", "NONE"] as const) {
      const red = fakes([status]);
      expect(await red.w.merge({ ...job, pr: "dry-run://night/api/pull/3" })).toEqual({
        merged: false,
        reason: `gate is ${status} at merge time`,
      });
      expect(red.log).toEqual([]);
      expect(red.reads).toEqual([{ pullRequest: "3" }]);
    }
  });
});

describe("SONAR_WAIT", () => {
  test("polls every 30 s for at most 10 min on the real clock", async () => {
    expect([SONAR_WAIT.pollMs, SONAR_WAIT.maxWaitMs]).toEqual([30_000, 600_000]);
    const before = SONAR_WAIT.now();
    await SONAR_WAIT.sleep(5);
    expect(SONAR_WAIT.now() - before).toBeGreaterThanOrEqual(4);
  });
});
