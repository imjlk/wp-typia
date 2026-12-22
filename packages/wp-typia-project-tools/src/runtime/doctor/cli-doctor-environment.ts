import { execFileSync } from 'node:child_process';
import {
  access,
  constants as fsConstants,
  rm,
  writeFile,
} from 'node:fs/promises';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { readJsonFileSync } from '../shared/json-utils.js';
import { isPlainObject } from '../shared/object-utils.js';
import {
  detectPackageManagerFromLockfiles,
  parsePackageManagerField,
  type PackageManagerId,
} from '../shared/package-managers.js';
import {
  getBuiltInTemplateLayerDirs,
  isOmittableBuiltInTemplateLayerDir,
} from '../templates/template-builtins.js';
import { createDoctorCheck } from './cli-doctor-workspace-shared.js';
import {
  isBuiltInTemplateId,
  listTemplates,
} from '../templates/template-registry.js';

import type { DoctorCheck } from './cli-doctor.js';

function readCommandVersion(command: string, args: string[] = [
  '--version',
]): string | null {
  try {
    return execFileSync(command, args, {
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'ignore'],
		}).trim();
  } catch {
    return null;
  }
}

function compareMajorVersion(
  actualVersion: string,
  minimumMajor: number,
): boolean {
  const parsed = Number.parseInt(
    actualVersion.replace(/^v/, '').split('.')[0] ?? '',
    10,
  );
  return Number.isFinite(parsed) && parsed >= minimumMajor;
}

/** Only a known project manager can make Bun optional. Stop at the nearest package. */
function optionalBunManager(cwd: string): PackageManagerId | null {
  let dir = path.resolve(cwd);
  while (!fs.existsSync(path.join(dir, 'package.json'))) {
    const parent = path.dirname(dir);
    if (parent === dir || fs.existsSync(path.join(dir, '.git'))) return null;
    dir = parent;
  }

  try {
    const pkg = readJsonFileSync(path.join(dir, 'package.json'));
    if (
      !isPlainObject(pkg) ||
      (isPlainObject(pkg.engines) &&
      pkg.engines.bun !== undefined)
    ) {
      return null;
    }
    if (
      pkg.packageManager !== undefined &&
      typeof pkg.packageManager !== 'string'
    )
      return null;
    const manager = pkg.packageManager === undefined
      ? detectPackageManagerFromLockfiles(dir)
      : parsePackageManagerField(pkg.packageManager);
    return manager === 'bun' ? null : manager;
  } catch {
    // The workspace checks report malformed manifests. Keep environment checks strict.
    return null;
  }
}

function checkBun(cwd: string): DoctorCheck {
  const version = readCommandVersion('bun');
  const detail = version ? `Detected ${version}` : 'Not available';
  if (version && compareMajorVersion(version, 1)) {
    return createDoctorCheck('Bun', 'pass', detail);
  }
  const manager = optionalBunManager(cwd);
  if (!manager) return createDoctorCheck('Bun', 'fail', detail);
  const message = `Optional for ${manager} projects. ${detail}.`;
  return createDoctorCheck('Bun', 'pass', message);
}

async function checkWritableDirectory(directory: string): Promise<boolean> {
  try {
    await access(directory, fsConstants.W_OK);
    return true;
  } catch {
    return false;
  }
}

async function checkTempDirectory(): Promise<boolean> {
  const tempFile = path.join(os.tmpdir(), `wp-typia-${Date.now()}.tmp`);
  try {
    await writeFile(tempFile, 'ok', 'utf8');
    await rm(tempFile, { force: true });
    return true;
  } catch {
    return false;
  }
}

function getTemplateDoctorChecks(): DoctorCheck[] {
  const checks: DoctorCheck[] = [];

  for (const template of listTemplates()) {
    if (!isBuiltInTemplateId(template.id)) {
      const templateDirExists = fs.existsSync(template.templateDir);
      const hasAssets =
				templateDirExists &&
				fs.existsSync(path.join(template.templateDir, 'package.json.mustache'));
      checks.push({
        status: !templateDirExists || hasAssets ? 'pass' : 'fail',
        label: `Template ${template.id}`,
        detail: !templateDirExists
          ? 'External template metadata only; local overlay package is not installed.'
          : hasAssets
            ? template.templateDir
            : 'Missing core template assets',
      });
      continue;
    }

    const builtInTemplateId = template.id;
    const layerDirs =
			builtInTemplateId === 'persistence'
				? Array.from(
						new Set([
							...getBuiltInTemplateLayerDirs(builtInTemplateId, { persistencePolicy: 'authenticated' }),
							...getBuiltInTemplateLayerDirs(builtInTemplateId, { persistencePolicy: 'public' }),
						]),
					)
				: builtInTemplateId === 'compound'
					? Array.from(
							new Set([
								...getBuiltInTemplateLayerDirs(builtInTemplateId),
								...getBuiltInTemplateLayerDirs(builtInTemplateId, {
									persistenceEnabled: true,
									persistencePolicy: 'authenticated',
								}),
								...getBuiltInTemplateLayerDirs(builtInTemplateId, {
									persistenceEnabled: true,
									persistencePolicy: 'public',
								}),
							]),
					)
					: getBuiltInTemplateLayerDirs(builtInTemplateId);
    const missingRequiredLayer = layerDirs.some(
			(layerDir) =>
				!fs.existsSync(layerDir) &&
				!isOmittableBuiltInTemplateLayerDir(builtInTemplateId, layerDir),
		);
    const existingLayerDirs = layerDirs.filter((layerDir) =>
      fs.existsSync(layerDir),
    );
    const hasAssets =
			!missingRequiredLayer &&
			existingLayerDirs.some((layerDir) =>
        fs.existsSync(path.join(layerDir, 'package.json.mustache')),
      ) &&
			existingLayerDirs.some((layerDir) =>
        fs.existsSync(path.join(layerDir, 'src')),
      );
    checks.push({
      status: hasAssets ? 'pass' : 'fail',
      label: `Template ${template.id}`,
      detail: hasAssets
        ? existingLayerDirs.join(' + ')
        : 'Missing core template assets',
    });
  }

  return checks;
}

/**
 * Collect environment-scoped doctor checks for the current working directory.
 *
 * The returned rows cover Bun/Node/git availability, writability of the
 * current working directory and OS temp directory, and built-in or external
 * template asset integrity in display order.
 *
 * @param cwd Working directory validated for writability.
 * @returns Ordered environment check rows ready for CLI rendering.
 */
export async function getEnvironmentDoctorChecks(
  cwd: string,
): Promise<DoctorCheck[]> {
  const bun = checkBun(cwd);
  const nodeVersion = readCommandVersion('node');
  const gitVersion = readCommandVersion('git');
  const cwdWritable = await checkWritableDirectory(cwd);
  const tempWritable = await checkTempDirectory();

  return [
    bun,
    createDoctorCheck(
      'Node',
      nodeVersion && compareMajorVersion(nodeVersion, 24) ? 'pass' : 'fail',
      nodeVersion ? `Detected ${nodeVersion}` : 'Not available',
    ),
    createDoctorCheck(
      'git',
      gitVersion ? 'pass' : 'fail',
      gitVersion ?? 'Not available',
    ),
    createDoctorCheck(
      'Current directory',
      cwdWritable ? 'pass' : 'fail',
      cwdWritable ? 'Writable' : 'Not writable',
    ),
    createDoctorCheck(
      'Temp directory',
      tempWritable ? 'pass' : 'fail',
      tempWritable ? 'Writable' : 'Not writable',
    ),
    ...getTemplateDoctorChecks(),
  ];
}
