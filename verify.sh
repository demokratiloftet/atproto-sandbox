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
# The opt-in `groups` profile (pnpm run up:groups), only when it's running.
if [ -n "$(docker compose --profile groups ps -q group-host)" ]; then
  docker compose --profile groups exec -T group-host node --input-type=module < dist/group-host-test.js
  docker compose --profile groups exec -T --user node group-gateway node /sandbox/dist/isolation-test.js groups
  docker compose exec -T --user node atproto node -e "fetch('http://127.0.0.1:2600/xrpc/_health').then(r=>{if(!r.ok)process.exit(1);console.log('PASS PDS reaches the group host through its loopback')},()=>process.exit(1))"
  node -e "fetch('http://127.0.0.1:2600/xrpc/_health').then(r=>{if(!r.ok)process.exit(1);console.log('PASS group host reachable on host loopback')},()=>process.exit(1))"
  host=$(docker compose --profile groups ps -q group-host)
  docker inspect "$host" | node dist/topology-test.js backend
  groupgateway=$(docker compose --profile groups ps -q group-gateway)
  docker inspect "$groupgateway" | node dist/topology-test.js gateway
else
  echo "SKIP groups profile not running"
fi
