import { constants, promises as fsp } from 'node:fs';
import { execSync } from 'node:child_process';
import path from 'node:path';

import {
  formatInstallCommand,
  formatPackageExecCommand,
  formatRunScript,
  getPackageManager,
  transformPackageManagerText,
} from '../shared/package-managers.js';
import type { PackageManagerId } from '../shared/package-managers.js';
import type { GeneratedPackageJson } from '../shared/package-json-types.js';
import {
  getOptionalNodeErrorCode,
  readOptionalUtf8File,
} from '../shared/fs-async.js';
import { safeJsonParse } from '../shared/json-utils.js';
import { getPackageVersions } from '../shared/package-versions.js';
import {
  pluginArchive,
  writePluginArchiveHelper,
} from '../shared/plugin-package.js';
import { SHARED_TEMPLATE_ROOT } from './template-registry.js';
import { applyWordPressToolOverrides } from './wordpress-tool-overrides.js';

const LOCKFILES: Record<PackageManagerId, string[]> = {
  bun: ['bun.lock', 'bun.lockb'],
  npm: ['package-lock.json'],
  pnpm: ['pnpm-lock.yaml'],
  yarn: ['yarn.lock'],
};

/**
 * Normalizes scaffolded package-manager specific files for the selected toolchain.
 *
 * @param targetDir Absolute scaffold target directory.
 * @param packageManagerId Selected package manager id.
 * @returns A promise that resolves after any package-manager sidecar files are updated.
 */
export async function normalizePackageManagerFiles(
	targetDir: string,
	packageManagerId: PackageManagerId,
): Promise<void> {
  const yarnRcPath = path.join(targetDir, '.yarnrc.yml');

  if (packageManagerId === 'yarn') {
    await fsp.writeFile(yarnRcPath, 'nodeLinker: node-modules\n', 'utf8');
    return;
  }

  await fsp.rm(yarnRcPath, { force: true });
}

async function applyYarnNodeGypPatch(
  targetDir: string,
  manifest: GeneratedPackageJson,
): Promise<void> {
  const selector = 'node-gyp@npm:13.1.0/tar@^7.5.7';
  const patchName = 'tar-8.0.5-node-gyp.patch';
  const resolution = `patch:tar@npm%3A8.0.5#./scripts/patches/${patchName}`;
  const resolutions = manifest.resolutions ??= {};
  if (resolutions[selector] && resolutions[selector] !== resolution) return;

  const patchesDir = path.join(targetDir, 'scripts', 'patches');
  await fsp.mkdir(patchesDir, { recursive: true });
  try {
    await fsp.copyFile(
      path.join(SHARED_TEMPLATE_ROOT, 'patches', patchName),
      path.join(patchesDir, patchName),
      constants.COPYFILE_EXCL,
    );
  } catch (error) {
    if (getOptionalNodeErrorCode(error) !== 'EEXIST') throw error;
  }
  resolutions[selector] = resolution;
}

/**
 * Rewrites the generated package.json for the selected package manager.
 *
 * @param targetDir Absolute scaffold target directory.
 * @param packageManagerId Selected package manager id.
 * @param firstPartyTemplate Whether the template uses the first-party WordPress toolchain policy.
 * @returns A promise that resolves after the package.json file is normalized.
 */
