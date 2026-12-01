#!/bin/sh
set -e
if [ "$(id -u)" = "0" ]; then
  mkdir -p "${DATA_DIR:-/data/files}"
  chown -R node:node "${DATA_DIR:-/data/files}" 2>/dev/null || true
  exec su-exec node "$@"
fi
exec "$@"
