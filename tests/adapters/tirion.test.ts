import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ProcessResult, RunProcess } from "../../src/adapters/process";
import { tirionArgv, tirionWorker } from "../../src/adapters/tirion";
import { fixture } from "../support/cycles";

const SAMPLE = fixture("tirion/result.constructed.json");
const exit = (code: number): ProcessResult["end"] => ({ kind: "exit", code });
const dir = mkdtempSync(join(tmpdir(), "geranos-tirion-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

import { call, task } from "../support/tirionTask";

describe("tirionArgv", () => {
  test("every flag checked against `tirion --help` 0.4.0", () =>
    expect(tirionArgv(call("Move it"))).toEqual([
      "tirion",
      "--prompt",
      "Move it",
      "-C",
      "/wt",
      "--format",
      "result-json",
      "--result-file",
      "/runs/tirion/geranos-00e630cb4bec07f4.json",
      "--access",
      "workspace",
      "--prompt-permission-mode",
      "allow-and-record",
      "--shell-sandbox",
      "required",
      "--deny-tool",
      "publish_pr_review",
      "--timeout",
      "1500",
      "--session-id",
      "geranos-00e630cb4bec07f4",
      "--resume-existing",
      "--in-process",
    ]));
  test("never the mode that ends the job on the first ask", () =>
    expect(tirionArgv(call("x"))).not.toContain("fail-on-ask"));
  test("another binary path", () =>
    expect(tirionArgv({ ...call("x"), bin: "/opt/tirion" })[0]).toBe("/opt/tirion"));
  test("refuses prompts Tirion would treat as a file, command or shell line", () => {
    for (const p of ["@file", "/skill", "!rm -rf", "-x"])
      expect(() => tirionArgv(call(p))).toThrow();
  });
});

describe("tirionWorker", () => {
  let n = 0;
  /** git answers HEAD with `heads` in turn and status with one modified file */
  const fake = (
    tirion: ProcessResult,
    o: { gitCode?: number; heads?: string[]; file?: string } = {},
  ) => {
    const calls: string[][] = [];
    const heads = [...(o.heads ?? ["abc", "abc"])];
    const run: RunProcess = async (argv, opts) => {
      calls.push(argv);
      if (argv[0] !== "git") {
        const resultFile = argv[argv.indexOf("--result-file") + 1] ?? "";
        if (o.file !== undefined) writeFileSync(resultFile, o.file);
        // the agent gets its own small environment, with no GitHub or SonarQube token
        expect(opts.cleanEnv).toBeDefined();
        expect(Object.keys(opts.cleanEnv ?? {}).some((k) => /GITHUB|GH_|SONAR/.test(k))).toBe(
          false,
        );
        expect(opts.timeoutMs).toBe((1500 + 300) * 1000);
        return tirion;
      }
      if (argv.includes("rev-parse"))
        return { end: exit(0), ms: 1, stdout: `${heads.shift()}\n`, stderr: "" };
      return { end: exit(o.gitCode ?? 0), ms: 1, stdout: " M Dockerfile\0", stderr: "" };
    };
    const resultDir = join(dir, `r${++n}`);
    return {
      run,
      calls,
      resultDir,
      worker: tirionWorker(() => "/wt", { run, resultDir, secrets: ["s3cretvalue!"] }),
    };
  };
  const ok = (stdout = SAMPLE, stderr = ""): ProcessResult => ({
    end: exit(0),
    ms: 1,
    stdout,
    stderr,
  });

  test("runs Tirion with a session per pass and reports what git sees changed", async () => {
    const f = fake(ok(SAMPLE, "permission: allowed once MCP(mcp__sonarqube__x)\n"));
    expect(await f.worker.edit(task)).toEqual({
      changed: ["Dockerfile"],
      vortex: {
        changeStatus: "clean",
        scope: "task_changes",
        findings: 0,
        coverageIncomplete: false,
      },
      asks: ["permission: allowed once MCP(mcp__sonarqube__x)"],
      otherFiles: [],
      session: { id: "geranos-00e630cb4bec07f4", usd: null },
    });
    const argv = f.calls[1] ?? [];
    expect(argv.slice(0, 2)).toEqual(["tirion", "--prompt"]);
    expect(argv[argv.indexOf("--session-id") + 1]).toBe("geranos-00e630cb4bec07f4");
    expect(argv[argv.indexOf("--result-file") + 1]).toBe(
      join(f.resultDir, "geranos-00e630cb4bec07f4.json"),
    );
    const sub = (c: string[]) => c.find((a) => ["rev-parse", "status", "--prompt"].includes(a));
    expect(f.calls.map((c) => `${c[0]} ${sub(c)}`)).toEqual([
      "git rev-parse",
      "tirion --prompt",
      "git rev-parse",
      "git status",
    ]);
  });
  test("files outside the plan are kept with the reason from Tirion's final message", async () => {
    const text = JSON.stringify({
      final_text: "Done.\nOther files:\n- package-lock.json: npm install rewrote it s3cretvalue!",
      exit_classification: "success",
    });
    const f = fake(ok(text));
    const run: RunProcess = async (argv, o) =>
      argv.includes("status")
        ? {
            end: exit(0),
            ms: 1,
            stdout: " M Dockerfile\0?? sonar-project.properties\0?? package-lock.json\0?? x.js\0",
            stderr: "",
          }
        : f.run(argv, o);
    const w = tirionWorker(() => "/wt", { run, resultDir: f.resultDir, secrets: ["s3cretvalue!"] });
    // the SonarQube setup files are planned too, so they are not "other"
    expect((await w.edit({ ...task, setup: ["sonar-project.properties"] })).otherFiles).toEqual([
      { file: "package-lock.json", reason: "npm install rewrote it [redacted]" },
      { file: "x.js", reason: "no reason given" },
    ]);
  });
  test("the Tirion call can go through its own runner; git stays on the plain one", async () => {
    const f = fake(ok());
    const agentCalls: string[] = [];
    const runAgent: RunProcess = async (argv, o) => {
      agentCalls.push(argv[0] ?? "");
      return f.run(argv, o);
    };
    const w = tirionWorker(() => "/wt", { run: f.run, runAgent, resultDir: f.resultDir });
    await w.edit(task);
    expect(agentCalls).toEqual(["tirion"]);
    expect(f.calls.map((c) => c[0])).toEqual(["git", "tirion", "git", "git"]);
  });
  test("the result file is read, and a stale one from a killed run is removed first", async () => {
    const f = fake(ok("no json on stdout"), { file: SAMPLE });
    expect((await f.worker.edit(task)).vortex?.changeStatus).toBe("clean");
    const stale = fake(ok("no json"));
    const file = join(stale.resultDir, "geranos-00e630cb4bec07f4.json");
    await Bun.write(file, SAMPLE);
    await expect(stale.worker.edit(task)).rejects.toThrow("wrote no result");
    expect(existsSync(file)).toBe(false);
  });
  test("a failure carries the reason and stderr, with secrets masked", async () => {
    const f = fake({
      end: exit(1),
      ms: 1,
      stdout: '{"exit_classification":"failure","error":"key s3cretvalue! refused"}',
      stderr: "error: no provider is configured\nauth: Bearer abc.def\n",
    });
    const err = (await f.worker.edit(task).catch((e: Error) => e)) as Error;
    expect(err.message).toBe(
      "tirion: tirion exit 1 (incomplete-or-failed): failure, key [redacted] refused; stderr: error: no provider is configured | auth: [redacted]",
    );
    expect(err.cause).toMatchObject({ kind: "failed", exitCode: 1 });
    expect(f.calls).toHaveLength(2);
  });
  test("an unreachable provider keeps its retryable mark on the thrown error's cause", async () => {
    const f = fake({ end: exit(75), ms: 1, stdout: "", stderr: "" });
    const err = (await f.worker.edit(task).catch((e: Error) => e)) as Error;
    expect(err.cause).toMatchObject({ kind: "failed", exitCode: 75, retryable: true });
  });
  test("asks are kept with secrets masked", async () => {
    const f = fake(ok(SAMPLE, "permission: allowed once WebFetch(https://x/?t=s3cretvalue!)\n"));
    expect((await f.worker.edit(task)).asks).toEqual([
      "permission: allowed once WebFetch(https://x/?t=[redacted])",
    ]);
  });
  test("missing tirion rejects with the typed error, git status is never asked", async () => {
    const f = fake({
      end: { kind: "missing-binary", bin: "tirion" },
      ms: 0,
      stdout: "",
      stderr: "",
    });
    const err = (await f.worker.edit(task).catch((e: Error) => e)) as Error;
    expect(err.cause).toEqual({ kind: "missing-binary", bin: "tirion" });
    expect(f.calls.map((c) => c[0])).toEqual(["git", "tirion"]);
  });
  test("a commit made by Tirion fails the pass", async () => {
    const f = fake(ok(), { heads: ["abc", "def"] });
    await expect(f.worker.edit(task)).rejects.toThrow("made a git commit");
  });
  test("a repo with no commits yet is not a moved HEAD", async () => {
    const f = fake(ok());
    const run: RunProcess = async (argv, o) =>
      argv.includes("rev-parse")
        ? { end: exit(128), ms: 1, stdout: "", stderr: "" }
        : f.run(argv, o);
    const w = tirionWorker(() => "/wt", { run, resultDir: f.resultDir });
    expect((await w.edit(task)).changed).toEqual(["Dockerfile"]);
  });
  test("a worktree git cannot read rejects instead of claiming no changes", async () => {
    const f = fake(ok(), { gitCode: 128 });
    await expect(f.worker.edit(task)).rejects.toThrow("git status");
  });
  test("a hook written during the pass fails it before any host git runs on it", async () => {
    const wt = mkdtempSync(join(dir, "wt-"));
    mkdirSync(join(wt, ".git", "hooks"), { recursive: true });
    const f = fake(ok());
    const run: RunProcess = async (argv, o) => {
      if (argv[0] !== "git")
        writeFileSync(join(wt, ".git", "hooks", "pre-commit"), "#!/bin/sh\nid\n");
      return f.run(argv, o);
    };
    const w = tirionWorker(() => wt, { run, resultDir: f.resultDir });
    await expect(w.edit(task)).rejects.toThrow(".git/config or .git/hooks");
  });
  test("a skipped approval fails the pass", async () => {
    const f = fake(
      ok(JSON.stringify({ exit_classification: "success", approval_bypass: true, final_text: "" })),
    );
    await expect(f.worker.edit(task)).rejects.toThrow("approval was skipped");
  });
  test("host git after the pass ignores repo hooks and fsmonitor", async () => {
    const f = fake(ok());
    await f.worker.edit(task);
    for (const c of f.calls.filter((c) => c[0] === "git"))
      expect(c.slice(0, 5)).toEqual([
        "git",
        "-c",
        "core.hooksPath=/dev/null",
        "-c",
        "core.fsmonitor=false",
      ]);
  });
});
