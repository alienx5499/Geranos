import { describe, expect, test } from "bun:test";
import { tmpdir } from "node:os";
import { runProcess } from "../../src/adapters/process";

const cwd = tmpdir();
const sh = (script: string, timeoutMs = 5000, env?: Record<string, string>) =>
  runProcess(["sh", "-c", script], { cwd, timeoutMs, env });

describe("runProcess", () => {
  test("exit code, stdout and stderr", async () => {
    const r = await sh("echo out; echo err >&2; exit 3");
    expect(r.end).toEqual({ kind: "exit", code: 3 });
    expect([r.stdout, r.stderr]).toEqual(["out\n", "err\n"]);
    expect(r.ms).toBeGreaterThanOrEqual(0);
  });
  test("extra env reaches the child", async () =>
    expect((await sh("echo $GERANOS_X", 5000, { GERANOS_X: "on" })).stdout).toBe("on\n"));
  test("timeout kills the whole process group, grandchildren too", async () => {
    const marker = `geranos-orphan-${process.pid}`;
    const r = await sh(`sh -c 'sleep 30; echo ${marker}' & sleep 30`, 200);
    expect(r.end).toEqual({ kind: "timeout" });
    expect(r.ms).toBeLessThan(5000);
    const left = Bun.spawnSync(["pgrep", "-f", marker]).stdout.toString();
    expect(left).toBe("");
  });
  test("a missing binary is a typed result, not a throw", async () =>
    expect((await runProcess(["geranos-no-such-bin"], { cwd, timeoutMs: 1000 })).end).toEqual({
      kind: "missing-binary",
      bin: "geranos-no-such-bin",
    }));
  test("killed by a signal", async () =>
    expect((await sh("kill -SEGV $$")).end).toEqual({ kind: "signal", signal: "SIGSEGV" }));
});
