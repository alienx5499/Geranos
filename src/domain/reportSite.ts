import type { MorningReport } from "./morningReport";
import { esc } from "./reportHtml";
import { SITE_STYLE } from "./reportSiteStyle";
import { repoLine } from "./reportStory";

/** File and URL name for a repo's page: lowercase letters and digits, one dash between runs. */
export const pageName = (repo: string) =>
  repo
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const SHEET = '<main class="sheet">';

/** A report page for the site build: the same page plus a way back to the index. */
export function withIndexLink(page: string): string {
  if (!page.includes(SHEET)) throw new Error("report page has no sheet to link from");
  return page
    .replace("</head>", `<style>${SITE_STYLE}</style></head>`)
    .replace(SHEET, `${SHEET}<a class="all" href="/">All editions</a>`);
}

/** The footer line every site page ends with: plain links to the text copies. */
export const plainLinks = (name: string) =>
  `<p class="plain">Plain text: <a href="/${name}.md">Markdown</a> &middot; <a href="/${name}.json">JSON</a> &middot; <a href="/llms.txt">llms.txt</a></p>`;

/** A report page as the site serves it: back link, meta description, and links to its Markdown and JSON copies. */
export function sitePage(page: string, report: MorningReport): string {
  const repo = report.repos[0];
  if (!repo) throw new Error("report has no repo");
  const description = `${repoLine(repo, report.target)} Night of ${report.date}.`;
  return withIndexLink(page)
    .replace("</title>", `</title>\n<meta name="description" content="${esc(description)}">`)
    .replace("</footer>", `${plainLinks(pageName(repo.repo))}</footer>`);
}
