import { describe, expect, test } from "bun:test";
import type { ProcessResult, RunProcess } from "../../src/adapters/process";
import {
  changedFiles,
  editPrompt,
  interpretTirion,
  parseTirionResult,
  tirionArgv,
  tirionWorker,
} from "../../src/adapters/tirion";
import type { EditTask } from "../../src/application/ports";
import { fixture } from "../support/cycles";

// Hand-written from the documented field names: Tirion was not installed when this was written.
const SAMPLE = fixture("tirion/result.constructed.json");
const exit = (code: number): ProcessResult["end"] => ({ kind: "exit", code });

const task: EditTask = {
  repo: "o/r",
  target: 24,
  attempt: 2,
  failing: ["src/a.test.ts > adds"],
  issues: [],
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
  test("the documented headless call", () =>
    expect(tirionArgv("Move it", "/wt")).toEqual([
      "tirion",
      "--prompt",
      "Move it",
      "-C",
      "/wt",
      "--format",
      "result-json",
      "--prompt-permission-mode",
      "fail-on-ask",
    ]));
  test("refuses prompts Tirion would treat as a file, command or shell line", () => {
    for (const p of ["@file", "/skill", "!rm -rf", "-x"])
      expect(() => tirionArgv(p, "/wt")).toThrow();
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
    expect(p).not.toContain("SonarQube");
  });
  test("first pass has no failing section", () =>
    expect(editPrompt({ ...task, attempt: 1, failing: [] })).not.toContain("failed"));
  test("is always safe to pass to --prompt", () =>
    expect(() => tirionArgv(p, "/wt")).not.toThrow());
});

describe("parseTirionResult", () => {
  test("constructed sample", () =>
    expect(parseTirionResult(SAMPLE)).toEqual({
      status: "completed",
      finalText: expect.stringContaining("node:24-alpine"),
      classification: "success",
      approvalBypass: false,
      vortexFindings: 0,
      usage: expect.objectContaining({ turn: expect.anything() }),
    }));
  test("missing fields become null, not guesses", () =>
    expect(parseTirionResult('{"final_text": 3}')).toEqual({
      status: null,
      finalText: "",
      classification: null,
      approvalBypass: false,
      vortexFindings: null,
      usage: null,
    }));
  test("findings given as a list count their items", () =>
    expect(parseTirionResult('{"vortex":{"analysis":{"findings":[{},{}]}}}')?.vortexFindings).toBe(
      2,
    ));
  test("approval bypass is reported", () =>
    expect(parseTirionResult('{"approval_bypass":true}')?.approvalBypass).toBe(true));
  test("JSON after a log line is still found", () =>
    expect(parseTirionResult(`warn: update available\n${SAMPLE}`)?.status).toBe("completed"));
  test.each(["", "not json", "[1,2]", "null"])("%p is not a result", (s) =>
    expect(parseTirionResult(s)).toBeNull(),
  );
});

describe("interpretTirion", () => {
  test("exit 0 with a result is ok", () =>
    expect(interpretTirion(exit(0), SAMPLE)).toMatchObject({
      ok: true,
      result: { status: "completed" },
    }));
  test("exit 0 without parsable output is bad output", () =>
    expect(interpretTirion(exit(0), "oops")).toEqual({
      ok: false,
      error: { kind: "bad-output", exitCode: 0 },
    }));
  test("missing binary", () =>
    expect(interpretTirion({ kind: "missing-binary", bin: "tirion" }, "")).toEqual({
      ok: false,
      error: { kind: "missing-binary", bin: "tirion" },
    }));
  test("timeout and signal", () => {
    expect(interpretTirion({ kind: "timeout" }, "")).toEqual({
      ok: false,
      error: { kind: "timeout" },
    });
    expect(interpretTirion({ kind: "signal", signal: "SIGKILL" }, "")).toEqual({
      ok: false,
      error: { kind: "signal", signal: "SIGKILL" },
    });
  });
  test.each([
    [1, "incomplete-or-failed", false],
    [2, "bad-arguments", false],
    [3, "unknown-session-or-command", false],
    [75, "provider-unreachable", true],
    [130, "interrupted", false],
    [143, "terminated", false],
    [9, "unknown", false],
  ] as const)("exit %p -> %p", (code, meaning, retryable) =>
    expect(interpretTirion(exit(code), "")).toEqual({
      ok: false,
      error: { kind: "failed", exitCode: code, meaning, retryable, result: null },
    }),
  );
  test("a failed run keeps the result it printed", () => {
    const out = interpretTirion(exit(1), '{"outcome":{"status":"failed"}}');
    expect(out.ok ? null : out.error).toMatchObject({ result: { status: "failed" } });
  });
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
  const fake = (tirion: ProcessResult, gitCode = 0) => {
    const calls: string[][] = [];
    const run: RunProcess = async (argv) => {
      calls.push(argv);
      return argv[0] === "git"
        ? { end: exit(gitCode), ms: 1, stdout: " M Dockerfile\n", stderr: "" }
        : tirion;
    };
    return { run, calls };
  };
  test("runs Tirion in the worktree and reports what git sees changed", async () => {
    const f = fake({ end: exit(0), ms: 1, stdout: SAMPLE, stderr: "" });
    const w = tirionWorker(() => "/wt", { run: f.run });
    expect(await w.edit(task)).toEqual({ changed: ["Dockerfile"] });
    expect(f.calls[0]?.slice(0, 2)).toEqual(["tirion", "--prompt"]);
    expect(f.calls[1]).toEqual(["git", "status", "--porcelain", "-uall"]);
  });
  test("missing tirion rejects with the typed error, git is never asked", async () => {
    const f = fake({
      end: { kind: "missing-binary", bin: "tirion" },
      ms: 0,
      stdout: "",
      stderr: "",
    });
    const err = await tirionWorker(() => "/wt", { run: f.run })
      .edit(task)
      .catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).cause).toEqual({ kind: "missing-binary", bin: "tirion" });
    expect(f.calls).toHaveLength(1);
  });
  test("a worktree git cannot read rejects instead of claiming no changes", async () => {
    const f = fake({ end: exit(0), ms: 1, stdout: SAMPLE, stderr: "" }, 128);
    await expect(tirionWorker(() => "/wt", { run: f.run }).edit(task)).rejects.toThrow(
      "git status",
    );
  });
});
