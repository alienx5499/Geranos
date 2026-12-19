"""One-off, run by hand: python3 -I scripts/lettering.py <ansi-geranos.md>
Bakes src/domain/art/lettering.txt (the shaded ANSI lettering as fg+bg cells, recoloured to the
harbour palette).
Tests never run this."""
import re
import sys
from pathlib import Path

from PIL import Image

ART = Path(__file__).resolve().parent.parent / "src/domain/art"
SS = 8  # supersampling
CROP = (300, 380, 1760, 1735)  # crane plus container in the 2048 logo
PALETTE = ["6fd39a", "3fae74", "2a7a51", "eee7d6", "9ba7be"]
IDX = {h: str(i + 1) for i, h in enumerate(PALETTE)}
FG = {30: "2a7a51", 34: "3fae74", 94: "6fd39a", 35: "2a7a51", 36: "6fd39a", 37: "eee7d6", 90: "9ba7be"}
BG = {44: "3fae74", 45: "2a7a51", 47: "eee7d6"}


def parse_ansi(text: str) -> list[list[tuple[str, str, str]]]:
    """print(...) lines with SGR codes into rows of (glyph, fg index, bg index); '0' = none."""
    rows = []
    for line in re.findall(r'^print\("(.*)"\)$', text, re.M):
        fg = bg = "0"
        row = []
        for m in re.finditer(r"\\033\[([\d;]*)m|([^\\]+)", line):
            if m.group(2) is None:
                fg, bg = "0", "0"
                for c in map(int, filter(None, m.group(1).split(";"))):
                    if c in FG:
                        fg = IDX[FG[c]]
                    elif c in BG:
                        bg = IDX[BG[c]]
                continue
            for g in m.group(2):
                row.append((g, fg if g != " " or bg != "0" else "0", bg))
        rows.append(row)
    return rows


def write_lettering(ansi: Path) -> None:
    rows = parse_ansi(ansi.read_text())
    while all(g == " " and b == "0" for g, _, b in rows[-1]):
        rows.pop()
    width = max(len(r) for r in rows)
    while all(r[width - 1][0] == " " and r[width - 1][2] == "0" for r in rows if len(r) >= width) and width > 1:
        width -= 1
    rows = [(r + [(" ", "0", "0")] * width)[:width] for r in rows]
    grid = lambda i: "\n".join("".join(c[i] for c in r) for r in rows)
    (ART / "lettering.txt").write_text(" ".join(PALETTE) + "\n\n" + grid(0) + "\n\n" + grid(1) + "\n\n" + grid(2) + "\n")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    write_lettering(Path(sys.argv[1]))
