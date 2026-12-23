import type { MorningReport, RepoReport } from "./morningReport";
import { deadLines, outcomeText, pinsSummary } from "./reportText";

/** The front page of the HTML report as plain text: every sentence restates a field of the report. */

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const DAY_MS = 86_400_000;

/** The dateline: the run date spelled out, and the issue numbered by its day of the year. */
export function edition(date: string): { day: string; number: string } {
  const at = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(at.getTime())) return { day: date, number: "" };
  const year = at.getUTCFullYear();
  const dayOfYear = Math.floor((at.getTime() - Date.UTC(year, 0, 1)) / DAY_MS) + 1;
  return {
    day: `${DAYS[at.getUTCDay()]}, ${MONTHS[at.getUTCMonth()]} ${at.getUTCDate()}, ${year}`,
    number: `Vol. ${year} · No. ${dayOfYear}`,
  };
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const STOPPED_ALONE: Record<string, (repo: string) => string> = {
  "gate-blocked": (repo) => `The gate stops ${repo}`,
  "tests-failed": (repo) => `Tests stop ${repo}`,
  "merge-refused": (repo) => `${repo} passes the gate, merge refused`,
};

function headline(r: MorningReport): string {
  const { repos, merged, blocked, unfinished } = r.counts;
  const alone = repos === 1 ? r.repos[0] : undefined;
  if (repos > 0 && merged === repos)
    return alone
      ? `${alone.repo} merges on a green gate`
      : `All ${repos} repos merge on a green gate`;
  if (alone && blocked === 1)
    return (
      STOPPED_ALONE[alone.outcome ?? ""]?.(alone.repo) ?? `${alone.repo} is stopped before merge`
    );
  if (repos > 0 && unfinished === repos) return "The night did not finish";
  if (merged === 0 && blocked === 0 && unfinished === 0) return "Quiet night: no dead pins to lift";
  return resultLine(r);
}

function tag(r: MorningReport): string {
  const { repos, merged, blocked } = r.counts;
  if (repos > 0 && merged === repos) return "Merged";
  return blocked > 0 && merged === 0 ? "Stopped" : "Night report";
}

/** The counts a repo line carries: test runs, gate reads and hand-backs. */
export const repoCounts = (x: RepoReport, target: number) =>
  `${plural(x.tests.length, "test run")} on Node ${target}, ${plural(x.gates.length, "gate read")}, ${plural(x.handBacks, "Worker pass", "Worker passes")} handed back`;

export const repoLine = (x: RepoReport, target: number) =>
  `${x.repo}: ${outcomeText(x)}. ${repoCounts(x, target)}.`;

/** The run dates in words. */
export const ranOn = (r: MorningReport) => new Intl.ListFormat("en").format(r.dates ?? [r.date]);

export interface FrontPage {
  tag: string;
  headline: string;
  deck: string;
  body: string[];
}

/** How the repos ended; an outcome no repo had is left out. */
export function resultLine({ counts: c }: MorningReport): string {
  const parts: [number, string][] = [
    [c.merged, "merged"],
    [c.blocked, "stopped before merge"],
    [c.nothingToDo, "with no dead pins"],
    [c.unfinished, "unfinished"],
  ];
  return parts
    .filter(([n]) => n > 0)
    .map(([n, label]) => `${n} ${label}`)
    .join(", ");
}

export function frontPage(r: MorningReport): FrontPage {
  const c = r.counts;
  return {
    tag: tag(r),
    headline: headline(r),
    deck: `${deadLines(r)[0]} ${pinsSummary(r)}`,
    body: [
      `The night crew worked on ${plural(c.repos, "repo")} on ${ranOn(r)}, target Node ${r.target}. ${resultLine(r)}.`,
      ...r.repos.map((x) => repoLine(x, r.target)),
      ...(r.crew ? [r.crew] : []),
    ],
  };
}

export interface TickerItem {
  text: string;
  tone: "ok" | "bad" | "none";
}

/** The tape across the top: each repo's outcome, each dead Node line, the target. */
export const tickerItems = (r: MorningReport): TickerItem[] => [
  ...r.repos.map(
    (x): TickerItem => ({
      text: `${x.repo} ${outcomeText(x)}`,
      tone: x.outcome === "merged" ? "ok" : x.outcome === "nothing-to-do" ? "none" : "bad",
    }),
  ),
  ...r.deadFor
    .filter((d) => d.days !== null)
    .map((d): TickerItem => ({ text: `Node ${d.major} dead ${d.days} days`, tone: "bad" })),
  { text: `Target Node ${r.target}`, tone: "none" },
];

export type LeadScene = "merged" | "stopped" | "quiet";
/** Which picture leads the page: the open gate on any merge, the closed barrier when the gate only blocked. */
export const leadScene = (r: MorningReport): LeadScene =>
  r.counts.merged > 0 ? "merged" : r.counts.blocked > 0 ? "stopped" : "quiet";
