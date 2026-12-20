// bun run site [runsDir] [outDir]. Reads each repo's morning report JSON and writes the static site.
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { MorningReport } from "../src/domain/morningReport";
import { renderHtml } from "../src/domain/reportHtml";
import { pageName, sitePage } from "../src/domain/reportSite";
import { renderIndex } from "../src/domain/reportSiteFront";
import { indexMarkdown, llmsTxt } from "../src/domain/reportSiteText";
import { robotsTxt, sitemapXml, vercelConfig } from "../src/domain/siteConfig";

const DAY = "2026-12-19";
const runsDir = process.argv[2] ?? join(import.meta.dir, "..", "runs", DAY, "runs");
const outDir = process.argv[3] ?? join(import.meta.dir, "..", "site");

const folders = (await readdir(runsDir)).sort();
const reports: MorningReport[] = await Promise.all(
  folders.map((f) => Bun.file(join(runsDir, f, `${DAY}.json`)).json()),
);

// name -> every file one report writes
const files = new Map<string, Record<string, string>>();
await Promise.all(
  folders.map(async (folder, i) => {
    const report = reports[i] as MorningReport;
    const [repo, ...more] = report.repos;
    if (!repo || more.length)
      throw new Error(`expected one repo per report, got ${report.repos.length}`);
    const name = pageName(repo.repo);
    if (files.has(name)) throw new Error(`two reports share the page name ${name}`);
    files.set(name, {
      [`${name}.html`]: sitePage(renderHtml(report), report),
      [`${name}.md`]: await Bun.file(join(runsDir, folder, `${DAY}.md`)).text(),
      [`${name}.json`]: await Bun.file(join(runsDir, folder, `${DAY}.json`)).text(),
    });
  }),
);

const out: Record<string, string> = {
  "index.html": renderIndex(reports),
  "index.md": indexMarkdown(reports),
  "llms.txt": llmsTxt(reports),
  "robots.txt": robotsTxt(),
  "sitemap.xml": sitemapXml(DAY, [...files.keys()].sort()),
  "vercel.json": `${JSON.stringify(vercelConfig(), null, 2)}\n`,
  ...Object.assign({}, ...files.values()),
};

// Clear only what an earlier build wrote: dot-files (.vercel, .env.local) belong to the deploy, not to this script.
await mkdir(outDir, { recursive: true });
for (const f of await readdir(outDir))
  if (!f.startsWith(".")) await rm(join(outDir, f), { recursive: true, force: true });
await Promise.all(Object.entries(out).map(([f, text]) => writeFile(join(outDir, f), text)));
console.log(`wrote ${files.size} pages and ${Object.keys(out).length} files to ${outDir}`);
