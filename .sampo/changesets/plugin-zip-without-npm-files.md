---
npm/@wp-typia/project-tools: patch
npm/wp-typia: patch
---

Stop shipping `package.json` and `README.md` in plugin ZIPs. `wp-scripts plugin-zip` lists files with npm-packlist, which always adds both, even when the `files` allowlist leaves them out. The `plugin-zip` script of new plugins and workspaces, the `release:zip` script from `wp-typia add integration-env --release-zip`, and `plugin-zip` in new plugins from `@wordpress/create-block --template wp-typia` now run `scripts/trim-plugin-zip.mjs` next. It removes those two files and copies every other entry unchanged, so a WordPress `readme.txt` stays. Existing projects keep their scripts. To update one, copy `scripts/trim-plugin-zip.mjs` from a new project and add ` && node scripts/trim-plugin-zip.mjs` to the end of `plugin-zip`, with the same `--root-folder` option if `wp-scripts plugin-zip` has one.
