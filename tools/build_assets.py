"""ロゴSVG・ファビコン・サブセットフォントを生成する (生成物はコミット済み)。

使い方: pip install fonttools brotli
        python3 tools/build_assets.py path/to/MochiyPopOne-Regular.ttf
フォント: https://github.com/google/fonts/tree/main/ofl/mochiypopone (SIL OFL 1.1)

ゲーム内の文言に新しい漢字を足したときは、サブセットを作り直すこと。
"""
import glob
import math
import os
import subprocess
import sys

from fontTools.pens.recordingPen import RecordingPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
font_path = sys.argv[1]
font = TTFont(font_path)
glyphs, cmap = font.getGlyphSet(), font.getBestCmap()


def glyph_path(ch, x, y, scale, rot):
    """文字の中心を (x, y) に置き、rot度回転したSVGパスを返す。"""
    rec = RecordingPen()
    glyphs[cmap[ord(ch)]].draw(rec)
    contours, cur = [], []
    for op in rec.value:
        cur.append(op)
        if op[0] in ("closePath", "endPath"):
            contours.append(cur)
            cur = []
    if ch == "ぽ":  # 半濁点の丸 (外周と内周) を取り除き、カステラに置き換える
        contours = [
            c for c in contours
            if min(p[1] for op in c for p in op[1]) < 600
        ]
    a = math.radians(rot)
    c, s = math.cos(a) * scale, math.sin(a) * scale
    ox, oy = 500, 370
    m = (c, s, s, -c, x - c * ox - s * oy, y - s * ox + c * oy)
    pen = SVGPathPen(None, ntos=lambda v: f"{v:.1f}".rstrip("0").rstrip("."))
    tp = TransformPen(pen, m)
    for contour in contours:
        for name, args in contour:
            getattr(tp, name)(*args)
    dot = (m[0] * 884 + m[2] * 748 + m[4], m[1] * 884 + m[3] * 748 + m[5])
    return pen.getCommands(), dot


def castella(x, y, r, rot, outline=True):
    o = ""
    if outline:
        o = f'<ellipse rx="{r*1.05+9:.1f}" ry="{r*.95+9:.1f}" fill="#fff8e7"/>'
    return (
        f'<g transform="translate({x:.1f} {y:.1f}) rotate({rot})">{o}'
        f'<ellipse rx="{r*1.05:.1f}" ry="{r*.95:.1f}" fill="#4a2413"/>'
        f'<ellipse rx="{r*.94:.1f}" ry="{r*.84:.1f}" fill="#ffd873"/>'
        f'<path d="M{-r*.92:.1f} {-r*.12:.1f}A{r*.94:.1f} {r*.84:.1f} 0 0 1 {r*.92:.1f} {-r*.12:.1f}'
        f'Q0 {r*.22:.1f} {-r*.92:.1f} {-r*.12:.1f}Z" fill="#d9842b"/>'
        f'<ellipse cx="{-r*.3:.1f}" cy="{-r*.5:.1f}" rx="{r*.26:.1f}" ry="{r*.12:.1f}" '
        f'fill="#fff" opacity=".6" transform="rotate(-18 {-r*.3:.1f} {-r*.5:.1f})"/></g>'
    )


# ---- ロゴ ----
top = [("カ", 290, 116, .150, -9), ("ス", 440, 92, .150, -3), ("テ", 590, 92, .150, 3), ("ラ", 740, 116, .150, 9)]
bot = [("ぽ", 160, 330, .245, -10), ("い", 410, 318, .205, 5), ("ぽ", 640, 322, .245, -4), ("い", 885, 330, .205, 10)]
small, big, dots = [], [], []
for ch, x, y, s, r in top:
    small.append(glyph_path(ch, x, y, s, r)[0])
for ch, x, y, s, r in bot:
    d, dot = glyph_path(ch, x, y, s, r)
    big.append(d)
    if ch == "ぽ":
        dots.append(dot)
sp, bp = "".join(small), "".join(big)
allp = sp + bp
dot_svg = "".join(castella(x + 6, y - 6, 41, r) for (x, y), r in zip(dots, (-18, 22)))
logo = f'''<svg xmlns="http://www.w3.org/2000/svg" width="1030" height="485" viewBox="0 0 1030 485" role="img" aria-label="カステラぽいぽい">
<defs>
<linearGradient id="g" x1="0" y1="170" x2="0" y2="440" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ffe27a"/><stop offset=".5" stop-color="#ffb52e"/><stop offset="1" stop-color="#ee7a1c"/></linearGradient>
<linearGradient id="h" x1="0" y1="40" x2="0" y2="180" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ff6a4d"/><stop offset="1" stop-color="#d4212b"/></linearGradient>
</defs>
<g stroke-linejoin="round">
<path d="{allp}" transform="translate(0 12)" fill="#2a0f12" stroke="#2a0f12" stroke-width="50" opacity=".55"/>
<path d="{allp}" fill="#c3202b" stroke="#c3202b" stroke-width="50"/>
<path d="{allp}" fill="#fff8e7" stroke="#fff8e7" stroke-width="34"/>
<path d="{bp}" fill="#4a2413" stroke="#4a2413" stroke-width="15"/>
<path d="{sp}" fill="url(#h)"/>
<path d="{bp}" fill="url(#g)"/>
</g>
{dot_svg}</svg>'''
os.makedirs(f"{ROOT}/src/assets", exist_ok=True)
open(f"{ROOT}/src/assets/logo.svg", "w").write(logo)

icon = (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'
    '<rect width="100" height="100" rx="22" fill="#c3202b"/>'
    + castella(50, 52, 34, -12) + "</svg>"
)
open(f"{ROOT}/public/favicon.svg", "w").write(icon)

# ---- フォント: ソース中に出てくる文字 + かな + ASCII ----
chars = {chr(c) for c in (*range(0x20, 0x7F), *range(0x3041, 0x30FF), *range(0xFF01, 0xFF5F))}
for p in [f"{ROOT}/index.html", *glob.glob(f"{ROOT}/src/**/*.ts", recursive=True)]:
    chars |= set(open(p, encoding="utf-8").read())
chars |= set("、。「」・…〜ー×")
missing = sorted(c for c in chars if ord(c) > 0x7F and ord(c) not in cmap)
print("フォントにない文字:", "".join(missing))
subprocess.run(
    [
        "pyftsubset", font_path, "--text=" + "".join(sorted(chars)), "--flavor=woff2",
        f"--output-file={ROOT}/src/assets/mochiy-pop-one.subset.woff2",
    ],
    check=True,
)
