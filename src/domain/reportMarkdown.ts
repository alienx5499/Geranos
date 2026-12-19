import type { MorningReport, RepoReport } from "./morningReport";
import { cell } from "./prText";
import {
  deadLines,
  headlineNumbers,
  honestSections,
  NO_MOVES,
  NO_SURVEY,
  outcomeText,
  pinsSummary,
  repoFacts,
} from "./reportText";

const bullets = (items: readonly string[], empty: string) =>
  items.length ? items.map((i) => `- ${i}`) : [empty];

function pinTable(r: RepoReport): string[] {
  if (r.moves === null) return [NO_SURVEY];
  if (r.moves.length === 0) return [NO_MOVES];
  return [
    "| File | Line | From | To | Changed |",
    "| --- | --- | --- | --- | --- |",
    ...r.moves.map(
      (m) =>
        `| ${cell(m.file)} | ${m.line} | \`${cell(m.from)}\` | \`${cell(m.to)}\` | ${m.changed ? "yes" : "no"} |`,
    ),
  ];
}

const repoSection = (r: RepoReport, target: number) => [
  `### ${r.repo}: ${outcomeText(r.outcome)}`,
  "",
  ...pinTable(r),
  "",
  ...repoFacts(r, target).map(([label, value]) => `- ${label}: ${value}`),
  "",
];

/** The morning report as Markdown. */
export function renderMarkdown(r: MorningReport): string {
  const [lead, ...more] = deadLines(r);
  return [
    "# Upgrade desk, night edition",
    "",
    `_${r.date}, target Node ${r.target}_`,
    "",
    ...(r.crew ? [`_${r.crew}_`, ""] : []),
    `**${lead}**`,
    ...more.flatMap((m) => ["", m]),
    "",
    "## Front page",
    "",
    headlineNumbers(r)
      .map(([label, n]) => `**${n}** ${label}`)
      .join(" · "),
    "",
    pinsSummary(r),
    "",
    ...honestSections(r).flatMap((s) => [`## ${s.title}`, "", ...bullets(s.items, s.empty), ""]),
    "## Repos",
    "",
    ...r.repos.flatMap((repo) => repoSection(repo, r.target)),
  ].join("\n");
}
