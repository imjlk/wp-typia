---
npm/@wp-typia/project-tools: minor
npm/wp-typia: minor
---

Stop `migrate release` before creating a duplicate migration version when all saved block definitions are unchanged. The command exits with an error. Keep the current label for plugin-only releases or use `migrate snapshot` to capture an intentional duplicate. Changed releases now point to prior rules for review. See UPGRADE.md.
