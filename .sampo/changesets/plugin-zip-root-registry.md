---
npm/@wp-typia/project-tools: patch
npm/wp-typia: patch
---

Stop shipping a duplicate root `typia-migration-registry.php` in plugin ZIPs. Single-block and compound scaffolds and the create-block template already copy the registry into `build/`, so their `files` allowlist now keeps only that copy. Workspace archives, which do not copy it, keep the root file. The create-block template no longer packages every root `*.php` file, only the main plugin file. `wp-scripts plugin-zip` still adds `package.json` and `README.md`, because npm-packlist always includes them.
