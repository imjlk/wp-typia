---
npm/@wp-typia/project-tools: minor
npm/wp-typia: minor
---

Add declarative conversions for type changes between migration versions. Safe conversions (numeric-pattern strings to numbers, numbers to strings, and scalars to arrays of the same kind) are written into a rule's `conversions` automatically. Enum changes get a `valueMap` whose `null` entries the author fills; `satisfies` checks the member keys at compile time, and doctor and verify check that every legacy member is mapped to a value the new type accepts. Lossy conversions (`firstItem`, `truncate`, `clamp`, and free-text strings to numbers) are only suggested and need a reason in the fixture `approvedLossy` to pass `migrate doctor --strict`. Verify and fuzz migrate every legacy member and fail when a converted value does not satisfy the new type. Projects without conversions keep their previous generated output.
