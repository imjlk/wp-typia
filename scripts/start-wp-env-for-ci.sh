#!/usr/bin/env bash
set -euo pipefail

if bun run examples:wp-env:start:test "$@"; then
  exit 0
fi

echo "::warning::wp-env startup failed. Retrying once in 15 seconds."
sleep 15
exec bun run examples:wp-env:start:test "$@"
