---
npm/@wp-typia/project-tools: patch
npm/wp-typia: patch
---

Use `npm run plugin-zip -- --exclude-languages` in newly generated plugins to omit the root `languages/` directory when WordPress.org supplies language packs. Regular ZIPs still include translations. Older projects can copy the new `scripts/trim-plugin-zip.mjs` helper to opt in.
