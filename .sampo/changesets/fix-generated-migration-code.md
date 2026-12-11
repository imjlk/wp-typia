---
npm/@wp-typia/project-tools: patch
---

Make the generated migration code pass the project's own checks, and make generated deprecations match legacy blocks in the editor.

- `migrate verify` and `migrate fuzz` failed in a scaffolded project once a second schema version existed, and so did `check:code`. The cause was the generated code itself:
  - It broke the project's lint rules: `deprecated_0`-style names and nested ternaries.
  - Rule files passed the widened JSON manifest import to `resolveMigrationAttribute()`, a type error.
  - `verify.ts` imported the legacy save components, which load the WordPress editor packages that do not run in Node.
  - The manifest wrappers imported JSON without `with { type: 'json' }`, which Node rejects.
- Fixtures, fuzz inputs and `resolveMigrationAttribute()` no longer fill an optional attribute without a default with an empty value. An empty value fails constraints such as an optional `id` with a `uuid` format. The attribute is now left out, as a saved block leaves it out. An optional object the legacy block did not store stays out too, unless a child rename or transform supplies a defined value.
- A rule whose `unresolved` list fits on one line is now written on one line, as the project formatter expects.
- Generated deprecations now declare the legacy `supports` and `apiVersion`. WordPress does not carry either from the current block type into a deprecation, so supports-generated markup could fail validation against a legacy version.
- Generated deprecations now declare `isEligible` when a legacy version stores attributes the current version does not. A block whose markup is still valid, such as a dynamic block, then migrates as well. A saved block is eligible for at most one version, the newest that defines every attribute it stores, because WordPress checks every deprecation against the same saved attributes. Attributes that block supports add, such as `align`, do not count.

Rule files and fixtures that `migrate scaffold` already wrote are not rewritten. To pick up the rule change, delete such a file and run `migrate scaffold` again. Alternatively, edit it by hand: parse the manifest with `parseManifestDocument()`, as new rules do.
