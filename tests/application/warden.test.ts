import { describe, expect, test } from "bun:test";
import type { CodeHost, Sonar, SonarRef } from "../../src/application/ports";
import { branchFor, warden } from "../../src/application/warden";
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

function fakes(
  gates: GateStatus[],
  before = [issue("A"), issue("B")],
  after = [issue("B"), issue("C")],
) {
  const log: string[] = [];
  const reads: SonarRef[] = [];
  const sonar: Sonar = {
    issues: async (_repo, ref) => {
      reads.push(ref);
      return "branch" in ref && ref.branch === "main" ? before : after;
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
    push: async (o) => note(`push ${o.fork} ${o.branch} ${o.message}`, undefined),
    openPr: async (o) =>
      note(`open ${o.fork} ${o.base}<-${o.branch} ${o.title}`, {
        pr: "https://github.com/night/api/pull/12",
      }),
    merge: async (o) => note(`merge ${o.pr}`, { merged: true }),
    comment: async (o) => note(`comment ${o.body.split("\n")[0]}`, undefined),
  };
  return { log, reads, w: warden({ host, sonar, base: "main" }) };
}

describe("warden", () => {
  test("openPr forks, branches, pushes and opens a PR in the fork with the pin edits", async () => {
    const f = fakes([]);
    expect(await f.w.openPr({ ...job, edits: [edit] })).toEqual({
      pr: "https://github.com/night/api/pull/12",
    });
    expect(f.log).toEqual([
      "fork acme/api",
      "branch geranos/node-24",
      "push night/api geranos/node-24 chore: move to node 24",
      "open night/api main<-geranos/node-24 Move to Node 24",
    ]);
  });

  test("gate: trail of base vs branch by key, PR gate by number, comment with the verdict", async () => {
    const f = fakes(["ERROR"]);
    const d = await f.w.gate({ ...job, pr: "https://github.com/night/api/pull/12" });
    expect(d.trail).toEqual({ fixed: ["A"], introduced: [issue("C")], unchanged: ["B"] });
    expect(d).toMatchObject({
      passed: false,
      handBack: true,
      failedConditions: ["new_bugs is 1, limit 0"],
    });
    expect(f.reads).toEqual([{ branch: "main" }, { branch: branchFor(24) }, { pullRequest: "12" }]);
    expect(f.log).toEqual([`comment Quality gate: **ERROR** (${d.reason})`]);
  });

  test("merge only when the gate is OK at merge time", async () => {
    const ok = fakes(["OK"]);
    expect(await ok.w.merge({ ...job, pr: "https://github.com/night/api/pull/12" })).toEqual({
      merged: true,
    });
    expect(ok.log).toEqual(["merge https://github.com/night/api/pull/12"]);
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
