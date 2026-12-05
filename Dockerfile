# INTEGRATION: amvera-deploy — single gateway + loopback Python, persistent /data.
FROM node:24-bookworm-slim AS node-runtime
FROM python:3.13-slim-bookworm
COPY --from=node-runtime /usr/local/bin/node /usr/local/bin/node
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates libstdc++6 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY services/backend/requirements.txt /tmp/requirements.txt
RUN python -m venv /opt/venv && /opt/venv/bin/pip install --no-cache-dir --only-binary=:all: -r /tmp/requirements.txt
COPY services/backend/ ./services/backend/
COPY services/frontend/ ./services/frontend/
COPY scripts/start-demo.mjs ./scripts/start-demo.mjs
ENV APP_ENV=production PORT=8080 DATA_DIR=/data PYTHON=/opt/venv/bin/python PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 CMD ["node","--input-type=module","-e","const r=await fetch('http://127.0.0.1:'+process.env.PORT+'/health',{signal:AbortSignal.timeout(4000)});if(!r.ok)process.exit(1)"]
CMD ["node","scripts/start-demo.mjs","--production"]
