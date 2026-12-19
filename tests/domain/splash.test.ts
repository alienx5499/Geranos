import { describe, expect, test } from "bun:test";
import {
  BANNER_URL,
  craneFooter,
  middleRows,
  parseArt,
  renderArt,
  SplashParseError,
  splashBanner,
  useColor,
} from "../../src/domain/splash";

const tiny = "112233 aabbcc\n\n█ \n▀▄\n\n10\n12\n";
const lit = "112233 aabbcc\n\n▀█\n\n12\n\n21\n";

describe("parseArt", () => {
  test("reads palette, glyph grid and code grid", () => {
    expect(parseArt(tiny)).toEqual({
      palette: ["112233", "aabbcc"],
      glyphs: ["█ ", "▀▄"],
      fg: ["10", "12"],
      bg: ["00", "00"],
    });
  });

  test("reads an optional third grid of background codes", () => {
    expect(parseArt(lit).bg).toEqual(["21"]);
  });

  test("throws on a background code with no palette entry or the wrong width", () => {
    expect(() => parseArt("112233\n\n▀\n\n1\n\n2\n")).toThrow(SplashParseError);
    expect(() => parseArt("112233\n\n▀\n\n1\n\n11\n")).toThrow(SplashParseError);
  });

  test("throws a named error when the grids differ in rows", () => {
    expect(() => parseArt("112233\n\n█\n\n1\n1\n")).toThrow(SplashParseError);
  });

  test("throws a named error when a row differs in width", () => {
    expect(() => parseArt("112233\n\n█ \n▀\n\n1 \n1\n")).toThrow(SplashParseError);
    expect(() => parseArt("112233\n\n█ \n▀▄\n\n10\n1\n")).toThrow(SplashParseError);
  });

  test("throws on a colour code with no palette entry", () => {
    expect(() => parseArt("112233\n\n█\n\n2\n")).toThrow(SplashParseError);
  });
});

describe("renderCrane", () => {
  const crane = parseArt(tiny);
  test("plain is the glyph grid, no escapes", () => {
    expect(renderArt(crane, false)).toEqual(["█ ", "▀▄"]);
  });
  test("colour wraps runs in truecolor and leaves empty cells bare", () => {
    expect(renderArt(crane, true)).toEqual([
      "\x1b[38;2;17;34;51m█\x1b[0m ",
      "\x1b[38;2;17;34;51m▀\x1b[0m\x1b[38;2;170;187;204m▄\x1b[0m",
    ]);
  });
  test("a run of one colour is one escape pair", () => {
    const c = parseArt("112233\n\n██\n\n11\n");
    expect(renderArt(c, true)).toEqual(["\x1b[38;2;17;34;51m██\x1b[0m"]);
  });
});

describe("fg and bg render", () => {
  const art = parseArt(lit);
  test("colour sets foreground and background on a cell that has both", () => {
    expect(renderArt(art, true)).toEqual([
      "\x1b[38;2;17;34;51m\x1b[48;2;170;187;204m▀\x1b[0m\x1b[38;2;170;187;204m\x1b[48;2;17;34;51m█\x1b[0m",
    ]);
  });
  test("plain turns a two-colour half block into a full block, no escapes", () => {
    expect(renderArt(art, false)).toEqual(["██"]);
  });
  test("middleRows pads with blank rows above and below to the asked height", () => {
    const rows = middleRows(art, art.glyphs.length + 3, false);
    expect(rows).toHaveLength(art.glyphs.length + 3);
    expect(rows[0]?.trim()).toBe("");
    expect(rows.at(-1)?.trim()).toBe("");
    expect(rows[1]?.trim()).not.toBe("");
  });
});

describe("shipped art", () => {
  const lines = (s: string) => s.split("\n");
  const read = (f: string) => Bun.file(`src/domain/art/${f}`).text();
  test("banner is crane left of lettering on one band of rows, plain, at most 135 columns", () => {
    const rows = lines(splashBanner(false));
    expect(rows.length).toBeGreaterThanOrEqual(8);
    expect(rows.length).toBeLessThanOrEqual(16);
    for (const r of rows) expect([...r].length).toBeLessThanOrEqual(135);
    expect(new Set(rows.map((r) => [...r].length)).size).toBe(1);
    expect(rows.join("")).toContain("█");
    expect(rows.join("")).not.toContain("\x1b");
  });
  test("lettering is 8-12 rows, at most 100 columns, equal width, and reads in plain mode", async () => {
    const art = parseArt(await read("lettering.txt"));
    expect(art.glyphs.length).toBeGreaterThanOrEqual(8);
    expect(art.glyphs.length).toBeLessThanOrEqual(12);
    expect(new Set(art.glyphs.map((g) => [...g].length)).size).toBe(1);
    for (const g of art.glyphs) expect([...g].length).toBeLessThanOrEqual(100);
    const plain = renderArt(art, false).join("\n");
    expect(plain).toMatch(/[█▀▄]/);
    expect(plain).not.toContain("\x1b");
    expect(art.bg.join("")).toMatch(/[1-9]/);
  });
  test("coloured banner uses fg and bg escapes from the lettering shades", () => {
    const out = splashBanner(true);
    expect(out).toContain("38;2;238;231;214");
    expect(out).toContain("38;2;63;174;116");
    expect(out).toContain("48;2;");
  });
  // terminals and the film are dark: a near-black ink would hide the art
  test("every colour in every art file stays readable on a dark terminal", async () => {
    for (const f of ["crane.txt", "lettering.txt"])
      for (const hex of parseArt(await read(f)).palette) {
        const [r, g, b] = [0, 2, 4].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255);
        expect(0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0)).toBeGreaterThan(0.3);
      }
  });
});

const quiet =
  "Opened by Geranos, an unattended night crew (Omega + Tirion). Node pin moved, tested on Node 24 in Docker, gated by SonarQube Cloud.";

describe("craneFooter", () => {
  const footer = craneFooter();
  test("banner picture sits folded in a details block, then one quiet line", () => {
    const rows = footer.split("\n");
    expect(rows[0]).toBe("<details><summary>Geranos</summary>");
    expect(rows[2]?.startsWith(`<img src="${BANNER_URL}" alt="Geranos`)).toBe(true);
    expect(rows[4]).toBe("</details>");
    expect(rows.at(-1)).toBe(quiet);
  });
  test("banner picture comes from the Geranos repo over https", () =>
    expect(BANNER_URL.startsWith("https://raw.githubusercontent.com/alienx5499/Geranos/")).toBe(
      true,
    ));
});

describe("useColor", () => {
  test("colour on a TTY with a clean env", () =>
    expect(useColor({ isTTY: true, env: {} })).toBe(true));
  test("no colour off a TTY", () => expect(useColor({ isTTY: false, env: {} })).toBe(false));
  test("NO_COLOR set disables", () => {
    expect(useColor({ isTTY: true, env: { NO_COLOR: "1" } })).toBe(false);
  });
  test("FORCE_COLOR=0 disables", () =>
    expect(useColor({ isTTY: true, env: { FORCE_COLOR: "0" } })).toBe(false));
  test("FORCE_COLOR=1 does not force colour off a TTY", () =>
    expect(useColor({ isTTY: false, env: { FORCE_COLOR: "1" } })).toBe(false));
});
