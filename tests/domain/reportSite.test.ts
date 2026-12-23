import { describe, expect, test } from "bun:test";
import type { MorningReport, RepoReport } from "../../src/domain/morningReport";
import { renderHtml } from "../../src/domain/reportHtml";
import { pageName, plainLinks, sitePage, withIndexLink } from "../../src/domain/reportSite";
import { renderIndex } from "../../src/domain/reportSiteFront";
import { nightTotals } from "../../src/domain/reportTotals";
import { REPORT } from "../support/morning";

const one = (repo: string, outcome: RepoReport["outcome"]): MorningReport => ({
  ...REPORT,
  repos: [{ ...(REPORT.repos[0] as RepoReport), repo, outcome }],
});
const crew = [
  one("http-party/http-server", "merged"),
  one("broofa/mime", "gate-blocked"),
  one("lokesh/color-thief", "tests-failed"),
  one("less/less.js", "merge-refused"),
  one("acme/idle", "nothing-to-do"),
  one("acme/gone", null),
];
const index = renderIndex(crew);
const sheet = index.replace(/base64,[A-Za-z0-9+/=]+/g, "base64,");

describe("pageName", () => {
  test("is lowercase letters, digits and single dashes", () => {
    expect(pageName("Less/less.js")).toBe("less-less-js");
    expect(pageName("http-party/http-server")).toBe("http-party-http-server");
    expect(pageName("a//b__c")).toBe("a-b-c");
  });
});

