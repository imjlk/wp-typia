import { constants, promises as fsp } from 'node:fs';
import path from 'node:path';

import { SHARED_TEMPLATE_ROOT } from '../templates/template-registry.js';
import { getOptionalNodeErrorCode } from './fs-async.js';

/**
 * Project script that {@link pluginArchive} runs after `wp-scripts plugin-zip`.
 * That command lists files with npm-packlist, which always adds `package.json`
 * and `README.md` to the ZIP. The script removes both.
 */
export const PLUGIN_ARCHIVE_HELPER = 'scripts/trim-plugin-zip.mjs';

/** Source of {@link PLUGIN_ARCHIVE_HELPER}. It has no template variables. */
export const PLUGIN_ARCHIVE_HELPER_SOURCE = path.join(
  SHARED_TEMPLATE_ROOT,
  'plugin-zip',
  'trim-plugin-zip.mjs.mustache',
);

/** Options for {@link pluginArchive}. */
export interface PluginArchiveOptions {
  /**
   * Ship the project-root `typia-migration-registry.php`.
   *
   * Single-block and compound scaffolds copy that registry into `build/`, and
   * no PHP entrypoint loads the root copy, so their archives leave it out to
   * avoid a duplicate. Query-loop and workspace scaffolds do not copy it, so
   * they keep the root file.
   */
  rootMigrationRegistry?: boolean;
}

/** Share the PHP and generated asset allowlist with workspace release:zip. */
export function pluginArchive(
  packageName: string,
  { rootMigrationRegistry = true }: PluginArchiveOptions = {},
) {
  const slug = packageName.split('/').pop() ?? packageName;
  const zipRoot = slug !== packageName && /^[a-z0-9][a-z0-9._-]*$/iu.test(slug)
    ? ` --root-folder=${slug}`
    : '';
  // The wp-scripts defaults omit PHP entrypoints loaded from src and inc.
  const files = [
    'admin/**',
    'build/!(migrations)',
    'build/migrations/!(versions)',
    'inc/**/*.php',
    'inc/rest-schemas/**/*.json',
    'includes/**',
    'languages/**',
    'public/**',
    `${slug}.php`,
    'uninstall.php',
    ...(rootMigrationRegistry ? ['typia-migration-registry.php'] : []),
    'block.json',
    'changelog.*',
    'license.*',
    'readme.*',
    'src/blocks/wp-typia-modules.php',
    'src/blocks/*/server.php',
    'src/blocks/*/inc/**/*.php',
    'src/bindings/**/*.php',
    'src/patterns/**/*.php',
    'src/post-meta/*/meta.schema.json',
    'src/abilities/*/ability.config.json',
    'src/abilities/*/*.schema.json',
    'src/ai-features/*/*-schemas/*.schema.json',
    'src/typia-llm/*.llm.application.json',
  ];
  // A project that runs this command needs writePluginArchiveHelper().
  const command =
    `wp-scripts plugin-zip${zipRoot} && node ${PLUGIN_ARCHIVE_HELPER}${zipRoot}`;
  return { files, command };
}

/**
 * Add the script that {@link pluginArchive}'s command runs. An existing copy
 * belongs to the project and is kept.
 */
export async function writePluginArchiveHelper(
  projectDir: string,
): Promise<void> {
  const target = path.join(projectDir, PLUGIN_ARCHIVE_HELPER);
  await fsp.mkdir(path.dirname(target), { recursive: true });
  try {
    await fsp.copyFile(
      PLUGIN_ARCHIVE_HELPER_SOURCE,
      target,
      constants.COPYFILE_EXCL,
    );
  } catch (error) {
    if (getOptionalNodeErrorCode(error) !== 'EEXIST') throw error;
  }
}
