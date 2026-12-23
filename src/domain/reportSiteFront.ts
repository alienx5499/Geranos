import type { MorningReport, RepoReport } from "./morningReport";
import { type RepoReach, reachLine } from "./repoReach";
import { byline, DESK, esc, LEAD, list, numbers, ticker } from "./reportHtml";
import { pageName } from "./reportSite";
import { INDEX_STYLE } from "./reportSiteStyle";
import { type EditionFacts, frontParagraphs, keyNumbers } from "./reportSiteText";
import { edition, frontPage, leadScene, repoCounts } from "./reportStory";
import { deadLines, gateStamp, outcomeText } from "./reportText";
import { nightTotals } from "./reportTotals";

const entry = (x: RepoReport, target: number, reach?: RepoReach) => {
  const stamp = gateStamp(x);
  return `<li class="edition ${stamp.tone}"><h3><a href="/${pageName(x.repo)}">${esc(x.repo).replace("/", "/<wbr>")}</a></h3><p class="outcome">${esc(outcomeText(x.outcome))}</p>${reach ? `<p class="reach">${esc(reachLine(reach, x.repo))}</p>` : ""}<p class="nums">${esc(keyNumbers(x, target))}</p><p class="gate ${stamp.tone}">${esc(stamp.text)}</p></li>`;
};

/** The second tier: each repo that did not merge, with what its own report says. */
const stopped = (reports: readonly MorningReport[]) =>
  reports
    .flatMap((r) => r.repos.map((x) => ({ x, r })))
    .filter(({ x }) => x.outcome !== "merged")
    .map(({ x, r }) => {
      const why = r.gateBlocked.find((g) => g.repo === x.repo)?.reason;
      const text = `${outcomeText(x.outcome)}. ${repoCounts(x, r.target)}.${why ? ` ${why}.` : ""}`;
      return `<section class="story"><span class="tag">Stopped</span><h2><a href="/${pageName(x.repo)}">${esc(x.repo)}</a></h2><p>${esc(text)}</p></section>`;
    })
    .join("");

/** The front page: the night's result across every repo, a second tier for what stopped, the numbers, and an index of the pages. */
export function renderIndex(reports: readonly MorningReport[], facts: EditionFacts = {}): string {
  const t = nightTotals(reports);
  const page = frontPage(t);
  const { day, number } = edition(t.date);
  const lede = frontParagraphs(t, facts);
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>The Geranos Times. Morning edition: ${esc(t.date)}</title>
<meta name="description" content="${esc(`${page.headline}. ${lede[0]}`)}">
<style>${INDEX_STYLE}</style></head>
<body>${ticker(t)}<main class="sheet">
<header>
<div class="dateline"><span>${esc(number)}</span><span class="day">${esc(day)}</span><span class="right">Morning edition &middot; Target Node ${t.target}</span></div>
<h1 class="plate">The Geranos Times</h1>
</header>
<div class="frontpage">
<article class="lead" id="top"><span class="tag">${esc(page.tag)}</span><h2>${esc(page.headline)}</h2><p class="deck">${esc(page.deck)}</p>${byline("Scribe", DESK.Scribe)}
${LEAD[leadScene(t)]}
<div class="body">${lede.map((p) => `<p>${esc(p)}</p>`).join("")}</div></article>
<aside class="rail">${numbers(t)}${stopped(reports)}<section class="story"><span class="tag">Obituaries</span><h2>Dead Node lines</h2>${list(deadLines(t), "")}</section></aside>
</div>
<section id="reports"><div class="band"><h2>One page for each repo</h2></div>
<ul class="editions">${t.repos.map((x) => entry(x, t.target, facts.reach)).join("")}</ul></section>
<footer>Every line comes from the night's ledger and the Scribe's reports.<p class="plain">Plain text: <a href="/index.md">Markdown</a> &middot; <a href="/llms.txt">llms.txt</a></p></footer>
</main></body></html>
`;
}
