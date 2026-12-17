# Stage 1: Build frontend static assets
FROM node:20-alpine AS frontend-build
WORKDIR /frontend
COPY frontend/package.json ./
RUN npm install
COPY frontend/ ./
RUN npm run build

# Stage 2: Lightweight Python runtime
FROM python:3.12-slim
WORKDIR /app

COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt && \
    python3 -c "import duckdb; c=duckdb.connect(); c.execute('INSTALL delta; INSTALL iceberg; INSTALL httpfs;'); c.close()"

COPY backend/ ./
COPY --from=frontend-build /frontend/dist ./static

ENV DATA_DIR=/data
ENV CONFIG_DIR=/config
ENV TTL_SECONDS=1200

RUN mkdir -p /data /config

EXPOSE 8000

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
