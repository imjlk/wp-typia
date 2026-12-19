import { spawnSync } from 'node:child_process';
import path from 'node:path';

import { validateProjectToolsPrebuilt } from './validate-project-tools-prebuilt';

// Pull requests run Project Tools tests only through these shards, so each
// top-level file in packages/wp-typia-project-tools/tests belongs to exactly
// one of them. tests/unit/project-tools-test-shards.test.ts fails when a file
// is in no shard, or a shard is missing from the CI matrix. Put a new file in
// the shard of its feature and in the matching `test:*` script of the package.
export const PROJECT_TOOLS_TEST_SHARDS = Object.freeze({
  'scaffold-core': [
    'scaffold-test-workspace-prebuilt.test.ts',
    'block-generator-service.test.ts',
    'built-in-block-artifacts.test.ts',
    'cli-doctor-boundaries.test.ts',
    'cli-doctor-standalone-shared.test.ts',
    'php-entrypoint-policy.test.ts',
    'scaffold-basic.test.ts',
    'scaffold-persistence.test.ts',
    'template-source.test.ts',
    'init-command.test.ts',
    'create-block-compatibility.test.ts',
    'package-versions.test.ts',
    'cli-entry.test.ts',
    'cli-prompt.test.ts',
    'import-policy.test.ts',
    'wordpress-ai-spec.test.ts',
    'typia-llm.test.ts',
    'block-generator-tool-contract.test.ts',
    'built-in-block-artifacts-boundaries.test.ts',
    'built-in-block-non-ts-artifacts-boundaries.test.ts',
    'cli-templates.test.ts',
    'create-block-seed-identity.test.ts',
    'create-template-validation.test.ts',
    'dataviews-opt-in-policy.test.ts',
    'external-layer-selection.test.ts',
    'json-utils.test.ts',
    'package-managers.test.ts',
    'php-utils.test.ts',
    'runtime-helper-consolidation.test.ts',
    'scaffold-query-loop.test.ts',
    'scaffold-repository-reference.test.ts',
    'scaffold-runtime-boundaries.test.ts',
    'scaffold-template-variable-groups.test.ts',
    'scaffold-test-environment-boundaries.test.ts',
    'scaffold-test-harness-boundaries.test.ts',
    'scaffold-toolchain-policy.test.ts',
    'string-case.test.ts',
    'temp-roots.test.ts',
    'template-layers.test.ts',
    'template-render.test.ts',
    'template-source-cache-boundaries.test.ts',
    'typia-llm-boundaries.test.ts',
  ],
  workspace: [
    'cli-add-workspace-mutation.test.ts',
    'cli-add-workspace-boundaries.test.ts',
    'workspace-add.test.ts',
    'workspace-php-entrypoint-manifests.test.ts',
    'cli-add-workspace-ability.test.ts',
    'cli-add-workspace-ai.test.ts',
    'typia-llm-tool-endpoint.test.ts',
    'workspace-doctor.test.ts',
    'cli-add-block-boundaries.test.ts',
    'cli-add-block-package-json.test.ts',
    'cli-add-rest-secret-preserve-boundaries.test.ts',
    'cli-add-shared.test.ts',
    'cli-add-workspace-ability-templates.test.ts',
    'cli-add-workspace-admin-view.test.ts',
    'cli-add-workspace-ai-source-emitters.test.ts',
    'cli-add-workspace-ai-templates.test.ts',
    'cli-add-workspace-rest-bootstrap-anchors.test.ts',
    'cli-add-workspace-rest-secret-storage.test.ts',
    'cli-add-workspace-rest-source-emitters.test.ts',
    'cli-add-workspace-rest-sync-script-shared.test.ts',
    'cli-add-workspace-sync-project-anchors.test.ts',
    'cli-doctor-workspace-bindings.test.ts',
    'pattern-catalog.test.ts',
    'post-meta-binding-fields.test.ts',
    'ts-source-masking.test.ts',
  ],
  compound: ['scaffold-compound.test.ts'],
  'migration-planning': [
    'migration-init.test.ts',
    'migration-config.test.ts',
    'migration-plan-wizard.test.ts',
    'migration-reuse.test.ts',
    'migration-runtime-boundaries.test.ts',
    'migration-test-harness-boundaries.test.ts',
    'migration-test-harness-runtime.test.ts',
  ],
  'migration-execution': [
    'migration-scaffold-diff.test.ts',
    'migration-doctor.test.ts',
    'migration-conversions.test.ts',
    'migration-generated-format.test.ts',
    'migration-fixtures-fuzz.test.ts',
    'migration-manifest-defaults.test.ts',
    'migration-rule-metadata.test.ts',
    'migration-release.test.ts',
    'migration-upgrade-rules.test.ts',
    'migration-value-safety.test.ts',
    'migration-snapshot-source.test.ts',
    'migration-diff-boundaries.test.ts',
    'migration-diff-default-removal.test.ts',
  ],
  // This file took about 9 minutes in the CI coverage job, as long as all of
  // Scaffold Core, so it runs in a job of its own.
  'standalone-doctor': ['standalone-doctor.test.ts'],
});

