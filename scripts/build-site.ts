// bun run site [runsDir] [outDir]. Reads each repo's morning report JSON and writes the static site.
import { existsSync } from "node:fs";
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { MorningReport } from "../src/domain/morningReport";
import { frontOrder, type RepoReach } from "../src/domain/repoReach";
import { renderHtml } from "../src/domain/reportHtml";
import { pageName, sitePage } from "../src/domain/reportSite";
import { renderIndex } from "../src/domain/reportSiteFront";
import { indexMarkdown, llmsTxt } from "../src/domain/reportSiteText";
import { latestPerRepo, nightTotals } from "../src/domain/reportTotals";
import { robotsTxt, sitemapXml, vercelConfig } from "../src/domain/siteConfig";

const runsDir = process.argv[2] ?? join(import.meta.dir, "..", "runs");
const outDir = process.argv[3] ?? join(import.meta.dir, "..", "site");

/** The newest dated report in one repo's folder, without its extension. */
async function reportBase(folder: string): Promise<string> {
  const newest = (await readdir(folder)).filter((f) => /^\d{4}-\d\d-\d\d\.json$/.test(f)).sort();
  const name = newest.at(-1);
  if (!name) throw new Error(`no morning report in ${folder}`);
  return join(folder, name.replace(/\.json$/, ""));
}

const nights = (await readdir(runsDir)).filter((n) => existsSync(join(runsDir, n, "runs")));
const all = await Promise.all(
  nights.map(async (run) => {
    const folders = (await readdir(join(runsDir, run, "runs"))).sort();
    return Promise.all(
      folders.map(async (f) => {
        const base = await reportBase(join(runsDir, run, "runs", f));
        const report: MorningReport = await Bun.file(`${base}.json`).json();
        return { run, base, report };
      }),
    );
  }),
);
const runs = all.flat();
const reach: RepoReach = await Bun.file(join(runsDir, "repo-reach.json")).json();
const edition = frontOrder(latestPerRepo(runs), reach);
const shown = new Set(edition);
const ranAgain = new Set(runs.filter((x) => !shown.has(x)).map((x) => x.report.repos[0]?.repo))
  .size;
const reports = edition.map((x) => x.report);
const facts = { reach, ranAgain };

// name -> every file one report writes
const files = new Map<string, Record<string, string>>();
await Promise.all(
  edition.map(async ({ base, report }) => {
    const [repo, ...more] = report.repos;
    if (!repo || more.length)
      throw new Error(`expected one repo per report, got ${report.repos.length}`);
    const name = pageName(repo.repo);
    const [md, json] = await Promise.all([
      Bun.file(`${base}.md`).text(),
      Bun.file(`${base}.json`).text(),
    ]);
    if (files.has(name)) throw new Error(`two reports share the page name ${name}`);
    files.set(name, {
      [`${name}.html`]: sitePage(renderHtml(report), report),
      [`${name}.md`]: md,
      [`${name}.json`]: json,
    });
  }),
);

const out: Record<string, string> = {
  "index.html": renderIndex(reports, facts),
  "index.md": indexMarkdown(reports, facts),
  "llms.txt": llmsTxt(reports, facts),
  "robots.txt": robotsTxt(),
  "sitemap.xml": sitemapXml(nightTotals(reports).date, [...files.keys()].sort()),
  "vercel.json": `${JSON.stringify(vercelConfig(), null, 2)}\n`,
  ...Object.assign({}, ...files.values()),
};

// Clear only what an earlier build wrote: dot-files (.vercel, .env.local) belong to the deploy, not to this script.
await mkdir(outDir, { recursive: true });
for (const f of await readdir(outDir))
  if (!f.startsWith(".")) await rm(join(outDir, f), { recursive: true, force: true });
await Promise.all(Object.entries(out).map(([f, text]) => writeFile(join(outDir, f), text)));
console.log(`wrote ${files.size} pages and ${Object.keys(out).length} files to ${outDir}`);
