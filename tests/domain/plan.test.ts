import { describe, expect, test } from "bun:test";
import type { Pin, PinKind } from "../../src/domain/pin";
import { planPinChange } from "../../src/domain/plan";
import { extractMajors } from "../../src/domain/version";

const pin = (kind: PinKind, raw: string): Pin => ({
  file: "f",
  kind,
  line: 1,
  raw,
  major: Math.min(...extractMajors(raw)),
});
const to = (kind: PinKind, raw: string) => planPinChange(pin(kind, raw), 22)?.to;

describe("planPinChange", () => {
  test("dockerfile keeps the suffix", () =>
    expect(to("dockerfile", "node:20-alpine")).toBe("node:22-alpine"));
  test("dockerfile full version collapses to the major", () =>
    expect(to("dockerfile", "node:18.19.1-slim")).toBe("node:22-slim"));
  test("nvmrc keeps the v prefix", () => expect(to("nvmrc", "v16.18.0")).toBe("v22"));
  test("tool-versions", () => expect(to("tool-versions", "23.11.1")).toBe("22"));
  test("engines floor", () => expect(to("engines", ">=18")).toBe(">=22"));
  test("engines alternatives collapse", () => expect(to("engines", "^20 || ^22")).toBe("^22"));
  test("engines keep a newer alternative", () =>
    expect(to("engines", "^18 || ^24")).toBe("^22 || ^24"));
  test("types-node", () => expect(to("types-node", "^20.11.0")).toBe("^22"));
  test("ci scalar keeps quotes", () => expect(to("ci-matrix", "'20'")).toBe("'22'"));
  test("ci inline matrix dedupes", () => {
    expect(to("ci-matrix", "[18, 20, 22]")).toBe("[22]");
    expect(to("ci-matrix", "[18, 20, 22, 24]")).toBe("[22, 24]");
  });
  test("dead pin above target (odd release) moves down to target", () =>
    expect(to("tool-versions", "25.1.0")).toBe("22"));
  test("returns the original text and the new text", () =>
    expect(planPinChange(pin("nvmrc", "v16.18.0"), 22)).toEqual({ from: "v16.18.0", to: "v22" }));
  test("nothing to change gives null", () =>
    expect(planPinChange(pin("engines", ">=22"), 22)).toBeNull());
});
