import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileLedger } from "./adapters/fileLedger";
import { auditLines, auditRun } from "./domain/runAudit";

// bun run audit <runs dir with night-*.log files> <ledger.jsonl>
const [runs, ledger] = process.argv.slice(2);
if (!runs || !ledger) {
  console.error("usage: bun run audit <runs-dir> <ledger.jsonl>");
  process.exit(2);
}
const logs = (await readdir(runs, { recursive: true }))
  .filter((f) => /night[^/]*\.log$/.test(f))
  .map((f) => join(runs, f));
const lines = (await Promise.all(logs.map((f) => readFile(f, "utf8")))).flatMap((t) =>
  t.split("\n"),
);
const audit = auditRun(lines, await fileLedger(ledger).load());
console.log([`night logs read: ${logs.length}`, ...auditLines(audit)].join("\n"));
process.exit(audit.doneTwice.length ? 1 : 0);
