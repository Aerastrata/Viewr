#!/usr/bin/env bash
# Build and (re)start the backend and frontend containers
set -euo pipefail
cd "$(dirname "$0")"

SERVICE="${1:-all}"

if [[ "$SERVICE" == "frontend" || "$SERVICE" == "all" ]]; then
  echo "Building frontend..."
  (cd frontend && docker compose up -d --build)
fi

if [[ "$SERVICE" == "backend" || "$SERVICE" == "all" ]]; then
  echo "Building backend..."
  (cd backend && docker compose up -d --build)
fi

echo ""
echo "Done. Status:"
docker ps --format "table {{.Names}}\t{{.Status}}" | grep viewr
