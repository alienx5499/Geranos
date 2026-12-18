// A night in its own process, for the SIGKILL test: real ledger, Omega store, supervisor and git;
// fixed Node cycles and a green test runner, so it needs no network and no fnm.
import type { RunProcess } from "../../src/adapters/process";
import { runProcess } from "../../src/adapters/process";
import { runNight } from "../../src/night";
import { cycles, TODAY } from "./cycles";

const [root, ledgerPath, runsDir] = process.argv.slice(2) as [string, string, string];
const run: RunProcess = (argv, o) =>
  argv[0] === "git"
    ? runProcess(argv, o)
    : Promise.resolve({ end: { kind: "exit", code: 0 }, ms: 1, stdout: "", stderr: "" });
const night = await runNight({
  root,
  repo: "acme/api",
  mode: "dry-run",
  // the real .env (bun test loads it) must not reach the night: these runs use the Sonar stub
  env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("SONAR_"))),
  ledgerPath,
  runsDir,
  today: TODAY,
  cycles: { fetch: async () => cycles },
  run,
  has: (bin) => bin === "tirion",
});
console.log(night.run.jobs.map((j) => `${j.repo} ${j.status}`).join("\n"));
