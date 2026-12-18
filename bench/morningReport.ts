// Growth benchmark for the morning report. Usage: bun bench/morningReport.ts <repos>
import type { LedgerEntry, StepName } from "../src/domain/ledger";
import { buildMorningReport } from "../src/domain/morningReport";
import { renderHtml } from "../src/domain/reportHtml";
import { renderMarkdown } from "../src/domain/reportMarkdown";

const n = Number(process.argv[2] ?? 1000);
const repos = Array.from({ length: n }, (_, i) => `org/repo-${i}`);
const done = (repo: string, step: StepName, content: unknown, attempt = 1): LedgerEntry => ({
  key: `${repo}${step}${attempt}`,
  repo,
  target: 24,
  step,
  attempt,
  phase: "done",
  output: { content },
});
const pins = Array.from({ length: 5 }, (_, i) => ({
  file: `f${i}`,
  line: i + 1,
  raw: "node:20",
  major: 20,
  dead: true,
  replacement: "node:24",
}));
const gate = {
  passed: false,
  status: "ERROR",
  reason: "r",
  failedConditions: ["c"],
  trail: { fixed: ["F"], introduced: [{ key: "N" }], unchanged: ["U"] },
};
// Interleaved, as concurrent jobs append them.
const entries = [
  ...repos.map((r) => done(r, "survey", { pins })),
  ...repos.map((r) => done(r, "edit", { changed: ["f0"] })),
  ...repos.map((r) => done(r, "verify", { passed: false, failing: ["a <b>"] })),
  ...repos.map((r) => done(r, "edit", { changed: ["f1"] }, 2)),
  ...repos.map((r) => done(r, "verify", { passed: true, failing: [] }, 2)),
  ...repos.map((r) => done(r, "open-pr", { pr: `https://x/${r}` })),
  ...repos.map((r) => done(r, "gate", gate)),
  ...repos.map((r) => done(r, "report", { outcome: "gate-blocked" })),
];
const cycles = [{ cycle: 20, eol: "2026-04-30", lts: "2023-10-24" }];
const t0 = performance.now();
const report = buildMorningReport({
  date: new Date("2026-12-18"),
  target: 24,
  repos,
  entries,
  reports: [],
  stubs: [],
  cycles,
});
const t1 = performance.now();
const md = renderMarkdown(report);
const t2 = performance.now();
const html = renderHtml(report);
const t3 = performance.now();
console.log(
  JSON.stringify({
    repos: n,
    entries: entries.length,
    buildMs: +(t1 - t0).toFixed(2),
    mdMs: +(t2 - t1).toFixed(2),
    htmlMs: +(t3 - t2).toFixed(2),
    mdKB: md.length >> 10,
    htmlKB: html.length >> 10,
  }),
);
