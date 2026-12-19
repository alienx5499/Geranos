import type { MorningReport, RepoReport } from "./morningReport";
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

// System fonts only: the page must open offline with nothing fetched.
const STYLE = `
:root{--ink:#1b1a17;--paper:#f6f1e7;--rule:#1b1a17;--muted:#5d584e;--ok:#1f6b3a;--bad:#a3201c}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:17px/1.5 Georgia,"Times New Roman",serif}
main{max-width:1080px;margin:0 auto;padding:32px 24px 48px}
.mast{text-align:center;border-bottom:4px double var(--rule);padding-bottom:12px}
.kicker,.dateline,.label,th{font:600 12px/1.4 ui-monospace,Menlo,monospace;letter-spacing:.06em;text-transform:uppercase}
.mast h1{font-size:clamp(34px,6vw,60px);line-height:1.05;margin:6px 0}
.dateline{color:var(--muted);border-top:1px solid var(--rule);padding-top:8px;margin:10px 0 0}
.lead{text-align:center;padding:18px 0;border-bottom:1px solid var(--rule)}
.lead h2{font-size:clamp(24px,3.4vw,36px);margin:0;text-wrap:balance}
.lead p{margin:6px 0 0;color:var(--muted)}
.numbers{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));border-bottom:1px solid var(--rule)}
.numbers div{padding:14px 10px;text-align:center;border-right:1px solid #cfc7b6}
.numbers div:last-child{border-right:0}
.numbers b{display:block;font-size:34px;line-height:1.1}
.pins{text-align:center;margin:10px 0 0;color:var(--muted)}
.cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:24px;margin:22px 0;border-bottom:1px solid var(--rule);padding-bottom:18px}
.cols h3,.repos>h3{font-size:20px;border-bottom:1px solid var(--rule);margin:0 0 8px;padding-bottom:4px}
.cols ul{margin:0;padding-left:18px}.cols li{margin:0 0 6px}
.cols .empty{color:var(--muted);font-style:italic;margin:0}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:20px}
.card{position:relative;border:1px solid var(--rule);background:#fffdf8;padding:16px 16px 10px}
.card h4{font-size:20px;margin:0 110px 2px 0;word-break:break-word}
.card .outcome{margin:0 0 10px;color:var(--muted);font-style:italic}
.stamp{position:absolute;top:14px;right:12px;transform:rotate(-6deg);border:2px solid;padding:2px 8px;font:700 13px/1.4 ui-monospace,Menlo,monospace;text-transform:uppercase}
.stamp.ok{color:var(--ok)}.stamp.bad{color:var(--bad)}.stamp.none{color:var(--muted)}
table{width:100%;border-collapse:collapse;font-size:14px;margin:0 0 10px}
th,td{text-align:left;border-bottom:1px solid #d8d0bf;padding:4px 6px;vertical-align:top}
code{font:13px ui-monospace,Menlo,monospace;word-break:break-all}
dl{margin:0;font-size:15px}dt{margin-top:6px}dd{margin:0;word-break:break-word}
footer{margin-top:28px;border-top:4px double var(--rule);padding-top:10px;color:var(--muted);font-size:14px;text-align:center}
`;

const list = (items: readonly string[], empty: string) =>
  items.length
    ? `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`
    : `<p class="empty">${esc(empty)}</p>`;

function pinTable(r: RepoReport): string {
  if (r.moves === null) return `<p>${esc(NO_SURVEY)}</p>`;
  if (r.moves.length === 0) return `<p>${esc(NO_MOVES)}</p>`;
  const rows = r.moves
    .map(
      (m) =>
        `<tr><td>${esc(m.file)}:${m.line}</td><td><code>${esc(m.from)}</code></td><td><code>${esc(m.to)}</code></td><td>${m.changed ? "yes" : "no"}</td></tr>`,
    )
    .join("");
  return `<table><thead><tr><th>Pin</th><th>From</th><th>To</th><th>Changed</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function card(r: RepoReport, target: number): string {
  const stamp = gateStamp(r);
  const facts = repoFacts(r, target)
    .map(([label, value]) => `<dt class="label">${esc(label)}</dt><dd>${esc(value)}</dd>`)
    .join("");
  return `<article class="card"><span class="stamp ${stamp.tone}">${esc(stamp.text)}</span><h4>${esc(r.repo)}</h4><p class="outcome">${esc(outcomeText(r.outcome))}</p>${pinTable(r)}<dl>${facts}</dl></article>`;
}

/** The morning report as one self-contained page: inline CSS, no script, nothing fetched. */
export function renderHtml(r: MorningReport): string {
  const [lead, ...more] = deadLines(r);
  const numbers = headlineNumbers(r)
    .map(([label, n]) => `<div><b>${n}</b><span class="label">${esc(label)}</span></div>`)
    .join("");
  const sections = honestSections(r)
    .map((s) => `<section><h3>${esc(s.title)}</h3>${list(s.items, s.empty)}</section>`)
    .join("");
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Upgrade desk, night edition: ${esc(r.date)}</title>
<style>${STYLE}</style></head>
<body><main>
<header class="mast"><p class="kicker">Geranos</p><h1>Upgrade desk, night edition</h1><p class="dateline">${esc(r.date)} · target Node ${r.target}</p>${r.crew ? `<p class="dateline">${esc(r.crew)}</p>` : ""}</header>
<section class="lead"><h2>${esc(lead ?? "")}</h2>${more.map((m) => `<p>${esc(m)}</p>`).join("")}</section>
<section class="numbers">${numbers}</section>
<p class="pins">${esc(pinsSummary(r))}</p>
<div class="cols">${sections}</div>
<section class="repos"><h3>Repos</h3><div class="grid">${r.repos.map((x) => card(x, r.target)).join("")}</div></section>
<footer>Every line on this page comes from the night's ledger, the Scribe's reports, the stand-in notices and the endoflife.date cycle data. Where a field is missing, the page says so.</footer>
</main></body></html>
`;
}
