import { describe, expect, test } from "bun:test";
import { prLabels } from "../../src/domain/prLabels";

const names = (target: number, status?: Parameters<typeof prLabels>[1]) =>
  prLabels(target, status).map((l) => l.name);

describe("prLabels", () => {
  test("an opened PR names the crew and the target Node line", () => {
    expect(names(24)).toEqual(["geranos", "node-24"]);
  });

  test("the gate adds exactly one verdict label", () => {
    expect(names(24, "OK")).toEqual(["geranos", "node-24", "sonar-gate-passed"]);
    expect(names(24, "ERROR")).toEqual(["geranos", "node-24", "sonar-gate-failed"]);
    expect(names(24, "WARN")).toEqual(["geranos", "node-24", "sonar-gate-failed"]);
    expect(names(24, "NONE")).toEqual(["geranos", "node-24", "sonar-not-analysed"]);
  });

  test("every label has a six-digit colour and a description for gh label create", () => {
    for (const l of prLabels(22, "OK")) {
      expect(l.color).toMatch(/^[0-9a-f]{6}$/);
      expect(l.description.length).toBeGreaterThan(0);
      expect(l.description.length).toBeLessThanOrEqual(100);
    }
  });
});
