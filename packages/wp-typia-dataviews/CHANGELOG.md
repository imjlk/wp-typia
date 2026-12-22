# @wp-typia/dataviews

## 0.2.7 — 2026-12-22

### Patch changes

- [65fb469e](https://github.com/imjlk/wp-typia/commit/65fb469e92a77a88653ad804eefaac8c7ca37662) Build and check workspace packages with `typia@15.7.0`, `ttsc@0.41.2`, and `typescript@7.1.2`. — Thanks @imjlk!

## 0.2.6 — 2026-12-18

### Patch changes

- [e01359a6](https://github.com/imjlk/wp-typia/commit/e01359a6bc64631d576a7f9d07dae8edfe95b342) Remove `engines.bun` from published package manifests. The packages and the `wp-typia` CLI run on Node.js, so npm consumers are no longer asked for a Bun version. Only the private repository root still requires Bun for monorepo development. — Thanks @imjlk!

## 0.2.5 — 2026-12-15

### Patch changes

- [5ad41fd0](https://github.com/imjlk/wp-typia/commit/5ad41fd0388cde2502b5f938b0913fb474d908a4) Include the repository’s full license text in the npm package so you can read it offline after installation. The declared GPL-2.0-or-later license stays the same. — Thanks @imjlk!

## 0.2.4 — 2026-12-12

### Patch changes

- [f50514f1](https://github.com/imjlk/wp-typia/commit/f50514f1d614b615001270b297ba139051484393) Build and check the package with ttsc 0.40.0 alongside the updated WordPress block toolchain. — Thanks @imjlk!

## 0.2.3 — 2026-11-28

### Patch changes

- [44fec67b](https://github.com/imjlk/wp-typia/commit/44fec67b8d12aca010088bd88e8a21457211f2a5) Refresh the build tooling and runtime dependencies across the monorepo. Use the
  WordPress 7.2 release's wp-scripts line for generated projects and update the
  local WordPress development environment. — Thanks @imjlk!
- [44fec67b](https://github.com/imjlk/wp-typia/commit/44fec67b8d12aca010088bd88e8a21457211f2a5) Adopt Typia 15.5 and the ttsc 0.38 toolchain in the workspace and generated
  projects. Retain Webpack compatibility for the supported Typia 14 toolchains
  and migrate the managed lint repair during retrofit. — Thanks @imjlk!

## 0.2.2 — 2026-11-12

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

## 0.2.1 — 2026-08-11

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

## 0.2.0 — 2026-07-28

### Minor changes

- [fcbb14b0](https://github.com/imjlk/wp-typia/commit/fcbb14b01c68faf1c9e1b7144f356ff93fbb1897) Move the supported development and generated-project toolchain to Node.js 24,
  TypeScript 7, typia 13, and ttsc. Generated projects now declare Node.js 24
  or newer. — Thanks @imjlk!

## 0.1.2 — 2026-06-02

### Patch changes

- [25c7d51c](https://github.com/imjlk/wp-typia/commit/25c7d51c5ee424d7fa6dfee8b951d434719804d7) Enable the next package-level TypeScript strictness ratchet for the smaller runtime packages. — Thanks @imjlk!

## 0.1.1 — 2026-05-04

### Patch changes

- [af9c743](https://github.com/imjlk/wp-typia/commit/af9c743cc439a4c4c276efe788d71753d9560f3a) Include @wp-typia/dataviews in the automated npm OIDC publish workflow. — Thanks @imjlk!

