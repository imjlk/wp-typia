#!/usr/bin/env bash
set -euo pipefail

if bun run examples:wp-env:start:test "$@"; then
  exit 0
fi

# A fresh runner has no local images when Docker Hub rejects a pull. Seed
# only missing wp-env defaults from Google's Docker Hub cache before the
# normal retry. wp-env will still try its configured images and versions.
# https://docs.cloud.google.com/artifact-registry/docs/pull-cached-dockerhub-images
if [[ "${RUNNER_ENVIRONMENT:-}" == github-hosted && "${RUNNER_OS:-}" == Linux ]]; then
  for image in mariadb:lts wordpress:latest wordpress:cli; do
    if docker image inspect "$image" >/dev/null 2>&1; then
      continue
    fi
    cached="mirror.gcr.io/library/$image"
    if timeout 120 docker image pull --quiet "$cached" && docker image tag "$cached" "$image"; then
      echo "Cached $image for the wp-env retry."
    else
      echo "::warning::Could not cache $image. Retrying wp-env with the configured registry."
    fi
  done

  # A tag cannot substitute for a digest-pinned COPY --from. Read the pin
  # from our installed wp-env patch and use the mirror only if that exact
  # manifest is available locally. Keep the original reference on a miss.
  definition="${BASH_SOURCE[0]%/*}/../node_modules/@wordpress/env/lib/runtime/docker/docker-config.js"
  pattern='composer/composer:[[:alnum:]._-]+@(sha256:[a-f0-9]{64})'
  if [[ -f "$definition" && $(<"$definition") =~ $pattern ]]; then
    composer="composer/composer@${BASH_REMATCH[1]}"
    cached="mirror.gcr.io/$composer"
    if ! docker image inspect "$composer" >/dev/null 2>&1 &&
      timeout 120 docker image pull --quiet "$cached" &&
      docker image inspect "$cached" >/dev/null 2>&1; then
      export WP_TYPIA_CACHED_COMPOSER=1
      echo "Cached $composer for both wp-env Dockerfiles."
    fi
  fi
fi

echo "::warning::wp-env startup failed. Retrying once in 15 seconds."
sleep 15
exec bun run examples:wp-env:start:test "$@"
