---
npm/@wp-typia/project-tools: patch
npm/wp-typia: patch
---

Point every suggestion for a nested migration path at the transform the helpers apply. A rename inside an array in an object, such as `settings.rows[].title`, now names `transforms['settings.rows']` in its TODO line, as its suggested transform and `unresolved` entry already did, instead of `transforms['settings']`. A removed branch of a union inside an object, such as `settings.linkTarget`, now gets the same transform suggestion as a top-level union. `migrate verify` checks saved enum values from the default fixture case, as `migrate fuzz` does, instead of from whichever case is listed first. `migrate doctor` now fails when a rule has a transform on an object or union attribute and `src/migrations/helpers.ts` is a copy from before wp-typia 0.34, which never calls that transform. `migrate scaffold` keeps an existing helpers file, so these projects lost the transformed value without a warning.
