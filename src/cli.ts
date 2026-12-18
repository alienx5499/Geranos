import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { endoflifeCycles } from "./adapters/endoflife";
import { fsRepoFiles } from "./adapters/fsRepoFiles";
import { hostMode } from "./adapters/github";
import { survey } from "./application/survey";
import { runNight } from "./night";

const USAGE = `usage:
  bun run survey <path-to-checked-out-repo>
  bun run src/cli.ts --dry-run <path> [--repo owner/name] [--ledger file.jsonl]
  bun run src/cli.ts --live <path> --repo owner/name [--ledger file.jsonl]   (needs GERANOS_LIVE=1)`;

const args = process.argv.slice(2);
// quoted as JSON strings so a multi-line PR body prints on one line
const shellText = (argv: string[]) =>
  argv.map((a) => (/[\s"'|*$]/.test(a) ? JSON.stringify(a) : a)).join(" ");
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i === -1 ? undefined : args[i + 1];
};
const valued = new Set(["--repo", "--ledger"]);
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
  const mode = hostMode(args, process.env);
  const ledgerPath =
    flag("--ledger") ?? join(mkdtempSync(join(tmpdir(), "geranos-night-")), "ledger.jsonl");
  const night = await runNight({
    root,
    repo: flag("--repo") ?? `local/${basename(root)}`,
    mode,
    env: process.env,
    ledgerPath,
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
}
