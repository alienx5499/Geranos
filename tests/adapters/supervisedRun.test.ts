import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  FileSubagentSessionStore,
  InMemoryTraceSink,
  SubagentSupervisor,
} from "@future-agi/omega-core";
import { supervisedRun } from "../../src/adapters/supervisedRun";

const dir = mkdtempSync(join(tmpdir(), "geranos-sup-"));
const store = join(dir, "subagent-sessions.json");
const supervisor = new SubagentSupervisor({ store: new FileSubagentSessionStore(store) });
afterAll(() => {
  supervisor.dispose();
  rmSync(dir, { recursive: true, force: true });
});
const opts = (timeoutMs = 10_000) => ({ cwd: dir, timeoutMs });
const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

describe("supervisedRun", () => {
  test("output and exit code come back; the session is kept in the store", async () => {
    const trace = new InMemoryTraceSink();
    const run = supervisedRun({ supervisor, trace });
    const p = await run(["/bin/sh", "-c", "echo out; echo err >&2; exit 3"], opts());
    expect(p.end).toEqual({ kind: "exit", code: 3 });
    expect(p.stdout).toBe("out\n");
    expect(p.stderr).toContain("err\n");
    const sessions = await new FileSubagentSessionStore(store).list();
    expect(sessions.at(-1)?.status).toBe("failed");
    const kinds = trace.events.map((e) => e.kind);
    expect(kinds).toContain("subagent.started");
    expect(JSON.stringify(trace.events)).not.toContain(dir);
  });

  test("a short command comes back as soon as it ends, not on the parent watch's next tick", async () => {
    const run = supervisedRun({ supervisor });
    const p = await run(["/bin/sh", "-c", "sleep 0.05; echo done"], opts());
    expect(p.stdout).toBe("done\n");
    expect(p.ms).toBeLessThan(600);
  });

  test("the command sees only the env it is given, not Geranos's secrets", async () => {
    process.env.GERANOS_TEST_SECRET = "s3cret";
    const run = supervisedRun({ supervisor, env: { TIRION_X: "1" } });
    const p = await run(["/bin/sh", "-c", 'echo "[$GERANOS_TEST_SECRET][$TIRION_X][$EXTRA]"'], {
      ...opts(),
      env: { EXTRA: "e" },
    });
    delete process.env.GERANOS_TEST_SECRET;
    expect(p.stdout).toBe("[][1][e]\n");
  });

  test("a clean env replaces the base env whole, so nothing beyond it reaches the command", async () => {
    const run = supervisedRun({ supervisor, env: { TIRION_TRUST_MCP: "1", NPM_TOKEN: "t" } });
    const p = await run(["/bin/sh", "-c", 'echo "[$TIRION_TRUST_MCP][$NPM_TOKEN][$ONLY]"'], {
      ...opts(),
      cleanEnv: { ONLY: "o" },
    });
    expect(p.stdout).toBe("[][][o]\n");
  });

  test("a missing binary and a timeout are told apart", async () => {
    const run = supervisedRun({ supervisor });
    expect((await run(["no-such-geranos-bin"], opts())).end).toEqual({
      kind: "missing-binary",
      bin: "no-such-geranos-bin",
    });
    expect((await run(["/bin/sleep", "5"], opts(300))).end).toEqual({ kind: "timeout" });
  });

  test("when the parent dies by SIGKILL, the command and its children die with it", async () => {
    const parent = Bun.spawn(["/bin/sleep", "60"]);
    const marker = `geranos-orphan-${process.pid}-${Date.now()}`;
    const run = supervisedRun({ supervisor, parentPid: parent.pid });
    const pending = run(["/bin/bash", "-c", `exec -a ${marker} sleep 60 & wait`], opts(60_000));
    let child: number | undefined;
    for (let i = 0; i < 50 && child === undefined; i++) {
      await Bun.sleep(100);
      const ps = Bun.spawnSync(["pgrep", "-f", marker]).stdout.toString().trim();
      child = ps ? Number(ps.split("\n")[0]) : undefined;
    }
    expect(child).toBeDefined();
    parent.kill("SIGKILL");
    const p = await pending;
    expect(p.end.kind).toBe("exit");
    expect(alive(child ?? 0)).toBe(false);
  }, 15_000);
});
