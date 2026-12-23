import { describe, expect, test } from "bun:test";
import { type RepoReach, reachLine, reachTotal } from "../../src/domain/repoReach";

const reach: RepoReach = {
  starsOn: "2026-12-23",
  week: { from: "2026-12-15", to: "2026-12-21" },
  repos: {
    "broofa/mime": { stars: 2361, npm: "mime", weeklyDownloads: 236335549 },
    "http-party/http-server": { stars: 14245, npm: "http-server", weeklyDownloads: 8883741 },
    "acme/unused": { stars: 5, npm: "unused", weeklyDownloads: 7 },
  },
};

describe("reachLine", () => {
  test("gives one repo's stars and weekly downloads with separators", () =>
    expect(reachLine(reach, "broofa/mime")).toBe(
      "2,361 GitHub stars, 236,335,549 npm downloads a week",
    ));
  test("fails loudly on a repo with no numbers", () =>
    expect(() => reachLine(reach, "acme/gone")).toThrow("acme/gone"));
});

describe("reachTotal", () => {
  test("adds only the repos in the edition and dates both counts", () =>
    expect(reachTotal(reach, ["broofa/mime", "http-party/http-server"])).toBe(
      "Together the 2 repos have 16,606 GitHub stars (read 2026-12-23) and 245,219,290 npm downloads a week (2026-12-15 to 2026-12-21).",
    ));
});
