import { z } from 'zod';
import { createPlaygroundPreview } from '../commands/playground';
import { MAX_PLUGIN_ZIP_PATH } from '../commands/playground-archive';
import { propose, create } from './create';
import { project, tool } from './definition';
import { runCli, runScript } from './process';
import {
  invalidInput,
  projectFolder,
  readTypes,
  updateTypes,
} from './workspace';

const file = z.string().max(256).default('src/types.ts')
  .describe('Block source, for example src/blocks/banner/types.ts.');
const version = z.string().regex(/^v[1-9]\d*$/).max(24);
const target = z.union([version, z.literal('current')]).default('current');

const scripts = [
  [
    'check_code',
    'check:code',
    'Check TypeScript, metadata and lint rules in the trusted project.',
  ],
  ['build', 'build', 'Build the trusted WordPress plugin for production.'],
  [
    'package_zip',
    'plugin-zip',
    'Build a fresh installable plugin ZIP. Inspect the files before sharing.',
  ],
] as const;

export const tools = [
  propose,
  create,
  tool(
    'read_types', 'Read the current block type source and the hash needed to update it.', 'read',
    z.strictObject({ project, file }),
    ({ project, file }, { root }) => readTypes(projectFolder(root, project), file),
  ),
  tool(
    'update_types',
    'Replace an existing block types.ts with reviewed TypeScript. Pass the hash returned by read_types.',
    'write',
    z.strictObject({
      project, file,
      expectedSha256: z.string().regex(/^[a-f0-9]{64}$/),
      source: z.string().min(1).max(262144),
    }),
    ({ project, file, expectedSha256, source }, { root }) =>
      updateTypes(projectFolder(root, project), file, expectedSha256, source),
  ),
  tool(
    'sync', 'Regenerate metadata after editing the block. Set check to report stale files.', 'run',
    z.strictObject({ project, check: z.boolean().default(false) }),
    ({ project, check }, { root, signal }) =>
      runCli(projectFolder(root, project), signal, ['sync', ...(check ? ['--check'] : [])]),
  ),
  ...scripts.map(([name, script, description]) => tool(
    name, description, 'run', z.strictObject({ project }),
    ({ project }, { root, signal }) => runScript(projectFolder(root, project), signal, script),
  )),
  tool(
    'preview_url',
    'Prepare a local Playground bundle or a link to a hosted ZIP. Use embed only with permission to disclose all plugin files.',
    'write',
    z.strictObject({
      project,
      block: z.string().max(180).optional(),
      blueprintUrl: z.string().max(4096).optional(),
      pluginUrl: z.string().max(4096).optional(),
      // Fits every path package_zip reports, such as @scope/name.zip.
      pluginZip: z.string().max(MAX_PLUGIN_ZIP_PATH).optional(),
      embed: z.boolean().default(false),
    }),
    ({ project, ...options }, { root }) => {
      const hosted = options.blueprintUrl || options.pluginUrl;
      const cwd = hosted && project === '.' ? root : projectFolder(root, project);
      return createPlaygroundPreview(cwd, options);
    },
  ),
  // runCli always requests JSON. The diff route uses reviewProjectMigrations
  // with allowSyncTypes disabled, so missing metadata never starts a script.
  ...(['plan', 'diff', 'preview-reuse'] as const).map((action) => tool(
    action === 'preview-reuse' ? 'migration_preview_reuse' : 'migration_' + action,
    action === 'plan' ? 'Plan a direct upgrade from an earlier block version.'
      : action === 'diff' ? 'Review changed fields and questions for the owner.'
        : 'Preview earlier migration decisions without applying them.',
    'read',
    z.strictObject({ project, fromMigrationVersion: version, toMigrationVersion: target }),
    ({ project, fromMigrationVersion, toMigrationVersion }, { root, signal }) =>
      runCli(projectFolder(root, project), signal, [
        'migrate', action, '--from-migration-version', fromMigrationVersion,
        '--to-migration-version', toMigrationVersion,
      ]),
  )),
  tool(
    'migration_upgrade_rules',
    'Preview patches for older rules and missing fixture expectations. Review each saved value before editing. No files are written.',
    'read',
    z.strictObject({ project, fromMigrationVersion: version.optional() }),
    ({ project, fromMigrationVersion }, { root, signal }) =>
      runCli(projectFolder(root, project), signal, [
        'migrate', 'upgrade-rules',
        ...(fromMigrationVersion ? ['--from-migration-version', fromMigrationVersion] : ['--all']),
      ]),
  ),
  tool(
    'migration_scaffold',
    'Generate missing rules and fixtures for a reviewed transition. Omit fromMigrationVersion to refresh all current edges.',
    'run',
    z.strictObject({ project, fromMigrationVersion: version.optional(), toMigrationVersion: target }),
    (
      { project, fromMigrationVersion, toMigrationVersion },
      { root, signal },
    ) => {
      if (!fromMigrationVersion && toMigrationVersion !== 'current') {
        invalidInput('Choose a source version before requesting a specific target.');
      }
      return runCli(projectFolder(root, project), signal, fromMigrationVersion
        ? [
            'mcp', 'call', '--tool', 'migration-scaffold',
            '--from-migration-version', fromMigrationVersion,
            '--to-migration-version', toMigrationVersion,
          ]
        : ['migrate', 'scaffold', '--all']);
    },
  ),
  tool(
    'migration_release',
    'Save a new local migration version and check every direct upgrade strictly. Stop for review before discarding saved values. Does not publish.',
    'run',
    z.strictObject({ project, migrationVersion: version }),
    ({ project, migrationVersion }, { root, signal }) =>
      runCli(projectFolder(root, project), signal, [
        'migrate', 'release', '--migration-version', migrationVersion, '--strict',
      ]),
  ),
  ...(['doctor', 'verify'] as const).map((action) => tool(
    'migration_' + action,
    action === 'doctor' ? 'Check every migration rule and saved-value decision.'
      : 'Execute the migration fixtures and generated deprecation callbacks.',
    action === 'doctor' ? 'read' : 'run',
    z.strictObject({ project, strict: z.boolean().default(true) }),
    ({ project, strict }, { root, signal }) => runCli(projectFolder(root, project), signal, [
      'migrate', action, '--all', ...(strict ? ['--strict'] : []),
      ...(action === 'verify' ? ['--deprecations'] : []),
    ]),
  )),
  tool(
    'migration_fuzz', 'Try reproducible random inputs against the project migrations.', 'run',
    z.strictObject({
      project, iterations: z.number().int().min(1).max(1000).default(25),
      seed: z.number().int().min(0).max(2147483647).default(1),
    }),
    ({ project, iterations, seed }, { root, signal }) => runCli(projectFolder(root, project), signal, [
      'migrate', 'fuzz', '--all', '--iterations', String(iterations), '--seed', String(seed),
    ]),
  ),
];
