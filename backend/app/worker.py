import io
import json
import sys
import time
import traceback

from PIL import Image

from .engine import load
from .vision import analyze


def emit(**parts):
    print(json.dumps(parts, ensure_ascii=True, allow_nan=False), flush=True)


def progress(value, label):
    emit(progress=value, stage=label)


if __name__ == "__main__":
    reader = load()
    while header := sys.stdin.buffer.readline():
        size, num, den, page, width = json.loads(header)
        raw = sys.stdin.buffer.read(size)
        start = time.monotonic()
        try:
            progress(12, "傾きと拍子を確認中")
            with Image.open(io.BytesIO(raw)) as image:
                result = analyze(reader, image, progress, (num, den), page, width)
            result["seconds"] = round(time.monotonic() - start, 3)
            emit(result=result)
            del result
        except ValueError as error:
            emit(error=str(error)[:220])
        except Exception:
            traceback.print_exc(file=sys.stderr)
            emit(
                error="モデルが楽譜を読み取れません。画像を確認して再試行してください。"
            )
        finally:
            del raw
