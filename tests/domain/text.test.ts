import { describe, expect, test } from "bun:test";
import {
  beforeFirst,
  byCodeUnit,
  trailingDigits,
  trimEndOf,
  withoutTrailingSlash,
} from "../../src/domain/text";

describe("text helpers", () => {
  test("trimEndOf drops only the trailing run of the given characters", () => {
    expect(trimEndOf("/a/b///", "/")).toBe("/a/b");
    expect(trimEndOf("a\r\n\r\n", "\r\n")).toBe("a");
    expect(trimEndOf("\n\n", "\n")).toBe("");
    expect(trimEndOf("a\nb", "\n")).toBe("a\nb");
  });

  test("trimEndOf stays fast on a long run that does not reach the end", () => {
    const start = performance.now();
    trimEndOf(`${"\n".repeat(200_000)}x`, "\n");
    expect(performance.now() - start).toBeLessThan(50);
  });

  test("beforeFirst cuts at the first separator only", () => {
    expect(beforeFirst("react@18.2.0(react-dom@18.2.0)", "(")).toBe("react@18.2.0");
    expect(beforeFirst("left-pad@1.3.0", "(")).toBe("left-pad@1.3.0");
  });

  test("byCodeUnit matches the default sort order", () => {
    const names = ["b", "B", "a", "_x", "A", "10", "9"];
    expect([...names].sort(byCodeUnit)).toEqual([...names].sort());
  });

  test("trailingDigits and withoutTrailingSlash read a PR number", () => {
    expect(trailingDigits(withoutTrailingSlash("https://github.com/o/r/pull/12/"))).toBe("12");
    expect(trailingDigits("dry-run://o/r")).toBe("");
  });
});
