import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { describe, expect, test } from 'bun:test';

import { syncBlockMetadata } from '../../packages/wp-typia-block-runtime/src/metadata-core';
import { GeneratedArtifactDriftError } from '../../packages/wp-typia-block-runtime/src/metadata-core-artifacts';

const innerBlocks = [
  { name: 'core/paragraph', attributes: { content: 'Preview' } },
];

interface CardProject {
  blockJsonPath: string;
  root: string;
  writeTypes(attributes: string[]): void;
}

function createCardProject(): CardProject {
  const root = fs.mkdtempSync(
    path.join(os.tmpdir(), 'wp-typia-example-inner-'),
  );
  const blockJsonPath = path.join(root, 'block.json');
  fs.writeFileSync(
    blockJsonPath,
    JSON.stringify(
      {
        apiVersion: 3,
        name: 'example/card',
        title: 'Card',
        category: 'widgets',
      },
      null,
      '\t',
    ),
    'utf8',
  );
  return {
    blockJsonPath,
    root,
    writeTypes(attributes) {
      fs.writeFileSync(
        path.join(root, 'types.ts'),
        ['export interface CardAttributes {', ...attributes, '}', ''].join('\n'),
        'utf8',
      );
    },
  };
}

function options(project: CardProject, preserveExampleInnerBlocks?: boolean) {
  return {
    blockJsonFile: 'block.json',
    projectRoot: project.root,
    sourceTypeName: 'CardAttributes',
    typesFile: 'types.ts',
    ...(preserveExampleInnerBlocks === undefined
      ? {}
      : { preserveExampleInnerBlocks }),
  };
}

function readBlock(project: CardProject): Record<string, any> {
  return JSON.parse(fs.readFileSync(project.blockJsonPath, 'utf8'));
}

function addInnerBlocks(project: CardProject): void {
  const block = readBlock(project);
  block.example.innerBlocks = innerBlocks;
  fs.writeFileSync(project.blockJsonPath, JSON.stringify(block, null, '\t'));
}

describe('syncBlockMetadata preserveExampleInnerBlocks', () => {
  test('keeps authored example.innerBlocks across two syncs and in check mode', async () => {
    const project = createCardProject();
    project.writeTypes(['  title: string;']);
    try {
      await syncBlockMetadata(options(project));
      await syncBlockMetadata(options(project), { check: true });
      addInnerBlocks(project);
      const authored = fs.readFileSync(project.blockJsonPath, 'utf8');

      // Default behavior from the issue: check reports drift, write drops it.
      await expect(
        syncBlockMetadata(options(project), { check: true }),
      ).rejects.toBeInstanceOf(GeneratedArtifactDriftError);
      expect(fs.readFileSync(project.blockJsonPath, 'utf8')).toBe(authored);

      const preserve = options(project, true);
      await syncBlockMetadata(preserve, { check: true });
      expect(fs.readFileSync(project.blockJsonPath, 'utf8')).toBe(authored);

      await syncBlockMetadata(preserve);
      await syncBlockMetadata(preserve);
      expect(fs.readFileSync(project.blockJsonPath, 'utf8')).toBe(authored);
      expect(readBlock(project).example).toEqual({
        attributes: { title: 'Example title' },
        innerBlocks,
      });
      await syncBlockMetadata(preserve, { check: true });
      expect(fs.readFileSync(project.blockJsonPath, 'utf8')).toBe(authored);
    } finally {
      fs.rmSync(project.root, { force: true, recursive: true });
    }
  });

  test('still reports and regenerates genuine attribute changes', async () => {
    const project = createCardProject();
    project.writeTypes(['  title: string;']);
    try {
      await syncBlockMetadata(options(project));
      addInnerBlocks(project);
      const preserve = options(project, true);
      await syncBlockMetadata(preserve, { check: true });

      project.writeTypes(['  title: string;', '  count: number;']);
      let drift: unknown;
      try {
        await syncBlockMetadata(preserve, { check: true });
      } catch (error) {
        drift = error;
      }
      expect(drift).toBeInstanceOf(GeneratedArtifactDriftError);

      await syncBlockMetadata(preserve);
      const block = readBlock(project);
      expect(Object.keys(block.attributes)).toEqual(['title', 'count']);
      expect(Object.keys(block.example.attributes)).toEqual(['title', 'count']);
      expect(block.example.innerBlocks).toEqual(innerBlocks);
      expect(Object.keys(block.example)).toEqual(['attributes', 'innerBlocks']);
      await syncBlockMetadata(preserve, { check: true });
    } finally {
      fs.rmSync(project.root, { force: true, recursive: true });
    }
  });

  test('default sync drops authored example.innerBlocks as before', async () => {
    const project = createCardProject();
    project.writeTypes(['  title: string;']);
    try {
      await syncBlockMetadata(options(project));
      const baseline = fs.readFileSync(project.blockJsonPath, 'utf8');
      addInnerBlocks(project);
      await syncBlockMetadata(options(project, false));
      expect(fs.readFileSync(project.blockJsonPath, 'utf8')).toBe(baseline);
    } finally {
      fs.rmSync(project.root, { force: true, recursive: true });
    }
  });

  test('opt-in keeps output identical when there is no authored innerBlocks array', async () => {
    for (const example of [undefined, { innerBlocks: 'not-an-array' }]) {
      const project = createCardProject();
      project.writeTypes(['  title: string;']);
      try {
        if (example !== undefined) {
          const block = readBlock(project);
          block.example = example;
          fs.writeFileSync(
            project.blockJsonPath,
            JSON.stringify(block, null, '\t'),
          );
        }
        await syncBlockMetadata(options(project));
        const baseline = fs.readFileSync(project.blockJsonPath, 'utf8');

        const block = readBlock(project);
        if (example !== undefined) {
          block.example = example;
          fs.writeFileSync(
            project.blockJsonPath,
            JSON.stringify(block, null, '\t'),
          );
        } else {
          delete block.example;
          fs.writeFileSync(
            project.blockJsonPath,
            JSON.stringify(block, null, '\t'),
          );
        }
        const preserve = options(project, true);
        await syncBlockMetadata(preserve);
        expect(fs.readFileSync(project.blockJsonPath, 'utf8')).toBe(baseline);
        await syncBlockMetadata(preserve, { check: true });
      } finally {
        fs.rmSync(project.root, { force: true, recursive: true });
      }
    }
  });

  test('preserves an authored empty innerBlocks array', async () => {
    const project = createCardProject();
    project.writeTypes(['  title: string;']);
    try {
      await syncBlockMetadata(options(project));
      const block = readBlock(project);
      block.example.innerBlocks = [];
      fs.writeFileSync(project.blockJsonPath, JSON.stringify(block, null, '\t'));
      const preserve = options(project, true);
      await syncBlockMetadata(preserve);
      expect(readBlock(project).example.innerBlocks).toEqual([]);
      await syncBlockMetadata(preserve, { check: true });
    } finally {
      fs.rmSync(project.root, { force: true, recursive: true });
    }
  });
});
