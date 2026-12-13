"""Linux: measure the HTTP process, Python worker, and Java child together."""

import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path
from threading import Event, Thread

import psutil

root = Path(__file__).resolve().parents[1]
peak = 0
done = Event()
port = int(os.environ.get("PROFILE_PORT", "19053"))
url = f"http://127.0.0.1:{port}/api/"


def sample():
    global peak
    parent = psutil.Process(server.pid)
    while not done.wait(0.05):
        try:
            total = sum(
                p.memory_info().rss for p in [parent, *parent.children(recursive=True)]
            )
            peak = max(total, peak)
        except psutil.NoSuchProcess:
            pass


def api(path, body=None, method=None):
    req = urllib.request.Request(
        url + path,
        data=body,
        method=method,
        headers={"Content-Type": "image/png"} if body else {},
    )
    with urllib.request.urlopen(req, timeout=15) as res:
        return json.load(res)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as temp:
        server = subprocess.Popen(
            [
                sys.executable,
                "-m",
                "uvicorn",
                "app.main:app",
                "--host",
                "127.0.0.1",
                "--port",
                str(port),
                "--no-access-log",
            ],
            env={**os.environ, "TMPDIR": temp, "REQUIRE_HTTPS": "false"},
            cwd=root,
        )
        watcher = Thread(target=sample, daemon=True)
        watcher.start()
        try:
            for _ in range(100):
                try:
                    if api("health")["status"] == "ok":
                        break
                except OSError:
                    time.sleep(0.1)
            print("HTTP idle MiB", round(peak / 1048576, 1), flush=True)
            for f in [root / "tests/mixed.png", root.parent / "frontend/public/p1.png"]:
                peak = 0
                start = time.monotonic()
                job = api("analysis/jobs", f.read_bytes())
                path = "analysis/jobs/" + job["id"]
                while job["status"] in ("queued", "running"):
                    time.sleep(0.25)
                    job = api(path)
                if job["status"] != "done":
                    raise RuntimeError(job)
                result = api(path + "/result")
                print(
                    f.name,
                    "width",
                    api("capabilities")["width"],
                    "seconds",
                    round(time.monotonic() - start, 2),
                    "peak RSS MiB",
                    round(peak / 1048576, 1),
                    "measures",
                    len(result["boxes"]),
                    "notes",
                    len(result["notes"]),
                    flush=True,
                )
                api(path, method="DELETE")
        finally:
            done.set()
            server.terminate()
            server.wait(timeout=30)
