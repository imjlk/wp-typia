---
npm/@wp-typia/project-tools: patch
npm/wp-typia: patch
---

Generated typia.llm endpoints resolve short tool names using the registered WordPress ability name. When several namespaces provide the same name, the endpoint accepts the qualified name and returns HTTP 409 for the ambiguous short name.

Core ability permission denials use the WordPress REST authentication status when the error has no explicit HTTP status.
