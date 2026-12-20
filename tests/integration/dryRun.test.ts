import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RunProcess } from "../../src/adapters/process";
import { type NightOptions, runNight } from "../../src/night";
import { cycles, TODAY } from "../support/cycles";

const dir = mkdtempSync(join(tmpdir(), "geranos-dry-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

// fnm, the package manager and the tests all "pass" without running anything.
const green: RunProcess = async () => ({
  end: { kind: "exit", code: 0 },
  ms: 1,
  stdout: "",
  stderr: "",
});

async function night(
  env: Record<string, string>,
  fetch?: typeof globalThis.fetch,
  o: { run?: RunProcess; has?: (bin: string) => boolean; extra?: Partial<NightOptions> } = {},
) {
  const root = mkdtempSync(join(dir, "repo-"));
  writeFileSync(join(root, "Dockerfile"), "FROM node:20-alpine\n");
  writeFileSync(join(root, "package.json"), '{"scripts":{"test":"node -e 0"}}');
  return runNight({
    root,
    repo: "acme/api",
    mode: "dry-run",
    env,
    ledgerPath: join(root, "ledger.jsonl"),
    runsDir: join(root, "runs"),
    today: TODAY,
    cycles: { fetch: async () => cycles },
    run: o.run ?? green,
    runAgent: o.run,
    has: o.has ?? (() => false),
    fetch,
    ...o.extra,
  });
}

describe("dry-run night", () => {
  test("no Tirion, no token: stubs are named, the gate has no result, nothing merges", async () => {
    const r = await night({});
    expect(r.stubs).toEqual([
      "Worker: tirion is not on PATH, so the stub Worker changes nothing",
      "Sonar: SONAR_TOKEN is not set, so the stub reports no issues and no gate result",
    ]);
    expect(r.reports.map((x) => x.outcome)).toEqual(["gate-blocked"]);
    expect(r.decisions).toEqual([
      "acme/api survey#1 Surveyor: 1 dead pins, target Node 24",
      "acme/api edit#1 Worker: changed .github/workflows/sonarqube.yml, sonar-project.properties",
      "acme/api verify#1 Verifier: tests passed",
      "acme/api open-pr#1 Warden: PR dry-run://your-fork-owner/api/pull/1",
      "acme/api gate#1 Warden: SonarQube has not analysed PR 1 yet (waited 0 min); fixed 0, introduced 0, unchanged 0; nothing to hand back",
      "acme/api report#1 Scribe: gate-blocked",
    ]);
    // host git runs as SAFE_GIT with literal pathspecs; name the command, not its guard flags
    const gitless = (argv: string[]) =>
      argv[0] === "git"
        ? ["git", ...argv.slice(5).filter((a) => a !== "--literal-pathspecs")]
        : argv;
    expect(r.github.map((c) => gitless(c.argv).slice(0, 3).join(" "))).toEqual([
      "gh repo fork",
      "gh secret set",
      "sonarcloud import your-sonar-organization_api",
      "git checkout -B",
      "git add -A",
      "git commit --allow-empty",
      "git push --force",
      "git rev-parse HEAD",
      "gh pr list",
      "gh pr create",
      "gh label create",
      "gh label create",
      "gh api -X",
      "gh pr comment",
      "gh label create",
      "gh label create",
      "gh label create",
      "gh api -X",
    ]);
  });

  test("the Scribe files the morning report as Markdown, HTML and JSON from the same run", async () => {
    const r = await night({});
    expect(r.morning.map((p) => p.split("/").slice(-2).join("/"))).toEqual([
      "runs/2026-12-18.md",
      "runs/2026-12-18.html",
      "runs/2026-12-18.json",
    ]);
    const [md, html, json] = r.morning.map((p) => readFileSync(p, "utf8"));
    const report = JSON.parse(json!);
    expect(report.counts).toEqual({
      repos: 1,
      merged: 0,
      blocked: 1,
      nothingToDo: 0,
      unfinished: 0,
    });
    expect(report.gateBlocked).toEqual([
      { repo: "acme/api", reason: "SonarQube has not analysed PR 1 yet (waited 0 min)" },
    ]);
    for (const text of [
      "Node 20 has been dead 232 days",
      "Stand-in: Worker: tirion is not on PATH, so the stub Worker changes nothing",
      "acme/api: the Worker changed none of the files for 1 planned pin move (Dockerfile)",
    ]) {
      expect(md).toContain(text);
      expect(html).toContain(text);
    }
    expect(html).toContain('<span class="stamp bad">Gate NONE</span>');
  });

  test("with a token the Sonar adapter is read and an OK gate reaches merge, which a dry run only records", async () => {
    const gets: string[] = [];
    const fetch = (async (url: string) => {
      gets.push(new URL(url).pathname);
      const body = url.includes("project_status")
        ? { projectStatus: { status: "OK", conditions: [] } }
        : url.includes("project_pull_requests")
          ? { pullRequests: [{ key: "1", analysisDate: "2026-12-18T02:00:00+0000" }] }
          : { issues: [], total: 0 };
      return new Response(JSON.stringify(body));
    }) as unknown as typeof globalThis.fetch;
    const r = await night(
      { SONAR_TOKEN: "t", SONAR_ORGANIZATION: "night", GITHUB_FORK_OWNER: "me" },
      fetch,
    );
    expect(r.stubs).toEqual(["Worker: tirion is not on PATH, so the stub Worker changes nothing"]);
    expect(new Set(gets)).toEqual(
      new Set([
        "/api/project_pull_requests/list",
        "/api/issues/search",
        "/api/qualitygates/project_status",
      ]),
    );
    expect(r.decisions.slice(-3)).toEqual([
      "acme/api gate#1 Warden: gate OK; fixed 0, introduced 0, unchanged 0",
      "acme/api merge#1 Warden: not merged (dry run: merge recorded, not sent)",
      "acme/api report#1 Scribe: merge-refused",
    ]);
    expect(r.github.at(-1)?.argv).toEqual([
      "gh",
      "pr",
      "merge",
      "dry-run://me/api/pull/1",
      "--squash",
    ]);
  });

  test("a failed Worker leaves its reason in the ledger, the decisions and the report", async () => {
    const resultFiles: string[] = [];
    const run: RunProcess = async (argv) => {
      if (argv[0] !== "tirion") return green(argv, { cwd: "", timeoutMs: 1 });
      resultFiles.push(argv[argv.indexOf("--result-file") + 1] ?? "");
      return {
        end: { kind: "exit", code: 1 },
        ms: 1,
        stdout: "",
        stderr: "error: key plain-secret-value-1 rejected\nnext: run tirion auth login\n",
      };
    };
    const r = await night({ PROVIDER_API_KEY: "plain-secret-value-1" }, undefined, {
      run,
      has: (bin) => bin === "tirion",
    });
    // one result file per pass, under the runs folder, never in the worktree
    expect(resultFiles).toHaveLength(1);
    expect(resultFiles[0]).toMatch(/\/runs\/tirion\/geranos-[0-9a-f]{16}\.json$/);
    const why =
      "tirion: tirion exit 1 (incomplete-or-failed); stderr: error: key [redacted] rejected | next: run tirion auth login";
    expect(r.run.jobs).toEqual([{ repo: "acme/api", status: "failed" }]);
    expect(r.decisions.at(-1)).toBe(`acme/api edit#1 Worker: FAILED: ${why}`);
    const [md, html] = r.morning.map((p) => readFileSync(p, "utf8"));
    const line = `acme/api: the run stopped before the report; last step recorded: edit#1 failed, because: ${why}`;
    expect(md).toContain(line);
    expect(md).toContain(`- Stopped because: ${why}`);
    expect(html).toContain("because: tirion: tirion exit 1");
  });

  test("past the night's end time the repo is not started and the night ends cleanly", async () => {
    const clock = { now: () => 10, sleep: async () => {} };
    const r = await night({}, undefined, { extra: { hours: 1, untilMs: 10, clock } });
    expect(r.run.jobs).toEqual([]);
    expect(readFileSync(r.omega.nightLog, "utf8")).toContain(
      "the night's end time has passed: no new repo starts",
    );
  });

  test("with hours, the open PR's gate is re-read on the clock until the window closes", async () => {
    let t = 0;
    const clock = {
      now: () => t,
      sleep: async (ms: number) => {
        t += ms;
      },
    };
    const r = await night({}, undefined, { extra: { hours: 1, recheckMs: 20 * 60_000, clock } });
    // two rounds at 20 and 40 min, then the slot is held to the full hour
    expect(t).toBe(60 * 60_000);
    const gates = readFileSync(join(r.omega.nightLog, "..", "..", "ledger.jsonl"), "utf8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l))
      .filter((e) => e.step === "gate" && e.phase === "done");
    expect(gates.map((e) => e.attempt)).toEqual([1, 2, 3]);
    const log = readFileSync(r.omega.nightLog, "utf8");
    expect(log).toContain("1 h window closed after 2 re-check rounds");
    expect(r.morning).toHaveLength(3);
  });

  test("live mode refuses to start on stubs", async () => {
    const root = mkdtempSync(join(dir, "live-"));
    await expect(
      runNight({
        root,
        repo: "acme/api",
        mode: "live",
        env: {},
        ledgerPath: join(root, "l.jsonl"),
        runsDir: join(root, "runs"),
        has: () => false,
      }),
    ).rejects.toThrow("live mode needs");
  });
});
