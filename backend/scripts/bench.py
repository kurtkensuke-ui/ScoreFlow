import time
from pathlib import Path

from PIL import Image

from app.engine import load
from app.vision import analyze

if __name__ == "__main__":
    reader = load()
    base = Path(__file__).resolve().parents[1]
    for path, w in [
        (base / "tests/mixed.png", 1344),
        (base / "../frontend/public/p1.png", 1024),
        (base / "../frontend/public/p1.png", 1344),
    ]:
        t = time.monotonic()
        out = analyze(reader, Image.open(path), lambda *_: None, (4, 4), 1, w)
        print(
            path.name,
            w,
            round(time.monotonic() - t, 3),
            len(out["boxes"]),
            len(out["notes"]),
            out["meters"],
            out["tempos"],
            flush=True,
        )
