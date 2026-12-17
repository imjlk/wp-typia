---
npm/@wp-typia/project-tools: patch
npm/wp-typia: patch
---

Stop migration rules from silently dropping renamed fields inside array items. `migrate()` resolves `renameMap` and `transforms` by attribute path and never looks inside array items, so a rename such as `rows[].title` to `rows[].heading` used to be applied without review and then left every saved title empty. The scaffold now leaves these renames for review and suggests a transform on the array that maps each item, and `migrate doctor` fails on `renameMap` or `transforms` keys inside array items, including those in rules scaffolded by earlier versions. A transform on an object or union attribute now replaces the whole value instead of being ignored, and a removed union branch gets a transform suggestion for moving its saved value into a current branch. Projects created by earlier versions need the updated `src/migrations/helpers.ts` for object and union transforms. `migrate doctor --strict` accepts `transformSources` for those transforms and for item fields such as `rows[].title` listed under the array transform.
