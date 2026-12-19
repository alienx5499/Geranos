import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { endoflifeCycles } from "./adapters/endoflife";
import { fsRepoFiles } from "./adapters/fsRepoFiles";
import { hostMode } from "./adapters/github";
import { survey } from "./application/survey";
import { endTime, positive } from "./domain/shift";
import { splashBanner, useColor } from "./domain/splash";
import { runNight } from "./night";

const USAGE = `usage:
  bun run survey <path-to-checked-out-repo>
  bun run src/cli.ts --dry-run <path> [--repo owner/name] [--ledger file.jsonl] [--runs dir]
  bun run src/cli.ts --live <path> --repo owner/name [--ledger file.jsonl] [--runs dir]   (needs GERANOS_LIVE=1)
    [--hours n] [--recheck-minutes m]: after the first pass, re-read the open PR's gate every m minutes
    (default 30) and fix or merge it; no new round starts once n hours have passed since the start
    [--until 2026-12-20T06:00:00+05:30]: the night's end time; past it no repo starts and no round runs
  --no-banner: skip the crane splash
  --runs: where the morning report goes; default ./runs live, a temp dir on a dry run`;

const args = process.argv.slice(2);
// quoted as JSON strings so a multi-line PR body prints on one line
const shellText = (argv: string[]) =>
  argv.map((a) => (/[\s"'|*$]/.test(a) ? JSON.stringify(a) : a)).join(" ");
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i === -1 ? undefined : args[i + 1];
};
const valued = new Set(["--repo", "--ledger", "--runs", "--hours", "--recheck-minutes", "--until"]);
const path = args.find((a, i) => !a.startsWith("--") && !valued.has(args[i - 1] ?? ""));
if (!path) {
  console.error(USAGE);
  process.exit(2);
}
const root = resolve(path);

if (!args.includes("--dry-run") && !args.includes("--live")) {
  const report = await survey(
    { files: fsRepoFiles(root), cycles: endoflifeCycles() },
    basename(root),
    new Date(),
  );
  console.log(JSON.stringify(report, null, 2));
} else {
  const hours = positive("--hours", flag("--hours"));
  const minutes = positive("--recheck-minutes", flag("--recheck-minutes"));
  const untilMs = endTime(flag("--until"));
  const mode = hostMode(args, process.env);
  const tempRuns = !flag("--runs") && mode === "dry-run";
  const scratch =
    !flag("--ledger") || tempRuns ? mkdtempSync(join(tmpdir(), "geranos-night-")) : "";
  const ledgerPath = flag("--ledger") ?? join(scratch, "ledger.jsonl");
  const runsDir = flag("--runs") ?? (tempRuns ? join(scratch, "runs") : resolve("runs"));
  if (!args.includes("--no-banner"))
    console.log(
      `${splashBanner(useColor({ isTTY: Boolean(process.stdout.isTTY), env: process.env }))}\n`,
    );
  const night = await runNight({
    root,
    repo: flag("--repo") ?? `local/${basename(root)}`,
    mode,
    env: process.env,
    ledgerPath,
    runsDir,
    hours,
    untilMs,
    recheckMs: minutes === undefined ? undefined : minutes * 60_000,
  });
  console.log(`Geranos ${mode} night on ${root}`);
  console.log(`ledger: ${ledgerPath}`);
  for (const s of night.stubs) console.log(`stub: ${s}`);
  console.log(`resume: ${night.run.resume.skipped} skipped, ${night.run.resume.rerun} rerun`);
  console.log("\ndecisions:");
  for (const d of night.decisions) console.log(`  ${d}`);
  if (mode === "dry-run") {
    console.log("\nGitHub calls recorded, not sent:");
    for (const c of night.github)
      console.log(`  ${c.cwd ? `(${c.cwd}) ` : ""}${shellText(c.argv)}`);
  }
  for (const j of night.run.jobs) console.log(`\njob ${j.repo}: ${j.status}`);
  console.log("\nmorning report:");
  for (const p of night.morning) console.log(`  ${p}`);
  const { runStore, traceFile, futureAgi, nightLog } = night.omega;
  console.log(`\nnight log: ${nightLog}`);
  console.log(`Omega trace: ${traceFile}${futureAgi ? " (and Future AGI Observe)" : ""}`);
  // the store is encrypted; the CLI reads it with the same OMEGA_STORE_KEY or Omega home
  console.log(`Omega runs: node_modules/.bin/omega workflow list --run-store ${runStore}`);
}
