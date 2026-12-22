import { describe, expect, test } from "bun:test";
import { SAFE_GIT } from "../../src/adapters/agentGuard";
import { githubHost, hostMode, liveExec, recordingExec } from "../../src/adapters/github";
import type { ProcessResult } from "../../src/adapters/process";

const wt = (repo: string) => `/work/${repo}`;
const dry = () => {
  const rec = recordingExec();
  return {
    rec,
    host: githubHost({ forkOwner: "night", worktreeFor: wt, exec: rec.exec, dryRun: true }),
  };
};

describe("dry-run host", () => {
  test("a push stages only the edit's files, so test output never lands in the PR", async () => {
    const { rec, host } = dry();
    const push = (files: string[]) =>
      host.push({ repo: "acme/api", fork: "night/api", branch: "b", message: "m", files });
    await push([]);
    expect(rec.calls.some((c) => c.argv.includes("update-index"))).toBe(false);
    await push(["package.json"]);
    expect(
      rec.calls.filter((c) => c.argv.includes("update-index")).map((c) => c.argv.slice(-3)),
    ).toEqual([["--replace", "--", "package.json"]]);
  });

  test("records every intended call in order and sends nothing", async () => {
    const { rec, host } = dry();
    const { fork } = await host.fork("acme/api");
    await host.branch({ repo: "acme/api", branch: "geranos/node-24" });
    const pushed = await host.push({
      repo: "acme/api",
      fork,
      branch: "geranos/node-24",
      message: "chore: move to node 24",
      files: ["Dockerfile", ".github/workflows/ci.yml"],
    });
    // nothing was committed, so there is no commit to name
    expect(pushed).toEqual({ sha: null });
    await host.prepareAnalysis({ fork, projectKey: "night_api" });
    const { pr } = await host.openPr({
      fork,
      branch: "geranos/node-24",
      base: "main",
      title: "T",
      body: "B",
    });
    await host.comment({ pr, body: "C" });
    const merge = await host.merge({ pr });
    expect(fork).toBe("night/api");
    expect(pr).toBe("dry-run://night/api/pull/1");
    expect(merge).toEqual({ merged: false, reason: "dry run: merge recorded, not sent" });
    expect(rec.calls).toEqual([
      { argv: ["gh", "repo", "fork", "acme/api", "--clone=false", "--default-branch-only"] },
      { cwd: "/work/acme/api", argv: [...SAFE_GIT, "checkout", "-B", "geranos/node-24"] },
      {
        cwd: "/work/acme/api",
        argv: [
          ...SAFE_GIT,
          "update-index",
          "--add",
          "--remove",
          "--replace",
          "--",
          "Dockerfile",
          ".github/workflows/ci.yml",
        ],
      },
      {
        cwd: "/work/acme/api",
        argv: [...SAFE_GIT, "commit", "--allow-empty", "-m", "chore: move to node 24"],
      },
      {
        cwd: "/work/acme/api",
        argv: [
          ...SAFE_GIT,
          "push",
          "--force",
          "https://github.com/night/api.git",
          "HEAD:refs/heads/geranos/node-24",
        ],
      },
      { cwd: "/work/acme/api", argv: [...SAFE_GIT, "rev-parse", "HEAD"] },
      { argv: ["gh", "secret", "set", "SONAR_TOKEN", "--repo", "night/api"] },
      { argv: ["sonarcloud", "import", "night_api"] },
      {
        argv: [
          "gh",
          "pr",
          "list",
          "--repo",
          "night/api",
          "--head",
          "geranos/node-24",
          "--json",
          "url",
          "--jq",
          ".[0].url",
        ],
      },
      {
        argv: [
          "gh",
          "pr",
          "create",
          "--repo",
          "night/api",
          "--base",
          "main",
          "--head",
          "geranos/node-24",
          "--title",
          "T",
          "--body",
          "B",
        ],
      },
      { argv: ["gh", "pr", "comment", "dry-run://night/api/pull/1", "--body", "C"] },
      { argv: ["gh", "pr", "merge", "dry-run://night/api/pull/1", "--squash"] },
    ]);
  });
  test("a second open for the same branch reuses the PR", async () => {
    const { rec, host } = dry();
    const o = { fork: "night/api", branch: "b", base: "main", title: "T", body: "B" };
    const first = await host.openPr(o);
    expect(await host.openPr(o)).toEqual(first);
    expect(rec.calls.filter((c) => c.argv[2] === "create")).toHaveLength(1);
  });
});

describe("labels", () => {
  test("creates each label in the fork, then sets the PR's full label set", async () => {
    const { rec, host } = dry();
    await host.setLabels({
      pr: "https://github.com/night/api/pull/12",
      labels: [
        { name: "geranos", color: "3b4868", description: "crew" },
        { name: "node-24", color: "eee7d6", description: "line" },
      ],
    });
    expect(rec.calls).toEqual([
      {
        argv: [
          "gh",
          "label",
          "create",
          "geranos",
          "--repo",
          "night/api",
          "--color",
          "3b4868",
          "--description",
          "crew",
          "--force",
        ],
      },
      {
        argv: [
          "gh",
          "label",
          "create",
          "node-24",
          "--repo",
          "night/api",
          "--color",
          "eee7d6",
          "--description",
          "line",
          "--force",
        ],
      },
      {
        argv: [
          "gh",
          "api",
          "-X",
          "PUT",
          "repos/night/api/issues/12/labels",
          "-f",
          "labels[]=geranos",
          "-f",
          "labels[]=node-24",
        ],
      },
    ]);
  });
  test("works on a dry-run PR address too", async () => {
    const { rec, host } = dry();
    await host.setLabels({
      pr: "dry-run://night/api/pull/1",
      labels: [{ name: "geranos", color: "3b4868", description: "crew" }],
    });
    expect(rec.calls.at(-1)).toEqual({
      argv: ["gh", "api", "-X", "PUT", "repos/night/api/issues/1/labels", "-f", "labels[]=geranos"],
    });
  });
});

