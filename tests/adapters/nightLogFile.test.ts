import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { nightLogFile } from "../../src/adapters/nightLogFile";

const dir = mkdtempSync(join(tmpdir(), "geranos-log-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** A clock the test moves, and the heartbeat tick the test fires by hand. */
function setup(name: string) {
  let now = Date.parse("2026-12-19T21:00:00Z");
  let tick: (() => void) | undefined;
  let stopped = false;
  const path = join(dir, name, "night.log");
  const log = nightLogFile(path, {
    now: () => new Date(now),
    heartbeatMs: 5 * 60_000,
    every: (ms, fn) => {
      expect(ms).toBe(5 * 60_000);
      tick = fn;
      return () => {
        stopped = true;
      };
    },
  });
  return {
    log,
    path,
    advance: (ms: number) => {
      now += ms;
    },
    tick: () => tick?.(),
    stopped: () => stopped,
    read: () => readFileSync(path, "utf8"),
  };
}

const edit = { repo: "acme/api", step: "edit", attempt: 1, role: "Worker" };

test("each event is one stamped line, appended in order, the directory made as needed", async () => {
  const s = setup("order");
  await s.log.record({ kind: "night", text: "started" });
  s.advance(1000);
  await s.log.record({ kind: "step", ...edit, phase: "started" });
  await s.log.close();
  expect(s.read()).toBe(
    "2026-12-19T21:00:00Z night: started\n2026-12-19T21:00:01Z acme/api edit#1 Worker: started\n",
  );
});

test("a heartbeat line for each step still running, none once it ends", async () => {
  const s = setup("beat");
  await s.log.record({ kind: "step", ...edit, phase: "started" });
  s.advance(5 * 60_000);
  s.tick();
  s.advance(5 * 60_000);
  s.tick();
  await s.log.record({ kind: "step", ...edit, phase: "done", detail: "changed Dockerfile" });
  s.tick();
  await s.log.close();
  expect(s.stopped()).toBe(true);
  expect(s.read().split("\n").slice(1, 3)).toEqual([
    "2026-12-19T21:05:00Z acme/api edit#1 Worker: still working, 5 min so far",
    "2026-12-19T21:10:00Z acme/api edit#1 Worker: still working, 10 min so far",
  ]);
  expect(s.read().trim().split("\n")).toHaveLength(4);
});

test("a failed or replayed step stops its heartbeat too; repos beat apart", async () => {
  const s = setup("apart");
  const web = { ...edit, repo: "acme/web" };
  await s.log.record({ kind: "step", ...edit, phase: "started" });
  await s.log.record({ kind: "step", ...web, phase: "started" });
  await s.log.record({ kind: "step", ...edit, phase: "failed", detail: "exit 1" });
  s.tick();
  await s.log.record({ kind: "step", ...web, phase: "replayed", detail: "x" });
  s.tick();
  await s.log.close();
  const beats = s
    .read()
    .split("\n")
    .filter((l) => l.includes("still working"));
  expect(beats).toEqual([
    "2026-12-19T21:00:00Z acme/web edit#1 Worker: still working, 0 min so far",
  ]);
});

test("the real timer does not keep the process alive and stops on close", async () => {
  const log = nightLogFile(join(dir, "real", "night.log"), { heartbeatMs: 10 });
  await log.record({ kind: "step", ...edit, phase: "started" });
  await Bun.sleep(35);
  await log.close();
  const n = readFileSync(join(dir, "real", "night.log"), "utf8").split("still working").length;
  await Bun.sleep(30);
  expect(readFileSync(join(dir, "real", "night.log"), "utf8").split("still working").length).toBe(
    n,
  );
  expect(n).toBeGreaterThan(1);
});
