// One-off: bun run scripts/splash.ts <logo.png>. Bakes src/domain/art/crane.txt; tests never run this.
// Decodes with ffmpeg (no dependency).
// The lettering and the PR art come from scripts/lettering.py.
import { join } from "node:path";

const SIZE = 2048;
const CROP = { x: 300, y: 380, w: 1460, h: 1355 }; // crane plus its container, in source pixels
const COLS = 30;
const HALF_ROWS = 28; // two half-block pixels per terminal row
const CANVAS = 30;
// terminal ink is moon paper, not the logo's near-black: terminals and the film are dark
const INK = "eee7d6";
const GREEN = "3fae74";

const src = process.argv[2];
if (!src) throw new Error("usage: bun run scripts/splash.ts <logo.png>");
const ff = Bun.spawnSync([
  "ffmpeg",
  "-v",
  "error",
  "-i",
  src,
  "-f",
  "rawvideo",
  "-pix_fmt",
  "rgb24",
  "-",
]);
if (ff.exitCode !== 0) throw new Error(`ffmpeg failed: ${ff.stderr.toString()}`);
const px = ff.stdout;
if (px.length !== SIZE * SIZE * 3) throw new Error("logo.png is not 2048x2048");

// 0 empty, 1 ink, 2 green: the majority of the source pixels in the block, if over half.
function classify(cx: number, cy: number): 0 | 1 | 2 {
  const x0 = Math.floor(CROP.x + (cx * CROP.w) / COLS);
  const x1 = Math.floor(CROP.x + ((cx + 1) * CROP.w) / COLS);
  const y0 = Math.floor(CROP.y + (cy * CROP.h) / HALF_ROWS);
  const y1 = Math.floor(CROP.y + ((cy + 1) * CROP.h) / HALF_ROWS);
  let ink = 0;
  let green = 0;
  let total = 0;
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const i = (y * SIZE + x) * 3;
      const [r, g, b] = [px[i] ?? 0, px[i + 1] ?? 0, px[i + 2] ?? 0];
      total++;
      if (g > r + 40 && g > b + 20) green++;
      else if (r < 90 && g < 90 && b < 110) ink++;
    }
  if (green > total / 2) return 2;
  return ink > total / 2 ? 1 : 0;
}

const glyphs: string[] = [];
const codes: string[] = [];
const pad = " ".repeat(Math.floor((CANVAS - COLS) / 2));
const zero = "0".repeat(pad.length);
for (let row = 0; row < HALF_ROWS / 2; row++) {
  let g = pad;
  let c = zero;
  for (let cx = 0; cx < COLS; cx++) {
    const top = classify(cx, row * 2);
    const bottom = classify(cx, row * 2 + 1);
    const colour = top || bottom;
    g += top && bottom ? "█" : top ? "▀" : bottom ? "▄" : " ";
    c += String(colour);
  }
  glyphs.push(g.padEnd(CANVAS));
  codes.push(c.padEnd(CANVAS, "0"));
}
const out = join(import.meta.dir, "../src/domain/art/crane.txt");
await Bun.write(out, `${INK} ${GREEN}\n\n${glyphs.join("\n")}\n\n${codes.join("\n")}\n`);
console.log(`wrote ${out}`);
