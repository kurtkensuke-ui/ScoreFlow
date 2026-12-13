"""Explicit browser origin policy, transport and upload bounds."""

import os
import time
from collections import deque
from urllib.parse import urlsplit

from fastapi import Request
from starlette.middleware.cors import CORSMiddleware
from starlette.responses import JSONResponse

LOCAL = {"localhost", "127.0.0.1", "::1"}


def origin_list(raw):
    result = []
    for value in raw.split(","):
        item = value.strip().rstrip("/")
        if not item:
            continue
        parsed = urlsplit(item)
        if not (
            parsed.hostname
            and (
                parsed.scheme == "https"
                or (parsed.scheme == "http" and parsed.hostname in LOCAL)
            )
        ) or (
            parsed.path
            or parsed.query
            or parsed.fragment
            or parsed.username is not None
            or "*" in item
            or " " in item
            or parsed.port == 0
        ):
            raise ValueError("ALLOWED_ORIGINS requires exact HTTPS origins")
        result.append(item)
    return result


def configure(app, limit):
    origins = origin_list(os.getenv("ALLOWED_ORIGINS", ""))
    https = os.getenv("REQUIRE_HTTPS", "false").lower() in ("true", "1")
    per_minute = max(1, int(os.getenv("UPLOADS_PER_MINUTE", "24")))
    slots = max(1, min(8, int(os.getenv("MAX_UPLOADS", "3"))))
    requests = {}
    pending = 0
    upload_path = "/api/analysis/jobs"

    def allow(client, now):
        for host in list(requests):
            if requests[host][-1] <= now - 60:
                del requests[host]
        if client not in requests and len(requests) >= 2048:
            return False
        times = requests.setdefault(client, deque())
        while times and times[0] <= now - 60:
            times.popleft()
        if len(times) >= per_minute:
            return False
        times.append(now)
        return True

    async def check(request, call_next):
        nonlocal pending
        api = request.url.path.startswith("/api/")
        if (
            https
            and request.url.scheme != "https"
            and request.url.path != "/api/health"
        ):
            return JSONResponse({"detail": "HTTPS が必要です。"}, status_code=403)
        origin = request.headers.get("origin")
        if (
            api
            and origin
            and origin != str(request.base_url).rstrip("/")
            and origin not in origins
        ):
            return JSONResponse(
                {"detail": "許可されていない送信元です。"}, status_code=403
            )
        if request.url.path.rstrip("/") != upload_path or request.method != "POST":
            return await call_next(request)
        declared = request.headers.get("content-length")
        if declared and (
            len(declared) > 12
            or not declared.isascii()
            or not declared.isdecimal()
            or int(declared) > limit
        ):
            return JSONResponse(
                {"detail": "画像サイズが上限を超えました。"}, status_code=413
            )
        if request.headers.get("content-encoding", "identity") != "identity":
            return JSONResponse({"detail": "非対応の圧縮方式です。"}, status_code=415)
        client = request.client.host if request.client else "unknown"
        if pending >= slots or not allow(client, time.monotonic()):
            return JSONResponse(
                {"detail": "混雑しています。少し待ってからお試しください。"},
                status_code=429,
                headers={"Retry-After": "60"},
            )
        pending += 1
        try:
            return await call_next(request)
        finally:
            pending -= 1

    from starlette.middleware.base import BaseHTTPMiddleware

    app.add_middleware(BaseHTTPMiddleware, dispatch=check)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_methods=["GET", "POST", "DELETE"],
        allow_headers=["Content-Type"],
        max_age=600,
    )

    # Keep CORS outside the error-producing checks; security headers also cover preflights.
    @app.middleware("http")
    async def headers(request: Request, call_next):
        response = await call_next(request)
        response.headers.update(
            {
                "X-Content-Type-Options": "nosniff",
                "Referrer-Policy": "no-referrer",
                "Permissions-Policy": "geolocation=(), microphone=(), payment=()",
                "X-Frame-Options": "DENY",
            }
        )
        if request.url.scheme == "https":
            response.headers["Strict-Transport-Security"] = "max-age=31536000"
        if request.url.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        if request.url.path in ("/sw.js", "/manifest.webmanifest", "/", "/index.html"):
            response.headers["Cache-Control"] = "no-cache"
        if request.url.path in ("/", "/index.html"):
            response.headers["Content-Security-Policy"] = (
                "default-src 'self'; img-src 'self' data: blob:; worker-src 'self' blob:; "
                "style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval'; "
                "object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'"
            )
        return response
