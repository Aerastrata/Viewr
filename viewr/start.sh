#!/usr/bin/env bash
# Start all Viewr services in dependency order
set -euo pipefail
cd "$(dirname "$0")"

echo "Starting foundational services..."
(cd postgres  && docker compose up -d)
(cd redis     && docker compose up -d)
(cd qdrant    && docker compose up -d)

echo "Starting stream services..."
(cd streams && docker compose up -d)

echo "Starting application services..."
(cd backend   && docker compose up -d)
(cd frontend  && docker compose up -d)

echo ""
echo "All services started. Checking status..."
docker ps --format "table {{.Names}}\t{{.Status}}" | grep viewr
