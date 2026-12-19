import { describe, expect, test } from "bun:test";
import {
  fixRequests,
  type GateCondition,
  gateDecision,
  issueTrail,
  notAnalysed,
  prTrail,
  type SonarIssue,
} from "../../src/domain/sonar";

const issue = (key: string, over: Partial<SonarIssue> = {}): SonarIssue => ({
  key,
  rule: "typescript:S1854",
  severity: "MAJOR",
  type: "CODE_SMELL",
  file: "src/a.ts",
  line: 3,
  message: "Remove this useless assignment.",
  ...over,
});
const cond = (metric: string, status: string, actual = "1", threshold = "0"): GateCondition => ({
  metric,
  status,
  actual,
  threshold,
});
const noTrail = { fixed: [], introduced: [], unchanged: [] };

describe("issueTrail", () => {
  test("splits by issue key into fixed, introduced and unchanged, in input order", () => {
    const trail = issueTrail(
      [issue("A"), issue("B"), issue("C")],
      [issue("C"), issue("D"), issue("B")],
    );
    expect(trail).toEqual({ fixed: ["A"], introduced: [issue("D")], unchanged: ["C", "B"] });
  });
  test("a key listed twice counts once", () =>
    expect(issueTrail([issue("A"), issue("A")], [issue("B"), issue("B")])).toEqual({
      fixed: ["A"],
      introduced: [issue("B")],
      unchanged: [],
    }));
  test("same message under a new key is a new issue", () =>
    expect(issueTrail([issue("A")], [issue("A2")]).introduced.map((i) => i.key)).toEqual(["A2"]));
  test("empty on both sides", () => expect(issueTrail([], [])).toEqual(noTrail));
});

describe("gateDecision", () => {
  test("only OK passes and hands nothing back", () =>
    expect(gateDecision({ status: "OK", conditions: [cond("coverage", "OK")] }, noTrail)).toEqual({
      passed: true,
      status: "OK",
      handBack: false,
      reason: "",
      failedConditions: [],
      trail: noTrail,
    }));
  test("ERROR lists each failed condition and hands back", () => {
    const d = gateDecision(
      {
        status: "ERROR",
        conditions: [cond("new_coverage", "ERROR", "41.2", "80"), cond("new_bugs", "OK")],
      },
      noTrail,
    );
    expect(d).toMatchObject({
      passed: false,
      handBack: true,
      reason: "gate status ERROR: 1 failed conditions, 0 new issues",
      failedConditions: ["new_coverage is 41.2, limit 80"],
    });
  });
  test("new issues alone hand back", () => {
    const trail = { fixed: [], introduced: [issue("X")], unchanged: [] };
    const d = gateDecision({ status: "ERROR", conditions: [] }, trail);
    expect(d).toMatchObject({ passed: false, handBack: true, failedConditions: [] });
  });
  test("WARN does not pass", () =>
    expect(gateDecision({ status: "WARN", conditions: [] }, noTrail).passed).toBe(false));
  test("NONE: no result yet, nothing for the Worker to fix", () =>
    expect(gateDecision({ status: "NONE", conditions: [] }, noTrail)).toMatchObject({
      passed: false,
      handBack: false,
      reason: "no quality gate result yet (status NONE)",
    }));
  test("a missing actual value reads as unknown", () =>
    expect(
      gateDecision(
        {
          status: "ERROR",
          conditions: [{ metric: "m", status: "ERROR", actual: null, threshold: null }],
        },
        noTrail,
      ).failedConditions,
    ).toEqual(["m is unknown, limit unknown"]));
});

describe("fixRequests", () => {
  test("names each new issue and each failed condition for the Worker", () => {
    const trail = {
      fixed: [],
      introduced: [issue("K1"), issue("K2", { file: null, line: null })],
      unchanged: [],
    };
    const d = gateDecision(
      { status: "ERROR", conditions: [cond("new_coverage", "ERROR", "41.2", "80")] },
      trail,
    );
    expect(fixRequests(d)).toEqual([
      "K1 typescript:S1854 at src/a.ts:3: Remove this useless assignment.",
      "K2 typescript:S1854: Remove this useless assignment.",
      "quality gate: new_coverage is 41.2, limit 80",
    ]);
  });
  test("a gate with nothing named asks for nothing", () =>
    expect(fixRequests(gateDecision({ status: "OK", conditions: [] }, noTrail))).toEqual([]));
});

describe("free-plan PR trail", () => {
  test("new and pre-existing issues by key; nothing claimed fixed from a PR view", () =>
    expect(prTrail([issue("A"), issue("B")], [issue("B"), issue("C")])).toEqual({
      fixed: [],
      introduced: [issue("C")],
      unchanged: ["B"],
    }));
  test("keys an earlier gate named that this PR view no longer lists count as fixed", () =>
    expect(prTrail([issue("A")], [issue("C")], ["B", "C", "D"])).toEqual({
      fixed: ["B", "D"],
      introduced: [issue("C")],
      unchanged: [],
    }));
  test("not analysed: NONE, never passes, nothing to hand back, and says how long it waited", () =>
    expect(notAnalysed("12", 150_000)).toEqual({
      passed: false,
      status: "NONE",
      handBack: false,
      reason: "SonarQube has not analysed PR 12 yet (waited 3 min)",
      failedConditions: [],
      trail: { fixed: [], introduced: [], unchanged: [] },
    }));
});