export type ProjectToolsTestShard = keyof typeof PROJECT_TOOLS_TEST_SHARDS;
export const PROJECT_TOOLS_TEST_SHARD_TIMEOUT_MS = 30 * 60 * 1000;

function getProjectToolsShardTimeoutMs(shard: ProjectToolsTestShard): number {
  return shard === 'workspace'
    ? 45 * 60 * 1000
    : PROJECT_TOOLS_TEST_SHARD_TIMEOUT_MS;
}

interface ProjectToolsShardProcessResult {
  error?: Error;
  signal: NodeJS.Signals | null;
  status: number | null;
}

export function resolveProjectToolsShardStatus(
  shard: ProjectToolsTestShard,
  result: ProjectToolsShardProcessResult,
  logError: (message: string) => void = console.error,
): number {
  if (result.error) {
    const nodeError = result.error as NodeJS.ErrnoException;
    if (nodeError.code === 'ETIMEDOUT') {
      const timeoutMinutes = getProjectToolsShardTimeoutMs(shard) / 60_000;
      logError(
        `bun test for Project Tools shard "${shard}" exceeded the ${timeoutMinutes}-minute timeout.`,
      );
      return 1;
    }
    throw result.error;
  }
  if (result.signal) {
    logError(
      `bun test for Project Tools shard "${shard}" was terminated by signal ${result.signal}.`,
    );
    return 1;
  }
  return result.status ?? 1;
}

export function resolveProjectToolsTestShards(
  selection: string,
): ProjectToolsTestShard[] {
  if (selection === 'all') {
    return Object.keys(PROJECT_TOOLS_TEST_SHARDS) as ProjectToolsTestShard[];
  }
  if (
    Object.prototype.hasOwnProperty.call(PROJECT_TOOLS_TEST_SHARDS, selection)
  ) {
    return [selection as ProjectToolsTestShard];
  }
  throw new Error(
    `Unknown Project Tools test shard "${selection}". Expected one of: all, ${Object.keys(
      PROJECT_TOOLS_TEST_SHARDS,
    ).join(', ')}.`,
  );
}

function runProjectToolsTestShard(
  shard: ProjectToolsTestShard,
  repoRoot: string,
): number {
  const testsRoot = path.join(
    repoRoot,
    'packages',
    'wp-typia-project-tools',
    'tests',
  );
  const result = spawnSync(
    process.execPath,
    [
      'test',
      ...PROJECT_TOOLS_TEST_SHARDS[shard].map((testFile) =>
        path.join(testsRoot, testFile),
      ),
    ],
    {
      cwd: repoRoot,
      env: {
        ...process.env,
        WP_TYPIA_PROJECT_TOOLS_REQUIRE_PREBUILT: '1',
      },
      stdio: 'inherit',
      timeout: getProjectToolsShardTimeoutMs(shard),
    },
  );
  return resolveProjectToolsShardStatus(shard, result);
}

export function runProjectToolsTestShards(
  shards: readonly ProjectToolsTestShard[],
  repoRoot = path.resolve(import.meta.dir, '..'),
): number {
  validateProjectToolsPrebuilt(repoRoot);
  for (const shard of shards) {
    const status = runProjectToolsTestShard(shard, repoRoot);
    if (status !== 0) {
      return status;
    }
  }
  return 0;
}

if (import.meta.main) {
  const selection = process.argv[2] ?? '';
  try {
    process.exitCode = runProjectToolsTestShards(
      resolveProjectToolsTestShards(selection),
    );
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
