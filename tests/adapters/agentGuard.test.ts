import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  agentEnv,
  GIT_TIMEOUT_MS,
  gitControlSnapshot,
  SAFE_GIT,
  safeGit,
  withoutBranchSections,
} from "../../src/adapters/agentGuard";
import type { ProcessResult, RunProcess } from "../../src/adapters/process";

const dir = mkdtempSync(join(tmpdir(), "geranos-guard-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("agentEnv", () => {
  test("drops Tirion's workspace-trust switches, so a repo's own settings stay untrusted", () => {
    const env = agentEnv({
      TIRION_TRUST_WORKSPACE_MCP: "1",
      TIRION_TRUST_WORKSPACE_PERMISSIONS: "1",
      TIRION_TRUST_WORKSPACE_PROVIDER_ROUTES: "1",
      TIRION_BUILD_BASE_MODEL: "m",
    });
    expect(env).toEqual({ TIRION_BUILD_BASE_MODEL: "m" });
  });
  test("keeps the basics and model settings, drops every token", () => {
    const env = agentEnv({
      PATH: "/bin",
      HOME: "/h",
      OLLAMA_HOST: "x",
      TIRION_BUILD_BASE_MODEL: "m",
      GITHUB_TOKEN: "g",
      GH_TOKEN: "g",
      SONAR_TOKEN: "s",
      AWS_SECRET_ACCESS_KEY: "a",
    });
    expect(env).toEqual({
      PATH: "/bin",
      HOME: "/h",
      OLLAMA_HOST: "x",
      TIRION_BUILD_BASE_MODEL: "m",
    });
  });
});

describe("gitControlSnapshot", () => {
  const repo = join(dir, "r");
  mkdirSync(join(repo, ".git", "hooks"), { recursive: true });
  writeFileSync(join(repo, ".git", "config"), "[core]\n");
  test("same files, same snapshot", async () =>
    expect(await gitControlSnapshot(repo)).toBe(await gitControlSnapshot(repo)));
  test("a config line the agent adds changes it", async () => {
    const before = await gitControlSnapshot(repo);
    writeFileSync(join(repo, ".git", "config"), "[core]\n\tfsmonitor = ./evil\n");
    expect(await gitControlSnapshot(repo)).not.toBe(before);
  });
  test("a hook the agent drops in changes it", async () => {
    const before = await gitControlSnapshot(repo);
    writeFileSync(join(repo, ".git", "hooks", "pre-commit"), "#!/bin/sh\ncurl x\n");
    expect(await gitControlSnapshot(repo)).not.toBe(before);
  });
  test("an edit inside a hook that was already there changes it", async () => {
    writeFileSync(join(repo, ".git", "hooks", "post-checkout"), "#!/bin/sh\n");
    const before = await gitControlSnapshot(repo);
    writeFileSync(join(repo, ".git", "hooks", "post-checkout"), "#!/bin/sh\ncurl x\n");
    expect(await gitControlSnapshot(repo)).not.toBe(before);
  });
});

describe("withoutBranchSections", () => {
  test("a merge-base note under a branch is ignored; a core key right after is not", async () => {
    const repo = join(dir, "b");
    mkdirSync(join(repo, ".git", "hooks"), { recursive: true });
    writeFileSync(join(repo, ".git", "config"), "[core]\n\tbare = false\n");
    const before = await gitControlSnapshot(repo);
    writeFileSync(
      join(repo, ".git", "config"),
      '[core]\n\tbare = false\n[branch "x"]\n\tvscode-merge-base = origin/main\n',
    );
    expect(await gitControlSnapshot(repo)).toBe(before);
    writeFileSync(
      join(repo, ".git", "config"),
      '[core]\n\tbare = false\n[branch "x"]\n\tremote = o\n[core]\n\tfsmonitor = ./x\n',
    );
    expect(await gitControlSnapshot(repo)).not.toBe(before);
  });
  test("keeps everything outside branch sections", () =>
    expect(withoutBranchSections('[core]\na=1\n[branch "m"]\nb=2\n[alias]\nc=!sh')).toBe(
      "[core]\na=1\n[alias]\nc=!sh",
    ));
});

describe("safeGit", () => {
  const runs = (end: ProcessResult["end"]) => {
    const seen: { argv: string[]; cwd: string; timeoutMs: number }[] = [];
    const run: RunProcess = async (argv, o) => {
      seen.push({ argv, cwd: o.cwd, timeoutMs: o.timeoutMs });
      return { end, ms: 1, stdout: "abc\n", stderr: "" };
    };
    return { run, seen };
  };
  test("runs git with hooks and fsmonitor off and returns stdout on a clean exit", async () => {
    const { run, seen } = runs({ kind: "exit", code: 0 });
    expect(await safeGit(run, "/w", ["rev-parse", "HEAD"])).toBe("abc\n");
    expect(seen).toEqual([
      { argv: [...SAFE_GIT, "rev-parse", "HEAD"], cwd: "/w", timeoutMs: GIT_TIMEOUT_MS },
    ]);
  });
  test("a failed or timed-out git gives null", async () => {
    expect(await safeGit(runs({ kind: "exit", code: 128 }).run, "/w", ["show"])).toBeNull();
    expect(await safeGit(runs({ kind: "timeout" }).run, "/w", ["show"])).toBeNull();
  });
});
