import { describe, expect, test } from 'bun:test';

import { sanitizeSaveSnapshotSource } from '../src/runtime/migration/migration-utils.js';

describe('sanitizeSaveSnapshotSource', () => {
  const source = [
    "import { InnerBlocks, useBlockProps } from '@wordpress/block-editor';",
    '',
    "import metadata from './block-metadata';",
    "import { hasNestedChildBlocks } from '../parent/children';",
    "import type { ItemAttributes } from './types';",
    '',
    'export default function Save({',
    '  attributes,',
    '}: {',
    '  attributes: ItemAttributes;',
    '}) {',
    '  return hasNestedChildBlocks(metadata.name) ? null : attributes.title;',
    '}',
    '',
  ].join('\n');

  test('drops type imports and relinks relative imports to the source', () => {
    const snapshot = sanitizeSaveSnapshotSource(source, {
      snapshotDir: '/project/src/migrations/versions/v1/item',
      sourceDir: '/project/src/blocks/item',
    });

    expect(snapshot).not.toContain('./types');
    expect(snapshot).toContain('  attributes: any;');
    expect(snapshot).toContain(
      "import metadata from '../../../../blocks/item/block-metadata';",
    );
    expect(snapshot).toContain(
      "import { hasNestedChildBlocks } from '../../../../blocks/parent/children';",
    );
    expect(snapshot).toContain("from '@wordpress/block-editor';");
  });

  test('keeps imports of files the snapshot copied local to it', () => {
    const snapshot = sanitizeSaveSnapshotSource(
      "import metadata from './block.json';\nimport { x } from './helpers';\n",
      {
        snapshotCopies: {
          '/project/src/block.json':
            '/project/src/migrations/versions/v1/block.json',
        },
        snapshotDir: '/project/src/migrations/versions/v1',
        sourceDir: '/project/src',
      },
    );

    expect(snapshot).toContain("import metadata from './block.json';");
    expect(snapshot).toContain("import { x } from '../../../helpers';");
  });

  test('keeps copied files local for a relative project path', () => {
    const snapshot = sanitizeSaveSnapshotSource(
      "import metadata from './block.json';\n",
      {
        snapshotCopies: {
          'project/src/block.json': 'project/src/migrations/versions/v1/block.json',
        },
        snapshotDir: 'project/src/migrations/versions/v1',
        sourceDir: 'project/src',
      },
    );

    expect(snapshot).toContain("import metadata from './block.json';");
  });

  test('leaves relative imports alone without paths', () => {
    const snapshot = sanitizeSaveSnapshotSource(source);

    expect(snapshot).not.toContain('./types');
    expect(snapshot).toContain("import metadata from './block-metadata';");
  });
});
