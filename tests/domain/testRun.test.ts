import { describe, expect, test } from "bun:test";
import {
  detectPackageManager,
  type StepRun,
  type TestRun,
  verdictOf,
} from "../../src/domain/testRun";

const names = (...files: string[]) => new Set(files);

describe("detectPackageManager", () => {
  test.each([
    [["pnpm-lock.yaml", "package.json"], "pnpm", true],
    [["yarn.lock"], "yarn", true],
    [["bun.lock"], "bun", true],
    [["bun.lockb"], "bun", true],
    [["package-lock.json"], "npm", true],
    [["npm-shrinkwrap.json"], "npm", true],
  ] as const)("%p -> %p", (files, pm, locked) =>
    expect(detectPackageManager(names(...files))).toEqual({ pm, locked, lockfile: files[0] }),
  );
  test("no lockfile: npm without a lock", () =>
    expect(detectPackageManager(names("package.json"))).toEqual({
      pm: "npm",
      locked: false,
      lockfile: null,
    }));
  test("two lockfiles: the first in bun, pnpm, yarn, npm order wins", () => {
    expect(detectPackageManager(names("package-lock.json", "pnpm-lock.yaml")).pm).toBe("pnpm");
    expect(detectPackageManager(names("yarn.lock", "bun.lock")).pm).toBe("bun");
  });
});

const step = (s: StepRun["step"], end: StepRun["end"]): StepRun => ({
  step: s,
  argv: [s],
  end,
  ms: 1,
  stdoutTail: "",
  stderrTail: "",
});
const ok = (s: StepRun["step"]) => step(s, { kind: "exit", code: 0 });
const run = (steps: StepRun[], extra: Partial<TestRun> = {}): TestRun => ({
  packageManager: "pnpm",
  hasTestScript: true,
  steps,
  failing: [],
  ...extra,
});

describe("verdictOf", () => {
  test("passes only when the test step exits 0", () =>
    expect(verdictOf(run([ok("node"), ok("install"), ok("test")]))).toEqual({
      passed: true,
      reason: "passed",
      failing: [],
    }));
  test("a green run carries no failing names, even if the output had some", () =>
    expect(verdictOf(run([ok("test")], { failing: ["retried > flaky"] })).failing).toEqual([]));
  test("a red test step fails with the names the runner printed", () =>
    expect(
      verdictOf(
        run([ok("node"), ok("install"), step("test", { kind: "exit", code: 1 })], {
          failing: ["math > adds"],
        }),
      ),
    ).toEqual({ passed: false, reason: "test-failed", failing: ["math > adds"] }));
  test("install failure stops the verdict there", () =>
    expect(verdictOf(run([ok("node"), step("install", { kind: "exit", code: 1 })])).reason).toBe(
      "install-failed",
    ));
  test("node setup failure", () =>
    expect(verdictOf(run([step("node", { kind: "exit", code: 1 })])).reason).toBe("node-failed"));
  test("killed by a signal counts as a failure of that step", () =>
    expect(
      verdictOf(
        run([ok("node"), ok("install"), step("test", { kind: "signal", signal: "SIGSEGV" })]),
      ).reason,
    ).toBe("test-failed"));
  test("timeout", () =>
    expect(
      verdictOf(run([ok("node"), ok("install"), step("test", { kind: "timeout" })])).reason,
    ).toBe("timed-out"));
  test("missing tool", () =>
    expect(verdictOf(run([step("node", { kind: "missing-binary", bin: "fnm" })])).reason).toBe(
      "missing-binary",
    ));
  test("no test script is never a pass", () =>
    expect(verdictOf(run([], { hasTestScript: false }))).toEqual({
      passed: false,
      reason: "no-test-script",
      failing: [],
    }));
  test("all steps green but the test step never ran is not a pass", () =>
    expect(verdictOf(run([ok("node"), ok("install")])).passed).toBe(false));
});

describe("verdictOf without test names", () => {
  test("a broken install hands its error lines to the next pass", () => {
    const install = {
      ...ok("install"),
      end: { kind: "exit", code: 1 } as const,
      stdoutTail:
        " WARN  GET x error (ERR_INVALID_THIS).\nDone\n WARN  GET x error (ERR_INVALID_THIS).",
    };
    const v = verdictOf(run([ok("node"), install]));
    expect(v.failing).toEqual(["install: WARN  GET x error (ERR_INVALID_THIS)."]);
  });
  test("named failing tests win over error lines", () => {
    const test = {
      ...ok("test"),
      end: { kind: "exit", code: 1 } as const,
      stdoutTail: "Error: boom",
    };
    expect(
      verdictOf({ ...run([ok("node"), ok("install"), test]), failing: ["a > b"] }).failing,
    ).toEqual(["a > b"]);
  });
});
