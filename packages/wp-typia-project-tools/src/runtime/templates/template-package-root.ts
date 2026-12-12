import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { readJsonFileSync } from '../shared/json-utils.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_TOOLS_PACKAGE_ROOT_ENV = 'WP_TYPIA_PROJECT_TOOLS_PACKAGE_ROOT';
const PROJECT_TOOLS_PACKAGE_NAME = '@wp-typia/project-tools';

function resolveValidProjectToolsPackageRoot(
	candidateRoot: string,
): string | undefined {
  const packageJsonPath = path.join(candidateRoot, 'package.json');
  if (!fs.existsSync(packageJsonPath)) {
    return undefined;
  }

  try {
    const packageJson = readJsonFileSync<{
			name?: string;
		}>(packageJsonPath, {
      context: 'project-tools package manifest override',
    });
    return packageJson.name === PROJECT_TOOLS_PACKAGE_NAME
      ? candidateRoot
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Resolve the canonical `@wp-typia/project-tools` package root.
 *
 * When `WP_TYPIA_PROJECT_TOOLS_PACKAGE_ROOT` is set, the override is only
 * accepted if it points at a readable package manifest whose `name` matches
 * `@wp-typia/project-tools`. Invalid or stale overrides are ignored and normal
 * upward package-root discovery continues.
 */
export function resolvePackageRoot(startDir = __dirname): string {
  const overriddenPackageRoot = process.env[PROJECT_TOOLS_PACKAGE_ROOT_ENV]?.trim();
  if (overriddenPackageRoot) {
    const resolvedOverride = path.resolve(overriddenPackageRoot);
    const validOverride = resolveValidProjectToolsPackageRoot(resolvedOverride);
    if (validOverride) {
      return validOverride;
    }
  }

  let currentDir = startDir;

  while (true) {
    const packageJsonPath = path.join(currentDir, 'package.json');
    if (fs.existsSync(packageJsonPath)) {
      try {
        const packageJson = readJsonFileSync<{ name?: string }>(
          packageJsonPath,
          {
            context: 'project-tools package root discovery manifest',
          },
        );
        if (packageJson.name === PROJECT_TOOLS_PACKAGE_NAME) {
          return currentDir;
        }
      } catch {
				// Ignore malformed package.json while walking upward; discovery should
				// keep searching parent directories instead of failing on unrelated files.
      }
    }

    const parentDir = path.dirname(currentDir);
    if (parentDir === currentDir) {
      throw new Error(
        'Unable to resolve the @wp-typia/project-tools package root.',
      );
    }
    currentDir = parentDir;
  }
}

/** Resolve template files only when a migration needs to create a helper. */
export function getMigrationUiTemplateRoot(packageRoot = resolvePackageRoot()) {
  return path.join(packageRoot, 'templates', '_shared', 'migration-ui');
}
