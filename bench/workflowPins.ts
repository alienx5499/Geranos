// Growth benchmark for the workflow pin parser. Usage: bun bench/workflowPins.ts <n> [adversarial|matrix]
import { parsePins } from "../src/domain/parsers";

const n = Number(process.argv[2] ?? 1000);
const shape = process.argv[3] ?? "adversarial";
// adversarial: every line is both a key with an empty value and a list item; matrix: one key, n entries
const src =
  shape === "matrix"
    ? [
        "    node-version:",
        ...Array.from({ length: n }, (_, i) => `      - ${16 + (i % 10)}`),
      ].join("\n")
    : Array.from({ length: n }, () => "      - node-version:").join("\n");
const started = performance.now();
const pins = parsePins(".github/workflows/ci.yml", src);
console.log(JSON.stringify({ n, shape, pins: pins.length, ms: performance.now() - started }));
