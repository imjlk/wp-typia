import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';

import {
  DEFAULT_SCAFFOLD_WORDPRESS_TARGET_VERSION,
  SCAFFOLD_WORDPRESS_TARGET_VERSIONS,
} from '../../packages/wp-typia-project-tools/src/runtime/templates/scaffold-compatibility';

/**
 * Adding a selectable WordPress target touches docs that restate the list. Each
 * doc below must keep a passage that names the default and every supported
 * target, so a new target cannot ship with stale user-facing guidance.
 * UPGRADE.md is a dated record of past releases and is not checked.
 */

const repoRoot = path.resolve(import.meta.dir, '../..');
const TARGET_DOCS = [
  'README.md',
  'packages/wp-typia/README.md',
  'apps/docs/src/content/docs/reference/cli.md',
  'apps/docs/src/content/docs/reference/compatibility.md',
  'apps/docs/src/content/docs/reference/ai-scaffold-compatibility.md',
];

const versionTokens = (text: string) =>
  new Set(text.match(/\b\d+\.\d+\b/g) ?? []);

function targetPassages(source: string) {
  return source
    .split(/\n\s*\n|\n(?=\|)/)
    .filter(
      (block) =>
        /--wp-version(?!-check)/.test(block) && /defaults? to/i.test(block),
    );
}

describe('scaffold WordPress target docs', () => {
  test('the compatibility guide identifies the pinned editor test lane', () => {
    const workflow = fs.readFileSync(
      path.join(repoRoot, '.github/workflows/test-matrix.yml'),
      'utf8',
    );
    const guide = fs.readFileSync(
      path.join(repoRoot, 'apps/docs/src/content/docs/reference/compatibility.md'),
      'utf8',
    );
    const { jobs } = Bun.YAML.parse(workflow) as {
      jobs: Record<string, { strategy: { matrix: { wordpress: { name: string }[] } } }>;
    };
    const versions = jobs['test-matrix'].strategy.matrix.wordpress;
    const row = guide.split('\n').find((line) => line.includes('Weekly and manual E2E'));
    for (const version of versions) {
      expect(row).toContain(version.name);
    }
  });

  for (const doc of TARGET_DOCS) {
    test(`${doc} names the default and every supported target`, () => {
      const passages = targetPassages(
        fs.readFileSync(path.join(repoRoot, doc), 'utf8'),
      );
      expect(passages.length).toBeGreaterThan(0);

      for (const passage of passages) {
        const tokens = versionTokens(passage);
        const missing = SCAFFOLD_WORDPRESS_TARGET_VERSIONS.filter(
          (version) => !tokens.has(version),
        );
        expect({ passage, missing }).toEqual({ passage, missing: [] });
        expect(passage).toContain(DEFAULT_SCAFFOLD_WORDPRESS_TARGET_VERSION);
      }
    });
  }

  test('the CLI reference option row lists exactly the supported targets', () => {
    const source = fs.readFileSync(
      path.join(repoRoot, 'apps/docs/src/content/docs/reference/cli.md'),
      'utf8',
    );
    const row = source.match(/`--wp-version <([^>]+)>`/);
    expect(row?.[1]?.split(/\s*\\?\|\s*/)).toEqual([
      ...SCAFFOLD_WORDPRESS_TARGET_VERSIONS,
    ]);
  });
});