describe("live exec", () => {
  const ok = (stdout: string): ProcessResult => ({
    end: { kind: "exit", code: 0 },
    ms: 1,
    stdout,
    stderr: "",
  });
  test("an existing PR is reused, no create", async () => {
    const seen: string[][] = [];
    const exec = liveExec(async (argv) => {
      seen.push(argv);
      return ok(argv[2] === "list" ? "https://github.com/night/api/pull/9\n" : "");
    });
    const host = githubHost({ forkOwner: "night", worktreeFor: wt, exec, dryRun: false });
    const pr = await host.openPr({
      fork: "night/api",
      branch: "b",
      base: "main",
      title: "T",
      body: "B",
    });
    expect(pr).toEqual({ pr: "https://github.com/night/api/pull/9" });
    expect(seen.map((a) => a[2])).toEqual(["list"]);
  });
  test("create returns the URL gh prints; merge reports merged", async () => {
    const exec = liveExec(async (argv) =>
      ok(argv[2] === "create" ? "https://github.com/night/api/pull/3\n" : ""),
    );
    const host = githubHost({ forkOwner: "night", worktreeFor: wt, exec, dryRun: false });
    const o = { fork: "night/api", branch: "b", base: "main", title: "T", body: "B" };
    expect(await host.openPr(o)).toEqual({ pr: "https://github.com/night/api/pull/3" });
    expect(await host.merge({ pr: "https://github.com/night/api/pull/3" })).toEqual({
      merged: true,
    });
  });
  test("merge pins the commit SonarQube analysed, so a later push cannot merge", async () => {
    const rec: string[][] = [];
    const exec = liveExec(async (argv) => {
      rec.push(argv);
      return ok("");
    });
    const host = githubHost({ forkOwner: "night", worktreeFor: wt, exec, dryRun: false });
    const pr = "https://github.com/night/api/pull/3";
    await host.merge({ pr, sha: "abc123" });
    await host.merge({ pr });
    expect(rec).toEqual([
      ["gh", "pr", "merge", pr, "--squash", "--match-head-commit", "abc123"],
      ["gh", "pr", "merge", pr, "--squash"],
    ]);
  });
  test("push names the commit it pushed", async () => {
    const exec = liveExec(async (argv) => ok(argv.includes("rev-parse") ? "abc123\n" : ""));
    const host = githubHost({ forkOwner: "night", worktreeFor: wt, exec, dryRun: false });
    expect(
      await host.push({
        repo: "acme/api",
        fork: "night/api",
        branch: "b",
        message: "m",
        files: [],
      }),
    ).toEqual({ sha: "abc123" });
  });
  test("account steps never run live: no secret is set, no project imported", async () => {
    const seen: string[][] = [];
    const exec = liveExec(async (argv) => {
      seen.push(argv);
      return ok("");
    });
    const host = githubHost({ forkOwner: "night", worktreeFor: wt, exec, dryRun: false });
    await host.prepareAnalysis({ fork: "night/api", projectKey: "night_api" });
    expect(seen).toEqual([]);
  });
  test("a failed command throws with its exit and stderr tail", async () => {
    const exec = liveExec(async () => ({
      end: { kind: "exit", code: 1 },
      ms: 1,
      stdout: "",
      stderr: "no\nauth\n",
    }));
    const err = await exec(["gh", "pr", "merge", "x"]).catch((e: Error) => e);
    expect((err as Error).message).toBe("github: gh pr merge failed");
    expect((err as Error).cause).toEqual({ end: { kind: "exit", code: 1 }, stderr: "no\nauth" });
  });
  test("a missing gh binary throws", async () => {
    const exec = liveExec(async () => ({
      end: { kind: "missing-binary", bin: "gh" },
      ms: 0,
      stdout: "",
      stderr: "",
    }));
    await expect(exec(["gh", "repo", "fork", "a/b"])).rejects.toThrow(
      "github: gh repo fork failed",
    );
  });
});

describe("hostMode", () => {
  test("dry run unless both the flag and GERANOS_LIVE=1 are given", () => {
    expect(hostMode([], {})).toBe("dry-run");
    expect(hostMode([], { GERANOS_LIVE: "1" })).toBe("dry-run");
    expect(hostMode(["--live"], { GERANOS_LIVE: "1" })).toBe("live");
  });
  test("the flag alone refuses to start", () =>
    expect(() => hostMode(["--live"], { GERANOS_LIVE: "yes" })).toThrow("GERANOS_LIVE=1"));
});
