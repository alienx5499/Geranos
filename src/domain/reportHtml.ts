import caughtPicture from "./art/press-caught.txt" with { type: "text" };
import dawnPicture from "./art/press-dawn.txt" with { type: "text" };
import gatePicture from "./art/press-gate.txt" with { type: "text" };
import mergedPicture from "./art/press-merged.txt" with { type: "text" };
import stoppedPicture from "./art/press-stopped.txt" with { type: "text" };
import type { MorningReport, RepoReport } from "./morningReport";
import { STYLE } from "./reportHtmlStyle";
import { edition, frontPage, type LeadScene, leadScene, tickerItems } from "./reportStory";
import {
  deadLines,
  gateStamp,
  headlineNumbers,
  honestSections,
  NO_MOVES,
  NO_SURVEY,
  outcomeText,
  pinsSummary,
  repoFacts,
} from "./reportText";

const ENTITY: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
const SPECIAL = /[&<>"']/;
/** Text from the run (repo names, test names, reasons) is never markup. Most text has nothing to escape, so test first. */
export const esc = (text: string) =>
  SPECIAL.test(text) ? text.replace(/[&<>"']/g, (c) => ENTITY[c] ?? c) : text;

const picture = (data: string, alt: string) =>
  `<img alt="${esc(alt)}" src="data:image/webp;base64,${data.trim()}">`;

export const list = (items: readonly string[], empty: string) =>
  items.length
    ? `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`
    : `<p class="empty">${esc(empty)}</p>`;

const figure = (data: string, alt: string, caption: string) =>
  `<figure>${picture(data, alt)}<figcaption>${esc(caption)}</figcaption></figure>`;

/** The pictures are drawings of the quay, never of the run itself, and each caption says so. */
export const LEAD: Record<LeadScene, string> = {
  merged: figure(
    mergedPicture,
    "A harbour crane lowers a container past a raised barrier at sunrise",
    "The barrier is up. An illustration, not a photograph of the run.",
  ),
  stopped: figure(
    stoppedPicture,
    "A warden with a lantern holds a container at a lowered barrier under the moon",
    "The barrier stays down. An illustration, not a photograph of the run.",
  ),
  quiet: figure(
    dawnPicture,
    "A harbour crane, a row of containers and the quay office at first light",
    "The quay at first light. An illustration, not a photograph of the run.",
  ),
};

export const byline = (who: string, desk: string) =>
  `<p class="byline">By the ${esc(who)}<b>${esc(desk)}</b></p>`;

/** Each role files from its own desk. */
export const DESK = {
  Warden: "Gate desk",
  Surveyor: "Survey desk",
  Scribe: "Upgrade desk",
} as const;

const story = (id: string, tag: string, title: string, who: keyof typeof DESK, body: string) =>
  `<section class="story" id="${id}"><span class="tag">${esc(tag)}</span><h2>${esc(title)}</h2>${byline(who, DESK[who])}${body}</section>`;

export function ticker(r: MorningReport): string {
  const items = tickerItems(r)
    .map((i) => `<span class="${i.tone}">${esc(i.text)}</span>`)
    .join("");
  // the tape holds the items twice so the loop has no seam; the second copy is hidden from readers
  return `<div class="ticker"><div class="tape"><div>${items}</div><div aria-hidden="true">${items}</div></div></div>`;
}

function masthead(r: MorningReport): string {
  const { day, number } = edition(r.date);
  const repos = `${r.counts.repos} ${r.counts.repos === 1 ? "repo" : "repos"}`;
  return `<header>
<div class="ears"><p class="motto">&ldquo;Every line from the night&rsquo;s ledger&rdquo;</p><p class="mid">Night edition</p><p class="right">Target Node ${r.target} &middot; ${repos} on the list</p></div>
<h1 class="plate">The Geranos Times</h1>
<div class="dateline"><span>${esc(number)}</span><span class="day">${esc(day)}</span><span class="right">Upgrade desk, night edition</span></div>
<nav class="sections"><a href="#top">Top story</a><a href="#gate">The gate</a><a href="#caught">Caught</a><a href="#numbers">Numbers</a><a href="#obituaries">Obituaries</a><a href="#trust">Not trusted</a><a href="#repos">Repo pages</a></nav>
</header>`;
}

function lead(r: MorningReport): string {
  const page = frontPage(r);
  return `<article class="lead" id="top"><span class="tag">${esc(page.tag)}</span><h2>${esc(page.headline)}</h2><p class="deck">${esc(page.deck)}</p>${byline("Scribe", DESK.Scribe)}
${LEAD[leadScene(r)]}
<div class="body">${page.body.map((p) => `<p>${esc(p)}</p>`).join("")}</div></article>`;
}

export function numbers(r: MorningReport): string {
  const rows = headlineNumbers(r)
    .map(([label, n]) => `<div><dt>${esc(label)}</dt><dd>${n}</dd></div>`)
    .join("");
  return `<section class="box" id="numbers"><h3>The night in numbers</h3><dl>${rows}</dl><p>${esc(pinsSummary(r))}</p></section>`;
}

function pinTable(r: RepoReport): string {
  if (r.moves === null) return `<p>${esc(NO_SURVEY)}</p>`;
  if (r.moves.length === 0) return `<p>${esc(NO_MOVES)}</p>`;
  const rows = r.moves
    .map(
      (m) =>
        `<tr><td><code>${esc(m.file)}:${m.line}</code></td><td><code>${esc(m.from)}</code></td><td><code>${esc(m.to)}</code></td><td>${m.changed ? "yes" : "no"}</td></tr>`,
    )
    .join("");
  return `<table><thead><tr><th>Pin</th><th>From</th><th>To</th><th>Changed</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function card(r: RepoReport, target: number): string {
  const stamp = gateStamp(r);
  const facts = repoFacts(r, target)
    .map(
      ([label, value]) => `<div><dt class="label">${esc(label)}</dt><dd>${esc(value)}</dd></div>`,
    )
    .join("");
  return `<article class="card"><span class="stamp ${stamp.tone}">${esc(stamp.text)}</span><h4>${esc(r.repo)}</h4><p class="outcome">${esc(outcomeText(r.outcome))}</p>${pinTable(r)}<dl class="facts">${facts}</dl></article>`;
}

/** The morning report as one self-contained newspaper page: inline CSS, font and pictures, no script, nothing fetched. */
export function renderHtml(r: MorningReport): string {
  const [blocked, caught, untrusted] = honestSections(r);
  const gatePic = figure(
    gatePicture,
    "A stone gate house and its barrier on the quay",
    "The gate house. Illustration.",
  );
  const caughtPic = figure(
    caughtPicture,
    "A warden shines a lantern into an open container",
    "The Warden's round. Illustration.",
  );
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>The Geranos Times. Upgrade desk, night edition: ${esc(r.date)}</title>
<style>${STYLE}</style></head>
<body>${ticker(r)}<main class="sheet">
${masthead(r)}
<div class="front">
<div class="side">${blocked ? story("gate", "The gate", blocked.title, "Warden", gatePic + list(blocked.items, blocked.empty)) : ""}${story("obituaries", "Obituaries", "Dead Node lines", "Surveyor", list(deadLines(r), ""))}${untrusted ? story("trust", "Caution", untrusted.title, "Scribe", list(untrusted.items, untrusted.empty)) : ""}</div>
<div class="mid">${lead(r)}${numbers(r)}</div>
<div class="side last">${caught ? story("caught", "Blotter", caught.title, "Warden", caughtPic + list(caught.items, caught.empty)) : ""}</div>
</div>
<section id="repos"><div class="band"><h3>Repo pages</h3></div><div class="grid">${r.repos.map((x) => card(x, r.target)).join("")}</div></section>
<footer>Every line on this page comes from the night's ledger, the Scribe's reports, the stand-in notices and the endoflife.date cycle data. Where a field is missing, the page says so.</footer>
</main></body></html>
`;
}
