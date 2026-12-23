import type { MorningReport } from "./morningReport";
import { byCodeUnit } from "./text";

const sum = (reports: readonly MorningReport[], pick: (r: MorningReport) => number) =>
  reports.reduce((n, r) => n + pick(r), 0);

/** One report per repo, in run order: a repo that ran again keeps the report of its latest run folder. */
export function latestPerRepo<T extends { run: string; report: MorningReport }>(
  runs: readonly T[],
): T[] {
  const inOrder = [...runs].sort((a, b) => byCodeUnit(a.run, b.run));
  const latest = new Map(inOrder.map((x) => [x.report.repos[0]?.repo, x]));
  return inOrder.filter((x) => latest.get(x.report.repos[0]?.repo) === x);
}

/** One report for the whole edition: the per-repo reports added together, dated by the latest run. */
export function nightTotals(reports: readonly MorningReport[]): MorningReport {
  const first = reports[0];
  if (!first) throw new Error("no reports to total");
  const dates = [...new Set(reports.map((r) => r.date))].sort(byCodeUnit);
  const byDate = [...reports].sort((a, b) => byCodeUnit(a.date, b.date));
  const dead = new Map(byDate.flatMap((r) => r.deadFor).map((d) => [d.major, d]));
  return {
    date: dates.at(-1) ?? first.date,
    ...(dates.length > 1 ? { dates } : {}),
    target: first.target,
    counts: {
      repos: sum(reports, (r) => r.counts.repos),
      merged: sum(reports, (r) => r.counts.merged),
      blocked: sum(reports, (r) => r.counts.blocked),
      nothingToDo: sum(reports, (r) => r.counts.nothingToDo),
      unfinished: sum(reports, (r) => r.counts.unfinished),
    },
    pins: {
      planned: sum(reports, (r) => r.pins.planned),
      changed: sum(reports, (r) => r.pins.changed),
      merged: sum(reports, (r) => r.pins.merged),
    },
    gateBlocked: reports.flatMap((r) => r.gateBlocked),
    deadFor: [...dead.values()].sort((a, b) => b.major - a.major),
    untrusted: reports.flatMap((r) => r.untrusted),
    caught: reports.flatMap((r) => r.caught),
    stubs: reports.flatMap((r) => r.stubs),
    repos: reports.flatMap((r) => r.repos),
    ...(first.crew ? { crew: first.crew } : {}),
  };
}
