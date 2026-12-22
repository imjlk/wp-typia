# `@wp-typia/api-client`

## 0.5.7 — 2026-12-22

### Patch changes

- [65fb469e](https://github.com/imjlk/wp-typia/commit/65fb469e92a77a88653ad804eefaac8c7ca37662) Build and check workspace packages with `typia@15.7.0`, `ttsc@0.41.2`, and `typescript@7.1.2`. — Thanks @imjlk!

## 0.5.6 — 2026-12-18

### Patch changes

- [e01359a6](https://github.com/imjlk/wp-typia/commit/e01359a6bc64631d576a7f9d07dae8edfe95b342) Remove `engines.bun` from published package manifests. The packages and the `wp-typia` CLI run on Node.js, so npm consumers are no longer asked for a Bun version. Only the private repository root still requires Bun for monorepo development. — Thanks @imjlk!

## 0.5.5 — 2026-12-15

### Patch changes

- [5ad41fd0](https://github.com/imjlk/wp-typia/commit/5ad41fd0388cde2502b5f938b0913fb474d908a4) Include the repository’s full license text in the npm package so you can read it offline after installation. The declared GPL-2.0-or-later license stays the same. — Thanks Junglei Kim!

## 0.5.4 — 2026-12-12

### Patch changes

- [f50514f1](https://github.com/imjlk/wp-typia/commit/f50514f1d614b615001270b297ba139051484393) Build and check the package with ttsc 0.40.0 alongside the updated WordPress block toolchain. — Thanks @imjlk!

## 0.5.3 — 2026-11-28

### Patch changes

- [44fec67b](https://github.com/imjlk/wp-typia/commit/44fec67b8d12aca010088bd88e8a21457211f2a5) Refresh the build tooling and runtime dependencies across the monorepo. Use the
  WordPress 7.2 release's wp-scripts line for generated projects and update the
  local WordPress development environment. — Thanks @imjlk!
- [44fec67b](https://github.com/imjlk/wp-typia/commit/44fec67b8d12aca010088bd88e8a21457211f2a5) Adopt Typia 15.5 and the ttsc 0.38 toolchain in the workspace and generated
  projects. Retain Webpack compatibility for the supported Typia 14 toolchains
  and migrate the managed lint repair during retrofit. — Thanks @imjlk!

## 0.5.2 — 2026-11-12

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

## 0.5.1 — 2026-08-11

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

## 0.5.0 — 2026-07-28

### Minor changes

- [fcbb14b0](https://github.com/imjlk/wp-typia/commit/fcbb14b01c68faf1c9e1b7144f356ff93fbb1897) Move the supported development and generated-project toolchain to Node.js 24,
  TypeScript 7, typia 13, and ttsc. Generated projects now declare Node.js 24
  or newer. — Thanks @imjlk!

## 0.4.6 — 2026-06-02

### Patch changes

- [25c7d51c](https://github.com/imjlk/wp-typia/commit/25c7d51c5ee424d7fa6dfee8b951d434719804d7) Enable the next package-level TypeScript strictness ratchet for the smaller runtime packages. — Thanks @imjlk!

## 0.4.5 — 2026-04-18

### Patch changes

- [5b71cdc](https://github.com/imjlk/wp-typia/commit/5b71cdced704a0b1f2dcb030c4cf7a8c2c74481f) Refresh the hosted docs site, expand TypeDoc and TSDoc coverage for core plus advanced public surfaces, and document the latest public facade boundaries without changing runtime behavior. — Thanks @imjlk!

## 0.4.4 — 2026-04-13

### Patch changes

- [663872b](https://github.com/imjlk/wp-typia/commit/663872b51f25f5ddccec3cafb776450abfeca7f9) Clarify the public runtime error contract and `@wp-typia/rest` export semantics
  by documenting validation-vs-throw behavior, introducing named configuration and
  assertion errors for the runtime client packages, and explicitly documenting
  that `./client` and `./http` remain compatibility aliases in the current major
  line instead of introducing a breaking export split. — Thanks @imjlk!

## 0.4.3 — 2026-04-12

### Patch changes

- [e962f79](https://github.com/imjlk/wp-typia/commit/e962f7932927998191a8fcae2a41dd2f69447cff) Fix request validation failure paths so `callEndpoint()` and the React REST
  helpers preserve an honest request-vs-response validation contract instead of
  casting request failures to response validation results. — Thanks @imjlk!

## 0.4.2 — 2026-04-09

### Minor changes

- [9f9e6dd](https://github.com/imjlk/wp-typia/commit/9f9e6ddb0bdd041a678ecce381ff82db8a0123e8) Consolidate the shared validation/object/form-data runtime helpers used by

### Patch changes

- [ab7d1c9](https://github.com/imjlk/wp-typia/commit/ab7d1c9afaf4039b5053991ca9fe88cabcd46a13) Publish shared API client utilities and runtime primitives from `@wp-typia/api-client`, reuse them across rest and runtime packages, and align active package Bun minimums with `1.3.11`. — Thanks @imjlk!

## 0.3.0 — 2026-04-05

### Minor changes

- [56d9906](https://github.com/imjlk/wp-typia/commit/56d9906401db82940cb1bb9b2840da0dcac694d4) Separate backend-neutral endpoint auth intent from WordPress-specific auth
  mechanisms in endpoint manifests, generated OpenAPI metadata, and portable API
  client endpoint metadata while preserving legacy `authMode` compatibility. — Thanks @imjlk!

## 0.2.0 — 2026-04-05

### Minor changes

- [faef0a6](https://github.com/imjlk/wp-typia/commit/faef0a66b974956373a42be8324db37c4be3f97f) Add first-class mixed `{ query, body }` request support to generated portable
  endpoint clients so `syncEndpointClient(...)` and `@wp-typia/api-client` can
  handle endpoints that define both `queryContract` and `bodyContract`. — Thanks @imjlk!
- [ec0c3fb](https://github.com/imjlk/wp-typia/commit/ec0c3fb82abfa11be512f999e1acbd91d466cff1) Add a new transport-neutral `@wp-typia/api-client` package and manifest-first
  `syncEndpointClient(...)` generation in `@wp-typia/create/metadata-core` so
  persistence-style contracts can emit portable `api-client.ts` modules alongside
  their existing WordPress-specific `api.ts` and aggregate OpenAPI artifacts. — Thanks @imjlk!
- [a6cfe68](https://github.com/imjlk/wp-typia/commit/a6cfe68388dc20f65fd2ea71189514a9a3a4d6eb) Add optional transport decorator helpers such as `withHeaders(...)`,
  `withComputedHeaders(...)`, `withHeaderValue(...)`, and `withBearerToken(...)`
  so portable API clients can attach common header and auth behavior without
  rewriting custom transport wrappers. — Thanks @imjlk!