export async function normalizePackageJson(
	targetDir: string,
	packageManagerId: PackageManagerId,
	firstPartyTemplate = false,
): Promise<void> {
  const packageJsonPath = path.join(targetDir, 'package.json');
  const packageJsonSource = await readOptionalUtf8File(packageJsonPath);
  if (packageJsonSource === null) {
    return;
  }

  const packageManager = getPackageManager(packageManagerId);
  const packageJson = safeJsonParse<GeneratedPackageJson>(packageJsonSource, {
    context: 'generated package manifest',
    filePath: packageJsonPath,
  });
  if (packageManagerId === 'npm') {
    delete packageJson.packageManager;
  } else {
    packageJson.packageManager = packageManager.packageManagerField;
  }

  if (
    firstPartyTemplate &&
    packageJson.devDependencies?.['@wordpress/scripts'] === '^35.0.0'
  ) {
    applyWordPressToolOverrides(packageJson, packageManagerId);
    if (packageManagerId === 'yarn') {
      await applyYarnNodeGypPatch(targetDir, packageJson);
    }
  }

  if (packageJson.scripts) {
    for (const [key, value] of Object.entries(packageJson.scripts)) {
      if (typeof value === 'string') {
        packageJson.scripts[key] = transformPackageManagerText(
          value,
          packageManagerId,
        );
      }
    }
  }

  const scripts = packageJson.scripts;
  if (
    firstPartyTemplate &&
    scripts?.build &&
    typeof packageJson.name === 'string'
  ) {
    // Keep the root registry unless the project's webpack build copies it into
    // build/. Query-loop and workspace scaffolds do not copy it.
    const webpackConfigPath = path.join(targetDir, 'webpack.config.js');
    const copiesRootRegistry =
      (await fsp.stat(webpackConfigPath).catch(() => null))?.isFile() === true &&
      (await fsp.readFile(webpackConfigPath, 'utf8')).includes(
        'typia-migration-registry.php',
      );
    const archive = pluginArchive(packageJson.name, {
      rootMigrationRegistry:
        packageJson.wpTypia?.projectType === 'workspace' || !copiesRootRegistry,
    });
    const build = formatRunScript(packageManagerId, 'build');
    const preview = formatPackageExecCommand(
      packageManagerId,
      '@wp-playground/cli@3.1.68',
      'server --auto-mount --login',
    );
    // Workspaces stage REST schemas for packaging before the normal build.
    const stage = scripts['sync-rest:package']
      ? formatRunScript(packageManagerId, 'sync-rest:package') + ' && '
      : '';
    scripts.preview ??= `${build} && ${preview}`;
    const pack = `${stage}${build} && ${archive.command}`;
    scripts['plugin-zip'] ??= pack;
    if (scripts['plugin-zip'] === pack) {
      await writePluginArchiveHelper(targetDir);
      const cli = formatPackageExecCommand(
        packageManagerId,
        `wp-typia@${getPackageVersions().wpTypiaPackageExactVersion}`,
        'playground',
      );
      scripts['preview:share'] ??=
        formatRunScript(packageManagerId, 'plugin-zip') + ' && ' + cli;
    }
    packageJson.files ??= archive.files;
  }

  await fsp.writeFile(
    packageJsonPath,
    `${JSON.stringify(packageJson, null, '\t')}\n`,
    'utf8',
  );
}

/**
 * Removes lockfiles that do not match the selected package manager.
 *
 * @param targetDir Absolute scaffold target directory.
 * @param packageManagerId Selected package manager id.
 * @returns A promise that resolves after stale lockfiles are removed.
 */
export async function removeUnexpectedLockfiles(
	targetDir: string,
	packageManagerId: PackageManagerId,
): Promise<void> {
  const keep = new Set(LOCKFILES[packageManagerId] ?? []);
  const allLockfiles = Object.values(LOCKFILES).flat();

  await Promise.all(
    allLockfiles.map(async (filename) => {
      if (keep.has(filename)) {
        return;
      }

      await fsp.rm(path.join(targetDir, filename), { force: true });
    }),
  );
}

/**
 * Installs scaffolded project dependencies with the selected package manager.
 *
 * @param options Absolute target directory and selected package manager id.
 * @returns A promise that resolves after the install command completes.
 */
export async function defaultInstallDependencies({
	projectDir,
	packageManager,
}: {
  projectDir: string;
  packageManager: PackageManagerId;
}): Promise<void> {
  execSync(formatInstallCommand(packageManager), {
    cwd: projectDir,
    stdio: 'inherit',
  });
}
