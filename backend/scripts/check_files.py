"""Validate the downloads produced by the browser test with independent parsers."""

import json
import sys
import wave
from pathlib import Path

import numpy as np
from mido import MidiFile
from pypdf import PdfReader

root = Path(sys.argv[1])
original = PdfReader(root / "original.pdf", strict=True)
ink = PdfReader(root / "ink.pdf", strict=True)
assert len(ink.pages) == len(original.pages) == 2
assert len(ink.pages[0].images) > len(original.pages[0].images)
assert any(
    img.image.getchannel("A").getextrema() == (0, 255)
    for img in ink.pages[0].images
    if "A" in img.image.getbands()
)
m = MidiFile(root / "track.mid")
signatures = [
    (a.numerator, a.denominator) for a in m.tracks[0] if a.type == "time_signature"
]
assert signatures[:3] == [(5, 8), (7, 8), (3, 4)]
bars = json.loads((root / "track.json").read_text())["bars"]
assert len(bars) == 8 and bars[0]["bpm"] == 240
with wave.open(str(root / "click.wav"), "rb") as f:
    rate = f.getframerate()
    data = np.frombuffer(f.readframes(f.getnframes()), dtype="<i2")
    assert abs(len(data) / rate - m.length) < 0.001
    elapsed = 0
    errors = []
    for bar in bars:
        for i in range(bar["n"]):
            k = round(elapsed * rate)
            selected = np.flatnonzero(np.abs(data[max(0, k - 45) : k + 45]) > 200)
            assert len(selected)
            errors.append(abs((max(0, k - 45) + selected[0]) / rate - elapsed) * 1000)
            elapsed += 240 / (bar["bpm"] * bar["unit"] * bar["d"])
    print(
        "PDF pages",
        len(ink.pages),
        "MIDI",
        signatures,
        "WAV seconds",
        len(data) / rate,
        "beats",
        len(errors),
        "max error ms",
        max(errors),
    )
