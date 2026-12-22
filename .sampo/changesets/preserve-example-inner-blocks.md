---
npm/@wp-typia/block-runtime: minor
---

Add `preserveExampleInnerBlocks` to the `syncBlockMetadata(...)` options. When it is `true` and `block.json` already has an `example.innerBlocks` array, metadata sync keeps that authored nested preview and still regenerates `example.attributes` from the TypeScript interface, both when writing and with `{ check: true }`. The default stays `false`, which replaces the whole `example` object as before.
