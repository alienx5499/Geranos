import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ProcessResult, RunProcess } from "../../src/adapters/process";
import {
  changedFiles,
  editPrompt,
  type TirionCall,
  tirionArgv,
  tirionWorker,
} from "../../src/adapters/tirion";
import type { EditTask } from "../../src/application/ports";
import { fixture } from "../support/cycles";

const SAMPLE = fixture("tirion/result.constructed.json");
const exit = (code: number): ProcessResult["end"] => ({ kind: "exit", code });
const dir = mkdtempSync(join(tmpdir(), "geranos-tirion-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const call = (prompt: string): TirionCall => ({
  prompt,
  worktree: "/wt",
  sessionId: "geranos-00e630cb4bec07f4",
  resultFile: "/runs/tirion/geranos-00e630cb4bec07f4.json",
  timeoutS: 1500,
});

const task: EditTask = {
  repo: "o/r",
  target: 24,
  attempt: 2,
  key: "00e630cb4bec07f4",
  failing: ["src/a.test.ts > adds"],
  issues: [],
  setup: [],
  edits: [
    {
      file: "Dockerfile",
      kind: "dockerfile",
      line: 1,
      raw: "node:20-alpine",
      major: 20,
      dead: true,
      replacement: "node:24-alpine",
    },
  ],
};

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
      "--allow-network=registry.npmjs.org,registry.yarnpkg.com",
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

describe("editPrompt", () => {
  const p = editPrompt(task);
  test("names every edit and the failing tests", () => {
    expect(p).toContain("Node 24");
    expect(p).toContain("Dockerfile line 1: node:20-alpine -> node:24-alpine");
    expect(p).toContain("- src/a.test.ts > adds");
  });
  test("SonarQube issues from a failed gate are named for fixing", () => {
    const q = editPrompt({
      ...task,
      issues: ["AX-1 typescript:S1854 at src/a.ts:3: Remove this."],
    });
    expect(q).toContain("SonarQube quality gate failed");
    expect(q).toContain("- AX-1 typescript:S1854 at src/a.ts:3: Remove this.");
    expect(p).not.toContain("quality gate failed");
  });
  test("first pass has no failing section", () =>
    expect(editPrompt({ ...task, attempt: 1, failing: [] })).not.toContain("failed"));
  test("files Geranos added for SonarQube are named and left alone", () => {
    const q = editPrompt({ ...task, setup: ["sonar-project.properties"] });
    expect(q).toContain("leave them as they are:\n- sonar-project.properties");
    expect(p).not.toContain("leave them");
  });
  test("asks Tirion to use SonarQube tools when it has them, and forbids commits", () => {
    expect(p).toContain("SonarQube (Vortex) tools");
    expect(p).toContain("Do not commit, push");
  });
  test("pin moves first, tests only when needed, and every other file listed with a reason", () => {
    expect(p).toContain("Make the pin moves first");
    expect(p).toContain("Only add or change tests when a move needs a guard or the tests broke");
    expect(p).not.toContain("Add or update tests for any code you change");
    expect(p).toContain("Other files:\n- path: one-line reason");
  });
  test("is always safe to pass to --prompt", () => expect(() => tirionArgv(call(p))).not.toThrow());
});

describe("changedFiles", () => {
  test("modified, untracked and renamed", () =>
    expect(changedFiles(" M Dockerfile\n?? test/pins.test.ts\nR  a.ts -> b.ts\n")).toEqual([
      "Dockerfile",
      "test/pins.test.ts",
      "b.ts",
    ]));
  test("clean tree", () => expect(changedFiles("")).toEqual([]));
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
        expect(opts.timeoutMs).toBe((1500 + 300) * 1000);
        return tirion;
      }
      if (argv[1] === "rev-parse")
        return { end: exit(0), ms: 1, stdout: `${heads.shift()}\n`, stderr: "" };
      return { end: exit(o.gitCode ?? 0), ms: 1, stdout: " M Dockerfile\n", stderr: "" };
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
    });
    const argv = f.calls[1] ?? [];
    expect(argv.slice(0, 2)).toEqual(["tirion", "--prompt"]);
    expect(argv[argv.indexOf("--session-id") + 1]).toBe("geranos-00e630cb4bec07f4");
    expect(argv[argv.indexOf("--result-file") + 1]).toBe(
      join(f.resultDir, "geranos-00e630cb4bec07f4.json"),
    );
    expect(f.calls.map((c) => c.slice(0, 2).join(" "))).toEqual([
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
      argv[1] === "status"
        ? {
            end: exit(0),
            ms: 1,
            stdout: " M Dockerfile\n?? sonar-project.properties\n?? package-lock.json\n?? x.js\n",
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
      argv[1] === "rev-parse" ? { end: exit(128), ms: 1, stdout: "", stderr: "" } : f.run(argv, o);
    const w = tirionWorker(() => "/wt", { run, resultDir: f.resultDir });
    expect((await w.edit(task)).changed).toEqual(["Dockerfile"]);
  });
  test("a worktree git cannot read rejects instead of claiming no changes", async () => {
    const f = fake(ok(), { gitCode: 128 });
    await expect(f.worker.edit(task)).rejects.toThrow("git status");
  });
});
