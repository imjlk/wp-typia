---
npm/@wp-typia/block-runtime: patch
---

Fix the Typia/Webpack compatibility preflight for typia 15.7. The guard now accepts typia 15.7.x with matching `ttsc` and `@ttsc/unplugin` 0.41.x and TypeScript >=7.1.0, rejects typia 15.7.x with the 0.40.x pair, and names the unmet compiler, plugin, or TypeScript requirement in the error.