describe("renderIndex", () => {
  test("lists one linked entry per repo", () => {
    expect(sheet.match(/<li class="edition /g)).toHaveLength(crew.length);
    expect(sheet).toContain('<a href="/http-party-http-server">http-party/<wbr>http-server</a>');
    expect(sheet).toContain('<a href="/less-less-js">less/<wbr>less.js</a>');
  });

  test("says each outcome in the report's own words", () => {
    for (const text of [
      "merged",
      "blocked by the quality gate",
      "tests failed on the target Node",
      "gate passed, merge refused",
      "no dead pins, nothing to do",
      "unfinished: no report written",
    ])
      expect(sheet).toContain(`<p class="outcome">${text}</p>`);
  });

  test("escapes repo names", () => {
    const html = renderIndex([one("<b>x</b>/y&z", "merged")]);
    expect(html).toContain("&lt;b&gt;x&lt;/b&gt;/y&amp;z");
    expect(html).not.toContain("<b>x</b>");
  });

  test("dates the edition from the reports", () => {
    expect(sheet).toContain("Friday, December 18, 2026");
    expect(sheet).toContain('<h1 class="plate">The Geranos Times</h1>');
  });

  test("refuses an empty list", () => expect(() => renderIndex([])).toThrow("no reports"));

  test("stays one offline page: no script, no link tag, no import, no web address, no monospace", () => {
    expect(sheet).not.toMatch(/<script|<link|@import|https?:|monospace|Courier|Menlo/i);
    expect(sheet).not.toMatch(/[\u2013\u2014]/);
    expect(sheet).toContain('<meta name="viewport" content="width=device-width,initial-scale=1">');
  });

  test("folds to one column on phones", () =>
    expect(sheet).toMatch(
      /@media\(max-width:640px\)\{[^@]*\.editions\{grid-template-columns:minmax\(0,1fr\)/,
    ));
});

describe("withIndexLink", () => {
  const page = renderHtml(REPORT);
  const linked = withIndexLink(page);

  test("adds one link back to the index right after the ticker", () => {
    expect(linked.match(/<a class="all" href="\/">All editions<\/a>/g)).toHaveLength(1);
    expect(linked.indexOf('class="all"')).toBeGreaterThan(linked.indexOf('<main class="sheet">'));
  });

  test("changes nothing else about the report", () =>
    expect(
      linked
        .replace(/<a class="all"[^>]*>All editions<\/a>/, "")
        .replace(/<style>\.all[^<]*<\/style>/, ""),
    ).toBe(page));

  test("pulling past the top shows the ticker's ink, not the pale desk", () => {
    for (const html of [linked, sheet]) {
      expect(html).toContain("html{background:var(--ink);overscroll-behavior-y:none}");
      expect(html).toContain("body{min-height:100vh}");
    }
  });

  test("fails loudly when the page has no sheet to hook into", () =>
    expect(() => withIndexLink("<html></html>")).toThrow("no sheet"));
});

describe("sitePage", () => {
  const report = one("broofa/mime", "gate-blocked");
  const page = sitePage(renderHtml(report), report).replace(/base64,[A-Za-z0-9+/=]+/g, "base64,");

  test("has a meta description built from the report", () =>
    expect(page).toMatch(
      /<meta name="description" content="broofa\/mime: blocked by the quality gate\./,
    ));

  test("ends with plain links to its Markdown, JSON and llms.txt", () => {
    expect(page).toContain(plainLinks("broofa-mime"));
    expect(page).toContain('<a href="/broofa-mime.md">');
    expect(page).toContain('<a href="/broofa-mime.json">');
    expect(page).toContain('<a href="/llms.txt">');
  });

  test("has lang, one h1, headings in order and the landmarks", () => {
    expect(page).toContain('<html lang="en"');
    expect(page.match(/<h1[ >]/g)).toHaveLength(1);
    for (const tag of ["main", "article", "header", "footer"]) expect(page).toContain(`<${tag}`);
    const levels = [...page.matchAll(/<h([1-6])[ >]/g)].map((m) => Number(m[1]));
    for (const [i, n] of levels.entries()) expect(n - (levels[i - 1] ?? 0)).toBeLessThanOrEqual(1);
  });

  test("stays offline: no script, link, import, web address, monospace or dash", () => {
    expect(page).not.toMatch(/<script|<link|@import|monospace|Courier|Menlo/i);
    expect(page).not.toMatch(/[\u2013\u2014]/);
  });
});

describe("front page structure", () => {
  test("has lang, one h1, a description, landmarks, headings in order and the footer links", () => {
    expect(sheet).toContain('<html lang="en"');
    expect(sheet.match(/<h1[ >]/g)).toHaveLength(1);
    expect(sheet).toMatch(/<meta name="description" content="[^"]+">/);
    for (const tag of ["main", "article", "header", "footer", "aside"])
      expect(sheet).toContain(`<${tag}`);
    const levels = [...sheet.matchAll(/<h([1-6])[ >]/g)].map((m) => Number(m[1]));
    for (const [i, n] of levels.entries()) expect(n - (levels[i - 1] ?? 0)).toBeLessThanOrEqual(1);
    expect(sheet).toContain('<a href="/llms.txt">');
    expect(sheet).toContain('<a href="/index.md">');
    expect(sheet).not.toContain("/index.json");
  });

  test("the lead is the night's result across every repo, with the biggest headline", () => {
    expect(sheet).toContain('<article class="lead" id="top">');
    expect(sheet).toContain(`The night crew worked on ${nightTotals(crew).counts.repos} repos on`);
  });

  test("the second tier lists each repo that did not merge", () => {
    expect(sheet.match(/<span class="tag">Stopped<\/span>/g)).toHaveLength(5);
  });
});

describe("an edition over two dates with reach numbers", () => {
  const later = { ...one("broofa/mime", "merged"), date: "2026-12-23" };
  const two = [one("http-party/http-server", "merged"), later];
  const reach = {
    starsOn: "2026-12-23",
    week: { from: "2026-12-15", to: "2026-12-21" },
    repos: {
      "broofa/mime": { stars: 2361, npm: "mime", weeklyDownloads: 236335549 },
      "http-party/http-server": { stars: 14245, npm: "http-server", weeklyDownloads: 8883741 },
    },
  };
  const html = renderIndex(two, { reach, ranAgain: 1 });

  test("names both dates and the day of the latest run", () => {
    expect(html).toContain("on 2026-12-18 and 2026-12-23, target Node 24.");
    expect(html).toContain("Wednesday, December 23, 2026");
  });

  test("gives each repo and the whole edition their stars and downloads", () => {
    expect(html).toContain(
      '<p class="reach">2,361 GitHub stars, 236,335,549 npm downloads a week</p>',
    );
    expect(html).toContain("Together the 2 repos have 16,606 GitHub stars");
  });

  test("says when a repo ran again and which run the page shows", () => {
    expect(html).toContain("1 repo ran more than once, and its page shows the latest run.");
    expect(renderIndex(two, { reach, ranAgain: 12 })).toContain(
      "12 repos ran more than once, and their pages show the latest run.",
    );
    expect(renderIndex(two, { reach })).not.toContain("more than once");
  });

  test("leaves the numbers out when there are none", () =>
    expect(renderIndex(two)).not.toContain('class="reach"'));
});
