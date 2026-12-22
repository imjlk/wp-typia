import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import type { MigrationProjectState } from './migration-types.js';
import { readJson } from './migration-utils.js';

const EMPTY_WORKSPACE = 'empty-workspace.json';

export function wasEmptyWorkspace(
  state: MigrationProjectState,
  version: string,
) {
  const dir = path.join(state.paths.snapshotDir, version);
  const file = path.join(dir, EMPTY_WORKSPACE);
  if (!fs.existsSync(file)) return false;
  try {
    return fs.readdirSync(dir).length === 1 &&
      isDeepStrictEqual(readJson(file), { version, blocks: [] });
  } catch {
    return false;
  }
}

/** Only the outgoing version is known to have had no block definitions. */
export function recordEmptyWorkspace(state: MigrationProjectState) {
  const version = state.config.currentMigrationVersion;
  const dir = path.join(state.paths.snapshotDir, version);
  if (wasEmptyWorkspace(state, version)) return;
  if (fs.existsSync(dir) && fs.readdirSync(dir).length > 0) {
    throw new Error(
      `Cannot record an empty workspace for ${version}. Review the existing files in ${path.relative(state.projectDir, dir)} and restore the matching config.`,
    );
  }
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, EMPTY_WORKSPACE),
    `${JSON.stringify({ version, blocks: [] }, null, 2)}\n`,
    { flag: 'wx' },
  );
}
