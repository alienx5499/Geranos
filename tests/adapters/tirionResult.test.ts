import { describe, expect, test } from "bun:test";
import type { ProcessResult } from "../../src/adapters/process";
import {
  failureText,
  interpretTirion,
  parseTirionResult,
  permissionLines,
  type TirionError,
} from "../../src/adapters/tirionResult";
import { fixture } from "../support/cycles";

// Hand-written from the documented field names; see tests/fixtures/README.md.
const SAMPLE = fixture("tirion/result.constructed.json");
// Real: written by Tirion 0.4.0.980 when its local model was not running.
const FAILED = fixture("tirion/result.failed.json");
const exit = (code: number): ProcessResult["end"] => ({ kind: "exit", code });

describe("parseTirionResult", () => {
  test("constructed sample", () =>
    expect(parseTirionResult(SAMPLE)).toEqual({
      status: "completed",
      reason: null,
      error: null,
      finalText: expect.stringContaining("node:24-alpine"),
      classification: "success",
      sessionId: null,
      approvalBypass: false,
      vortex: {
        changeStatus: "clean",
        scope: "task_changes",
        findings: 0,
        coverageIncomplete: false,
      },
      usage: expect.objectContaining({ turn: expect.anything() }),
      usd: null,
    }));
  test("real failed result: classification, error and session id", () =>
    expect(parseTirionResult(FAILED)).toEqual({
      status: "failed",
      reason: null,
      error: expect.stringMatching(/^provider request failed:/),
      finalText: "",
      classification: "failure",
      sessionId: "sess_2d496f3bc8a97d7a",
      approvalBypass: false,
      vortex: null,
      usage: expect.objectContaining({ session: expect.anything() }),
      usd: null,
    }));
  test("real 19 Dec result: Tirion's own cost estimate in dollars", () =>
    expect(parseTirionResult(fixture("tirion/result.success.json"))?.usd).toBe(0.215469));
  test("missing fields become null, not guesses", () =>
    expect(parseTirionResult('{"final_text": 3}')).toEqual({
      status: null,
      reason: null,
      error: null,
      finalText: "",
      classification: null,
      sessionId: null,
      approvalBypass: false,
      vortex: null,
      usage: null,
      usd: null,
    }));
  test("a failed run's reason, error and session id", () =>
    expect(
      parseTirionResult(
        '{"outcome":{"status":"failed","reason":"fail_on_ask"},"error":{"message":"denied"},"session_id":"sess_ab12","exit_classification":"permission_fail"}',
      ),
    ).toMatchObject({
      status: "failed",
      reason: "fail_on_ask",
      error: "denied",
      sessionId: "sess_ab12",
      classification: "permission_fail",
    }));
  test("an incomplete run's reason and a plain error string", () =>
    expect(
      parseTirionResult('{"incomplete":{"reason":"step_limit"},"error":"too many steps"}'),
    ).toMatchObject({ reason: "step_limit", error: "too many steps" }));
  test("findings given as a list count their items; partial coverage is kept", () =>
    expect(
      parseTirionResult(
        '{"vortex":{"analysis":{"findings":[{},{}],"change_status":"partial","coverage_incomplete":true}}}',
      )?.vortex,
    ).toEqual({ changeStatus: "partial", scope: null, findings: 2, coverageIncomplete: true }));
  test("vortex without an analysis is no check", () =>
    expect(parseTirionResult('{"vortex":{"phase":"unconfigured"}}')?.vortex).toBeNull());
  test("approval bypass is reported", () =>
    expect(parseTirionResult('{"approval_bypass":true}')?.approvalBypass).toBe(true));
  test("JSON after a log line is still found", () =>
    expect(parseTirionResult(`warn: update available\n${SAMPLE}`)?.status).toBe("completed"));
  test.each(["", "not json", "[1,2]", "null"])("%p is not a result", (s) =>
    expect(parseTirionResult(s)).toBeNull(),
  );
});

