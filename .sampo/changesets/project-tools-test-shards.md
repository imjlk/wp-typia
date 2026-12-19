---
npm/@wp-typia/project-tools: patch
---

The package's shard test scripts, such as `test:scaffold-core`, now include the 48 test files that only `test` ran, so `test:project-tools` runs them as well. The standalone doctor tests have their own `test:standalone-doctor` script.
