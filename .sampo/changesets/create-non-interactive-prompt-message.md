---
npm/@wp-typia/project-tools: patch
npm/wp-typia: patch
---

`wp-typia create` without `--yes` in a non-interactive shell, such as CI or a pipe, now fails with a message that asks for `--yes` or an interactive terminal. It used to fail with the internal error `Interactive answers require a promptText callback.` Interactive terminals still prompt as before.
