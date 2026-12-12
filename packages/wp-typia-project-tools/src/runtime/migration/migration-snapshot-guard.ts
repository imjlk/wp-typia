import fs from 'node:fs';
import path from 'node:path';
import { isPlainObject } from '../shared/object-utils.js';
import { isSnapshotOptionalForBlockVersion } from './migration-planning.js';
import {
  getProjectPaths,
  getSnapshotBlockJsonPath,
  getSnapshotManifestPath,
  getSnapshotRoot,
  getSnapshotSavePath,
  loadMigrationProject,
  parseMigrationConfig,
} from './migration-project.js';
import type {
  MigrationBlockConfig,
  MigrationProjectState,
  RenderLine,
} from './migration-types.js';
import {
  compareMigrationVersionLabels,
  isMigrationVersionLabel,
  readJson,
} from './migration-utils.js';

/** The generated migration:init script keeps its v1 argument after v2 ships. */
export function existingMigrationProject(projectDir: string, renderLine: RenderLine) {
  const { configFile, snapshotDir } = getProjectPaths(projectDir);
  if (fs.existsSync(configFile)) {
    const state = loadMigrationProject(projectDir, { allowSyncTypes: false });
    // A previous init may have stopped after writing the config but before
    // it finished the first snapshot. Never rebuild that history from HEAD.
    assertSnapshotHistory(state);
    renderLine(
      `NOTE Migrations already initialized at ${state.config.currentMigrationVersion}. Kept the existing config and snapshots. Run \`wp-typia migrate doctor --all\` to check them.`,
    );
    return state;
  }
  if (
    fs.existsSync(snapshotDir) &&
    fs.readdirSync(snapshotDir).some(isMigrationVersionLabel)
  ) {
    throw new Error(
      'Found migration snapshots without their config. Restore src/migrations/config.ts from version control before continuing.',
    );
  }
}

/** Decide whether to keep older files before running the project's sync script. */
export function preserveSnapshot(
  projectDir: string,
  version: string,
  force: boolean,
  renderLine: RenderLine,
) {
  const { configFile, snapshotDir } = getProjectPaths(projectDir);
  const config = parseMigrationConfig(fs.readFileSync(configFile, 'utf8'));
  const order = compareMigrationVersionLabels(
    version,
    config.currentMigrationVersion,
  );
  const target = path.join(snapshotDir, version);
  if (order > 0 && fs.existsSync(target)) {
    throw new Error(
      `Snapshot ${version} already exists ahead of ${config.currentMigrationVersion}. Check ${path.relative(projectDir, target)} and restore the matching config or move the folder aside before retrying.`,
    );
  }
  if (
    order < 0 &&
    config.supportedMigrationVersions.includes(version) &&
    !fs.existsSync(target)
  ) {
    throw new Error(
      `Missing configured snapshot ${version}. Restore ${path.relative(projectDir, target)} from the original release instead of capturing the current source.`,
    );
  }
  if (order < 0 && !force && fs.existsSync(target)) {
    const state = loadMigrationProject(projectDir, { allowSyncTypes: false });
    renderLine(
      `WARN Snapshot ${version}: preserved the existing files. To intentionally replace an unpublished snapshot, check out its original source and run \`wp-typia migrate snapshot --migration-version ${version} --force\`.`,
    );
    return state;
  }
}

/** Check history while the old current version is still identifiable. */
export function assertSnapshotHistory(state: MigrationProjectState) {
  const { config, projectDir } = state;
  const versions = new Set([
    config.currentMigrationVersion,
    ...config.supportedMigrationVersions,
  ]);
  for (const version of versions) {
    for (const block of state.blocks) {
      const root = getSnapshotRoot(projectDir, block, version);
      if (
        !fs.existsSync(root) &&
        isSnapshotOptionalForBlockVersion(state, block, version)
      ) {
        continue;
      }
      assertSnapshotFiles(
        projectDir,
        getSnapshotBlockJsonPath(projectDir, block, version),
        getSnapshotManifestPath(projectDir, block, version),
        getSnapshotSavePath(projectDir, block, version),
        version,
      );
    }
  }
}

/** Read all block inputs before writing the first block in a multi-block snapshot. */
export function assertSnapshotSources(projectDir: string, blocks: MigrationBlockConfig[]) {
  for (const block of blocks) {
    assertSnapshotFiles(
      projectDir,
      path.join(projectDir, block.blockJsonFile),
      path.join(projectDir, block.manifestFile),
      path.join(projectDir, block.saveFile),
    );
  }
}

function assertSnapshotFiles(
  projectDir: string,
  metadataFile: string,
  manifestFile: string,
  saveFile: string,
  historicalVersion?: string,
) {
  let file = metadataFile;
  try {
    const metadata = readJson(file);
    if (!isPlainObject(metadata) || typeof metadata.name !== 'string' || !metadata.name) {
      throw new Error('Expected a block name.');
    }
    file = manifestFile;
    const manifest = readJson(file);
    if (!isPlainObject(manifest) || !isPlainObject(manifest.attributes)) {
      throw new Error('Expected manifest attributes.');
    }
    file = saveFile;
    if (!fs.readFileSync(file, 'utf8').trim()) {
      throw new Error('Empty save source.');
    }
  } catch (error) {
    const relative = path.relative(projectDir, file);
    const action = historicalVersion
      ? `Cannot advance past ${historicalVersion}. Restore ${relative} from the original release before continuing. Capturing today's source would lose the old block definition.`
      : `Cannot snapshot the current source. Check ${relative} before retrying.`;
    throw new Error(
      `${action}\n${error instanceof Error ? error.message : String(error)}`,
    );
  }
}
