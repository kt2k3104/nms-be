#!/usr/bin/env bash
# Run only on the deployment host, in the existing compose project directory.
set -Eeuo pipefail
umask 077
cd "$(dirname "$(readlink -f "$0")")"
exec 9>.nms-update.lock
flock -n 9 || { echo 'Update already running'; exit 0; }
if [[ -e .nms-update-blocked ]]; then
  echo 'Previous migration/deploy failed. Inspect and recover manually before removing .nms-update-blocked.' >&2
  exit 1
fi
# Pull first, without stopping the running application if the registry is unavailable.
docker compose pull backend
if ! image=$(docker compose config --format json | python3 -c \
  'import json,sys; print(json.load(sys.stdin)["services"]["backend"]["image"])'); then
  echo "ERROR: Cannot resolve backend image" >&2
  exit 1
fi

if [[ -z "$image" || "$image" == *$'\n'* ]]; then
  echo "ERROR: Invalid backend image reference" >&2
  exit 1
fi

echo "Target backend image: $image"
target=$(docker image inspect "$image" --format '{{.Id}}')
old=$(docker compose ps -a -q backend)
if [[ -n "$old" ]]; then
  current=$(docker inspect --format '{{.Image}}' "$old")
  healthy=$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$old")
  if [[ "$target" == "$current" && "$healthy" == healthy ]]; then
    echo 'Already running current healthy image'; exit 0
  fi
fi
# New release or recovery. Stop all writes before backup and schema migration.
# A failure leaves the backend stopped, or explicitly blocked from further automated updates.
: > .nms-update-blocked
trap 'echo "Deployment failed; inspect logs and backup before manual recovery." >&2; docker compose stop backend || true' ERR
docker compose stop backend
docker compose up -d --wait --wait-timeout 120 postgres redis
mkdir -p backups
backup="backups/nms-$(date -u +%Y%m%dT%H%M%S)-$$.sql"
docker compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > "$backup"
test -s "$backup"
docker compose run --rm --no-deps backend yarn db:setup:prod
docker compose run --rm --no-deps backend yarn migration:show:prod
docker compose up -d --no-deps --wait --wait-timeout 120 backend
docker compose up -d --no-deps caddy
rm .nms-update-blocked
trap - ERR
echo 'Deployment complete; verify public HTTPS readiness and UI.'
