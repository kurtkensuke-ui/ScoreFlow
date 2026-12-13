"""Generate normalized printed-number features for browser recognition."""
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

root = Path(__file__).resolve().parents[1]
fonts = Path("/usr/share/fonts/truetype")


def templates(path, base):
    result = []
    face = ImageFont.truetype(str(path), 120)
    for n in range(10):
        im = Image.new("L", (190, 210))
        ImageDraw.Draw(im).text((30, 140), chr(base + n), fill=255, font=face, anchor="ls")
        glyph = im.crop(im.getbbox())
        result.append("".join(format(round(v / 17), "x") for v in glyph.resize((12, 16)).getdata()))
    return result


glyphs = {
    "meter": templates(root / "backend/app/assets/Bravura.otf", 0xE080),
    "text": [templates(fonts / path, 48) for path in [
        "liberation/LiberationSerif-Regular.ttf", "dejavu/DejaVuSerif.ttf", "dejavu/DejaVuSerif-Bold.ttf"
    ]],
}
(root / "frontend/src/digits.json").write_text(json.dumps(glyphs)+"\n")
