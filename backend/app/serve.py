"""Container entrypoint. A single ASGI process owns the job queue."""
import os

import uvicorn


if __name__ == "__main__":
    port = int(os.getenv("PORT", "3000"))
    uvicorn.run(
        "app.main:app",
        host="0.0.0.0",
        port=port,
        workers=1,
        proxy_headers=True,
        forwarded_allow_ips=os.getenv("FORWARDED_ALLOW_IPS", "127.0.0.1"),
        access_log=False,
        server_header=False,
        limit_concurrency=64,
        timeout_keep_alive=5,
    )
