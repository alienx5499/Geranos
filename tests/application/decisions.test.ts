import { describe, expect, test } from "bun:test";
import { decisionLines } from "../../src/application/decisions";
import type { LedgerEntry, StepName } from "../../src/domain/ledger";

const R = "acme/api";
const done = (step: StepName, content: unknown, attempt = 1): LedgerEntry => ({
  key: `${step}${attempt}`,
  repo: R,
  target: 24,
  step,
  attempt,
  phase: "done",
  output: { content },
});
const trail = {
  fixed: ["F"],
  introduced: [{ key: "N", rule: "ts:S1", file: null, line: null }],
  unchanged: [],
};

describe("decisionLines", () => {
  test("one line per finished step, started entries skipped", () =>
    expect(
      decisionLines([
        { ...done("survey", {}), phase: "started" },
        done("survey", { deadPins: 2, target: 24 }),
        done("edit", { changed: ["Dockerfile"] }),
        done("verify", { passed: false, failing: ["a > b"] }),
        done("verify", { passed: true, failing: [] }, 2),
        done("open-pr", { pr: "dry-run://night/api/pull/1" }),
        done("gate", { passed: false, handBack: true, reason: "gate status ERROR: x", trail }),
        done("gate", { passed: false, handBack: false, reason: "no result", trail }, 2),
        done("gate", { passed: true, handBack: false, reason: "", trail }, 3),
        done("merge", { merged: false, reason: "dry run" }),
        done("merge", { merged: true }, 2),
        done("report", { outcome: "merged" }),
      ]),
    ).toEqual([
      "acme/api survey#1 Surveyor: 2 dead pins, target Node 24",
      "acme/api edit#1 Worker: changed Dockerfile",
      "acme/api verify#1 Verifier: tests failed: a > b",
      "acme/api verify#2 Verifier: tests passed",
      "acme/api open-pr#1 Warden: PR dry-run://night/api/pull/1",
      "acme/api gate#1 Warden: gate status ERROR: x; fixed 1, introduced 1, unchanged 0; new: ts:S1; handed back to Worker",
      "acme/api gate#2 Warden: no result; fixed 1, introduced 1, unchanged 0; new: ts:S1; nothing to hand back",
      "acme/api gate#3 Warden: gate OK; fixed 1, introduced 1, unchanged 0",
      "acme/api merge#1 Warden: not merged (dry run)",
      "acme/api merge#2 Warden: merged",
      "acme/api report#1 Scribe: merged",
    ]));
  test("names the Tirion session behind an edit and the issues behind a red gate", () =>
    expect(
      decisionLines([
        done("edit", { changed: ["Dockerfile"], session: { id: "geranos-ab12", usd: 0.21547 } }),
        done("edit", { changed: ["Dockerfile"], session: { id: "geranos-cd34", usd: null } }, 2),
        done("gate", {
          passed: false,
          handBack: true,
          reason: "gate status ERROR: 1 failed conditions, 2 new issues",
          failedConditions: ["new_violations is 2, limit 0"],
          trail: {
            fixed: [],
            introduced: [
              { key: "a", rule: "docker:S8543", file: "Dockerfile", line: 3 },
              { key: "b", rule: "docker:S6505", file: null, line: null },
            ],
            unchanged: [],
          },
        }),
      ]),
    ).toEqual([
      "acme/api edit#1 Worker: changed Dockerfile; Tirion session geranos-ab12, $0.22",
      "acme/api edit#2 Worker: changed Dockerfile; Tirion session geranos-cd34",
      "acme/api gate#1 Warden: gate status ERROR: 1 failed conditions, 2 new issues; fixed 0, introduced 2, unchanged 0; new: docker:S8543 at Dockerfile:3, docker:S6505; failed: new_violations is 2, limit 0; handed back to Worker",
    ]));
  test("a step with nothing to show still gets a line", () =>
    expect(
      decisionLines([
        done("edit", { changed: [] }),
        done("verify", { passed: false, failing: [] }),
      ]),
    ).toEqual([
      "acme/api edit#1 Worker: changed nothing",
      "acme/api verify#1 Verifier: tests failed: no test names found",
    ]));
  test("a failed step says FAILED and why", () =>
    expect(
      decisionLines([
        { ...done("edit", {}), phase: "failed", output: undefined, error: "tirion: exit 1" },
        { ...done("verify", {}), phase: "failed", output: undefined },
      ]),
    ).toEqual([
      "acme/api edit#1 Worker: FAILED: tirion: exit 1",
      "acme/api verify#1 Verifier: FAILED: no reason recorded",
    ]));
});
