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
  test("saved endoflife data gives 24: 26 has been LTS for under 6 months", () =>
    expect(targetMajor(cycles, TODAY)).toBe(24));
  test("real data on 1 May 2027 is 26: LTS since 28 Oct 2026", () =>
    expect(targetMajor(cycles, new Date("2027-05-01"))).toBe(26));
  test("six months to the day qualifies, one day short does not", () => {
    const two = [c(24, "2028-04-30", "2025-10-28"), c(26, "2029-04-30", "2026-10-28")];
    expect(targetMajor(two, new Date("2027-04-28"))).toBe(26);
    expect(targetMajor(two, new Date("2027-04-27"))).toBe(24);
  });
  test("only one LTS qualifies: the other is too young", () =>
    expect(
      targetMajor(
        [c(22, "2027-04-30", "2024-10-29"), c(24, "2028-04-30", "2025-10-28")],
        new Date("2026-03-01"),
      ),
    ).toBe(22));
  test("throws when nothing qualifies", () => {
    expect(() => targetMajor([c(23, "2025-06-01")], TODAY)).toThrow();
    // dead, though LTS long enough
    expect(() => targetMajor([c(20, "2026-04-30", "2023-10-24")], TODAY)).toThrow();
    expect(() => targetMajor([c(26, "2029-04-30", "2026-10-28")], TODAY)).toThrow();
  });
});
