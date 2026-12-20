import { describe, expect, test } from "bun:test";
import { renderHtml } from "../../src/domain/reportHtml";
import { REPORT } from "../support/morning";

const html = renderHtml(REPORT);
const css = html.slice(html.indexOf("<style>"), html.indexOf("</style>"));
const noFonts = css.replace(/base64,[A-Za-z0-9+/=]+/g, "");
/** The rules inside one max-width block, found by its width. */
const block = (width: number) => {
  const at = noFonts.indexOf(`@media(max-width:${width}px){`);
  expect(at).toBeGreaterThan(-1);
  let depth = 0;
  let opened = false;
  for (let i = at; i < noFonts.length; i++) {
    opened ||= noFonts[i] === "{";
    depth += noFonts[i] === "{" ? 1 : noFonts[i] === "}" ? -1 : 0;
    if (opened && depth === 0) return noFonts.slice(at, i + 1);
  }
  throw new Error("unclosed media block");
};

describe("phone layout", () => {
  test("the page asks the phone for its own width", () =>
    expect(html).toContain('<meta name="viewport" content="width=device-width,initial-scale=1">'));

  test("stories read gate, caught, obituaries, trust after the lead and numbers", () => {
    const rules = block(940);
    const order = (id: string) => Number(new RegExp(`#${id}\\{order:(\\d)`).exec(rules)?.[1]);
    const ranks = ["gate", "caught", "obituaries", "trust"].map(order);
    expect(ranks).toEqual([1, 2, 3, 4]);
    expect(rules).toContain(".mid{order:0");
    expect(rules).toMatch(/\.side,\.side\.last\{display:contents/);
  });

  test("phones get one column, 16px text, a scrolling section strip and a scaled nameplate", () => {
    const rules = block(640);
    for (const rule of [
      "grid-template-columns:minmax(0,1fr)",
      "font-size:16px",
      ".sections{flex-wrap:nowrap;overflow-x:auto",
      ".plate{font-size:clamp(",
      ".box dl{grid-template-columns:repeat(3,1fr)",
      "table{display:block;overflow-x:auto",
    ])
      expect(rules).toContain(rule);
  });

  test("tablets get two columns for the stories", () =>
    expect(block(940)).toContain("grid-template-columns:repeat(2,minmax(0,1fr))"));

  test("no monospace face and no dash characters in the sheet", () => {
    expect(noFonts).not.toMatch(/monospace|Courier|Menlo|Consolas|ui-mono|SF Mono/i);
    expect(noFonts).not.toMatch(/[\u2013\u2014]/);
  });
});
