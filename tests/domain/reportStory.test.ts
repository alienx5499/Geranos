import { describe, expect, test } from "bun:test";
import type { MorningReport } from "../../src/domain/morningReport";
import { edition, frontPage, leadScene, tickerItems } from "../../src/domain/reportStory";
import { REPORT } from "../support/morning";

function only(index: number, counts: Partial<MorningReport["counts"]>): MorningReport {
  const repo = REPORT.repos[index];
  if (!repo) throw new Error(`the fixture has no repo ${index}`);
  return {
    ...REPORT,
    counts: { repos: 1, merged: 0, blocked: 0, nothingToDo: 0, unfinished: 0, ...counts },
    repos: [repo],
  };
}

describe("edition", () => {
  test("the dateline is the run date spelled out, numbered by its day of the year", () =>
    expect(edition("2026-12-19")).toEqual({
      day: "Saturday, December 19, 2026",
      number: "Vol. 2026 · No. 353",
    }));

  test("a date it cannot read is printed as given, with no number", () =>
    expect(edition("someday")).toEqual({ day: "someday", number: "" }));
});

describe("frontPage", () => {
  test("a mixed night leads with the counts and leaves out the zeros", () => {
    const page = frontPage(REPORT);
    expect(page.tag).toBe("Night report");
    expect(page.headline).toBe("1 merged, 1 stopped before merge");
    expect(page.deck).toBe(
      "Node 20 has been dead 232 days (end of life 2026-04-30). Dead pins: 3 planned, 3 changed by the Worker, 2 in merged PRs.",
    );
    expect(page.body[0]).toBe(
      "The night crew took 2 repos to Node 24 on 2026-12-18. 1 merged, 1 stopped before merge, 0 had no dead pins and 0 did not finish.",
    );
    expect(page.body[1]).toBe(
      "acme/api: merged. 2 test runs on Node 24, 2 gate reads, 2 Worker passes handed back.",
    );
  });

  test("one merged repo is named in the headline", () => {
    const page = frontPage(only(0, { merged: 1 }));
    expect(page.tag).toBe("Merged");
    expect(page.headline).toBe("acme/api merges on a green gate");
  });

  test("one repo stopped by the gate is named, with the gate as the subject", () => {
    const page = frontPage(only(1, { blocked: 1 }));
    expect(page.tag).toBe("Stopped");
    expect(page.headline).toBe("The gate stops acme/web");
  });

  test("a night with nothing to lift and a night that did not finish say so", () => {
    expect(frontPage(only(0, { nothingToDo: 1 })).headline).toBe(
      "Quiet night: no dead pins to lift",
    );
    expect(frontPage(only(0, { unfinished: 1 })).headline).toBe("The night did not finish");
  });

  test("the crew line closes the story when the night had one", () => {
    const crew = "Built by Tirion with Claude (claude-sonnet-5-5), run by Omega.";
    expect(frontPage({ ...REPORT, crew }).body.at(-1)).toBe(crew);
    expect(frontPage(REPORT).body).toHaveLength(3);
  });
});

describe("tickerItems", () => {
  test("one item per repo and per dead Node line, each marked up or down", () =>
    expect(tickerItems(REPORT)).toEqual([
      { text: "acme/api merged", tone: "ok" },
      { text: "acme/web blocked by the quality gate", tone: "bad" },
      { text: "Node 20 dead 232 days", tone: "bad" },
      { text: "Node 16 dead 1194 days", tone: "bad" },
      { text: "Target Node 24", tone: "none" },
    ]));
});

describe("leadScene", () => {
  test("any merge leads with the open gate", () => expect(leadScene(REPORT)).toBe("merged"));
  test("a night with blocks and no merge leads with the closed barrier", () =>
    expect(leadScene(only(1, { blocked: 1 }))).toBe("stopped"));
  test("a night with neither leads with the quiet quay", () =>
    expect(leadScene(only(1, { nothingToDo: 1 }))).toBe("quiet"));
});
