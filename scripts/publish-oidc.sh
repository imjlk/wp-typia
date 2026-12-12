#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DRY_RUN="${DRY_RUN:-0}"

# Publish the CLI last. It resolves the workspace alias from the npm registry.
PACKAGES=(
  "packages/ttsc-lint-plugin-wp"
  "packages/wp-typia-block-types"
  "packages/wp-typia-dataviews"
  "packages/wp-typia-api-client"
  "packages/wp-typia-rest"
  "packages/wp-typia-block-runtime"
  "packages/wp-typia-project-tools"
  "packages/create-workspace-template"
  "packages/wp-typia"
)

read_package_field() {
  local package_json="$1"
  local field="$2"
  node -p "require(process.argv[1])[process.argv[2]]" "$package_json" "$field"
}

restore_package_state() {
  local manifest_prepared="$1"
  local publish_manifest_script="$2"
  local publish_runtime_maps_script="$3"
  local restore_status=0

  if [[ "$manifest_prepared" == "1" ]] && ! node "$publish_manifest_script" restore; then
    restore_status=1
  fi

  if [[ -f "$publish_runtime_maps_script" ]] && ! node "$publish_runtime_maps_script" restore; then
    restore_status=1
  fi

  return "$restore_status"
}

# npm registry propagation can lag briefly after a successful publish, so reruns
# should also tolerate the publish endpoint reporting "already published".

publish_package() {
  local package_dir="$1"
  local package_spec="$2"
  local package_json="$package_dir/package.json"
  local package_main
  local publish_manifest_script="$package_dir/scripts/publish-manifest.mjs"
  local publish_runtime_maps_script="$package_dir/scripts/publish-runtime-maps.mjs"
  local publish_log
  local publish_args=("--access" "public")
  local manifest_prepared=0
  local restore_status=0

  package_main="$(read_package_field "$package_json" "main")"

  if [[ "$package_main" == dist/* && ! -f "${package_dir}/${package_main}" ]]; then
    echo "Refusing to publish ${package_spec}; missing ${package_main}. Run build first."
    return 1
  fi

  if npm view "$package_spec" version --prefer-online >/dev/null 2>&1; then
    echo "Skipping ${package_spec}; version already exists on npm."
    return
  fi

  if [[ "$DRY_RUN" == "1" ]]; then
    publish_args+=("--dry-run")
  fi

  if [[ -f "$publish_manifest_script" ]]; then
    node "$publish_manifest_script" prepare
    manifest_prepared=1
  fi

  echo "Publishing ${package_spec}..."
  publish_log="$(mktemp)"

  if (
    cd "$package_dir"
    WP_TYPIA_SKIP_POSTPACK_RESTORE=1 npm publish "${publish_args[@]}"
  ) >"$publish_log" 2>&1; then
    restore_package_state "$manifest_prepared" "$publish_manifest_script" "$publish_runtime_maps_script" || restore_status=$?
    cat "$publish_log"
    rm -f "$publish_log"
    return "$restore_status"
  fi

  restore_package_state "$manifest_prepared" "$publish_manifest_script" "$publish_runtime_maps_script" || restore_status=$?

  cat "$publish_log"

  if grep -q "previously published versions" "$publish_log"; then
    echo "Skipping ${package_spec}; version was already published."
    rm -f "$publish_log"
    return "$restore_status"
  fi

  rm -f "$publish_log"
  return 1
}

# npm can list a version before its tarball is available. Check what a new
# consumer can download, including on reruns that skip an existing version.
wait_for_download() (
  local spec="$1"
  local cache attempt output
  local max_attempts=31
  cache="$(mktemp -d)"
  trap 'rm -rf -- "$cache"' EXIT

  for ((attempt = 1; attempt <= max_attempts; attempt++)); do
    if output="$(npm pack "$spec" --dry-run --ignore-scripts --cache "$cache" \
      --prefer-online --fetch-retries=0 --fetch-timeout=15000 --loglevel=error 2>&1)"; then
      return 0
    fi
    if [[ "$output" != *"code ETARGET"* && "$output" != *"code E404"* ]]; then
      break
    fi
    if (( attempt < max_attempts )); then
      echo "Waiting for npm to serve $spec (attempt $attempt/$max_attempts)..."
      sleep 30
    fi
  done

  printf 'Could not download %s from npm. Stopping before the next package.\n%s\n' "$spec" "$output" >&2
  return 1
)

for package_path in "${PACKAGES[@]}"; do
  manifest="${ROOT_DIR}/${package_path}/package.json"
  name="$(read_package_field "$manifest" name)"
  version="$(read_package_field "$manifest" version)"
  publish_package "${ROOT_DIR}/${package_path}" "$name@$version"
  if [[ "$DRY_RUN" != "1" ]]; then
    wait_for_download "$name@$version"
  fi
done
