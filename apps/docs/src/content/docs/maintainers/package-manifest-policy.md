---
title: 'Package Manifest Policy'
---

`wp-typia` keeps two different manifest concerns separate:

- source manifests should make local monorepo development predictable
- published manifests must stay npm-safe and describe the intended runtime coupling

## Engine Baseline

Every manifest declares:

- `engines.node`: `>=24.0.0`
- `engines.npm`: `>=10.0.0`

Only the private repository root declares `engines.bun`: `>=1.4.5`, because
monorepo development, tests and release builds run through Bun. Published
packages run on Node.js, so their manifests must not declare `engines.bun`.

If a manifest already declares `packageManager`, it must use `bun@1.4.5`.

Intentional engine divergence should be treated as an exception and documented in the same PR that introduces it.

## Internal Dependency Policy

For publishable runtime packages, source manifests follow one coupling policy:

- `wp-typia -> @wp-typia/project-tools`: exact version
- every other runtime package edge: caret version

Current runtime coupling edges are validated in CI:

- `@wp-typia/rest -> @wp-typia/api-client`
- `@wp-typia/block-runtime -> @wp-typia/api-client`
- `@wp-typia/project-tools -> @wp-typia/api-client`
- `@wp-typia/project-tools -> @wp-typia/block-runtime`
- `@wp-typia/project-tools -> @wp-typia/rest`
- `@wp-typia/project-tools -> @wp-typia/block-types`
- `wp-typia -> @wp-typia/api-client`
- `wp-typia -> @wp-typia/project-tools`

## Sanctioned `workspace:*` Exceptions

These source-manifest edges intentionally use `workspace:*`, matching
`WORKSPACE_PROTOCOL_POLICY_EXCEPTIONS` in `scripts/lib/runtime-package-policy.mjs`:

- `@wp-typia/rest -> @wp-typia/api-client`
- `@wp-typia/project-tools -> @wp-typia/block-runtime`
- `@wp-typia/project-tools -> @wp-typia/block-types`

These are local-development exceptions for cases where the dependent package needs unreleased sibling changes before versioning runs. Their package-local `prepack` step rewrites `workspace:*` to publish-safe semver ranges, and `postpack` restores the source manifest afterward.

No other publishable runtime package should use `workspace:` protocol dependencies.

## Private Workspace Manifests

Private manifests, including the repo root, may still use `workspace:*` where that improves monorepo ergonomics. The publish-time coupling rules above apply only to publishable workspace packages.

## Published Package Footprint Budgets

Keep a regular copy of the repository `LICENSE` in each public package and
include it in the `files` list. This also works when npm skips lifecycle
scripts. When the license text changes, refresh the copies in the same PR.
The published-install smoke compares the file in each tarball with the
repository copy byte for byte.

The published-install smoke checks every release package in `PUBLISH_PACKAGE_CHAIN` (nine today) against the unpacked-byte and file-count budgets in `scripts/lib/publish-package-footprint.mjs`. These limits catch accidentally published source trees, caches, and build artifacts while reusing the tarballs that the smoke test already creates.

When an intentional package-content change exceeds a budget:

1. run `bun run test:publish-install-smoke`
2. review the footprint summary and the tarball contents
3. remove unintended files through the package's `files` allowlist or build output
4. if the growth is intentional, update that package's unpacked-byte and file-count limits with about 20% headroom and include the rationale in the PR

The summary also reports the compressed tarball size for visibility, but compressed bytes are not a failure criterion. Compression results are more sensitive to npm/tar implementation details and content entropy; unpacked bytes and file count are the stable signals for installed footprint and accidental file inclusion.

## When Touching Package Metadata

When a PR edits package manifests:

- keep internal package specs aligned with the runtime coupling policy
- remove clearly unused devDependencies from touched manifests
- keep engine fields aligned with the repository baseline unless the PR also documents an intentional exception
