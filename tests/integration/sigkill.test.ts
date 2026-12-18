import { afterAll, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { indexLedger, type LedgerEntry } from "../../src/domain/ledger";
import { nightLogName } from "../../src/domain/nightLog";
import { TODAY } from "../support/cycles";

const dir = mkdtempSync(join(tmpdir(), "geranos-sigkill-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const marker = `geranos-fake-tirion-${process.pid}`;
const hang = join(dir, "hang");

// Tirion as the night sees it: while `hang` exists it works "forever" (a child that outlives a plain kill
// of its parent); otherwise it moves the pin and writes a success result.
const FAKE_TIRION = `#!/bin/bash
out=""; while [ $# -gt 0 ]; do [ "$1" = "--result-file" ] && out="$2"; shift; done
if [ -e "${hang}" ]; then (exec -a ${marker} sleep 300) & wait; exit 1; fi
sed -i '' 's/node:20-alpine/node:24-alpine/' Dockerfile
printf '%s' '{"outcome":{"status":"completed"},"exit_classification":"success","final_text":"done"}' > "$out"
`;

const sh = (cmd: string[], cwd = dir) => {
  const r = Bun.spawnSync(cmd, { cwd });
  if (r.exitCode !== 0) throw new Error(`${cmd.join(" ")}: ${r.stderr}`);
  return r.stdout.toString();
};
const fakeTirionPids = () =>
  Bun.spawnSync(["pgrep", "-f", marker]).stdout.toString().trim().split("\n").filter(Boolean);

test("kill -9 mid-edit leaves no Tirion behind; the restart resumes the Omega run and redoes nothing", async () => {
  const repo = join(dir, "repo");
  const bin = join(dir, "bin");
  sh(["mkdir", "-p", repo, bin]);
  writeFileSync(join(bin, "tirion"), FAKE_TIRION);
  chmodSync(join(bin, "tirion"), 0o755);
  writeFileSync(join(repo, "Dockerfile"), "FROM node:20-alpine\n");
  writeFileSync(join(repo, "package.json"), '{"scripts":{"test":"node -e 0"}}');
  writeFileSync(join(repo, "sonar-project.properties"), "sonar.organization=x\n");
  sh(["git", "init", "-q"], repo);
  sh(["git", "-c", "user.email=t@t", "-c", "user.name=t", "add", "-A"], repo);
  sh(["git", "-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "init"], repo);
  const ledger = join(dir, "ledger.jsonl");
  const runs = join(dir, "runs");
  const night = () =>
    Bun.spawn(["bun", join(import.meta.dir, "../support/nightProcess.ts"), repo, ledger, runs], {
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
      stdout: "pipe",
      stderr: "pipe",
    });

  writeFileSync(hang, "");
  const first = night();
  for (let i = 0; i < 100 && fakeTirionPids().length === 0; i++) await Bun.sleep(100);
  expect(fakeTirionPids()).toHaveLength(1);
  first.kill("SIGKILL");
  await first.exited;
  // the watcher polls once a second
  for (let i = 0; i < 40 && fakeTirionPids().length > 0; i++) await Bun.sleep(100);
  expect(fakeTirionPids()).toEqual([]);

  rmSync(hang);
  const second = night();
  expect(await second.exited).toBe(0);
  expect(await new Response(second.stdout).text()).toBe("acme/api succeeded\n");

  const log = readFileSync(join(runs, nightLogName(TODAY)), "utf8");
  expect(log).toMatch(
    /acme\/api resumed run workflow_run_[\w-]+: skipped 1 finished step, re-running edit#1/,
  );
  expect(log).toContain("1 Worker sessions left by a killed run marked failed");
  const entries = readFileSync(ledger, "utf8")
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l) as LedgerEntry);
  const done = entries.filter((e) => e.phase === "done").map((e) => e.key);
  expect(new Set(done).size).toBe(done.length);
  expect([...indexLedger(entries).values()].every((s) => s.done)).toBe(true);
  expect(existsSync(join(runs, "workflow-runs.json"))).toBe(true);
}, 30_000);
