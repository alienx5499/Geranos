import { describe, expect, test } from "bun:test";
import type { MorningReport } from "../../src/domain/morningReport";
import { renderHtml } from "../../src/domain/reportHtml";
import { renderMarkdown } from "../../src/domain/reportMarkdown";
import { REPORT } from "../support/morning";

const empty: MorningReport = {
  ...REPORT,
  counts: { repos: 1, merged: 0, blocked: 0, nothingToDo: 0, unfinished: 1 },
  pins: { planned: 0, changed: 0, merged: 0 },
  gateBlocked: [],
  deadFor: [],
  untrusted: [],
  caught: [],
  stubs: [],
  repos: [
    {
      repo: "acme/gone",
      outcome: null,
      moves: null,
      deadLeft: [],
      tests: [],
      gates: [],
      pr: null,
      merge: null,
      workerPasses: 0,
      handBacks: 0,
      rerunAfterKill: 0,
      lastStep: null,
      failure: null,
      vortex: [],
      asks: [],
      newPackages: [],
      otherFiles: [],
    },
  ],
};

describe("renderMarkdown", () => {
  test("fixed report", () => expect(renderMarkdown(REPORT)).toMatchSnapshot());
  test("names the build model when the night had one", () => {
    const crew = "Built by Tirion with Claude (claude-sonnet-5-5), run by Omega.";
    expect(renderMarkdown({ ...REPORT, crew }).split("\n")[4]).toBe(`_${crew}_`);
    expect(renderHtml({ ...REPORT, crew })).toContain(`<p>${crew}</p></div></article>`);
    expect(renderMarkdown(REPORT)).not.toContain("Built by");
  });

  test("pin table escapes pipes and the dead-days line leads", () => {
    const md = renderMarkdown(REPORT);
    expect(md).toContain("| package.json | 5 | `^20 \\|\\| ^22` | `^24` | yes |");
    expect(md.split("\n").slice(0, 5).join("\n")).toContain(
      "**Node 20 has been dead 232 days (end of life 2026-04-30).**",
    );
  });

  test("missing data says so", () => {
    const md = renderMarkdown(empty);
    for (const text of [
      "No survey recorded, so the pins are unknown.",
      "Tests on Node 24: no test run recorded",
      "Quality gate: no gate read recorded",
      "PR: none opened",
      "Merge: never ran",
      "Nothing caught tonight.",
      "Nothing flagged.",
      "No repo was blocked by the gate.",
      "No dead Node line was found in the pins.",
      "unfinished: no report written",
      "**1** repo ·",
    ])
      expect(md).toContain(text);
  });

  test("front page counts dead pins removed from merged PRs only", () =>
    expect(renderMarkdown(REPORT)).toContain("**2** dead pins removed (merged)"));

  test("a nameless failure and a line with no EOL date are said plainly", () => {
    const md = renderMarkdown({
      ...empty,
      deadFor: [{ major: 3, eol: null, days: null }],
      repos: [{ ...empty.repos[0]!, tests: [{ attempt: 1, passed: false, failing: [] }] }],
    });
    expect(md).toContain("**Node 3: no end-of-life date in the cycle data.**");
    expect(md).toContain("Tests on Node 24: pass 1 failed (no test names found)");
  });
});

describe("renderHtml", () => {
  // the embedded font and pictures are left out of the snapshot; the next tests cover them
  test("fixed report", () =>
    expect(renderHtml(REPORT).replace(/base64,[A-Za-z0-9+/=]+/g, "base64,")).toMatchSnapshot());

  test("one offline file: inline style, no script, no external fetches", () => {
    const html = renderHtml(REPORT);
    expect(html.startsWith("<!DOCTYPE html>")).toBe(true);
    expect(html).toContain("<style>");
    expect(html).not.toMatch(/<script|<link|@import|https?:\/\/(?!github\.com\/me)/);
    expect(html).toContain("Upgrade desk, night edition");
  });

  test("the font and every picture travel inside the page as data", () => {
    const html = renderHtml(REPORT);
    const sources = [...html.matchAll(/(?:src="|url\()([^")]{0,12})/g)].map((m) => m[1]);
    expect(sources).toEqual([
      "data:font/wo",
      "data:font/wo",
      "data:font/wo",
      "data:image/w",
      "data:image/w",
      "data:image/w",
    ]);
  });

  test("a newspaper front page: tape, nameplate, dateline, lead story, numbers, obituaries", () => {
    const html = renderHtml(REPORT);
    for (const text of [
      '<span class="ok">acme/api merged</span>',
      '<h1 class="plate">The Geranos Times</h1>',
      '<span class="day">Friday, December 18, 2026</span>',
      "<h2>1 merged, 1 stopped before merge</h2>",
      '<p class="byline">By the Warden<b>Gate desk</b></p>',
      "<dt>dead pins removed (merged)</dt><dd>2</dd>",
      "<li>Node 20 has been dead 232 days (end of life 2026-04-30).</li>",
      "<li>acme/web: no quality gate result yet (status NONE)</li>",
    ])
      expect(html).toContain(text);
  });

  test("gate stamps: green for a passed gate, red for a blocked one", () => {
    const html = renderHtml(REPORT);
    expect(html).toContain('<span class="stamp ok">Gate OK</span>');
    expect(html).toContain('<span class="stamp bad">Gate NONE</span>');
    expect(renderHtml(empty)).toContain('<span class="stamp none">No gate read</span>');
  });

  test("every piece of run text is escaped", () => {
    const evil = "<script>alert(\"x\")</script> & 'q'";
    const html = renderHtml({
      ...REPORT,
      caught: [evil],
      untrusted: [evil],
      stubs: [evil],
      gateBlocked: [{ repo: evil, reason: evil }],
      repos: [
        {
          ...REPORT.repos[0]!,
          repo: evil,
          pr: evil,
          moves: [{ file: evil, line: 1, major: 20, from: evil, to: evil, changed: true }],
          tests: [{ attempt: 1, passed: false, failing: [evil] }],
          merge: { merged: false, reason: evil },
        },
      ],
    });
    expect(html).not.toContain("<script>");
    expect(html).not.toContain('"x"');
    expect(html).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;q&#39;");
  });
});
