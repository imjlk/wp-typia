---
title: 'Maintenance Automation Policy'
---

`wp-typia` now treats dependency maintenance as an explicit repository policy instead of a purely manual chore.

## Update automation strategy

The current baseline uses GitHub-native Dependabot updates for the ecosystems that fit the repository's current release model cleanly:

- `github-actions` updates at the repo root
- `composer` updates at the repo root

These PRs target `main` directly and should be reviewed like any other normal issue PR.

The maintenance baseline also includes a read-only upstream watch for Gutenberg TypeScript changes:

- `.github/workflows/gutenberg-upstream-watch.yml`
- weekly schedule plus manual dispatch
- current durable log stored on issue `#283`

## Why the baseline is intentionally narrow

The JavaScript side of the repository is a Bun-first workspace with published package coupling, release PR automation, and changeset expectations. That means a broad monorepo-wide npm bot can create noisy or half-valid update PRs unless it also understands:

- release PR generation through `release/sampo`
- exact and caret package coupling rules
- changeset requirements for publishable package version lanes

Until we adopt a release-aware dependency bot for the Bun/npm workspace, JavaScript dependency bumps stay intentionally human-led. The audit workflow below still gives scheduled/manual visibility into JS security drift without turning every PR into upstream toolchain triage.

## Release flow expectations

Automated dependency PRs must not bypass the normal release lane.

- merge dependency PRs into `main`
- let `.github/workflows/release-pr.yml` regenerate the `release/sampo` PR
- merge the release PR separately with **Squash and merge**
- let the existing GitHub Release + npm OIDC publish flow handle publication

Do not push dependency fixes directly to `release/sampo`.

## Audit coverage posture

Audit coverage is split by cost and actionability.

### PR and `main` push coverage

`.github/workflows/dependency-audit.yml` runs on:

- pull requests to `main`
- pushes to `main`
- weekly schedule
- manual dispatch

It currently enforces:

- `composer audit --locked`

This is the fast dependency/security gate for the maintainer-owned lockfile that should catch actionable PHP ecosystem advisories before or immediately after merge.

### Scheduled/manual JavaScript coverage

The same `.github/workflows/dependency-audit.yml` workflow keeps Bun audit available for:

- the weekly scheduled run
- manual `workflow_dispatch`

That lane runs:

- `bun audit --audit-level high`

The weekly and manual runs check the full workspace, including example build tools. Run the same command after editing `bun.lock`; use `bun audit --prod --audit-level high` to check production dependencies separately.

The examples and first-party scaffolds use `@wordpress/scripts` 35 to support Node 24.0. Their package manifests select patched Markdown linting and webpack serialization dependencies. The Playground storage override updates the separately installed Git library. Playground 3.1.66 also bundles `indexPack` and `readObject` from isomorphic-git 1.37.6. Its bundled pack reader still predates the [delta size fix](https://github.com/advisories/GHSA-9x82-4j54-863h). Review the published storage bundle when updating `@wordpress/env`. Remove a scoped override once its parent ships the fix, then repeat the audit and build the examples.

Check optional peers when applying Bun's suggested fixes. For example, `@wordpress/theme` 0.17.0 declares `esbuild ^0.27.2`. The [Windows development server fix](https://github.com/advisories/GHSA-g7r4-m6w7-qqqr) starts at 0.28.1, outside that range.

### Scheduled deeper coverage

`.github/workflows/test-matrix.yml` keeps the scheduled/manual longer-running baseline:

- one workspace and example build shared by the unit tests and both WordPress environments
- independent browser E2E runs on stable WordPress and the previous minor release (pinned to its latest patch), each checking the installed core version; the stable lane also fails when its core is older than the scaffold default `Tested up to` target
- CodeQL analysis

That workflow remains the place for slower repository-health checks that are not appropriate to gate every PR.

### Scheduled Gutenberg upstream TypeScript watch

`.github/workflows/gutenberg-upstream-watch.yml` runs on:

- a weekly schedule
- manual `workflow_dispatch`

It is intentionally read-only and triage-oriented. Each run:

- queries recent `WordPress/gutenberg` PRs and issues touching
  - block registration types (`@wordpress/blocks`)
  - block editor component types (`@wordpress/block-editor`)
  - data store types (`@wordpress/data`)
- reads current upstream package versions for:
  - `@wordpress/blocks`
  - `@wordpress/block-editor`
  - `@wordpress/data`
- compares the upstream `@wordpress/blocks` version against the locally owned generated-project baseline
- publishes a workflow summary + artifact
- refreshes the durable tracking comment on issue `#283`

The workflow does not pass the repository-scoped Actions `GITHUB_TOKEN` into those
upstream `WordPress/gutenberg` reads. It defaults to unauthenticated public GitHub
requests, and only uses an explicit `GUTENBERG_UPSTREAM_TOKEN` override when a
maintainer wants higher rate limits from a token that is valid for the upstream
repository. When configured, that override can come from either
`secrets.GUTENBERG_UPSTREAM_TOKEN` or `vars.GUTENBERG_UPSTREAM_TOKEN`.

The expected follow-up path is:

- review the refreshed issue comment and workflow artifact
- if local type facades, helper boundaries, or generated-project dependency compatibility need attention, open or refresh a normal follow-up issue/PR on `main`
- do not patch `release/sampo` directly from the watch lane

## Review posture

For dependency automation PRs:

- prefer small, intentional PRs over broad churn
- keep bot PRs on `main`, never `release/sampo`
- treat workflow and PHP tooling bumps as normal reviewed infrastructure changes
- if a dependency bump changes publishable package behavior or requires coordinated package versioning, convert it into a normal maintainer-led PR with the appropriate changeset instead of forcing the bot PR through unchanged

## Validation hooks

The repository keeps this baseline locked through:

- `bun run maintenance-automation:validate`
- `bun run ci:local`
- the `Lint and Type Check` job in `.github/workflows/ci.yml`

If we widen or narrow the maintenance baseline later, update this document, the validator, and the workflow config in the same PR.
