"""Fusion Pixel Font (OFL-1.1) を 1bit のビットマップに焼き、src/assets/font.json を作る。

使い方: pip install pillow fonttools brotli
        python tools/bake_font.py <@fontsource/fusion-pixel-10px-proportional-jp の files ディレクトリ>
収録文字: ASCII と JIS X 0208 の記号・かな・第1水準漢字。
"""
import base64, io, json, pathlib, sys
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont

SIZE, W, H = 10, 12, 12
src = pathlib.Path(sys.argv[1])
fonts = []
for part in ("latin", "extra", "greek"):
    f = TTFont(src / f"fusion-pixel-10px-proportional-jp-{part}-400-normal.woff2")
    f.flavor = None
    buf = io.BytesIO()
    f.save(buf)
    buf.seek(0)
    fonts.append((set(f.getBestCmap()), ImageFont.truetype(buf, SIZE)))

chars = [chr(c) for c in range(0x20, 0x7F)]
for row in list(range(1, 9)) + list(range(16, 48)):
    for cell in range(1, 95):
        try:
            chars.append(bytes([row + 0xA0, cell + 0xA0]).decode("euc_jp"))
        except UnicodeDecodeError:
            pass

out, widths, data = [], [], bytearray()
for ch in dict.fromkeys(chars):
    font = next((f for cmap, f in fonts if ord(ch) in cmap), None)
    if font is None:
        continue
    img = Image.new("1", (W, H))
    d = ImageDraw.Draw(img)
    d.fontmode = "1"
    d.text((0, 10), ch, font=font, fill=1, anchor="ls")
    bits = 0
    for y in range(H):
        for x in range(W):
            bits = bits << 1 | (1 if img.getpixel((x, y)) else 0)
    data += bits.to_bytes(W * H // 8, "big")
    out.append(ch)
    widths.append(min(W, round(font.getlength(ch))))

dest = pathlib.Path(__file__).parent.parent / "src/assets/font.json"
dest.write_text(json.dumps({"w": W, "h": H, "chars": "".join(out),
                            "widths": "".join("%x" % w for w in widths),
                            "bits": base64.b64encode(data).decode()}, ensure_ascii=False))
print(len(out), "glyphs", dest.stat().st_size, "bytes")
