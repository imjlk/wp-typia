---
npm/@wp-typia/project-tools: minor
npm/wp-typia: minor
---

Support projects and templates from `@wordpress/create-block` 5.3 and later.

`wp-typia init` recognizes the create-block layout, `src/<slug>/block.json`, in JavaScript projects and in projects made with `--typescript`. Apply adds a `types.ts` file with the current `block.json` attributes to each block without one, adds `@types/node`, and adds a `tsconfig.json` file that allows JavaScript when the project has none. Init keeps a project's `@wordpress/blocks` when it is `latest` or newer than the pinned version, and the sync scripts reference the Node types themselves.

External create-block templates render `{{jsExt}}`, `{{jsxExt}}`, `{{#typescript}}`, `{{textdomain}}` and the case variants of the slug and namespace, in file names too. A template that sets `typescript` renders TypeScript. Empty rendered template files are skipped, and a template without `block.json` gets one built from its values, as create-block builds it.

`--template` accepts the root of a create-block project with one block. A block folder whose `index.js` sits next to `block.json` is no longer imported as a template config.
