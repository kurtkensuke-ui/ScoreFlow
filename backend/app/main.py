"""Stateless HTTP frontend with bounded, resident score-reader processes."""

import asyncio
import io
import json
import logging
import os
import secrets
import shutil
import signal
import sys
import tempfile
import time
from contextlib import asynccontextmanager, suppress
from importlib.metadata import version
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.staticfiles import StaticFiles
from PIL import Image
from pydantic import BaseModel, Field

ROOT = Path(__file__).resolve().parents[1]
logger = logging.getLogger("uvicorn.error")
MODEL = version("score-reader")
WIDTH = max(768, min(int(os.getenv("MODEL_WIDTH", 1344)), 2048))
PARALLEL = max(1, min(int(os.getenv("WORKERS", 1)), 4))
LIMIT = int(os.getenv("MAX_BYTES", 10 * 1024**2))
TTL = int(os.getenv("RESULT_TTL", 300))
TIMEOUT = int(os.getenv("JOB_TIMEOUT", 180))


class AnalysisJob(BaseModel):
    id: str
    status: Literal["queued", "running", "done", "error", "cancelled"] = "queued"
    stage: str = "待機中"
    progress: int = 0
    error: str | None = None
    updated: float = Field(default_factory=time.monotonic, exclude=True)
    result: dict | None = Field(None, exclude=True)


class Result(BaseModel):
    page: int
    sha: str
    boxes: list[tuple[float, float, float, float]]
    meters: dict[int, tuple[int, int]]
    staffs: list[list[float]]
    beats: list[float]
    pickup: bool
    first: int | None
    tempos: list[dict]
    directions: list[dict]
    expressions: list[dict]
    notes: list[dict]
    rests: list[dict]
    events: list[dict]
    warnings: list[str]
    seconds: float
    raster: list[int]
    inverse: list[list[float]]


class Worker:
    proc = None
    temp = None

    async def stop(self):
        if self.proc and self.proc.returncode is None:
            with suppress(ProcessLookupError):
                if os.name == "posix":
                    os.killpg(self.proc.pid, signal.SIGKILL)
                else:
                    self.proc.kill()
            await self.proc.wait()
        if self.temp:
            self.temp.cleanup()
        self.temp = self.proc = None

    async def run(self, job, raw, options):
        if not self.proc or self.proc.returncode is not None:
            await self.stop()
            self.temp = tempfile.TemporaryDirectory(prefix="sf-")
            env = dict(
                os.environ,
                TMPDIR=self.temp.name,
                TEMP=self.temp.name,
                TMP=self.temp.name,
                JAVA_TOOL_OPTIONS="-Djava.io.tmpdir=" + self.temp.name,
                OMP_NUM_THREADS="1",
                TF_CPP_MIN_LOG_LEVEL="3",
            )
            self.proc = await asyncio.create_subprocess_exec(
                sys.executable,
                "-u",
                "-m",
                "app.worker",
                cwd=ROOT,
                env=env,
                stdin=asyncio.subprocess.PIPE,
                stdout=asyncio.subprocess.PIPE,
                start_new_session=os.name == "posix",
                limit=32 * 1024**2,
            )
        p = self.proc
        p.stdin.write((json.dumps([len(raw), *options, WIDTH]) + "\n").encode() + raw)
        await p.stdin.drain()
        while True:
            row = await p.stdout.readline()
            if not row:
                raise RuntimeError("model exited")
            msg = json.loads(row)
            if "error" in msg:
                job.status = "error"
                job.error = msg["error"]
                break
            if "result" in msg:
                job.result = Result.model_validate(msg["result"]).model_dump()
                job.status = "done"
                job.stage = "完了"
                job.progress = 100
                break
            job.progress = msg["progress"]
            job.stage = msg["stage"]


jobs: dict[str, AnalysisJob] = {}
tasks: dict[str, asyncio.Task] = {}


async def execute(job, raw, options, workers):
    worker = None
    try:
        worker = await workers.get()
        job.status = "running"
        job.progress = 4
        job.stage = "モデルを準備中"
        await asyncio.wait_for(worker.run(job, raw, options), TIMEOUT)
    except asyncio.CancelledError:
        job.status = "cancelled"
        if worker:
            await worker.stop()
    except Exception as exc:
        logger.exception("analysis failed")
        job.status = "error"
        job.error = (
            "解析がタイムアウトしました"
            if isinstance(exc, TimeoutError)
            else "解析エンジンを実行できません。Java・モデルの設定を確認してください。"
        )
        if worker:
            await worker.stop()
    finally:
        if worker:
            workers.put_nowait(worker)
        job.updated = time.monotonic()
        logger.info("analysis %s %s", job.status, job.result and job.result["seconds"])
        tasks.pop(job.id, None)


