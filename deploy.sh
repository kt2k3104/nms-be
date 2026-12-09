#!/usr/bin/env bash

set -euo pipefail

IMAGE="kt2k3104/network-monitoring-system-backend"
VERSION=$(git rev-parse --short HEAD)

if [ -n "$(git status --porcelain)" ]; then
  echo "Please commit your changes before deployment."
  exit 1
fi

echo "Building backend image..."

docker build \
  -t "$IMAGE:$VERSION" \
  -t "$IMAGE:latest" \
  .

echo "Pushing version $VERSION..."

docker push "$IMAGE:$VERSION"
docker push "$IMAGE:latest"

echo "Image published successfully."
echo "Droplet will check for the new image automatically."
