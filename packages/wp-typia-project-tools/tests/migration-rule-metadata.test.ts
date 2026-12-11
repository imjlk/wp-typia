import { afterAll, describe, expect, test } from 'bun:test';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { readRuleMetadata } from '../src/runtime/migration/migration-project-layout-paths.js';

describe('readRuleMetadata', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-typia-rule-meta-'));

  afterAll(() => {
    fs.rmSync(tempDir, { force: true, recursive: true });
  });

  function readRule(source: string) {
    const rulePath = path.join(tempDir, `rule-${Math.random()}.ts`);
    fs.writeFileSync(rulePath, source);
    return readRuleMetadata(rulePath);
  }

  test('reads the single-quoted rules that migrate scaffold writes', () => {
    const metadata = readRule(
      [
        'export const renameMap: RenameMap = {',
        "  content: 'headline',",
        "  'settings.label': 'title',",
        "  // subtitle: 'summary',",
        '};',
        '',
        'export const transforms: TransformMap = {',
        "  'settings.count': (legacyValue) => Number(legacyValue),",
        '  // size: (legacyValue, legacyInput) => {',
        '  // },',
        '};',
        '',
        "export const unresolved = ['subtitle: rename candidate from summary'] as const;",
      ].join('\n'),
    );

    expect(metadata.renameMap).toEqual([
      { currentPath: 'content', legacyPath: 'headline' },
      { currentPath: 'settings.label', legacyPath: 'title' },
    ]);
    expect(metadata.transforms).toEqual(['settings.count']);
    expect(metadata.unresolved).toEqual([
      'subtitle: rename candidate from summary',
    ]);
  });

  test('still reads double-quoted rules', () => {
    const metadata = readRule(
      [
        'export const renameMap: RenameMap = {',
        '  "content": "headline",',
        '};',
        'export const transforms: TransformMap = {};',
        'export const unresolved = [',
        '  "a: it\'s unresolved",',
        '  "b: type-change",',
        '] as const;',
      ].join('\n'),
    );

    expect(metadata.renameMap).toEqual([
      { currentPath: 'content', legacyPath: 'headline' },
    ]);
    expect(metadata.unresolved).toEqual([
      "a: it's unresolved",
      'b: type-change',
    ]);
  });
  test('skips commented-out entries but keeps // inside strings', () => {
    const metadata = readRule(
      [
        'export const renameMap: RenameMap = {',
        "  // summary: 'subtitle',",
        "  /* body: 'text', */",
        "  link: 'https://example.com/a',",
        '};',
        'export const transforms: TransformMap = {',
        '  // count: (legacyValue) => legacyValue,',
        '};',
        'export const unresolved = [',
        "  // 'count: type-change',",
        "  /* 'body: rename candidate', */",
        "  'url: see https://example.com // docs',",
        '] as const;',
      ].join('\n'),
    );

    expect(metadata.renameMap).toEqual([
      { currentPath: 'link', legacyPath: 'https://example.com/a' },
    ]);
    expect(metadata.transforms).toEqual([]);
    expect(metadata.unresolved).toEqual([
      'url: see https://example.com // docs',
    ]);
  });
  test('finds a migrateInnerBlocks export in any callable form', () => {
    const forms = [
      'export function migrateInnerBlocks(innerBlocks) {\n  return innerBlocks;\n}',
      'export const migrateInnerBlocks = (innerBlocks) => innerBlocks;',
      'const hook = (innerBlocks) => innerBlocks;\nexport { hook as migrateInnerBlocks };',
      'function migrateInnerBlocks(innerBlocks) {\n  return innerBlocks;\n}\nexport { migrateInnerBlocks };',
    ];
    for (const source of forms) {
      expect(readRule(source).migratesInnerBlocks).toBe(true);
    }
    expect(
      readRule('// export function migrateInnerBlocks(innerBlocks) {}')
        .migratesInnerBlocks,
    ).toBe(false);
    expect(
      readRule('export { migrateInnerBlocks as other };').migratesInnerBlocks,
    ).toBe(false);
  });
});
