#!/usr/bin/env python3
"""Baut aus src/ die einzelne spielbare HTML-Datei (Oktoberrevolution_152.html).

Reihenfolge der Teile = Dateinamen sortiert. Das Spiel bleibt absichtlich eine
einzige, offline lauffähige Datei (kein Server, keine Abhängigkeiten).
"""
import pathlib, sys

root = pathlib.Path(__file__).resolve().parent.parent
src = root / "src"
out = root / "Oktoberrevolution_152.html"


def part(name):
    return (src / name).read_text(encoding="utf-8")


def js_group(prefix):
    return "".join(part(p.name) + "\n" for p in sorted(src.glob(prefix + "*.js")))


html = (
    part("00-head.html")
    + "<style>\n" + part("10-fonts.css") + "\n" + part("20-style.css") + "\n</style>\n"
    + '<style id="tbx">\n' + part("30-tbx.css") + "\n" + part("35-polish.css") + "\n</style>\n"
    + part("40-body.html")
    + "<script>\n" + js_group("5") + js_group("6") + js_group("7") + js_group("8") + "</script>\n"
    + "<script>\n" + part("90-credits.js") + "</script>\n"
    + "</body>\n</html>\n"
)

out.write_text(html, encoding="utf-8")
print(f"{out}  {len(html):,} Bytes")
