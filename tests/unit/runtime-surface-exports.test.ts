import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(import.meta.dir, '..', '..');
const architectureDocsRoot = path.join(
  repoRoot,
  'apps',
  'docs',
  'src',
  'content',
  'docs',
  'architecture',
);
const projectToolsRuntimeRoot = path.join(
  repoRoot,
  'packages',
  'wp-typia-project-tools',
  'src',
  'runtime',
);

/**
 * Packages whose published `exports` maps are audited by the runtime surface
 * docs. Type-only and tooling packages (`@wp-typia/block-types`,
 * `@wp-typia/dataviews`, `@wp-typia/ttsc-lint-plugin-wp`) are documented in the
 * API guide instead.
 */
const RUNTIME_SURFACE_PACKAGE_DIRS = [
  'wp-typia',
  'wp-typia-api-client',
  'wp-typia-rest',
  'wp-typia-project-tools',
  'wp-typia-block-runtime',
] as const;

function readArchitectureDoc(fileName: string): string {
  return fs.readFileSync(path.join(architectureDocsRoot, fileName), 'utf8');
}

function getSection(markdown: string, heading: string): string {
  const lines = markdown.split('\n');
  const start = lines.indexOf(heading);
  if (start === -1) {
    throw new Error(`Missing heading ${JSON.stringify(heading)}.`);
  }
  const level = heading.match(/^#+/u)?.[0].length ?? 0;
  const end = lines.findIndex(
    (line, index) =>
      index > start &&
      /^#+ /u.test(line) &&
      (line.match(/^#+/u)?.[0].length ?? 0) <= level,
  );

  return lines.slice(start + 1, end === -1 ? undefined : end).join('\n');
}

function listBulletSpecifiers(section: string): string[] {
  return [...section.matchAll(/^- `((?:@wp-typia\/[^`]+)|wp-typia)`$/gmu)].map(
    (match) => match[1],
  );
}

function listRuntimeFolders(markdown: string): string[] {
  const match = markdown.match(/focused internal\s+folders: ([^.]+)\./u);
  if (!match) {
    throw new Error('Missing the project-tools internal folder list.');
  }

  return [...match[1].matchAll(/`([^`/]+)\/`/gu)].map((folder) => folder[1]);
}

function readExportedSpecifiers(): string[] {
  return RUNTIME_SURFACE_PACKAGE_DIRS.flatMap((packageDir) => {
    const manifest = JSON.parse(
      fs.readFileSync(
        path.join(repoRoot, 'packages', packageDir, 'package.json'),
        'utf8',
      ),
    ) as { exports?: Record<string, unknown>; name: string };
    const exportKeys = Object.keys(manifest.exports ?? { '.': null }).filter(
      (key) => key !== './package.json',
    );

    return exportKeys.map((key) =>
      key === '.' ? manifest.name : `${manifest.name}/${key.slice(2)}`,
    );
  }).sort();
}

function sorted(values: string[]): string[] {
  return [...values].sort();
}

describe('runtime surface docs', () => {
  const runtimeSurfaceDoc = readArchitectureDoc('runtime-surface.md');
  const importPolicyDoc = readArchitectureDoc('runtime-import-policy.md');
  const exportedSpecifiers = readExportedSpecifiers();

  test('runtime-surface.md lists every published export subpath', () => {
    const documented = listBulletSpecifiers(
      getSection(runtimeSurfaceDoc, '## Current exported surfaces'),
    );

    expect(new Set(documented).size).toBe(documented.length);
    expect(sorted(documented)).toEqual(exportedSpecifiers);
  });

  test('runtime-surface.md classifies every published export exactly once', () => {
    const classified = listBulletSpecifiers(
      getSection(runtimeSurfaceDoc, '## Classification'),
    );

    expect(new Set(classified).size).toBe(classified.length);
    expect(sorted(classified)).toEqual(exportedSpecifiers);
  });

  test('runtime-import-policy.md canonical map lists every published export subpath', () => {
    const documented = listBulletSpecifiers(
      getSection(importPolicyDoc, '## Canonical package map'),
    );

    expect(new Set(documented).size).toBe(documented.length);
    expect(sorted(documented)).toEqual(exportedSpecifiers);
  });

  test('both docs list the actual project-tools internal runtime folders', () => {
    const actualFolders = fs
      .readdirSync(projectToolsRuntimeRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();

    expect(sorted(listRuntimeFolders(runtimeSurfaceDoc))).toEqual(
      actualFolders,
    );
    expect(sorted(listRuntimeFolders(importPolicyDoc))).toEqual(actualFolders);
  });
});
