# @wp-typia/rest

## 0.4.7 — 2026-12-22

### Patch changes

- [65fb469e](https://github.com/imjlk/wp-typia/commit/65fb469e92a77a88653ad804eefaac8c7ca37662) Build and check workspace packages with `typia@15.7.0`, `ttsc@0.41.2`, and `typescript@7.1.2`. — Thanks @imjlk!
- Updated dependencies: api-client (npm)@0.5.7

## 0.4.6 — 2026-12-18

### Patch changes

- [e01359a6](https://github.com/imjlk/wp-typia/commit/e01359a6bc64631d576a7f9d07dae8edfe95b342) Remove `engines.bun` from published package manifests. The packages and the `wp-typia` CLI run on Node.js, so npm consumers are no longer asked for a Bun version. Only the private repository root still requires Bun for monorepo development. — Thanks @imjlk!
- Updated dependencies: api-client (npm)@0.5.6

## 0.4.5 — 2026-12-15

### Patch changes

- [5ad41fd0](https://github.com/imjlk/wp-typia/commit/5ad41fd0388cde2502b5f938b0913fb474d908a4) Include the repository’s full license text in the npm package so you can read it offline after installation. The declared GPL-2.0-or-later license stays the same. — Thanks Junglei Kim!
- Updated dependencies: api-client (npm)@0.5.5

## 0.4.4 — 2026-12-12

### Patch changes

- [f50514f1](https://github.com/imjlk/wp-typia/commit/f50514f1d614b615001270b297ba139051484393) Build and check the package with ttsc 0.40.0 alongside the updated WordPress block toolchain. — Thanks @imjlk!
- Updated dependencies: api-client (npm)@0.5.4

## 0.4.3 — 2026-11-28

### Patch changes

- [44fec67b](https://github.com/imjlk/wp-typia/commit/44fec67b8d12aca010088bd88e8a21457211f2a5) Refresh the build tooling and runtime dependencies across the monorepo. Use the
  WordPress 7.2 release's wp-scripts line for generated projects and update the
  local WordPress development environment. — Thanks @imjlk!
- [44fec67b](https://github.com/imjlk/wp-typia/commit/44fec67b8d12aca010088bd88e8a21457211f2a5) Adopt Typia 15.5 and the ttsc 0.38 toolchain in the workspace and generated
  projects. Retain Webpack compatibility for the supported Typia 14 toolchains
  and migrate the managed lint repair during retrofit. — Thanks @imjlk!
- Updated dependencies: api-client (npm)@0.5.3

## 0.4.2 — 2026-11-12

### Patch changes

- [d969ddd4](https://github.com/imjlk/wp-typia/commit/d969ddd4ec1aa5d34c1bd53d5e0c790e47c288a8) Update the supported build toolchain to ttsc 0.30.4 and typia 14.0.6,
  including generated projects and the WordPress lint contributor compatibility
  range. Retain the version-pinned native compatibility repairs and their
  regression coverage.
  
  Generated and retrofitted projects now require typia 14. Its standalone CLI was
  removed upstream; use the managed ttsc/ttsx commands and @ttsc/unplugin integration.
  
  Match typia 14 Unicode code-point length checks in generated PHP validators,
  migration helpers, and example-value generation. Non-ASCII limits now count
  characters instead of UTF-8 bytes or UTF-16 code units. — Thanks @imjlk!
- Updated dependencies: api-client (npm)@0.5.2

## 0.4.1 — 2026-08-11

### Patch changes

- [c275a84e](https://github.com/imjlk/wp-typia/commit/c275a84ee7d8a975715e216c7d76740862de3f03) Changed: make `ttsc check --noEmit` the generated WordPress code-quality gate
  for TypeScript and JavaScript, backed by the compiled WordPress Scripts preset.
  Scaffolds and retrofit plans now expose explicit `check:code` and `check`
  scripts without lint-only aliases, preserve existing project-owned aggregate
  checks, use ESM-safe lint configuration files, and remove the legacy WordPress
  ESLint and TypeScript 6 compatibility stack from consumer projects. Updated the
  ttsc toolchain to 0.26.2 and retained the exact mapped-type formatting repair
  until an unpatched upstream release passes the regression. The compiled preset
  also publishes explicit behavior downgrades for one native engine failure and
  three JSX semantic mismatches instead of enabling unsafe rules, covering two
  component-classification false positives and valid progressbar ARIA values.
  Generated checks keep ttsc formatting write-only, retain Prettier for
  JavaScript and non-code formatting, and let `ttsc check` own TypeScript,
  JavaScript, and WordPress lint diagnostics. — Thanks @imjlk!
- Updated dependencies: api-client (npm)@0.5.1

## 0.4.0 — 2026-07-28

### Minor changes

- [fcbb14b0](https://github.com/imjlk/wp-typia/commit/fcbb14b01c68faf1c9e1b7144f356ff93fbb1897) Move the supported development and generated-project toolchain to Node.js 24,
  TypeScript 7, typia 13, and ttsc. Generated projects now declare Node.js 24
  or newer. — Thanks @imjlk!

### Patch changes

- Updated dependencies: api-client (npm)@0.5.0

## 0.3.14 — 2026-06-02

### Patch changes

- [25c7d51c](https://github.com/imjlk/wp-typia/commit/25c7d51c5ee424d7fa6dfee8b951d434719804d7) Enable the next package-level TypeScript strictness ratchet for the smaller runtime packages. — Thanks @imjlk!
- Updated dependencies: api-client (npm)@0.4.6

## 0.3.13 — 2026-05-02

### Patch changes

- [bb23621](https://github.com/imjlk/wp-typia/commit/bb23621265f012b6ed575a6a5d3c4c9d363c0720) Ensure React query cache invalidation uses monotonic cache revisions so same-millisecond invalidations refetch reliably without skewing stale-time timestamps. — Thanks @imjlk!

## 0.3.12 — 2026-04-30

### Patch changes

- [4f36355](https://github.com/imjlk/wp-typia/commit/4f363553d4a1749d11d8da497cca61224efe9bf0) Add resource-level REST facades to `@wp-typia/rest` so existing endpoint
  contracts can be grouped behind typed list/read/create/update/delete helpers,
  including optional list-query bridges and matching React resource hooks. — Thanks @imjlk!

## 0.3.11 — 2026-04-20

### Patch changes

- [65b8eb2](https://github.com/imjlk/wp-typia/commit/65b8eb2cf876eb73c8200da4fbcfd9fc30d2b5e0) Add the first-class `wp-typia add rest-resource <name>` workspace workflow so official workspace plugins can scaffold plugin-level typed REST resources with generated TypeScript contracts, validators, endpoint clients, React data hooks, PHP route starters, `sync-rest` inventory support, and matching add/doctor/help surfaces.
  
  Teach `@wp-typia/rest` endpoint execution to honor `requestLocation: "query-and-body"` so generated update clients can split query parameters and JSON bodies correctly. — Thanks @imjlk!

## 0.3.10 — 2026-04-19

### Patch changes

- [460d86d](https://github.com/imjlk/wp-typia/commit/460d86d92fc0af94bbcb0542feb400236e9004ae) Remove the deprecated `@wp-typia/create` and `create-wp-typia` package shells from the repository, and update current docs plus publish automation to point directly at `wp-typia`, `@wp-typia/project-tools`, and `@wp-typia/block-runtime`. — Thanks @imjlk!
- [cb60cfc](https://github.com/imjlk/wp-typia/commit/cb60cfc6c4fb742ceb4c5235a0c9a0a59e153d02) Split the `@wp-typia/rest` React client cache-key, cache-state, and utility helpers into focused modules while keeping the public `react-client` surface stable. — Thanks @imjlk!

## 0.3.9 — 2026-04-18

### Patch changes

- [5b71cdc](https://github.com/imjlk/wp-typia/commit/5b71cdced704a0b1f2dcb030c4cf7a8c2c74481f) Refresh the hosted docs site, expand TypeDoc and TSDoc coverage for core plus advanced public surfaces, and document the latest public facade boundaries without changing runtime behavior. — Thanks @imjlk!
- Updated dependencies: api-client (npm)@0.4.5

## 0.3.8 — 2026-04-16

### Patch changes

- [86c1537](https://github.com/imjlk/wp-typia/commit/86c1537ea68c32973f92e296d0518bfcd286d6cd) Clarify the focused `@wp-typia/rest/client` and `@wp-typia/rest/http`
  subpath surfaces, route those exports to their dedicated build outputs, and
  isolate the remaining generic fallback casts inside the React cache helpers. — Thanks @imjlk!

## 0.3.7 — 2026-04-13

### Patch changes

- [663872b](https://github.com/imjlk/wp-typia/commit/663872b51f25f5ddccec3cafb776450abfeca7f9) Clarify the public runtime error contract and `@wp-typia/rest` export semantics
  by documenting validation-vs-throw behavior, introducing named configuration and
  assertion errors for the runtime client packages, and explicitly documenting
  that `./client` and `./http` remain compatibility aliases in the current major
  line instead of introducing a breaking export split. — Thanks @imjlk!
- Updated dependencies: api-client (npm)@0.4.4

## 0.3.6 — 2026-04-12

### Patch changes

- [e962f79](https://github.com/imjlk/wp-typia/commit/e962f7932927998191a8fcae2a41dd2f69447cff) Fix request validation failure paths so `callEndpoint()` and the React REST
  helpers preserve an honest request-vs-response validation contract instead of
  casting request failures to response validation results. — Thanks @imjlk!
- Updated dependencies: api-client (npm)@0.4.3

## 0.3.5 — 2026-04-09

### Patch changes

- [ab7d1c9](https://github.com/imjlk/wp-typia/commit/ab7d1c9afaf4039b5053991ca9fe88cabcd46a13) Publish shared API client utilities and runtime primitives from `@wp-typia/api-client`, reuse them across rest and runtime packages, and align active package Bun minimums with `1.3.11`. — Thanks @imjlk!
- Updated dependencies: api-client (npm)@0.4.2

## 0.3.4 — 2026-04-09

### Patch changes

- [a451f32](https://github.com/imjlk/wp-typia/commit/a451f327279e717c4bd98eb4c400e9d88c42017a) Prevent the `@wp-typia/rest` postpack restore step from reverting the manifest before npm registry metadata is finalized during publish, while still restoring after the publish wrapper completes. — Thanks @imjlk!

## 0.3.3 — 2026-04-09

### Patch changes

- [896bc10](https://github.com/imjlk/wp-typia/commit/896bc10908c0f32951998a538434ce64d24113c0) Ensure npm publish rewrites `@wp-typia/rest` workspace protocol dependencies before the registry captures package metadata, so published installs resolve `@wp-typia/api-client` through a semver range instead of `workspace:*`. — Thanks @imjlk!

## 0.3.2 — 2026-04-09

### Patch changes

- [66b9ccc](https://github.com/imjlk/wp-typia/commit/66b9cccd918a50326adcf0b1f7eb693e0144e2ad) Fix the published `@wp-typia/rest` manifest so workspace protocol dependencies are rewritten to npm-safe version ranges during pack/publish, and add CI validation for tarball-based install smoke coverage. — Thanks @imjlk!

## 0.3.1 — 2026-04-07

### Patch changes

- [9f9e6dd](https://github.com/imjlk/wp-typia/commit/9f9e6ddb0bdd041a678ecce381ff82db8a0123e8) Consolidate the shared validation/object/form-data runtime helpers used by
  `@wp-typia/api-client` and `@wp-typia/rest` under one maintained internal
  implementation owned by `@wp-typia/api-client`, while keeping the existing root
  public APIs unchanged. — Thanks @imjlk!
- Updated dependencies: api-client (npm)@0.4.0

## 0.3.0 — 2026-04-05

### Minor changes

- [b6decd0](https://github.com/imjlk/wp-typia/commit/b6decd0aa905fac2e12dc739c4c5e43159501f9d) Add a React/data helper layer at `@wp-typia/rest/react` with query and mutation
  hooks, then wire persistence examples and generated persistence scaffolds to
  emit `src/data.ts` wrappers on top of the existing WordPress REST helpers. — Thanks @imjlk!

## 0.2.0 — 2026-03-31

### Minor changes

- [602c85c](https://github.com/imjlk/wp-typia/commit/602c85cf60c09b329836625b4a22b491961f297c) Add the built-in `data` template, introduce the `@wp-typia/rest` package for typed WordPress REST helpers, and extend the Typia sync pipeline with optional JSON Schema and OpenAPI outputs for block and API contracts. — Thanks @imjlk!

