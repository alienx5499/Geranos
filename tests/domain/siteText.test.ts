import { describe, expect, test } from "bun:test";
import type { MorningReport, RepoReport } from "../../src/domain/morningReport";
import { indexMarkdown, llmsTxt } from "../../src/domain/reportSiteText";
import { nightTotals } from "../../src/domain/reportTotals";
import { robotsTxt, SITE_ORIGIN, sitemapXml, vercelConfig } from "../../src/domain/siteConfig";
import { REPORT } from "../support/morning";

const one = (repo: string, outcome: RepoReport["outcome"]): MorningReport => ({
  ...REPORT,
  counts: {
    repos: 1,
    merged: outcome === "merged" ? 1 : 0,
    blocked: outcome === "merged" ? 0 : 1,
    nothingToDo: 0,
    unfinished: 0,
  },
  repos: [{ ...(REPORT.repos[0] as RepoReport), repo, outcome }],
});
const crew = [one("http-party/http-server", "merged"), one("broofa/mime", "gate-blocked")];

describe("nightTotals", () => {
  test("adds the counts and keeps every repo", () => {
    const t = nightTotals(crew);
    expect(t.counts).toMatchObject({ repos: 2, merged: 1, blocked: 1 });
    expect(t.repos.map((r) => r.repo)).toEqual(["http-party/http-server", "broofa/mime"]);
  });
  test("refuses no reports", () => expect(() => nightTotals([])).toThrow("no reports"));
});

describe("llmsTxt", () => {
  const txt = llmsTxt(crew);
  test("opens with the title and plain sentences in first person", () => {
    expect(txt.startsWith("# The Geranos Times\n\n> I took 2 repos to Node")).toBe(true);
  });
  test("has one line per page with outcome, numbers and the text copies", () => {
    expect(txt).toContain(
      `- [broofa/mime](${SITE_ORIGIN}/broofa-mime): blocked by the quality gate.`,
    );
    expect(txt).toContain(
      `Markdown: ${SITE_ORIGIN}/broofa-mime.md JSON: ${SITE_ORIGIN}/broofa-mime.json`,
    );
    expect(txt.match(/^- \[[a-z-]+\/[a-z-]+\]/gm)).toHaveLength(2);
    expect(txt).toContain(`${SITE_ORIGIN}/index.md`);
  });
  test("has no dash characters", () => expect(txt).not.toMatch(/[\u2013\u2014]/));
});

describe("indexMarkdown", () => {
  const md = indexMarkdown(crew);
  test("mirrors the front page: headline, numbers, dead lines and a link per repo", () => {
    expect(md).toMatch(/^# The Geranos Times\n/);
    expect(md).toContain("## The night in numbers");
    expect(md).toContain("## Dead Node lines");
    expect(md).toContain("- [broofa/mime](/broofa-mime):");
    expect(md).toContain("[Markdown](/broofa-mime.md), [JSON](/broofa-mime.json)");
    expect(md).not.toMatch(/[\u2013\u2014]/);
  });
});

describe("site files", () => {
  test("robots allows everything and names the sitemap", () => {
    expect(robotsTxt()).toContain("Allow: /");
    expect(robotsTxt()).toContain(`Sitemap: ${SITE_ORIGIN}/sitemap.xml`);
  });
  test("sitemap lists the index and every page", () => {
    const xml = sitemapXml("2026-12-19", ["a-b", "c-d"]);
    for (const p of ["", "/a-b", "/c-d", "/llms.txt"])
      expect(xml).toContain(`<loc>${SITE_ORIGIN}${p}</loc>`);
  });
  test("vercel config keeps clean urls and the CSP, and types .md and .txt as utf-8", () => {
    const v = vercelConfig();
    expect(v.cleanUrls).toBe(true);
    expect(JSON.stringify(v)).toContain("default-src 'none'");
    const types = v.headers.flatMap((h) => h.headers.map((x) => x.value));
    expect(types).toContain("text/markdown; charset=utf-8");
    expect(types).toContain("text/plain; charset=utf-8");
  });
});
