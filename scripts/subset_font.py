"""Rebuild public/assets/type/pond-kr.woff2 with every glyph the game's headings use.
Needs fonttools + brotli and Noto Serif KR (SIL OFL) installed on Windows."""
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont

root = Path(__file__).resolve().parent.parent
text = (root / 'index.html').read_text('utf-8')
for f in [*root.glob('src/**/*.ts')]:
    text += f.read_text('utf-8')
keep = {c for c in text if ord(c) >= 0xAC00 and ord(c) <= 0xD7A3} | set(map(chr, range(0x20, 0x7F))) | set('·…“”‘’—')
font = TTFont('C:/Windows/Fonts/NotoSerifKR-VF.ttf')
opt = subset.Options()
opt.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]
s = subset.Subsetter(options=opt)
s.populate(text=''.join(sorted(keep)))
s.subset(font)
font.flavor = 'woff2'
out = root / 'public/assets/type/pond-kr.woff2'
font.save(out)
print(len(keep), 'glyphs', out.stat().st_size, 'bytes')
