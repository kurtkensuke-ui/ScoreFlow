import pytest
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient
from app.security import configure, origin_list


def test_security(monkeypatch):
    ui = "https://music.example.org"
    path = "/api/analysis/jobs"
    monkeypatch.setenv("REQUIRE_HTTPS", "true")
    monkeypatch.setenv("ALLOWED_ORIGINS", ui)
    monkeypatch.setenv("UPLOADS_PER_MINUTE", "1")
    app = FastAPI()
    configure(app, 10)

    @app.post(path)
    async def read(request: Request):
        return len(await request.body())

    assert TestClient(app).post(path).status_code == 403
    with TestClient(app, base_url="https://api.example.org") as c:
        assert (
            c.post(path, headers={"Origin": "https://evil.example"}).status_code == 403
        )
        headers = {"Origin": ui}
        res = c.options(
            path, headers={**headers, "Access-Control-Request-Method": "DELETE"}
        )
        assert res.headers["access-control-allow-origin"] == ui
        assert c.post(path, headers=headers, content=b"x" * 11).status_code == 413
        ok = c.post(path, headers=headers, content=b"12345")
        assert ok.json() == 5
        assert ok.headers["cache-control"] == "no-store"
        assert ok.headers["strict-transport-security"]
        limited = c.post(path, headers=headers)
        assert (
            limited.status_code == 429
            and limited.headers["access-control-allow-origin"] == ui
        )


@pytest.mark.parametrize(
    "value",
    [
        "*",
        "https://*.example.org",
        "http://example.org",
        "https://example.org/file",
        "https://user@example.org",
    ],
)
def test_invalid_origins(value):
    with pytest.raises(ValueError):
        origin_list(value)
