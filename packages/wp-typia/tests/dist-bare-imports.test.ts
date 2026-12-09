import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';

import { findUndeclaredDistImports } from '../../../scripts/lib/dist-bare-imports.mjs';

const packageRoot = path.resolve(import.meta.dir, '..');

describe('wp-typia built runtime imports', () => {
  test('every bare import in dist/*.js is a declared runtime dependency', () => {
    // `bun run test` rebuilds dist/ before this suite runs.
    expect(fs.existsSync(path.join(packageRoot, 'dist', 'cli.js'))).toBe(true);
    expect(findUndeclaredDistImports(packageRoot)).toEqual([]);
  });
});
