import time
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app

image = Path(__file__).with_name("mixed.png").read_bytes()
url = "/api/analysis/jobs"
headers = {"Content-Type": "image/png"}


def test_invalid_and_cancel():
    with TestClient(app) as client:
        assert client.get("/api/health").json()["java"]
        assert client.post(url, content=b"jpg").status_code == 415
        assert client.post(url, content=b"wrong", headers=headers).status_code == 422
        assert (
            client.post(
                url, content=image, headers={"Content-Type": "image/jpeg"}
            ).status_code
            == 422
        )
        handle = client.post(url, content=image, headers=headers).json()["id"]
        assert client.delete(url + "/" + handle).is_success
        assert client.get(url + "/" + handle).status_code == 404


def test_real_model():
    with TestClient(app) as client:
        handle = client.post(url, content=image, headers=headers).json()["id"]
        while True:
            job = client.get(url + "/" + handle).json()
            if job["status"] not in ("running", "queued"):
                break
            time.sleep(0.3)
        assert job["status"] == "done", job
        result = client.get(url + "/" + handle + "/result").json()
        print(
            "inference",
            result["seconds"],
            result["meters"],
            result["tempos"],
            len(result["notes"]),
        )
        assert len(result["boxes"]) == 4 and result["notes"]
        assert result["meters"] == {"0": [7, 8], "2": [3, 4]}
        assert result["tempos"][0]["bpm"] == 96
