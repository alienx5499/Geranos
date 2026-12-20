import craneArt from "./art/crane.txt" with { type: "text" };
// Lettering: shaded ANSI "geranos", recoloured to the harbour palette
import letteringArt from "./art/lettering.txt" with { type: "text" };
import { trimEndOf } from "./text";

export class SplashParseError extends Error {
  override name = "SplashParseError";
}

/**
 * Palette hexes, a glyph grid, and same-shaped grids of palette codes for the foreground and the
 * background of each cell (0 = no colour, n = palette[n-1]).
 */
export interface Art {
  palette: string[];
  glyphs: string[];
  fg: string[];
  bg: string[];
}

function checkGrid(name: string, palette: string[], glyphs: string[], codes: string[]) {
  if (glyphs.length !== codes.length)
    throw new SplashParseError(
      `glyph grid has ${glyphs.length} rows, ${name} grid ${codes.length}`,
    );
  glyphs.forEach((row, i) => {
    const code = codes[i] ?? "";
    if ([...row].length !== code.length)
      throw new SplashParseError(
        `row ${i + 1}: ${[...row].length} glyphs, ${code.length} ${name} codes`,
      );
    for (const ch of code)
      if (ch !== "0" && !palette[Number(ch) - 1])
        throw new SplashParseError(`row ${i + 1}: ${name} code ${ch} has no palette entry`);
  });
}

/** Palette line, glyph grid, fg grid, and an optional bg grid, separated by blank lines. */
export function parseArt(text: string): Art {
  const [head = "", glyphBlock = "", fgBlock = "", bgBlock] = trimEndOf(text, "\n").split(/\n\n/);
  const palette = head.trim().split(/\s+/).filter(Boolean);
  const glyphs = glyphBlock.split("\n");
  const fg = fgBlock.split("\n");
  const bg =
    bgBlock === undefined ? glyphs.map((g) => "0".repeat([...g].length)) : bgBlock.split("\n");
  checkGrid("colour", palette, glyphs, fg);
  checkGrid("background", palette, glyphs, bg);
  return { palette, glyphs, fg, bg };
}

const rgb = (hex: string) =>
  [0, 2, 4].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)).join(";");

/** Plain mode: a half block that carries a background was two pixels tall, so it becomes a full block. */
export function renderArt(art: Art, color: boolean): string[] {
  return art.glyphs.map((row, y) => {
    const fg = art.fg[y] ?? "";
    const bg = art.bg[y] ?? "";
    const cells = [...row];
    if (!color)
      return cells.map((g, x) => (bg[x] !== "0" && (g === "▀" || g === "▄") ? "█" : g)).join("");
    let out = "";
    let run = "";
    let key = "00";
    const flush = () => {
      if (!run) return;
      const [f, b] = [key[0] ?? "0", key[1] ?? "0"];
      const on =
        (f === "0" ? "" : `\x1b[38;2;${rgb(art.palette[Number(f) - 1] ?? "")}m`) +
        (b === "0" ? "" : `\x1b[48;2;${rgb(art.palette[Number(b) - 1] ?? "")}m`);
      out += on ? `${on}${run}\x1b[0m` : run;
      run = "";
    };
    cells.forEach((g, x) => {
      const k = `${fg[x] ?? "0"}${bg[x] ?? "0"}`;
      if (k !== key) flush();
      key = k;
      run += g;
    });
    flush();
    return out;
  });
}

/** Rendered rows of art, padded with blank rows above and below to exactly `tall` rows. */
export function middleRows(art: Art, tall: number, color: boolean): string[] {
  const rows = renderArt(art, color);
  const blank = " ".repeat(Math.max(0, ...art.glyphs.map((r) => [...r].length)));
  const top = Math.max(0, Math.floor((tall - rows.length) / 2));
  return [
    ...Array(top).fill(blank),
    ...rows,
    ...Array(Math.max(0, tall - top - rows.length)).fill(blank),
  ];
}

const GAP = "   ";

/** One line of art: the crane on the left, the lettering on the right, middles aligned. No trailing newline. */
export function splashBanner(color: boolean): string {
  const [crane, lettering] = [parseArt(craneArt), parseArt(letteringArt)];
  const tall = Math.max(crane.glyphs.length, lettering.glyphs.length);
  const right = middleRows(lettering, tall, color);
  return middleRows(crane, tall, color)
    .map((row, i) => `${row}${GAP}${right[i]}`)
    .join("\n");
}

/** Colour only on a TTY, with NO_COLOR unset and FORCE_COLOR not "0". */
export const useColor = (o: { isTTY: boolean; env: Record<string, string | undefined> }): boolean =>
  o.isTTY && !o.env.NO_COLOR && o.env.FORCE_COLOR !== "0";

/** The same banner as a picture: a PR body cannot colour text. Hosted in the Geranos repo. */
export const BANNER_URL =
  "https://raw.githubusercontent.com/alienx5499/Geranos/main/docs/banner.png";

export const craneFooter = (): string =>
  [
    "<details><summary>Geranos</summary>",
    "",
    `<img src="${BANNER_URL}" alt="Geranos: a crane lifting a container, beside the name" width="760">`,
    "",
    "</details>",
    "",
    "Opened by Geranos, an unattended night crew (Omega + Tirion). Node pin moved, tested on Node 24 in Docker, gated by SonarQube Cloud.",
  ].join("\n");
