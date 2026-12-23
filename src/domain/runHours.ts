import { contentOf, type LedgerEntry } from "./ledger";
import { plural } from "./reportStory";

/** One start of `run.sh`, read back from the log and ledger it left. */
export interface Run {
  name: string;
  from: string;
  to: string;
  seconds: number;
  repos: number;
  merged: number;
  /** the log has its last line, so nobody stopped the run by hand */
  finished: boolean;
}

const STAMP = /^=== (\d{4}-\d\d-\d\d \d\d:\d\d:\d\d) [+-]\d{4} (.*)$/gm;
const seconds = (at: string) => Date.parse(`${at.replace(" ", "T")}Z`) / 1000;

export function runOf(name: string, log: string, ledger: readonly LedgerEntry[]): Run {
  const lines = [...log.matchAll(STAMP)].map(([, at = "", text = ""]) => ({ at, text }));
  const [first, last] = [lines[0], lines.at(-1)];
  if (!first || !last) throw new Error(`${name}: no timestamps in the log`);
  const merges = ledger.filter(
    (e) =>
      e.step === "merge" &&
      e.phase === "done" &&
      (contentOf(e.output) as { merged?: boolean } | null)?.merged === true,
  );
  return {
    name,
    from: first.at,
    to: last.at,
    seconds: seconds(last.at) - seconds(first.at),
    repos: new Set(lines.filter((l) => l.text.startsWith("start ")).map((l) => l.text)).size,
    merged: merges.length,
    finished: last.text === "night done",
  };
}

const span = (s: number) =>
  `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")} min`;

function total(runs: readonly Run[], word = ""): string {
  const sum = (pick: (r: Run) => number) => runs.reduce((n, r) => n + pick(r), 0);
  return `${plural(runs.length, "run")}, ${span(sum((r) => r.seconds))}${word}, ${plural(
    sum((r) => r.merged),
    "pull request",
  )} merged`;
}

/** A line per run, then the totals: finished runs, and apart from them the ones stopped by hand. */
export function hoursTable(runs: readonly Run[]): string[] {
  const done = runs.filter((r) => r.finished);
  const stopped = runs.filter((r) => !r.finished);
  return [
    ...runs.map(
      (r) =>
        `${r.name.padEnd(24)} ${r.from} to ${r.to}  ${span(r.seconds)}  ${plural(r.repos, "repo")}, ${r.merged} merged${r.finished ? "" : ", stopped"}`,
    ),
    `finished: ${total(done, " unattended")}`,
    `stopped by hand: ${total(stopped)}`,
  ];
}
