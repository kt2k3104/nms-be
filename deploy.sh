
#!/usr/bin/env bash

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")"

IMAGE="kt2k3104/network-monitoring-system-backend"
PLATFORM="linux/amd64"

MODE="${1:-}"

if [[ $# -gt 1 ]] || [[ -n "$MODE" && "$MODE" != "--version-only" ]]; then
  echo "Usage: $0 [--version-only]"
  exit 1
fi

if [[ "$(git branch --show-current)" != "main" ]]; then
  echo "Deployment is only allowed from the main branch."
  exit 1
fi

if [[ -n "$(git status --porcelain)" ]]; then
  echo "Please commit your changes before deployment."
  exit 1
fi

git fetch origin

if [[ "$(git rev-parse HEAD)" != "$(git rev-parse origin/main)" ]]; then
  echo "Local main must be synchronized with origin/main."
  exit 1
fi

REVISION=$(git rev-parse HEAD)
VERSION=$(git rev-parse --short=7 HEAD)

echo "========================================"
echo "Network Monitoring System Deployment"
echo "Version: $VERSION"
echo "Platform: $PLATFORM"
echo "========================================"

echo "[1/4] Building backend image..."

docker build \
  --platform "$PLATFORM" \
  --label "org.opencontainers.image.revision=$REVISION" \
  -t "$IMAGE:$VERSION" \
  .

echo "[2/4] Verifying compiled application..."

docker run --rm \
  --platform "$PLATFORM" \
  --entrypoint sh \
  "$IMAGE:$VERSION" \
  -ec '
    test -s /app/dist/main.js
    test -s /app/dist/database/data-source.js
    test -s /app/dist/database/seeds/seed.js
    test -s /app/dist/database/migrations/1796954400000-InitialSchema.js
    test -s /app/dist/database/migrations/1796954500000-SitesAndAudit.js
    echo "Application artifacts verified."
  '

echo "[3/4] Publishing version $VERSION..."

docker push "$IMAGE:$VERSION"

if [[ "$MODE" == "--version-only" ]]; then
  echo "[4/4] Skipping latest tag."
else
  echo "[4/4] Publishing latest tag..."

  docker tag "$IMAGE:$VERSION" "$IMAGE:latest"
  docker push "$IMAGE:latest"
fi

echo "========================================"
echo "Image published successfully."
echo "Image: $IMAGE:$VERSION"
echo "========================================"
