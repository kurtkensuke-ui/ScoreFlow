"""Use a project venv. Model and JAR are included in the pinned wheel."""

import shutil
import subprocess
import sys
from pathlib import Path

if "--verify-only" not in sys.argv:
    subprocess.run(
        [
            sys.executable,
            "-m",
            "pip",
            "install",
            "-r",
            str(Path(__file__).resolve().parents[1] / "requirements.txt"),
        ],
        check=True,
    )
if not shutil.which("java"):
    raise SystemExit("Java 17+ must be on PATH")
subprocess.run(["java", "-version"], check=True)
from importlib.metadata import version

from score_reader import Interpreter

reader = Interpreter()
if version("score-reader") != "0.2.1.1" or not reader.jar.is_file():
    raise SystemExit("Expected score-reader 0.2.1.1")
print("score-reader", version("score-reader"), "model sha256", reader.model_sha256)
