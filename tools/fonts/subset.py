"""Regenerate src/styles/fonts/*.woff2 from fontsource 5.3.1 (see src/styles/fonts.css).
  npm pack @fontsource/barlow@5.3.1 @fontsource/barlow-condensed@5.3.1   (untar each)
  python3 -m venv v && v/bin/pip install fonttools brotli
  v/bin/python3 tools/fonts/subset.py <barlow>/package/files <barlow-condensed>/package/files src/styles/fonts
Keeps fontsource's own "latin" unicode-range (228 code points), drops hinting and extra name records."""
import sys
from fontTools import subset

LATIN = [(0x0, 0xFF), (0x131, 0x131), (0x152, 0x153), (0x2BB, 0x2BC), (0x2C6, 0x2C6), (0x2DA, 0x2DA), (0x2DC, 0x2DC),
         (0x2000, 0x206F), (0x2074, 0x2074), (0x20AC, 0x20AC), (0x2122, 0x2122), (0x2191, 0x2191), (0x2193, 0x2193),
         (0x2212, 0x2212), (0x2215, 0x2215), (0xFEFF, 0xFEFF), (0xFFFD, 0xFFFD)]
UNICODES = [c for a, b in LATIN for c in range(a, b + 1)]
barlow, condensed, out = sys.argv[1:4]
for src, name, weights in [(barlow, 'barlow', [400, 600, 700]), (condensed, 'barlow-condensed', [700, 800])]:
    for w in weights:
        o = subset.Options()
        o.flavor = 'woff2'; o.hinting = False; o.name_IDs = [1, 2]; o.notdef_outline = True; o.layout_features = ['kern', 'liga']
        font = subset.load_font(f'{src}/{name}-latin-{w}-normal.woff2', o)
        s = subset.Subsetter(o); s.populate(unicodes=UNICODES); s.subset(font)
        subset.save_font(font, f'{out}/{name}-{w}.woff2', o)
