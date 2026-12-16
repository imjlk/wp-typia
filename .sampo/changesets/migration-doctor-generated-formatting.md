---
npm/@wp-typia/project-tools: patch
npm/wp-typia: patch
---

`wp-typia migrate doctor` no longer reports generated TypeScript migration files as out of sync when a project formatter such as `ttsc format` only rewraps them or changes trailing commas. Real edits to the generated code are still reported. The PHP migration registry is still compared byte for byte. The migration FAQ also explains why a migrated block can keep an older `schemaVersion` value.
