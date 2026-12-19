import type { MorningReport } from "./morningReport";

const sum = (reports: readonly MorningReport[], pick: (r: MorningReport) => number) =>
  reports.reduce((n, r) => n + pick(r), 0);

/** One report for the whole night: the per-repo reports added together, so the front page reads them as one. */
export function nightTotals(reports: readonly MorningReport[]): MorningReport {
  const first = reports[0];
  if (!first) throw new Error("no reports to total");
  const dead = new Map(reports.flatMap((r) => r.deadFor).map((d) => [d.major, d]));
  return {
    date: first.date,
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
