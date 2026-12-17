import { basename, resolve } from "node:path";
import { endoflifeCycles } from "./adapters/endoflife";
import { fsRepoFiles } from "./adapters/fsRepoFiles";
import { survey } from "./application/survey";

const arg = process.argv[2];
if (!arg) {
  console.error("usage: bun run survey <path-to-checked-out-repo>");
  process.exit(2);
}
const root = resolve(arg);
const report = await survey(
  { files: fsRepoFiles(root), cycles: endoflifeCycles() },
  basename(root),
  new Date(),
);
console.log(JSON.stringify(report, null, 2));
