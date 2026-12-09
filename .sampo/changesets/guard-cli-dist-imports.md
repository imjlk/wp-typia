---
npm/wp-typia: patch
---

Fail the CLI build when `dist/` imports a package that `wp-typia` does not declare as a runtime dependency, so strict installers (pnpm, Bun isolated installs, Yarn PnP) can always resolve the published CLI. `bun run packages:build` now also rebuilds the CLI so a stale `dist/cli.js` from an older bundling setup cannot linger in a source checkout.
