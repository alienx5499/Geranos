import { describe, expect, test } from "bun:test";
import { isDead, targetMajor } from "../../src/domain/cycles";
import { cycles, TODAY } from "../support/cycles";

const c = (cycle: number, eol: string | null, lts: string | null = null) => ({ cycle, eol, lts });

describe("isDead", () => {
  test("dead on and after the eol day", () => {
    expect(isDead(c(20, "2026-04-30"), new Date("2026-04-29"))).toBe(false);
    expect(isDead(c(20, "2026-04-30"), new Date("2026-04-30"))).toBe(true);
    expect(isDead(c(20, "2026-04-30"), TODAY)).toBe(true);
  });
  test("no eol date means alive", () => expect(isDead(c(99, null), TODAY)).toBe(false));
  test("real data: 18, 20 and odd 23 are dead; 22 and 24 are not", () => {
    const dead = (n: number) => isDead(cycles.find((x) => x.cycle === n)!, TODAY);
    expect([18, 20, 23].map(dead)).toEqual([true, true, true]);
    expect([22, 24].map(dead)).toEqual([false, false]);
  });
});

describe("targetMajor", () => {
  test("real data today is 22", () => expect(targetMajor(cycles, TODAY)).toBe(22));
  test("ignores a cycle that is not LTS yet", () =>
    expect(
      targetMajor(
        [c(22, "2027-04-30", "2024-10-29"), c(26, "2029-04-30", "2026-10-28")],
        new Date("2026-06-01"),
      ),
    ).toBe(22));
  test("moves on when the oldest LTS dies", () =>
    expect(targetMajor(cycles, new Date("2027-05-01"))).toBe(24));
  test("throws when nothing qualifies", () =>
    expect(() => targetMajor([c(23, "2025-06-01")], TODAY)).toThrow());
});
