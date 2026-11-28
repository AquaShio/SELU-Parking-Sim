#!/usr/bin/env bash
set -e
ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT_DIR"

BACKEND_PY="$ROOT_DIR/backend/.venv/bin/python"
[ -x "$BACKEND_PY" ] || BACKEND_PY="python3"

echo "Starting SELU ParkSim Backend (http://127.0.0.1:8000)..."
"$BACKEND_PY" -m uvicorn app.main:app --app-dir backend --reload --port 8000 &
BACK_PID=$!
trap 'kill $BACK_PID 2>/dev/null || true' EXIT

if [ ! -d "$ROOT_DIR/frontend/node_modules" ]; then
  echo "Installing frontend dependencies..."
  (cd "$ROOT_DIR/frontend" && npm install)
fi

echo "Starting SELU ParkSim Frontend (http://127.0.0.1:5173)..."
cd "$ROOT_DIR/frontend"
npm run dev -- --open
