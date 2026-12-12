"""Extra geometry for printed meters. All public boxes refer to the input page."""

from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

cv2.setNumThreads(1)


def deskew(img):
    h, w = img.shape
    ink = cv2.threshold(img, 0, 255, cv2.THRESH_BINARY_INV | cv2.THRESH_OTSU)[1]
    lines = cv2.HoughLinesP(
        ink, 1, np.pi / 720, max(45, w // 6), minLineLength=w // 4, maxLineGap=14
    )
    identity = np.eye(2, 3)
    if lines is None:
        return img, identity
    angles = [
        np.degrees(np.arctan2(y2 - y, x2 - x))
        for x, y, x2, y2 in lines[:, 0]
        if x2 > x and abs(y2 - y) < (x2 - x) * 0.14
    ]
    if len(angles) < 4 or abs(angle := float(np.median(angles))) < 0.14:
        return img, identity
    mat = cv2.getRotationMatrix2D((w / 2, h / 2), angle, 1)
    return cv2.warpAffine(img, mat, (w, h), borderValue=255), cv2.invertAffineTransform(
        mat
    )


def staves(image):
    h, w = image.shape
    ink = cv2.threshold(image, 0, 255, cv2.THRESH_BINARY_INV | cv2.THRESH_OTSU)[1]
    rows = np.where(
        cv2.morphologyEx(
            ink, cv2.MORPH_OPEN, np.ones((1, max(14, w // 30)), np.uint8)
        ).mean(axis=1)
        > 55
    )[0]
    if not len(rows):
        return []
    lines = [
        float(np.mean(run))
        for run in np.split(rows, np.where(np.diff(rows) > 1)[0] + 1)
    ]
    result = []
    while len(lines) >= 5:
        gap = (lines[4] - lines[0]) / 4
        if gap >= 3 and np.max(abs(np.diff(lines[:5]) - gap)) <= max(1.2, gap * 0.14):
            result.append((lines[0], gap))
            lines = lines[5:]
        else:
            lines.pop(0)
    return result


def digits():
    font = ImageFont.truetype(str(Path(__file__).parent / "assets" / "Bravura.otf"), 80)
    out = {}
    for d in [*range(10), 11, 12, 13, 14, 15, 16, 17, 19, 21, 32]:
        patch = Image.new("L", (160, 160))
        ImageDraw.Draw(patch).text(
            (10, 90),
            "".join(chr(0xE080 + int(i)) for i in str(d)),
            font=font,
            anchor="ls",
            fill=255,
        )
        out[d] = np.array(
            patch.crop(patch.getbbox()).resize((patch.getbbox()[2] - 10, 40))
        )
    return out


TEMPLATES = digits()


def signatures(image, staffs):
    """Require coincident numerator and denominator glyphs on a staff."""
    hits = []
    for y, unit in staffs:
        h, w = image.shape
        width = round(w * 20 / unit)
        if width > 12000:
            continue
        strip = cv2.warpAffine(
            255 - image,
            np.float32([[20 / unit, 0, 0], [0, 20 / unit, 4 - y * 20 / unit]]),
            (width, 88),
        )
        for j in range(4, 85, 20):
            strip[j - 2 : j + 3, :] = 0

        def search(part, choices):
            found = []
            for n in choices:
                src = TEMPLATES[n]
                for factor in (0.88, 1, 1.13):
                    glyph = cv2.resize(src, (round(src.shape[1] * factor), 40))
                    glyph[18:23] = 0
                    glyph[:3] = 0
                    glyph[-2:] = 0
                    if glyph.shape[1] > width:
                        continue
                    matches = cv2.matchTemplate(part, glyph, cv2.TM_CCORR_NORMED).max(
                        axis=0
                    )
                    for x in np.where(
                        (matches > 0.70)
                        & (
                            matches
                            == cv2.dilate(matches[None, :], np.ones((1, 19), np.uint8))[
                                0
                            ]
                        )
                    )[0]:
                        found.append((x + glyph.shape[1] / 2, float(matches[x]), n))
            return found

        lower = search(strip[40:], [2, 4, 8, 16, 32])
        if not lower:
            continue
        upper = search(strip[:48], [n for n in TEMPLATES if n])
        occupied = []
        pairs = [
            (a * b, x, n, d)
            for x, a, d in lower
            for t, b, n in upper
            if abs(x - t) < 6 and a * b > 0.56
        ]
        for _, x, n, d in sorted(pairs, reverse=True):
            if all(abs(x - prev) > 25 for prev in occupied):
                hits.append((float(x / width), float((y + unit * 2) / h), n, d))
                occupied.append(x)
    return sorted(hits, key=lambda hit: (hit[1], hit[0]))


def analyze(reader, image, progress, meter, number, width):
    image.thumbnail((2200, 3000), Image.Resampling.LANCZOS)
    gray, inv = deskew(np.array(image.convert("L")))
    h, w = gray.shape
    staffs = staves(gray)
    hits = signatures(gray, staffs)
    if (
        hits
        and hits[0][0] < 0.3
        and staffs
        and hits[0][1] < (staffs[0][0] + 4 * staffs[0][1]) / h
    ):
        meter = hits[0][2:]
    progress(26, "音符・五線・小節線を認識中")
    page = reader.interpret(
        Image.fromarray(gray),
        width=min(width, max(256, int((8_000_000 * w / h) ** 0.5))),
        meter=meter,
        page_index=number - 1,
    )
    progress(91, "拍子と演奏記号を整理中")
    score = page["score"]
    boxes = score["measures"]
    if not boxes:
        raise ValueError("小節線を検出できません。五線の傾きと余白を確認してください。")
    meters = {
        e["measureIndex"]: [e["numerator"], e["denominator"]]
        for e in score["meterChanges"]
    }
    for x, y, n, d in hits:
        idx = next(
            (
                k
                for k, b in enumerate(boxes)
                if b["top"] <= y <= b["bottom"]
                and b["left"] - 0.065
                <= x
                <= b["left"] + min(0.07, (b["right"] - b["left"]) * 0.36)
            ),
            None,
        )
        if idx is not None and idx not in meters:
            meters[idx] = [n, d]

    def transform(b):
        points = np.array(
            [
                [x * w, y * h, 1]
                for x in [b["left"], b["right"]]
                for y in [b["top"], b["bottom"]]
            ]
        )
        xy = np.clip((points @ inv.T) / [w, h], 0, 1)
        start = xy.min(axis=0)
        return [*start, *(xy.max(axis=0) - start)]

    return dict(
        page=number,
        sha=page["modelSha256"],
        boxes=list(map(transform, boxes)),
        meters=meters,
        staffs=[
            transform(dict(left=0.01, right=0.99, top=y / h, bottom=(y + 4 * g) / h))
            for y, g in staffs
        ],
        beats=page["measureBeats"],
        pickup=score.get("openingPickup", False),
        first=score.get("firstMeasureNumber"),
        tempos=score["tempoChanges"],
        directions=score["playbackDirections"],
        expressions=score["expressiveEvents"],
        notes=score["notes"],
        rests=score["rests"],
        events=page["events"],
        warnings=page["warnings"],
        raster=[page["width"], page["height"]],
        inverse=inv.tolist(),
    )
