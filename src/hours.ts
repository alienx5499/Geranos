import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileLedger } from "./adapters/fileLedger";
import { hoursTable, runOf } from "./domain/runHours";

// runs/logs has one folder per run, each holding night-live.log and ledger-live.jsonl
const root = join(import.meta.dir, "..", "runs", "logs");
const runs = await Promise.all(
  (await readdir(root))
    .sort((a, b) => a.localeCompare(b))
    .map(async (name) => {
      const log = await readFile(join(root, name, "night-live.log"), "utf8");
      return runOf(name, log, await fileLedger(join(root, name, "ledger-live.jsonl")).load());
    }),
);
console.log(hoursTable(runs).join("\n"));
