"""Erzeugt die eingebetteten Schriften und die Breitentabelle public/schriftdaten.js.

Nur nötig, wenn die Schriften getauscht werden: python werkzeug/schriften.py <Jost[wght].ttf> <DejaVuSans.ttf>
"""
import json, sys
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ziel = Path(__file__).resolve().parent.parent / "public"
OPT = dict(layout_features=[], hinting=False, notdef_outline=True, glyph_names=False, name_IDs=["*"])
BEREICHE = [(0x20, 0x7E), (0xA0, 0x24F), (0x370, 0x3FF), (0x400, 0x4FF), (0x1E00, 0x1EFF),
            (0x2010, 0x2027), (0x2030, 0x205E), (0x2070, 0x209C), (0x20A0, 0x20BF), (0x2100, 0x214F),
            (0x2150, 0x218F), (0x2190, 0x21FF), (0x2200, 0x22FF), (0x2300, 0x23FF), (0x2500, 0x25FF), (0x2600, 0x27BF)]

def beschneiden(font):
    s = subset.Subsetter(subset.Options(**OPT))
    s.populate(unicodes=[c for a, b in BEREICHE for c in range(a, b + 1)])
    s.subset(font)
    return font

def breiten(font):
    em, cmap, hmtx = font["head"].unitsPerEm, font.getBestCmap(), font["hmtx"]
    bloecke = []
    for c in sorted(cmap):
        w = round(hmtx[cmap[c]][0] * 1000 / em)
        if bloecke and bloecke[-1][0] + len(bloecke[-1][1]) == c:
            bloecke[-1][1].append(w)
        else:
            bloecke.append([c, [w]])
    return bloecke

jost, dejavu = sys.argv[1:3]
daten = {}
for name, datei, quelle in (("n", "Jost-Regular.ttf", 400), ("b", "Jost-SemiBold.ttf", 600), ("f", "DejaVuSans-Teil.ttf", None)):
    font = TTFont(dejavu if quelle is None else jost)
    if quelle:
        font = instantiateVariableFont(font, {"wght": quelle})
    font = beschneiden(font)
    font.save(ziel / "fonts" / datei)
    daten[name] = breiten(font)
(ziel / "schriftdaten.js").write_text(
    "// Erzeugt von werkzeug/schriften.py: Zeichenbreiten in Tausendstel der Schriftgröße, je Block [erstes Zeichen, Breiten].\n"
    "export const BREITEN = " + json.dumps(daten, separators=(",", ":")) + ";\n", encoding="utf-8")
