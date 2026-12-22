import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { readJsonFileSync } from '../shared/json-utils.js';
import { toPascalCase } from '../shared/string-case.js';
import {
  buildBlockAttributesTypesSource,
  findUnsyncableBlockAttributes,
} from '../templates/template-source-remote.js';
import type {
  InitFilePlan,
  RetrofitInitBlockTarget,
} from './cli-init-types.js';

const BLOCK_ENTRY_FILES = ['index.ts', 'index.tsx', 'index.js', 'index.jsx'];
const BLOCK_SAVE_FILES = ['save.tsx', 'save.ts', 'save.jsx', 'save.js'];
const JAVASCRIPT_SOURCE_EXTENSIONS = new Set(['.js', '.jsx']);

/**
 * Files that the wp-typia code gate checks. It covers the generated
 * `scripts/` helpers and root JavaScript files as well as `src/`.
 */
const ADOPTION_TSCONFIG_INCLUDE = [
  'src/**/*',
  'scripts/**/*',
  '*.js',
  '*.jsx',
  '*.cjs',
  '*.mjs',
];

/**
 * The `tsconfig.json` that `@wordpress/create-block@5.3 --typescript` writes.
 * Init updates the file only while it is still exactly this.
 */
const CREATE_BLOCK_TYPESCRIPT_TSCONFIG = {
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
    verbatimModuleSyntax: true,
    moduleDetection: 'force',
    types: [],
  },
};

function renderTsconfigSource(config: unknown): string {
  return `${JSON.stringify(config, null, '\t')}\n`;
}

/**
 * The `tsconfig.json` that `wp-typia init` adds to a create-block project
 * without one. It matches the file that `@wordpress/create-block --typescript`
 * writes, and allows JavaScript so the block sources can stay JavaScript.
 */
export const CREATE_BLOCK_ADOPTION_TSCONFIG_SOURCE = renderTsconfigSource({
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
  include: ADOPTION_TSCONFIG_INCLUDE,
});

/**
 * The create-block `--typescript` tsconfig.json with JavaScript allowed and
 * the files of the wp-typia code gate included.
 */
export const CREATE_BLOCK_TYPESCRIPT_ADOPTION_TSCONFIG_SOURCE =
  renderTsconfigSource({
    compilerOptions: {
      ...CREATE_BLOCK_TYPESCRIPT_TSCONFIG.compilerOptions,
      allowJs: true,
    },
    include: ADOPTION_TSCONFIG_INCLUDE,
  });

function isUneditedCreateBlockTsconfig(tsconfigPath: string): boolean {
  try {
    return isDeepStrictEqual(
      JSON.parse(fs.readFileSync(tsconfigPath, 'utf8')),
      CREATE_BLOCK_TYPESCRIPT_TSCONFIG,
    );
  } catch {
    return false;
  }
}

/**
 * Blocks of a project that `@wordpress/create-block` scaffolded, which keeps
 * each block in `src/<slug>/` next to its own `block.json`.
 */
export interface CreateBlockProjectLayout {
  blockTargets: RetrofitInitBlockTarget[];
  /**
   * Integer attributes of blocks without a `types.ts` file. Sync records them
   * as `number` in `block.json`.
   */
  integerAttributes: string[];
  /** Block sources that stay JavaScript after `wp-typia init --apply`. */
  javascriptSourceFiles: string[];
  /**
   * Attributes of blocks without a `types.ts` file that a generated `types.ts`
   * cannot declare. Sync would change or drop them, so init stops.
   */
  unsyncableAttributes: string[];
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
  const blocksDir = path.join(srcDir, 'blocks');
  if (
    !isDirectory(srcDir) ||
    fs.existsSync(path.join(srcDir, 'block.json')) ||
    // `src/blocks/<slug>/` is the wp-typia multi-block layout. A block whose
    // slug is `blocks` has its own `src/blocks/block.json` instead.
    (isDirectory(blocksDir) &&
      !fs.existsSync(path.join(blocksDir, 'block.json')))
  ) {
    return null;
  }

  const blockTargets: RetrofitInitBlockTarget[] = [];
  const integerAttributes: string[] = [];
  const javascriptSourceFiles: string[] = [];
  const unsyncableAttributes: string[] = [];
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
    const blockJson = readJsonFileSync<Record<string, unknown>>(
      path.join(projectDir, blockJsonFile),
      { context: 'create-block block metadata' },
    );
    const blockName = blockJson.name;
    if (typeof blockName !== 'string' || blockName.length === 0) {
      throw new Error(`Unable to resolve block name from ${blockJsonFile}`);
    }
    const typesFile = toProjectPath('src', blockDirName, 'types.ts');
    // A block that already has types.ts keeps its own attribute types.
    if (!fs.existsSync(path.join(projectDir, typesFile))) {
      unsyncableAttributes.push(
        ...findUnsyncableBlockAttributes(blockJson).map(
          (problem) => `${blockJsonFile}: ${problem}`,
        ),
      );
      const attributes = blockJson.attributes;
      if (typeof attributes === 'object' && attributes !== null) {
        for (const [name, attribute] of Object.entries(attributes)) {
          if (
            typeof attribute === 'object' &&
            attribute !== null &&
            (attribute as { type?: unknown }).type === 'integer'
          ) {
            integerAttributes.push(`${blockJsonFile}: \`${name}\``);
          }
        }
      }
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
      typesFile,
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
    ? {
        blockTargets,
        integerAttributes,
        javascriptSourceFiles,
        unsyncableAttributes,
      }
    : null;
}

/**
 * Build the files that adopt a create-block project: a `types.ts` file for
 * each block without one, declared from its `block.json` attributes, and a
 * `tsconfig.json` file when the project has none. An unedited create-block
 * `tsconfig.json` gets `allowJs` and the code gate files. Other existing files
 * are kept.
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

  const tsconfigPath = path.join(projectDir, 'tsconfig.json');
  if (!fs.existsSync(tsconfigPath)) {
    files['tsconfig.json'] = CREATE_BLOCK_ADOPTION_TSCONFIG_SOURCE;
  } else if (isUneditedCreateBlockTsconfig(tsconfigPath)) {
    files['tsconfig.json'] = CREATE_BLOCK_TYPESCRIPT_ADOPTION_TSCONFIG_SOURCE;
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
    (filePath): InitFilePlan => {
      if (filePath !== 'tsconfig.json') {
        return {
          action: 'add',
          path: filePath,
          purpose:
            'Declare the block attributes in TypeScript, from the current block.json attributes. wp-typia regenerates block.json from this file.',
        };
      }
      return fs.existsSync(path.join(projectDir, filePath))
        ? {
            action: 'update',
            path: filePath,
            purpose:
              'Allow JavaScript and include scripts/ and root JavaScript files, so the wp-typia code gate covers the generated helpers. The other create-block options stay.',
          }
        : {
            action: 'add',
            path: filePath,
            purpose:
              'Configure TypeScript for the new types.ts files. It matches the file that `@wordpress/create-block --typescript` writes and allows the existing JavaScript sources.',
          };
    },
  );
}
