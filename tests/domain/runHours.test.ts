import { describe, expect, test } from "bun:test";
import { hoursTable, runOf } from "../../src/domain/runHours";

const log = `=== 2026-12-18 22:06:35 +0530 night start mode=live hours/repo=1 recheck=30m repos=2
=== 2026-12-18 22:06:35 +0530 start a/b
=== 2026-12-19 03:11:24 +0530 night done
`;
const merge = (merged: boolean) => ({
  key: "k",
  repo: "a/b",
  target: 24,
  step: "merge" as const,
  attempt: 1,
  phase: "done" as const,
  output: { content: { merged } },
});

describe("run hours", () => {
  test("a run lasts from its first log line to its last, across midnight", () =>
    expect(runOf("r", log, [merge(true), merge(false)])).toEqual({
      name: "r",
      from: "2026-12-18 22:06:35",
      to: "2026-12-19 03:11:24",
      seconds: 18_289,
      repos: 1,
      merged: 1,
      finished: true,
    }));
  test("a run without its last line was stopped", () =>
    expect(runOf("r", log.replace("night done", "end a/b"), []).finished).toBe(false));
  test("totals count finished runs only and name the stopped ones", () => {
    const done = runOf("one", log, [merge(true)]);
    const lines = hoursTable([done, done, { ...done, name: "two", finished: false }]);
    expect(lines.at(-2)).toBe("finished: 2 runs, 10 h 09 min unattended, 2 pull requests merged");
    expect(lines.at(-1)).toBe("stopped by hand: 1 run, 5 h 04 min, 1 pull request merged");
  });
  test("an empty log is an error, not a run of zero hours", () =>
    expect(() => runOf("r", "", [])).toThrow("r: no timestamps"));
});
