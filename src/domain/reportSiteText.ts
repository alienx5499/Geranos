import type { MorningReport, RepoReport } from "./morningReport";
import { pageName } from "./reportSite";
import { edition, frontPage, plural, repoCounts } from "./reportStory";
import { deadLines, headlineNumbers, outcomeText } from "./reportText";
import { nightTotals } from "./reportTotals";
import { SITE_ORIGIN } from "./siteConfig";

/** Key numbers for one repo: pin moves, then test runs, gate reads and hand-backs. */
export const keyNumbers = (r: RepoReport, target: number) =>
  `${r.moves === null ? "no survey recorded" : plural(r.moves.length, "pin move")}, ${repoCounts(r, target)}`;

const repoLinks = (reports: readonly MorningReport[], base: string) =>
  reports.flatMap((r) => r.repos.map((x) => ({ x, r, url: `${base}/${pageName(x.repo)}` })));

/** llms.txt: what the site is in plain words, then one line per page. */
export function llmsTxt(reports: readonly MorningReport[]): string {
  const t = nightTotals(reports);
  const c = t.counts;
  const lines = repoLinks(reports, SITE_ORIGIN).map(
    ({ x, r, url }) =>
      `- [${x.repo}](${url}): ${outcomeText(x.outcome)}. ${keyNumbers(x, r.target)}. Markdown: ${url}.md JSON: ${url}.json`,
  );
  return `# The Geranos Times

> I took ${plural(c.repos, "repo")} to Node ${t.target} on the night of ${t.date}. ${c.merged} merged, ${c.blocked} stopped before merge, ${c.nothingToDo} had no dead pins and ${c.unfinished} did not finish.
> Each page is the morning report for one repo. Every line comes from the night's ledger and the Scribe's report for that repo.
> Each page has a Markdown copy and a JSON copy at the same address with .md or .json added.

## Reports

${lines.join("\n")}

## Plain text

- [Front page as Markdown](${SITE_ORIGIN}/index.md)
- [Sitemap](${SITE_ORIGIN}/sitemap.xml)
`;
}

/** The front page in Markdown, same story and same numbers as index.html. */
export function indexMarkdown(reports: readonly MorningReport[]): string {
  const t = nightTotals(reports);
  const page = frontPage(t);
  const { day, number } = edition(t.date);
  const items = repoLinks(reports, "").map(
    ({ x, r, url }) =>
      `- [${x.repo}](${url}): ${outcomeText(x.outcome)}. ${keyNumbers(x, r.target)}. [Markdown](${url}.md), [JSON](${url}.json)`,
  );
  return `# The Geranos Times

${day}. ${number}. Morning edition, target Node ${t.target}.

## ${page.headline}

${page.deck}

${[page.body[0], t.crew].filter(Boolean).join("\n\n")}

## The night in numbers

${headlineNumbers(t)
  .map(([label, n]) => `- ${label}: ${n}`)
  .join("\n")}

## Dead Node lines

${deadLines(t)
  .map((l) => `- ${l}`)
  .join("\n")}

## Reports

${items.join("\n")}

[llms.txt](/llms.txt)
`;
}
