import { describe, expect, test } from "bun:test";
import { extractMajors, rewriteMajors } from "../../src/domain/version";

describe("extractMajors", () => {
  test.each([
    ["node:20-alpine", [20]],
    ["node:20.11.1-bookworm-slim", [20]],
    ["v16.18.0", [16]],
    ["23.11.1", [23]],
    [">=18", [18]],
    [">=18.0.0 <24", [18, 24]],
    ["^20 || ^22", [20, 22]],
    ["[18, 20, 22]", [18, 20, 22]],
    ["'20'", [20]],
    ["20.x", [20]],
    ["lts/*", []],
    ["node:lts-alpine", []],
    ["node:${VERSION}", []],
    ["${{ matrix.node }}", []],
    ["alpine3.19", []],
  ])("%s", (raw, expected) => expect(extractMajors(raw)).toEqual(expected));
});

describe("rewriteMajors", () => {
  const all = () => true;
  test("keeps the tag suffix", () =>
    expect(rewriteMajors("node:20-alpine", all, 22)).toBe("node:22-alpine"));
  test("drops minor and patch", () => {
    expect(rewriteMajors("node:20.11.1-bookworm", all, 22)).toBe("node:22-bookworm");
    expect(rewriteMajors("v16.18.0", all, 22)).toBe("v22");
  });
  test("only replaces majors the predicate accepts", () =>
    expect(rewriteMajors("^20 || ^22 || ^24", (m) => m < 22, 22)).toBe("^22 || ^22 || ^24"));
  test("leaves non-version text alone", () =>
    expect(rewriteMajors("lts/*", all, 22)).toBe("lts/*"));
});
