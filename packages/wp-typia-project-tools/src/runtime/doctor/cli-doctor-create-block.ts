import fs from 'node:fs';
import path from 'node:path';

import type { SyncBlockMetadataOptions } from '@wp-typia/block-runtime/metadata-core';
import { discoverCreateBlockProjectLayout } from '../cli/cli-init-create-block.js';
import type { RetrofitInitBlockTarget } from '../cli/cli-init-types.js';
import type { GeneratedPackageJson } from '../shared/package-json-types.js';
import { readWorkspaceInventoryAsync } from '../workspace/workspace-inventory.js';

const blockConfig = 'scripts/block-config.ts';

/** Only claim a create-block layout once it has a wp-typia retrofit surface. */
export function findAdoptedCreateBlockTargets(
  projectDir: string,
  packageJson: GeneratedPackageJson,
): RetrofitInitBlockTarget[] | undefined {
  if (
    packageJson.wpTypia ||
    !(packageJson.devDependencies?.['@wp-typia/block-runtime'] ??
      packageJson.dependencies?.['@wp-typia/block-runtime']) ||
    (!fs.existsSync(path.join(projectDir, blockConfig)) &&
      !fs.existsSync(path.join(projectDir, 'scripts/sync-types-to-block-json.ts'))) ||
    fs.existsSync(path.join(projectDir, 'src/types.ts')) ||
    fs.existsSync(path.join(projectDir, 'src/save.tsx'))
  ) {
    return undefined;
  }
  return discoverCreateBlockProjectLayout(projectDir)?.blockTargets;
}

/**
 * Match the static BLOCKS inventory against the source tree before checking
 * freshness. Project scripts are never imported or run by doctor.
 */
export async function readCreateBlockSyncConfigs(
  projectDir: string,
  packageJson: GeneratedPackageJson,
  targets: RetrofitInitBlockTarget[],
): Promise<Array<{ blockName: string; options: SyncBlockMetadataOptions }>> {
  for (const [name, helper] of [
    ['sync', 'scripts/sync-project.ts'],
    ['sync-types', 'scripts/sync-types-to-block-json.ts'],
  ]) {
    if (!packageJson.scripts?.[name] || !fs.existsSync(path.join(projectDir, helper))) {
      throw new Error(`Expected the ${name} script and ${helper}.`);
    }
  }
  const { blocks } = await readWorkspaceInventoryAsync(projectDir);
  if (blocks.length !== targets.length) {
    throw new Error(
      `Expected ${targets.length} block(s) in ${blockConfig}, found ${blocks.length}.`,
    );
  }
  return targets.map((target) => {
    const { blockJsonFile, blockName, manifestFile, typesFile } = target;
    const entry = blocks.find(
      (candidate) => candidate.slug === target.slug && candidate.typesFile === typesFile,
    );
    if (
      !entry?.attributeTypeName ||
      (entry.blockJsonFile ?? blockJsonFile) !== blockJsonFile ||
      (entry.manifestFile ?? manifestFile) !== manifestFile
    ) {
      throw new Error(`Check the type name and paths for ${blockName} in ${blockConfig} against ${blockJsonFile}.`);
    }
    if (!fs.existsSync(path.join(projectDir, typesFile))) {
      throw new Error(`Missing ${typesFile} for ${blockName}.`);
    }
    const dir = path.dirname(manifestFile);
    return {
      blockName,
      options: {
        blockJsonFile,
        jsonSchemaFile: path.join(dir, 'typia.schema.json'),
        manifestFile,
        openApiFile: path.join(dir, 'typia.openapi.json'),
        projectRoot: projectDir,
        sourceTypeName: entry.attributeTypeName,
        typesFile,
      },
    };
  });
}
