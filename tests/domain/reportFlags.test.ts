import { describe, expect, test } from "bun:test";
import { buildMorningReport } from "../../src/domain/morningReport";
import { repoFacts } from "../../src/domain/reportText";
import { at, night, pin } from "../support/morning";

const api = at("acme/api");

describe("report flags", () => {
  test("a failed step says why the job stopped, in the would-not-trust line", () => {
    const r = buildMorningReport(
      night({
        entries: [
          api.done("survey", {
            target: 24,
            deadPins: 1,
            pins: [pin("Dockerfile", 1, "node:20", 20, "node:24")],
          }),
          api.started("edit"),
          {
            ...api.started("edit"),
            phase: "failed",
            error: "tirion: tirion exit 1 (incomplete-or-failed)",
          },
        ],
      }),
    );
    expect(r.repos[0]?.failure).toBe("tirion: tirion exit 1 (incomplete-or-failed)");
    expect(r.untrusted).toContain(
      "acme/api: the run stopped before the report; last step recorded: edit#1 failed, because: tirion: tirion exit 1 (incomplete-or-failed)",
    );
  });

  test("a failure that a later run got past is not the reason it stopped", () => {
    const failed = { ...api.started("edit"), phase: "failed" as const, error: "exit 75" };
    const r = buildMorningReport(night({ entries: [failed, api.started("edit")] }));
    expect(r.repos[0]?.failure).toBeNull();
    const noReason = buildMorningReport(night({ entries: [{ ...failed, error: undefined }] }));
    expect(noReason.repos[0]?.failure).toBe("no reason recorded");
  });

  test("Tirion's own SonarQube check: findings are caught, an unverified check is not trusted", () => {
    const check = (changeStatus: string, findings: number, coverageIncomplete = false) => ({
      changeStatus,
      scope: "task_changes",
      findings,
      coverageIncomplete,
    });
    const r = buildMorningReport(
      night({
        entries: [
          api.done("edit", {
            changed: [],
            vortex: check("findings", 2),
            asks: ["permission: allowed MCP(x)"],
          }),
          api.done("edit", { changed: [], vortex: check("stale", 0) }, 2),
          api.done("edit", { changed: [], vortex: check("clean", 0, true) }, 3),
          api.done("edit", { changed: [], vortex: check("clean", 0) }, 4),
          api.done("edit", { changed: [], vortex: null }, 5),
        ],
      }),
    );
    expect(r.repos[0]?.vortex.map((v) => v.attempt)).toEqual([1, 2, 3, 4]);
    expect(r.caught).toEqual([
      "acme/api: Tirion's own SonarQube check found 2 findings on Worker pass 1",
    ]);
    const vortexLines = r.untrusted.filter((l) => l.includes("could not vouch"));
    expect(vortexLines).toEqual([
      "acme/api: Tirion's own SonarQube check could not vouch for Worker pass 2 (status stale)",
      "acme/api: Tirion's own SonarQube check could not vouch for Worker pass 3 (status clean, coverage incomplete)",
    ]);
    expect(r.untrusted).toContain(
      "acme/api: Tirion was allowed 1 request with nobody there to approve: permission: allowed MCP(x)",
    );
  });

  test("a check with no status or findings count reads as unknown", () => {
    const r = buildMorningReport(
      night({
        entries: [
          api.done("edit", {
            changed: [],
            vortex: { changeStatus: null, scope: null, findings: null, coverageIncomplete: false },
            asks: ["a", "b"],
          }),
        ],
      }),
    );
    expect(r.caught).toEqual([]);
    expect(r.untrusted).toContain(
      "acme/api: Tirion's own SonarQube check could not vouch for Worker pass 1 (status unknown)",
    );
    expect(r.untrusted).toContain(
      "acme/api: Tirion was allowed 2 requests with nobody there to approve: a; b",
    );
  });

  test("files the Worker changed outside the plan: the last pass's list, shown with reasons", () => {
    const r = buildMorningReport(
      night({
        entries: [
          api.done("edit", { changed: ["a.js"], otherFiles: [{ file: "a.js", reason: "old" }] }),
          api.done(
            "edit",
            { changed: ["a.js"], otherFiles: [{ file: "package-lock.json", reason: "npm" }] },
            2,
          ),
        ],
      }),
    );
    const repo = r.repos[0];
    expect(repo?.otherFiles).toEqual([{ file: "package-lock.json", reason: "npm" }]);
    expect(repoFacts(repo!, 24)).toContainEqual([
      "Other files the Worker changed",
      "package-lock.json (npm)",
    ]);
    const none = buildMorningReport(night({ entries: [api.done("edit", { changed: [] })] }));
    expect(none.repos[0]?.otherFiles).toEqual([]);
    expect(repoFacts(none.repos[0]!, 24).map(([label]) => label)).not.toContain(
      "Other files the Worker changed",
    );
  });
  test("packages the install added that the old lockfile lacked are flagged for review, not failed", () => {
    const r = buildMorningReport(
      night({
        entries: [
          api.done("verify", { passed: false, failing: ["x"], newPackages: ["evil-pkg"] }),
          api.done("verify", { passed: true, failing: [], newPackages: ["evil-pkg", "@s/new"] }, 2),
        ],
      }),
    );
    expect(r.repos[0]?.newPackages).toEqual(["@s/new", "evil-pkg"]);
    expect(r.untrusted).toContain(
      "acme/api: the install added 2 packages the old lockfile did not have; review them: @s/new, evil-pkg",
    );
    const none = buildMorningReport(
      night({ entries: [api.done("verify", { passed: true, failing: [] })] }),
    );
    expect(none.repos[0]?.newPackages).toEqual([]);
  });
});
