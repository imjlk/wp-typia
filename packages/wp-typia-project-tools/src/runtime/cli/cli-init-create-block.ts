import fs from 'node:fs';
import path from 'node:path';

import { readJsonFileSync } from '../shared/json-utils.js';
import { toPascalCase } from '../shared/string-case.js';
import { buildBlockAttributesTypesSource } from '../templates/template-source-remote.js';
import type {
  InitFilePlan,
  RetrofitInitBlockTarget,
} from './cli-init-types.js';

const BLOCK_ENTRY_FILES = ['index.ts', 'index.tsx', 'index.js', 'index.jsx'];
const BLOCK_SAVE_FILES = ['save.tsx', 'save.ts', 'save.jsx', 'save.js'];
const JAVASCRIPT_SOURCE_EXTENSIONS = new Set(['.js', '.jsx']);

/**
 * The `tsconfig.json` that `wp-typia init` adds to a create-block project
 * without one. It matches the file that `@wordpress/create-block --typescript`
 * writes, and allows JavaScript so the block sources can stay JavaScript.
 */
export const CREATE_BLOCK_ADOPTION_TSCONFIG_SOURCE = `${JSON.stringify(
  {
    compilerOptions: {
      target: 'es2022',
      lib: ['es2022', 'dom', 'dom.iterable'],
      module: 'preserve',
      jsx: 'react-jsx',
      strict: true,
      noEmit: true,
      skipLibCheck: true,
      resolveJsonModule: true,
      isolatedModules: true,
      moduleDetection: 'force',
      allowJs: true,
      types: [],
    },
    include: ['src'],
  },
  null,
  '\t',
)}\n`;

/**
 * Blocks of a project that `@wordpress/create-block` scaffolded, which keeps
 * each block in `src/<slug>/` next to its own `block.json`.
 */
export interface CreateBlockProjectLayout {
  blockTargets: RetrofitInitBlockTarget[];
  /** Block sources that stay JavaScript after `wp-typia init --apply`. */
  javascriptSourceFiles: string[];
}

function toProjectPath(...segments: string[]): string {
  return path.join(...segments).replace(/\\/gu, '/');
}

function isDirectory(filePath: string): boolean {
  try {
    return fs.statSync(filePath).isDirectory();
  } catch {
    return false;
  }
}

/**
 * Find the blocks of a create-block project: `src/<slug>/block.json` with an
 * `index` entry file next to it.
 *
 * @param projectDir Project root to inspect.
 * @returns The detected blocks, or null when the project has another layout.
 * @throws When a detected `block.json` has no block name.
 */
export function discoverCreateBlockProjectLayout(
  projectDir: string,
): CreateBlockProjectLayout | null {
  const srcDir = path.join(projectDir, 'src');
  if (
    !isDirectory(srcDir) ||
    fs.existsSync(path.join(srcDir, 'block.json')) ||
    fs.existsSync(path.join(srcDir, 'blocks'))
  ) {
    return null;
  }

  const blockTargets: RetrofitInitBlockTarget[] = [];
  const javascriptSourceFiles: string[] = [];
  const blockDirNames = fs
    .readdirSync(srcDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  for (const blockDirName of blockDirNames) {
    const blockDir = path.join(srcDir, blockDirName);
    if (
      !fs.existsSync(path.join(blockDir, 'block.json')) ||
      !BLOCK_ENTRY_FILES.some((filename) =>
        fs.existsSync(path.join(blockDir, filename)),
      )
    ) {
      continue;
    }

    const blockJsonFile = toProjectPath('src', blockDirName, 'block.json');
    const blockName = readJsonFileSync<{ name?: unknown }>(
      path.join(projectDir, blockJsonFile),
      { context: 'create-block block metadata' },
    ).name;
    if (typeof blockName !== 'string' || blockName.length === 0) {
      throw new Error(`Unable to resolve block name from ${blockJsonFile}`);
    }

    const slug = blockName.split('/').pop() ?? blockDirName;
    const saveFilename =
      BLOCK_SAVE_FILES.find((filename) =>
        fs.existsSync(path.join(blockDir, filename)),
      ) ?? 'save.tsx';
    blockTargets.push({
      attributeTypeName: `${toPascalCase(slug)}Attributes`,
      blockJsonFile,
      blockName,
      manifestFile: toProjectPath('src', blockDirName, 'typia.manifest.json'),
      saveFile: toProjectPath('src', blockDirName, saveFilename),
      slug,
      typesFile: toProjectPath('src', blockDirName, 'types.ts'),
    });
    javascriptSourceFiles.push(
      ...fs
        .readdirSync(blockDir)
        .filter((filename) =>
          JAVASCRIPT_SOURCE_EXTENSIONS.has(path.extname(filename)),
        )
        .sort()
        .map((filename) => toProjectPath('src', blockDirName, filename)),
    );
  }

  return blockTargets.length > 0
    ? { blockTargets, javascriptSourceFiles }
    : null;
}

/**
 * Build the files that adopt a create-block project: a `types.ts` file for
 * each block without one, declared from its `block.json` attributes, and a
 * `tsconfig.json` file when the project has none. Existing files are kept.
 *
 * @param projectDir Project root.
 * @param blockTargets Blocks detected by `discoverCreateBlockProjectLayout`.
 * @returns Relative file paths mapped to their source.
 */
export function buildCreateBlockAdoptionFiles(
  projectDir: string,
  blockTargets: readonly RetrofitInitBlockTarget[],
): Record<string, string> {
  const files: Record<string, string> = {};
  for (const target of blockTargets) {
    if (fs.existsSync(path.join(projectDir, target.typesFile))) {
      continue;
    }
    const blockJson = readJsonFileSync<Record<string, unknown>>(
      path.join(projectDir, target.blockJsonFile),
      { context: 'create-block block metadata' },
    );
    files[target.typesFile] = buildBlockAttributesTypesSource(
      blockJson,
      target.attributeTypeName,
    );
  }

  if (!fs.existsSync(path.join(projectDir, 'tsconfig.json'))) {
    files['tsconfig.json'] = CREATE_BLOCK_ADOPTION_TSCONFIG_SOURCE;
  }

  return files;
}

/**
 * Describe the files that `buildCreateBlockAdoptionFiles` adds.
 *
 * @param projectDir Project root.
 * @param blockTargets Blocks detected by `discoverCreateBlockProjectLayout`.
 * @returns One add plan per file.
 */
export function buildCreateBlockAdoptionFilePlans(
  projectDir: string,
  blockTargets: readonly RetrofitInitBlockTarget[],
): InitFilePlan[] {
  return Object.keys(buildCreateBlockAdoptionFiles(projectDir, blockTargets)).map(
    (filePath): InitFilePlan => ({
      action: 'add',
      path: filePath,
      purpose:
        filePath === 'tsconfig.json'
          ? 'Configure TypeScript for the new types.ts files. It matches the file that `@wordpress/create-block --typescript` writes and allows the existing JavaScript sources.'
          : 'Declare the block attributes in TypeScript, from the current block.json attributes. wp-typia regenerates block.json from this file.',
    }),
  );
}
