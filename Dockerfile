FROM node:24-bookworm-slim AS builder
WORKDIR /ui
COPY frontend/package*.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ .
ARG VITE_APP_NAME=ScoreFlow
RUN npm run build

FROM python:3.11-slim-bookworm AS api
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 TF_CPP_MIN_LOG_LEVEL=3 OPENBLAS_NUM_THREADS=1
WORKDIR /opt/scoreflow/backend
RUN apt-get update && apt-get install -y --no-install-recommends openjdk-17-jre-headless libgl1 libglib2.0-0 libgomp1 && apt-get clean && rm -rf /var/lib/apt/lists/*
COPY backend/requirements.txt ./
RUN python -m pip install --no-cache-dir -r requirements.txt
COPY --chown=11001:11001 backend/ .
RUN python scripts/setup_model.py --verify-only && useradd -m -u 11001 player
USER player
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import os, urllib.request; urllib.request.urlopen('http://127.0.0.1:' + os.getenv('PORT', '3000') + '/api/health', timeout=3)"
CMD ["python", "-m", "app.serve"]

FROM api AS scoreflow
COPY --from=builder --chown=11001:11001 /ui/dist /opt/scoreflow/frontend/dist
