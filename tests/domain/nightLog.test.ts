import { describe, expect, test } from "bun:test";
import { nightLogLine, nightLogName, resumePoint } from "../../src/domain/nightLog";

const AT = new Date("2026-12-19T21:04:05.678Z");
const step = { repo: "acme/api", step: "edit", attempt: 2, role: "Worker" };

describe("nightLogLine", () => {
  test("a handoff line has time, repo, step#attempt, role and outcome", () => {
    expect(nightLogLine(AT, { kind: "step", ...step, phase: "started" })).toBe(
      "2026-12-19T21:04:05Z acme/api edit#2 Worker: started",
    );
    expect(
      nightLogLine(AT, { kind: "step", ...step, phase: "done", detail: "changed Dockerfile" }),
    ).toBe("2026-12-19T21:04:05Z acme/api edit#2 Worker: done, changed Dockerfile");
    expect(
      nightLogLine(AT, { kind: "step", ...step, phase: "failed", detail: "tirion exit 1" }),
    ).toBe("2026-12-19T21:04:05Z acme/api edit#2 Worker: FAILED, tirion exit 1");
  });

  test("a step finished before a restart says it was not run again", () => {
    expect(
      nightLogLine(AT, { kind: "step", ...step, phase: "replayed", detail: "changed Dockerfile" }),
    ).toBe(
      "2026-12-19T21:04:05Z acme/api edit#2 Worker: already done before the restart, not run again (changed Dockerfile)",
    );
  });

  test("a retry names the attempt that failed, the bound and the error", () => {
    expect(
      nightLogLine(AT, {
        kind: "retry",
        what: "acme/api gate#1 Warden",
        attempt: 1,
        maxAttempts: 3,
        error: "HTTP 502",
      }),
    ).toBe(
      "2026-12-19T21:04:05Z acme/api gate#1 Warden: attempt 1 of 3 failed (HTTP 502), retrying",
    );
  });

  test("a heartbeat says what is still running and for how long", () => {
    expect(nightLogLine(AT, { kind: "waiting", ...step, sinceMs: 12 * 60_000 + 59_000 })).toBe(
      "2026-12-19T21:04:05Z acme/api edit#2 Worker: still working, 12 min so far",
    );
  });

  test("the resume line names the run, the steps skipped and the step run again", () => {
    expect(
      nightLogLine(AT, {
        kind: "resumed",
        repo: "acme/api",
        runId: "workflow_run_1",
        skipped: 4,
        rerunning: "edit#2",
      }),
    ).toBe(
      "2026-12-19T21:04:05Z acme/api resumed run workflow_run_1: skipped 4 finished steps, re-running edit#2",
    );
    expect(
      nightLogLine(AT, { kind: "resumed", repo: "r", runId: "x", skipped: 1, rerunning: null }),
    ).toBe("2026-12-19T21:04:05Z r resumed run x: skipped 1 finished step, nothing left to re-run");
  });

  test("a night line is free text", () => {
    expect(nightLogLine(AT, { kind: "night", text: "started, target Node 24" })).toBe(
      "2026-12-19T21:04:05Z night: started, target Node 24",
    );
  });

  test("newlines in any text stay on one line", () => {
    expect(nightLogLine(AT, { kind: "night", text: "a\nb\r\nc" })).toBe(
      "2026-12-19T21:04:05Z night: a b c",
    );
  });
});

test("nightLogName is per run date", () => {
  expect(nightLogName(AT)).toBe("night-2026-12-19.log");
});

describe("resumePoint", () => {
  const ok = (nodeId: string, content: unknown = {}) => ({
    nodeId,
    status: "succeeded",
    output: { content },
  });

  test("counts finished passes per step and keeps each step's last output", () => {
    const p = resumePoint(
      [
        ok("start"),
        ok("survey", { n: 1 }),
        ok("edit", { pass: 1 }),
        ok("verify"),
        ok("edit", { pass: 2 }),
      ],
      ["verify"],
      new Set(["survey", "edit", "verify"]),
    );
    expect([...p.passes]).toEqual([
      ["survey", 1],
      ["edit", 2],
      ["verify", 1],
    ]);
    expect(p.outputs.get("edit")).toEqual({ content: { pass: 2 } });
    expect(p.outputs.get("start")).toEqual({ content: {} });
    expect(p.skipped).toBe(4);
    expect(p.rerunning).toBe("verify#2");
  });

  test("a step that did not succeed is neither counted nor kept", () => {
    const p = resumePoint(
      [ok("survey"), { nodeId: "edit", status: "failed" }],
      ["edit"],
      new Set(["survey", "edit"]),
    );
    expect(p.passes.get("edit")).toBeUndefined();
    expect(p.outputs.has("edit")).toBe(false);
    expect(p.skipped).toBe(1);
    expect(p.rerunning).toBe("edit#1");
  });

  test("nothing next: nothing to re-run", () => {
    expect(resumePoint([], [], new Set()).rerunning).toBeNull();
  });
});
