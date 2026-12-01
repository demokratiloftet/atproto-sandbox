#!/bin/sh
set -eu
cd "$(dirname "$0")"
command -v docker >/dev/null 2>&1 || { echo "verify.sh: docker not found on PATH" >&2; exit 2; }
docker compose version >/dev/null 2>&1 || { echo "verify.sh: docker compose plugin not available" >&2; exit 2; }
pnpm run build
docker compose exec -T --user node atproto node /sandbox/dist/isolation-test.js
docker compose exec -T --user node gateway node /sandbox/dist/isolation-test.js
node dist/smoke-test.js
backend=$(docker compose ps -q atproto)
docker inspect "$backend" | node dist/topology-test.js backend
container=$(docker compose ps -q gateway)
docker inspect "$container" | node dist/topology-test.js gateway
docker network inspect atproto-isolated-sandbox_isolated | node dist/topology-test.js network