describe("interpretTirion", () => {
  test("exit 0 with a success result is ok", () =>
    expect(interpretTirion(exit(0), SAMPLE)).toMatchObject({
      ok: true,
      result: { status: "completed" },
    }));
  test("the result file wins over stdout", () =>
    expect(interpretTirion(exit(0), '{"outcome":{"status":"cut"}}', SAMPLE)).toMatchObject({
      ok: true,
      result: { status: "completed" },
    }));
  test("an unreadable result file falls back to stdout", () =>
    expect(interpretTirion(exit(0), SAMPLE, "")).toMatchObject({ ok: true }));
  test("exit 0 that is not classed success is not trusted", () => {
    const out = interpretTirion(exit(0), '{"exit_classification":"incomplete"}');
    expect(out).toMatchObject({
      ok: false,
      error: { kind: "unsuccessful", classification: "incomplete" },
    });
  });
  test("exit 0 without a classification still counts as success", () =>
    expect(interpretTirion(exit(0), '{"final_text":"done"}').ok).toBe(true));
  test("exit 0 without parsable output is bad output", () =>
    expect(interpretTirion(exit(0), "oops")).toEqual({
      ok: false,
      error: { kind: "bad-output", exitCode: 0 },
    }));
  test("missing binary, timeout and signal pass through", () => {
    for (const end of [
      { kind: "missing-binary", bin: "tirion" },
      { kind: "timeout" },
      { kind: "signal", signal: "SIGKILL" },
    ] as const)
      expect(interpretTirion(end, "")).toEqual({ ok: false, error: end });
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
  test("a failed run keeps the result it wrote", () => {
    const out = interpretTirion(exit(1), "", '{"outcome":{"status":"failed"}}');
    expect(out.ok ? null : out.error).toMatchObject({ result: { status: "failed" } });
  });
});

describe("failureText", () => {
  const failed = (result: string): TirionError => {
    const out = interpretTirion(exit(1), result);
    if (out.ok) throw new Error("expected a failure");
    return out.error;
  };
  test("exit, meaning, classification, reason and error, then the end of stderr", () =>
    expect(
      failureText(
        failed('{"exit_classification":"failure","outcome":{"reason":"mcp"},"error":"boom"}'),
        "starting\n\nerror: no provider is configured\ncause: no key\n",
      ),
    ).toBe(
      "tirion exit 1 (incomplete-or-failed): failure, mcp, boom; stderr: starting | error: no provider is configured | cause: no key",
    ));
  test("only the last stderr lines are kept", () => {
    const text = failureText(
      { kind: "timeout" },
      Array.from({ length: 20 }, (_, i) => `l${i}`).join("\n"),
    );
    expect(text).toStartWith("Geranos stopped tirion after its outer time limit; stderr: l12 |");
    expect(text).toEndWith("| l19");
  });
  test.each([
    [{ kind: "missing-binary", bin: "tirion" }, "tirion is not on PATH"],
    [{ kind: "signal", signal: "SIGKILL" }, "tirion was killed by SIGKILL"],
    [{ kind: "bad-output", exitCode: 0 }, "tirion exited 0 but wrote no result"],
    [failed(""), "tirion exit 1 (incomplete-or-failed)"],
    [failed("{}"), "tirion exit 1 (incomplete-or-failed)"],
  ] as [TirionError, string][])("%o reads %p with no stderr", (e, text) =>
    expect(failureText(e, "")).toBe(text),
  );
  test("an exit-0 run that did not succeed says so", () => {
    const out = interpretTirion(exit(0), '{"exit_classification":"budget_cap"}');
    if (out.ok) throw new Error("expected a failure");
    expect(failureText(out.error, "")).toBe("tirion exited 0 but did not succeed: budget_cap");
  });
});

describe("permissionLines", () => {
  test("keeps only permission records", () =>
    expect(
      permissionLines(
        "tool: shell\n  permission: allowed once MCP(mcp__s__x)\nerror: permission denied\n",
      ),
    ).toEqual(["permission: allowed once MCP(mcp__s__x)"]));
  test("a denied ask did nothing, so it is not kept", () =>
    expect(
      permissionLines(
        "permission: shell · denied once: approval required; network egress needs `--allow-network=<host>`\n",
      ),
    ).toEqual([]));
  test("an allowed ask that only mentions denied is kept", () =>
    expect(permissionLines('permission: allowed once Shell("echo denied")\n')).toEqual([
      'permission: allowed once Shell("echo denied")',
    ]));
  test("none", () => expect(permissionLines("")).toEqual([]));
});
