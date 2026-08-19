#!/bin/bash
# Keeps the worker running against the deployed (Render) Postgres/Redis,
# restarting on crash. See .env.production-worker and README for why this
# runs locally instead of on Render itself.
cd "$(dirname "$0")"
set -a
source .env.production-worker
set +a

while true; do
  echo "[$(date)] starting worker..."
  node dist/worker.js
  echo "[$(date)] worker exited, restarting in 3s..."
  sleep 3
done