async def expire():
    while True:
        await asyncio.sleep(10)
        for key, j in list(jobs.items()):
            if key not in tasks and time.monotonic() - j.updated > TTL:
                jobs.pop(key, None)


@asynccontextmanager
async def lifespan(app):
    pool = asyncio.Queue()
    app.state.pool = pool
    for _ in range(PARALLEL):
        pool.put_nowait(Worker())
    cleaner = asyncio.create_task(expire())
    yield
    pending = [cleaner, *tasks.values()]
    for task in pending:
        task.cancel()
    await asyncio.gather(*pending, return_exceptions=True)
    while not pool.empty():
        await pool.get_nowait().stop()
    jobs.clear()


app = FastAPI(title="ScoreFlow API", lifespan=lifespan)


@app.middleware("http")
async def secure(request: Request, call_next):
    response = await call_next(request)
    response.headers.update(
        {"X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer"}
    )
    if request.url.path.startswith("/api"):
        response.headers["Cache-Control"] = "no-store"
    if request.url.path in ("/", "/index.html"):
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; img-src 'self' data: blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; base-uri 'self'"
        )
    return response


@app.get("/api/health")
def health():
    return {"status": "ok", "java": bool(shutil.which("java"))}


@app.get("/api/capabilities")
def capabilities():
    return {
        "model": "Luckolite/Sheet-Music-Recognition",
        "version": MODEL,
        "width": WIDTH,
        "device": "TFLite CPU + OCR " + os.getenv("OCR_DEVICE", "cpu"),
        "workers": PARALLEL,
        "maxBytes": LIMIT,
        "ttl": TTL,
    }


path = "/api/analysis/jobs"


@app.post(path, status_code=202)
async def start(
    request: Request,
    page: int = Query(1, ge=1, le=10000),
    n: int = Query(4, ge=1, le=32),
    d: int = 4,
) -> AnalysisJob:
    if d not in (1, 2, 4, 8, 16, 32):
        raise HTTPException(422, "分母が範囲外です")
    if len(tasks) >= 8 or len(jobs) >= 80:
        raise HTTPException(
            429, "解析が混み合っています。時間をおいて再試行してください。"
        )
    if request.headers.get("content-type") not in (
        "image/png",
        "image/webp",
        "image/jpeg",
    ):
        raise HTTPException(415, "PNG・JPEG・WebPのみ対応しています")
    raw = bytearray()
    async for part in request.stream():
        if len(raw) + len(part) > LIMIT:
            raise HTTPException(413, "画像サイズが上限を超えました")
        raw.extend(part)
    try:
        with Image.open(io.BytesIO(raw), formats=("PNG", "JPEG", "WEBP")) as img:
            if (
                img.width * img.height > 14_000_000
                or min(img.size) < 50
                or max(img.size) > 20 * min(img.size)
                or getattr(img, "is_animated", False)
            ):
                raise ValueError
            img.verify()
    except Exception:
        raise HTTPException(422, "無効な画像です。寸法や形式を確認してください。")
    if len(tasks) >= 8:
        raise HTTPException(429, "待機件数が上限に達しました。")
    job = AnalysisJob(id=secrets.token_urlsafe(24))
    jobs[job.id] = job
    tasks[job.id] = asyncio.create_task(
        execute(job, raw, (n, d, page), request.app.state.pool)
    )
    return job


@app.get(path + "/{key}")
async def status(key: str) -> AnalysisJob:
    if key not in jobs:
        raise HTTPException(404, "ジョブが存在しないか期限切れです")
    return jobs[key]


@app.get(path + "/{key}/result")
async def result(key: str) -> Result:
    job = await status(key)
    if not job.result:
        raise HTTPException(409, job.error or job.stage)
    return job.result


@app.delete(path + "/{key}")
async def cancel(key: str):
    await status(key)
    if key in tasks:
        task = tasks[key]
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task
        tasks.pop(key, None)
    jobs.pop(key, None)
    return {"removed": True}


dist = ROOT.parent / "frontend" / "dist"
if dist.is_dir():
    app.mount("/", StaticFiles(directory=dist, html=True), name="ui")
