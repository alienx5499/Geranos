import { describe, expect, test } from "bun:test";
import { sha256 } from "../../src/adapters/sha256";
import { runCrew } from "../../src/application/crew";
import { indexLedger, jobKey, type LedgerEntry } from "../../src/domain/ledger";
import { DEAD_DOCKERFILE, type FakeScript, fakeCrew, memoryLedger } from "../support/crewFakes";

const A = "acme/api";
const B = "acme/web";
const night = (repos: string[]) => ({ repos, target: 24 });
const crew = (script: FakeScript, entries: LedgerEntry[] = []) => {
  const ledger = memoryLedger(entries);
  return { ledger, ...fakeCrew(script, ledger) };
};

describe("runCrew", () => {
  test("happy path: every role runs once, in handoff order, and the job merges", async () => {
    const c = crew({ files: { [A]: DEAD_DOCKERFILE } });
    const run = await runCrew(c.deps, night([A]));
    expect(run.jobs).toEqual([{ repo: A, status: "succeeded" }]);
    expect(c.calls).toEqual([
      `${A}:edit`,
      `${A}:verify`,
      `${A}:open-pr`,
      `${A}:gate`,
      `${A}:merge`,
      `${A}:report`,
    ]);
    expect(c.edits[0]).toMatchObject({
      attempt: 1,
      key: jobKey(sha256, A, 24, "edit"),
      failing: [],
      issues: [],
      target: 24,
      setup: [".github/workflows/sonarqube.yml", "sonar-project.properties"],
    });
    expect(c.opened[0]?.setup).toEqual(c.edits[0]?.setup);
    expect(c.edits[0]?.edits.map((e) => e.replacement)).toEqual(["node:24-alpine"]);
    expect(c.opened[0]?.edits.map((e) => e.replacement)).toEqual(["node:24-alpine"]);
    expect(c.reports).toEqual([
      {
        repo: A,
        target: 24,
        outcome: "merged",
        deadPins: 1,
        attempts: 1,
        failing: [],
        pr: `${A}#1`,
      },
    ]);
  });

  test("a lockfile the test run refreshed is committed with the edit", async () => {
    const c = crew({ files: { [A]: DEAD_DOCKERFILE }, relocked: { [A]: "package-lock.json" } });
    await runCrew(c.deps, night([A]));
    expect(c.opened[0]?.files).toEqual(["Dockerfile", "package-lock.json"]);
  });

  test("Verifier fail hands the failing test names back to Worker", async () => {
    const c = crew({ files: { [A]: DEAD_DOCKERFILE }, verifyFails: { [A]: 1 } });
    await runCrew(c.deps, night([A]));
    expect(c.edits.map((e) => [e.attempt, e.failing])).toEqual([
      [1, []],
      [2, ["test 1 on node 24"]],
    ]);
    // each fix pass is its own ledger key, so Tirion gets a fresh session per pass
    expect(c.edits.map((e) => e.key)).toEqual([
      jobKey(sha256, A, 24, "edit", 1),
      jobKey(sha256, A, 24, "edit", 2),
    ]);
    expect(c.reports[0]).toMatchObject({ outcome: "merged", attempts: 2 });
  });

  test("after 2 fix loops the crew stops, opens no PR and records the failure", async () => {
    const c = crew({ files: { [A]: DEAD_DOCKERFILE }, verifyFails: { [A]: 9 } });
    const run = await runCrew(c.deps, night([A]));
    expect(run.jobs[0]?.status).toBe("succeeded");
    expect(c.calls.filter((x) => x.endsWith(":verify"))).toHaveLength(3);
    expect(c.calls).not.toContain(`${A}:open-pr`);
    expect(c.reports[0]).toMatchObject({
      outcome: "tests-failed",
      attempts: 3,
      failing: ["test 3 on node 24"],
      pr: null,
    });
  });

  test("a red gate blocks the merge", async () => {
    const c = crew({ files: { [A]: DEAD_DOCKERFILE }, gate: { [A]: false } });
    await runCrew(c.deps, night([A]));
    expect(c.calls).not.toContain(`${A}:merge`);
    expect(c.reports[0]?.outcome).toBe("gate-blocked");
  });

  test("a red gate hands the new issues back to Worker, then merges on OK", async () => {
    const c = crew({ files: { [A]: DEAD_DOCKERFILE }, gateFails: { [A]: 1 } });
    await runCrew(c.deps, night([A]));
    expect(c.calls).toEqual([
      `${A}:edit`,
      `${A}:verify`,
      `${A}:open-pr`,
      `${A}:gate`,
      `${A}:edit`,
      `${A}:verify`,
      `${A}:open-pr`,
      `${A}:gate`,
      `${A}:merge`,
      `${A}:report`,
    ]);
    expect(c.edits.map((e) => [e.attempt, e.issues])).toEqual([
      [1, []],
      [2, ["AX-1 typescript:S1854 at src/a.ts:1: Remove this useless assignment."]],
    ]);
    expect(c.reports[0]).toMatchObject({ outcome: "merged", attempts: 2 });
  });

  test("the fix-pass push carries the red gate it answers; the first push carries none", async () => {
    const c = crew({ files: { [A]: DEAD_DOCKERFILE }, gateFails: { [A]: 1 } });
    await runCrew(c.deps, night([A]));
    expect(c.opened.map((o) => o.fixing?.trail.introduced.map((i) => i.key))).toEqual([
      undefined,
      ["AX-1"],
    ]);
  });

  test("gate hand-backs stop after 2 fix passes and nothing merges", async () => {
    const c = crew({ files: { [A]: DEAD_DOCKERFILE }, gateFails: { [A]: 9 } });
    await runCrew(c.deps, night([A]));
    expect(c.calls.filter((x) => x.endsWith(":gate"))).toHaveLength(3);
    expect(c.calls).not.toContain(`${A}:merge`);
    expect(c.reports[0]).toMatchObject({ outcome: "gate-blocked", attempts: 3 });
  });

  test("the ledger keeps each gate decision with its reason and trail", async () => {
    const c = crew({ files: { [A]: DEAD_DOCKERFILE }, gateFails: { [A]: 1 } });
    await runCrew(c.deps, night([A]));
    const gates = c.ledger.entries.filter((e) => e.step === "gate" && e.phase === "done");
    expect(gates.map((e) => (e.output as { content: { passed: boolean } }).content.passed)).toEqual(
      [false, true],
    );
    expect(JSON.stringify(gates[0]?.output)).toContain("AX-1");
  });

  test("Warden refusing the merge is reported as merge-refused", async () => {
    const c = crew({ files: { [A]: DEAD_DOCKERFILE } });
    c.deps.warden.merge = async () => ({ merged: false, reason: "gate is ERROR at merge time" });
    await runCrew(c.deps, night([A]));
    expect(c.reports[0]?.outcome).toBe("merge-refused");
  });

  test("no dead pins: straight to the report", async () => {
    const c = crew({ files: { [A]: { ".nvmrc": "22\n" } } });
    await runCrew(c.deps, night([A]));
    expect(c.calls).toEqual([`${A}:report`]);
    expect(c.reports[0]).toMatchObject({ outcome: "nothing-to-do", deadPins: 0, attempts: 0 });
  });

  test("every ledger step is written started then done, once per key", async () => {
    const c = crew({ files: { [A]: DEAD_DOCKERFILE }, verifyFails: { [A]: 1 } });
    await runCrew(c.deps, night([A]));
    const done = c.ledger.entries.filter((e) => e.phase === "done");
    expect(done.map((e) => `${e.step}#${e.attempt}`)).toEqual([
      "survey#1",
      "edit#1",
      "verify#1",
      "edit#2",
      "verify#2",
      "open-pr#1",
      "gate#1",
      "merge#1",
      "report#1",
    ]);
    expect(new Set(done.map((e) => e.key)).size).toBe(done.length);
    for (const d of done) {
      const i = c.ledger.entries.indexOf(d);
      expect(
        c.ledger.entries.slice(0, i).some((e) => e.key === d.key && e.phase === "started"),
      ).toBe(true);
    }
  });

  test("restart skips done keys and reports the resume counts", async () => {
    const first = crew({ files: { [A]: DEAD_DOCKERFILE } });
    await runCrew(first.deps, night([A]));
    const keep = first.ledger.entries.filter((e) => e.step === "survey" || e.step === "edit");
    const cut = first.ledger.entries.find((e) => e.step === "verify" && e.phase === "started");
    const second = crew({ files: { [A]: DEAD_DOCKERFILE } }, [...keep, cut!]);
    const run = await runCrew(second.deps, night([A]));
    expect(run.resume).toEqual({ skipped: 2, rerun: 1 });
    expect(second.calls).toEqual([
      `${A}:verify`,
      `${A}:open-pr`,
      `${A}:gate`,
      `${A}:merge`,
      `${A}:report`,
    ]);
  });

  test("a finished job is not run again", async () => {
    const c = crew({ files: { [A]: DEAD_DOCKERFILE } });
    await runCrew(c.deps, night([A]));
    const again = crew({ files: { [A]: DEAD_DOCKERFILE } }, [...c.ledger.entries]);
    await runCrew(again.deps, night([A]));
    expect(again.calls).toEqual([]);
  });

  test("repos run side by side, each with its own keys", async () => {
    const c = crew({ files: { [A]: DEAD_DOCKERFILE, [B]: { ".nvmrc": "v16\n" } } });
    const run = await runCrew(c.deps, night([A, B]));
    expect(run.jobs).toEqual([
      { repo: A, status: "succeeded" },
      { repo: B, status: "succeeded" },
    ]);
    const index = indexLedger(c.ledger.entries);
    expect(index.get(jobKey(sha256, A, 24, "report"))?.done).toBe(true);
    expect(index.get(jobKey(sha256, B, 24, "report"))?.done).toBe(true);
  });

  test("a role that throws fails the job and writes why; the key is not done", async () => {
    const c = crew({
      files: { [A]: DEAD_DOCKERFILE },
      beforeCall: (call) => {
        if (call.endsWith(":verify")) throw new Error("runner crashed");
      },
    });
    const run = await runCrew(c.deps, night([A]));
    expect(run.jobs).toEqual([{ repo: A, status: "failed" }]);
    const verify = c.ledger.entries.filter((e) => e.step === "verify");
    expect(verify.map((e) => [e.phase, e.error])).toEqual([
      ["started", undefined],
      ["failed", "runner crashed"],
    ]);
    expect(verify[1]?.key).toBe(jobKey(sha256, A, 24, "verify"));
    expect(indexLedger(c.ledger.entries).get(verify[1]?.key ?? "")?.done).toBe(false);
  });

  test("a restart runs a failed step again", async () => {
    let fail = true;
    const c = crew({
      files: { [A]: DEAD_DOCKERFILE },
      beforeCall: (call) => {
        if (fail && call.endsWith(":edit")) throw new Error("tirion: exit 75");
      },
    });
    await runCrew(c.deps, night([A]));
    fail = false;
    const again = fakeCrew({ files: { [A]: DEAD_DOCKERFILE } }, c.ledger);
    const run = await runCrew(again.deps, night([A]));
    expect(run.jobs[0]?.status).toBe("succeeded");
    expect(again.calls[0]).toBe(`${A}:edit`);
  });

  test("a pulled plug writes no failed entry: a dead process writes nothing", async () => {
    const plug = new AbortController();
    const c = crew({
      files: { [A]: DEAD_DOCKERFILE },
      beforeCall: (call) => {
        if (!call.endsWith(":verify")) return;
        plug.abort();
        throw new Error("plug pulled");
      },
    });
    await runCrew(c.deps, { ...night([A]), signal: plug.signal });
    expect(c.ledger.entries.filter((e) => e.phase === "failed")).toEqual([]);
  });

  test("a repo that already runs SonarQube gets no setup files", async () => {
    const c = crew({
      files: { [A]: { ...DEAD_DOCKERFILE, "sonar-project.properties": "sonar.projectKey=x\n" } },
    });
    await runCrew(c.deps, night([A]));
    expect(c.edits[0]?.setup).toEqual([]);
  });

  test("Surveyor target must match the night's target", async () => {
    const c = crew({ files: { [A]: DEAD_DOCKERFILE } });
    const run = await runCrew(c.deps, { repos: [A], target: 22 });
    expect(run.jobs[0]?.status).toBe("failed");
    expect(c.calls).toEqual([]);
  });
});
