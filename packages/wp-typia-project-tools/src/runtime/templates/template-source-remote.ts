import fs from 'node:fs';
import { promises as fsp } from 'node:fs';
import path from 'node:path';

import {
  assertExternalTemplateFileSize,
  getExternalTemplatePackageJsonMaxBytes,
} from './external-template-guards.js';
import {
  getBuiltInTemplateLayerDirs,
  isOmittableBuiltInTemplateLayerDir,
} from './template-builtins.js';
import { copyRawDirectory } from './template-render.js';
import { createManagedTempRoot } from '../shared/temp-roots.js';
import { pathExists } from '../shared/fs-async.js';
import {
  readJsonFile,
  readJsonFileSync,
  safeJsonParse,
} from '../shared/json-utils.js';
import {
  quoteTypeScriptString,
  renderTypeScriptPropertyKey,
} from '../shared/ts-string-literals.js';
import { isOfficialWorkspaceTemplateSeedAsync } from './template-source-seeds.js';
import type {
  ResolvedTemplateSource,
  SeedSource,
  TemplateVariableContext,
} from './template-source-contracts.js';

async function cleanupSeedRootPair(
  cleanup: () => Promise<void>,
  seedCleanup?: (() => Promise<void>) | undefined,
): Promise<void> {
  let cleanupError: unknown;

  try {
    await cleanup();
  } catch (error) {
    cleanupError = error;
  }

  try {
    await seedCleanup?.();
  } catch (error) {
    cleanupError ??= error;
  }

  if (cleanupError !== undefined) {
    throw cleanupError;
  }
}

function getDefaultCategoryFromBlockJson(
  blockJson: Record<string, unknown>,
): string {
  return typeof blockJson.category === 'string' &&
    blockJson.category.trim().length > 0
    ? blockJson.category.trim()
    : 'widgets';
}

function readRemoteBlockJson(blockDir: string): Record<string, unknown> {
  const sourceRoot = fs.existsSync(path.join(blockDir, 'src'))
    ? path.join(blockDir, 'src')
    : blockDir;
  for (const candidate of [
    path.join(blockDir, 'block.json'),
    path.join(sourceRoot, 'block.json'),
  ]) {
    if (fs.existsSync(candidate)) {
      return readJsonFileSync<Record<string, unknown>>(candidate, {
        context: 'remote block metadata',
      });
    }
  }

  throw new Error(`Unable to locate block.json in ${blockDir}`);
}

async function readRemoteBlockJsonAsync(
  blockDir: string,
): Promise<Record<string, unknown>> {
  const sourceRoot = await getSeedSourceRoot(blockDir);
  for (const candidate of [
    path.join(blockDir, 'block.json'),
    path.join(sourceRoot, 'block.json'),
  ]) {
    if (await pathExists(candidate)) {
      return readJsonFile<Record<string, unknown>>(candidate, {
        context: 'remote block metadata',
      });
    }
  }

  throw new Error(`Unable to locate block.json in ${blockDir}`);
}

/**
 * Read a remote block source and return its default block category.
 *
 * @deprecated Since 0.22.10. Use `getDefaultCategoryAsync()` from async
 * template-source paths. Removal target: not currently scheduled; this sync
 * compatibility helper remains available until release notes announce a
 * versioned target.
 *
 * @param sourceDir Block source directory that may contain a block.json file.
 * @returns The declared block category, or "widgets" when detection fails.
 */
export function getDefaultCategory(sourceDir: string): string {
  try {
    const blockJson = readRemoteBlockJson(sourceDir);
    return getDefaultCategoryFromBlockJson(blockJson);
  } catch {
    return 'widgets';
  }
}

/**
 * Read a remote block source and return its default block category asynchronously.
 *
 * @param sourceDir Block source directory that may contain a block.json file.
 * @returns The declared block category, or "widgets" when detection fails.
 */
export async function getDefaultCategoryAsync(
  sourceDir: string,
): Promise<string> {
  try {
    const blockJson = await readRemoteBlockJsonAsync(sourceDir);
    return getDefaultCategoryFromBlockJson(blockJson);
  } catch {
    return 'widgets';
  }
}

function readTemplatePackageJson(
  sourceDir: string,
): {
  packageJson: { wpTypia?: { projectType?: unknown } };
  sourcePath: string;
} | null {
  for (const candidate of [
    path.join(sourceDir, 'package.json.mustache'),
    path.join(sourceDir, 'package.json'),
  ]) {
    if (!fs.existsSync(candidate)) {
      continue;
    }

    try {
      assertExternalTemplateFileSize(candidate, {
        label: `Template metadata file "${candidate}"`,
        maxBytes: getExternalTemplatePackageJsonMaxBytes(),
      });
      return {
        packageJson: safeJsonParse<{
          wpTypia?: { projectType?: unknown };
        }>(fs.readFileSync(candidate, 'utf8'), {
          context: 'template metadata file',
          filePath: candidate,
        }),
        sourcePath: candidate,
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unknown parse failure';
      throw new Error(
        `Failed to parse template metadata file "${candidate}": ${message}`,
      );
    }
  }

  return null;
}

async function readTemplatePackageJsonAsync(
  sourceDir: string,
): Promise<{
  packageJson: { wpTypia?: { projectType?: unknown } };
  sourcePath: string;
} | null> {
  for (const candidate of [
    path.join(sourceDir, 'package.json.mustache'),
    path.join(sourceDir, 'package.json'),
  ]) {
    if (!(await pathExists(candidate))) {
      continue;
    }

    try {
      assertExternalTemplateFileSize(candidate, {
        label: `Template metadata file "${candidate}"`,
        maxBytes: getExternalTemplatePackageJsonMaxBytes(),
      });
      return {
        packageJson: safeJsonParse<{
          wpTypia?: { projectType?: unknown };
        }>(await fsp.readFile(candidate, 'utf8'), {
          context: 'template metadata file',
          filePath: candidate,
        }),
        sourcePath: candidate,
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unknown parse failure';
      throw new Error(
        `Failed to parse template metadata file "${candidate}": ${message}`,
      );
    }
  }

  return null;
}

/**
 * Read `wpTypia.projectType` from a rendered or source template package
 * manifest and return it when present.
 *
 * @deprecated Since 0.22.10. Use `getTemplateProjectTypeAsync()` from async
 * template-source paths. Removal target: not currently scheduled; this sync
 * compatibility helper remains available until release notes announce a
 * versioned target.
 */
export function getTemplateProjectType(sourceDir: string): string | null {
  const packageJsonEntry = readTemplatePackageJson(sourceDir);
  if (!packageJsonEntry) {
    return null;
  }

  const projectType = packageJsonEntry.packageJson.wpTypia?.projectType;
  if (projectType === undefined) {
    return null;
  }
  if (typeof projectType !== 'string' || projectType.trim().length === 0) {
    throw new Error(
      `Template metadata file "${packageJsonEntry.sourcePath}" defines wpTypia.projectType, but it must be a non-empty string.`,
    );
  }

  return projectType;
}

/**
 * Read `wpTypia.projectType` from template metadata asynchronously.
 *
 * @param sourceDir Template source directory to inspect.
 * @returns The project type when present, otherwise `null`.
 */
export async function getTemplateProjectTypeAsync(
  sourceDir: string,
): Promise<string | null> {
  const packageJsonEntry = await readTemplatePackageJsonAsync(sourceDir);
  if (!packageJsonEntry) {
    return null;
  }

  const projectType = packageJsonEntry.packageJson.wpTypia?.projectType;
  if (projectType === undefined) {
    return null;
  }
  if (typeof projectType !== 'string' || projectType.trim().length === 0) {
    throw new Error(
      `Template metadata file "${packageJsonEntry.sourcePath}" defines wpTypia.projectType, but it must be a non-empty string.`,
    );
  }

  return projectType;
}

/**
 * Copy a wp-typia seed into a normalized temporary template directory.
 *
 * @param seed Seed source whose files should be normalized into a temp root.
 * @returns A cloned seed whose cleanup removes the temp root and original seed.
 */
export async function normalizeWpTypiaTemplateSeed(
  seed: SeedSource,
): Promise<SeedSource> {
  const { path: tempRoot, cleanup } = await createManagedTempRoot(
    'wp-typia-template-source-',
  );
  const normalizedDir = path.join(tempRoot, 'template');
  try {
    const isOfficialWorkspaceTemplate =
      await isOfficialWorkspaceTemplateSeedAsync(seed);
    await copyRawDirectory(seed.blockDir, normalizedDir, {
      filter: async (sourcePath, _targetPath, entry) => {
        const relativePath = path.relative(seed.blockDir, sourcePath);
        if (
          isOfficialWorkspaceTemplate &&
          entry.isFile() &&
          relativePath === 'CHANGELOG.md'
        ) {
          return false;
        }
        const mustacheVariantPath = path.join(
          path.dirname(sourcePath),
          `${entry.name}.mustache`,
        );
        return !(
          entry.isFile() &&
          (entry.name === 'package.json' || entry.name === 'README.md') &&
          (await pathExists(mustacheVariantPath))
        );
      },
    });
    if (seed.assetsDir && (await pathExists(seed.assetsDir))) {
      await fsp.cp(seed.assetsDir, path.join(normalizedDir, 'assets'), {
        recursive: true,
        force: true,
      });
    }
  } catch (error) {
    await Promise.allSettled([cleanup(), seed.cleanup?.()]);
    throw error;
  }

  return {
    blockDir: normalizedDir,
    cleanup: async () => cleanupSeedRootPair(cleanup, seed.cleanup),
    rootDir: normalizedDir,
    selectedVariant: seed.selectedVariant,
    warnings: seed.warnings,
  };
}

type AtomicValue = string | number | boolean;

function isAtomicValue(value: unknown): value is AtomicValue {
  return (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  );
}

function renderTypeScriptLiteral(value: unknown): string {
  if (typeof value === 'string') {
    return quoteTypeScriptString(value);
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }

  return 'undefined';
}

/**
 * `block.json` attribute keys that survive a wp-typia sync. Sync rewrites the
 * whole `attributes` object from `types.ts`, so any other key is dropped.
 */
const SYNCABLE_ATTRIBUTE_KEYS = new Set([
  'default',
  'enum',
  'selector',
  'source',
  'type',
]);

/** `source` values that `types.ts` can declare with `tags.Source`. */
const SYNCABLE_ATTRIBUTE_SOURCES = new Set(['html', 'rich-text', 'text']);

const SYNCABLE_ATTRIBUTE_TYPES = new Set([
  'array',
  'boolean',
  'integer',
  'number',
  'object',
  'string',
]);

function getAtomicArrayElementType(
  values: readonly unknown[],
): 'boolean' | 'number' | 'string' | null {
  const types = new Set(values.map((value) => typeof value));
  if (types.size !== 1) {
    return null;
  }
  const [type] = types;
  return type === 'string' || type === 'number' || type === 'boolean'
    ? type
    : null;
}

/** The range `tags.Type<'int32'>` accepts, and the PHP validator enforces. */
function isInt32(value: unknown): boolean {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= -2147483648 &&
    value <= 2147483647
  );
}

/** The JavaScript type each `block.json` atomic `type` holds. */
const ATOMIC_ATTRIBUTE_VALUE_TYPES: Record<string, string> = {
  boolean: 'boolean',
  integer: 'number',
  number: 'number',
  string: 'string',
};

/**
 * List the attributes of a `block.json` file that a generated `types.ts`
 * cannot declare, so that a wp-typia sync would change or drop them.
 *
 * @param blockJson Parsed block metadata.
 * @returns One message per attribute that sync cannot keep as it is.
 */
export function findUnsyncableBlockAttributes(
  blockJson: Record<string, unknown>,
): string[] {
  const attributes = (blockJson.attributes ?? {}) as Record<string, unknown>;
  const problems: string[] = [];

  for (const [name, rawAttribute] of Object.entries(attributes)) {
    if (
      typeof rawAttribute !== 'object' ||
      rawAttribute === null ||
      Array.isArray(rawAttribute)
    ) {
      problems.push(`\`${name}\` is not an attribute definition object`);
      continue;
    }
    const attribute = rawAttribute as Record<string, unknown>;
    const reasons: string[] = [];
    const extraKeys = Object.keys(attribute).filter(
      (key) => !SYNCABLE_ATTRIBUTE_KEYS.has(key),
    );
    if (extraKeys.length > 0) {
      reasons.push(`uses ${extraKeys.map((key) => `\`${key}\``).join(', ')}`);
    }
    if (
      attribute.source !== undefined &&
      !SYNCABLE_ATTRIBUTE_SOURCES.has(String(attribute.source))
    ) {
      reasons.push(`uses \`source: ${JSON.stringify(attribute.source)}\``);
    }
    // types.ts declares an enum as a union of literals, which the parser
    // accepts only when every value has one atomic type, the type the
    // attribute declares, if any.
    const enumValueType =
      Array.isArray(attribute.enum) && attribute.enum.length > 0
        ? getAtomicArrayElementType(attribute.enum)
        : null;
    if (attribute.enum !== undefined) {
      const expectedValueType =
        typeof attribute.type === 'string'
          ? ATOMIC_ATTRIBUTE_VALUE_TYPES[attribute.type]
          : undefined;
      if (
        enumValueType === null ||
        (attribute.type !== undefined && enumValueType !== expectedValueType)
      ) {
        reasons.push(
          attribute.type === undefined
            ? 'has an `enum` whose values are not all strings, all numbers or all booleans'
            : `has an \`enum\` whose values are not all ${attribute.type} values`,
        );
      } else if (
        attribute.type === 'integer' &&
        !(attribute.enum as unknown[]).every(isInt32)
      ) {
        reasons.push('has an `enum` with values that are not 32-bit integers');
      }
    }
    // An attribute may declare only `enum`. Sync adds its `type`.
    const enumOnly = attribute.type === undefined && enumValueType !== null;
    if (
      !enumOnly &&
      (typeof attribute.type !== 'string' ||
        !SYNCABLE_ATTRIBUTE_TYPES.has(attribute.type))
    ) {
      reasons.push(
        attribute.type === undefined
          ? 'has no `type`'
          : `uses \`type: ${JSON.stringify(attribute.type)}\``,
      );
    }
    if (attribute.default !== undefined && !isAtomicValue(attribute.default)) {
      const atomicArray =
        Array.isArray(attribute.default) &&
        (attribute.default.length === 0 ||
          getAtomicArrayElementType(attribute.default) !== null);
      if (!atomicArray) {
        reasons.push(
          Array.isArray(attribute.default)
            ? 'has an array default whose items are not all strings, all numbers or all booleans'
            : 'has an object default',
        );
      }
    }
    // types.ts keeps an integer as `number & tags.Type<'int32'>`, and the
    // generated PHP validator then rejects a default outside that range.
    if (
      attribute.type === 'integer' &&
      attribute.default !== undefined &&
      !isInt32(attribute.default)
    ) {
      reasons.push('has a default that is not a 32-bit integer');
    }
    if (reasons.length > 0) {
      problems.push(`\`${name}\` ${reasons.join('; ')}`);
    }
  }

  return problems;
}

function renderTagsForAttribute(attribute: Record<string, unknown>): string[] {
  const tags: string[] = [];
  // A remote template is not checked by findUnsyncableBlockAttributes, so an
  // integer whose default or enum values do not fit int32 stays a plain
  // number rather than getting a type its own values break.
  if (
    attribute.type === 'integer' &&
    (attribute.default === undefined || isInt32(attribute.default)) &&
    (!Array.isArray(attribute.enum) || attribute.enum.every(isInt32))
  ) {
    tags.push(`tags.Type<'int32'>`);
  }
  if (isAtomicValue(attribute.default)) {
    tags.push(`tags.Default<${renderTypeScriptLiteral(attribute.default)}>`);
  } else if (
    Array.isArray(attribute.default) &&
    attribute.default.every(isAtomicValue)
  ) {
    tags.push(
      `tags.Default<[${attribute.default
        .map((item) => renderTypeScriptLiteral(item))
        .join(', ')}]>`,
    );
  }
  if (
    typeof attribute.source === 'string' &&
    SYNCABLE_ATTRIBUTE_SOURCES.has(attribute.source)
  ) {
    tags.push(`tags.Source<${quoteTypeScriptString(attribute.source)}>`);
  }
  if (typeof attribute.selector === 'string') {
    tags.push(`tags.Selector<${quoteTypeScriptString(attribute.selector)}>`);
  }
  return tags;
}

function renderArrayBaseType(attribute: Record<string, unknown>): string {
  const elementType = Array.isArray(attribute.default)
    ? getAtomicArrayElementType(attribute.default)
    : null;
  if (elementType) {
    return `${elementType}[]`;
  }
  // An empty or missing default says nothing about the items. Lists of
  // objects are the common case for block attributes.
  return 'Array<Record<string, unknown>>';
}

function renderAttributeBaseType(
  attributeName: string,
  attribute: Record<string, unknown>,
): string {
  if (Array.isArray(attribute.enum) && attribute.enum.length > 0) {
    return attribute.enum
      .map((item) => renderTypeScriptLiteral(item))
      .join(' | ');
  }

  switch (attribute.type) {
    case 'string':
      return 'string';
    case 'number':
    case 'integer':
      return 'number';
    case 'boolean':
      return 'boolean';
    case 'array':
      return renderArrayBaseType(attribute);
    case 'object':
      return 'Record<string, unknown>';
    default:
      if (
        typeof attributeName === 'string' &&
        attributeName.toLowerCase().includes('class')
      ) {
        return 'string';
      }
      return 'unknown';
  }
}

function buildRemoteTypesSource(
  blockJson: Record<string, unknown>,
  context: TemplateVariableContext,
): string {
  return buildBlockAttributesTypesSource(
    blockJson,
    `${context.pascalCase}Attributes`,
  );
}

/**
 * Build a `types.ts` source that declares the attributes of a `block.json`
 * file as one TypeScript interface. Use `findUnsyncableBlockAttributes` first
 * when sync must reproduce the attributes exactly.
 *
 * @param blockJson Parsed block metadata whose `attributes` are declared.
 * @param interfaceName Name of the exported attributes interface.
 * @returns TypeScript source for the attributes interface.
 */
export function buildBlockAttributesTypesSource(
  blockJson: Record<string, unknown>,
  interfaceName: string,
): string {
  const attributes = (blockJson.attributes ?? {}) as Record<
    string,
    Record<string, unknown>
  >;
  const propertyLines: string[] = [];
  let usesTags = false;

  for (const [name, attribute] of Object.entries(attributes)) {
    const baseType = renderAttributeBaseType(name, attribute);
    const tagList = renderTagsForAttribute(attribute);
    usesTags ||= tagList.length > 0;
    const baseTypeWithGrouping =
      tagList.length > 0 && baseType.includes(' | ')
        ? `(${baseType})`
        : baseType;
    const renderedType = [baseTypeWithGrouping, ...tagList].join(' & ');
    propertyLines.push(
      `  ${renderTypeScriptPropertyKey(name)}?: ${renderedType};`,
    );
  }

  return [
    // wp-typia's tags add Source and Selector to the typia tags.
    ...(usesTags
      ? ["import type { tags } from '@wp-typia/block-runtime/typia-tags';", '']
      : []),
    `export interface ${interfaceName} {`,
    ...propertyLines,
    '}',
    '',
  ].join('\n');
}

function buildRemoteBlockJsonTemplate(
  blockJson: Record<string, unknown>,
): string {
  const merged: Record<string, unknown> = {
    ...blockJson,
    description: '{{description}}',
    name: '{{namespace}}/{{slug}}',
    textdomain: '{{textDomain}}',
    title: '{{title}}',
  };

  if (!Array.isArray(merged.keywords) || merged.keywords.length === 0) {
    merged.keywords = ['{{keyword}}', 'typia', 'block'];
  }

  return `${JSON.stringify(merged, null, '\t')}\n`;
}

function escapeRegExpSource(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Returns the block's class name the way WordPress derives it from
 * `namespace/name`: `wp-block-namespace-name`, or `wp-block-name` for `core`.
 */
function getBlockClassName(blockName: string): string | null {
  const [namespace, name] = blockName.split('/');
  if (!namespace || !name) {
    return null;
  }
  return namespace === 'core'
    ? `wp-block-${name}`
    : `wp-block-${namespace}-${name}`;
}

const SOURCE_IDENTITY_EXTENSIONS = new Set([
  '.css',
  '.js',
  '.jsx',
  '.php',
  '.scss',
  '.ts',
  '.tsx',
]);

/**
 * Replaces the source block's identity in copied seed files with the scaffold's
 * own, so the new project does not keep the text domain and block class of the
 * project it was made from.
 *
 * - A string literal that is exactly the source text domain, such as the
 *   domain argument of `__( 'Text', 'source-block' )`, becomes
 *   `{{textDomain}}`.
 * - The source block class, such as `.wp-block-create-block-source-block`,
 *   becomes `wp-block-{{namespace}}-{{slug}}`, which keeps a BEM suffix like
 *   `__inner`. A longer class such as `wp-block-create-block-source-block-x`
 *   names another block and is kept.
 */
async function rewriteSourceBlockIdentity(
  directory: string,
  blockJson: Record<string, unknown>,
): Promise<void> {
  const blockName = typeof blockJson.name === 'string' ? blockJson.name : '';
  const textDomain =
    typeof blockJson.textdomain === 'string' && blockJson.textdomain.length > 0
      ? blockJson.textdomain
      : null;
  const blockClassName = getBlockClassName(blockName);
  const textDomainPattern = textDomain
    ? new RegExp(`(['"])${escapeRegExpSource(textDomain)}\\1`, 'g')
    : null;
  // Only the whole class, or the class followed by a BEM `__element` or
  // `--modifier`, so that `wp-block-ns-name-extra`, another block's class,
  // stays as it is.
  const blockClassPattern = blockClassName
    ? new RegExp(
        `(?<![\\w-])${escapeRegExpSource(blockClassName)}(?=__|--|(?![\\w-]))`,
        'g',
      )
    : null;

  async function visit(currentPath: string): Promise<void> {
    const stats = await fsp.stat(currentPath);
    if (stats.isDirectory()) {
      for (const entry of await fsp.readdir(currentPath)) {
        await visit(path.join(currentPath, entry));
      }
      return;
    }
    if (!SOURCE_IDENTITY_EXTENSIONS.has(path.extname(currentPath))) {
      return;
    }

    const content = await fsp.readFile(currentPath, 'utf8');
    let next = content;
    if (textDomainPattern) {
      next = next.replace(textDomainPattern, '$1{{textDomain}}$1');
    }
    if (blockClassPattern) {
      next = next.replace(blockClassPattern, 'wp-block-{{namespace}}-{{slug}}');
    }
    if (next !== content) {
      await fsp.writeFile(currentPath, next, 'utf8');
    }
  }

  await visit(directory);
}

async function rewriteBlockJsonImports(directory: string): Promise<void> {
  const textExtensions = new Set(['.js', '.jsx', '.ts', '.tsx']);
  const targetBlockJsonPath = path.join(directory, 'block.json');

  async function visit(currentPath: string): Promise<void> {
    const stats = await fsp.stat(currentPath);
    if (stats.isDirectory()) {
      const entries = await fsp.readdir(currentPath);
      for (const entry of entries) {
        await visit(path.join(currentPath, entry));
      }
      return;
    }

    if (!textExtensions.has(path.extname(currentPath))) {
      return;
    }

    const content = await fsp.readFile(currentPath, 'utf8');
    const relativeSpecifier = path
      .relative(path.dirname(currentPath), targetBlockJsonPath)
      .replace(/\\/g, '/');
    const normalizedSpecifier = relativeSpecifier.startsWith('.')
      ? relativeSpecifier
      : `./${relativeSpecifier}`;
    const next = content.replace(
      /(['"])\.{1,2}\/[^'"]*block\.json\1/g,
      `$1${normalizedSpecifier}$1`,
    );
    if (next !== content) {
      await fsp.writeFile(currentPath, next, 'utf8');
    }
  }

  await visit(directory);
}

/**
 * The first `@wordpress/blocks` release whose types accept
 * `registerBlockType( metadata.name, { edit, save } )`, which
 * `@wordpress/create-block --typescript` writes.
 */
const PARTIAL_BLOCK_SETTINGS_BLOCKS_VERSION = '^17.3.0';

async function usesRegisterBlockTypeInTypeScript(
  directory: string,
): Promise<boolean> {
  for (const entry of await fsp.readdir(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (await usesRegisterBlockTypeInTypeScript(entryPath)) {
        return true;
      }
    } else if (
      entry.isFile() &&
      /\.tsx?$/u.test(entry.name) &&
      /\bregisterBlockType\s*\(/u.test(await fsp.readFile(entryPath, 'utf8'))
    ) {
      return true;
    }
  }
  return false;
}

async function patchRemotePackageJson(
  templateDir: string,
  needsInteractivity: boolean,
  needsPartialBlockSettings: boolean,
): Promise<void> {
  const packageJsonPath = path.join(templateDir, 'package.json.mustache');
  const packageJson = await readJsonFile<{
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
    wpTypiaTemplate?: string;
  }>(packageJsonPath, {
    context: 'remote package template manifest',
  });
  // Imported blocks own their editor files. Keep the layout without recording
  // a local path, remote URL or npm locator in the generated package.
  packageJson.wpTypiaTemplate = 'create-block-subset';
  const existingDependencies = { ...(packageJson.dependencies ?? {}) };
  const existingDevDependencies = { ...(packageJson.devDependencies ?? {}) };

  delete existingDependencies['@wp-typia/project-tools'];
  delete existingDevDependencies['@wp-typia/project-tools'];

  packageJson.devDependencies = {
    '@wp-typia/block-runtime': '{{blockRuntimePackageVersion}}',
    '@wp-typia/block-types': '{{blockTypesPackageVersion}}',
    ...existingDevDependencies,
  };
  if (needsPartialBlockSettings) {
    for (const dependencies of [
      existingDependencies,
      packageJson.devDependencies,
    ]) {
      if (dependencies['@wordpress/blocks'] !== undefined) {
        dependencies['@wordpress/blocks'] =
          PARTIAL_BLOCK_SETTINGS_BLOCKS_VERSION;
      }
    }
  }

  if (needsInteractivity) {
    packageJson.dependencies = {
      ...existingDependencies,
      '@wordpress/interactivity': '^6.29.0',
    };
  } else if (Object.keys(existingDependencies).length > 0) {
    packageJson.dependencies = existingDependencies;
  } else {
    delete packageJson.dependencies;
  }

  await fsp.writeFile(
    packageJsonPath,
    `${JSON.stringify(packageJson, null, 2)}\n`,
    'utf8',
  );
}

async function getSeedSourceRoot(blockDir: string): Promise<string> {
  return (await pathExists(path.join(blockDir, 'src')))
    ? path.join(blockDir, 'src')
    : blockDir;
}

async function findSeedRenderPhp(seed: SeedSource): Promise<string | null> {
  for (const candidate of [
    path.join(seed.blockDir, 'render.php'),
    path.join(seed.rootDir, 'render.php'),
  ]) {
    if (await pathExists(candidate)) {
      return candidate;
    }
  }
  return null;
}

async function removeSeedEntryConflicts(templateDir: string): Promise<void> {
  for (const filename of [
    'block.json',
    'block.json.mustache',
    'edit.js',
    'edit.jsx',
    'edit.ts',
    'edit.tsx',
    'edit.tsx.mustache',
    'hooks.ts',
    'hooks.ts.mustache',
    'index.js',
    'index.jsx',
    'index.ts',
    'index.tsx',
    'index.tsx.mustache',
    'save.js',
    'save.jsx',
    'save.ts',
    'save.tsx',
    'save.tsx.mustache',
    'style.css',
    'style.scss',
    'style.scss.mustache',
    'types.ts',
    'types.ts.mustache',
    'validators.ts',
    'validators.ts.mustache',
    'view.js',
    'view.jsx',
    'view.ts',
    'view.tsx',
  ]) {
    await fsp.rm(path.join(templateDir, 'src', filename), { force: true });
  }
}

/**
 * Convert a create-block subset seed into a normalized wp-typia template source.
 *
 * @param seed Seed source produced from a remote create-block subset.
 * @param context Template variable context used for generated artifacts.
 * @returns A normalized template source rooted in a temporary directory.
 */
export async function normalizeCreateBlockSubset(
  seed: SeedSource,
  context: TemplateVariableContext,
): Promise<ResolvedTemplateSource> {
  const { path: tempRoot, cleanup } = await createManagedTempRoot(
    'wp-typia-remote-template-',
  );
  try {
    const templateDir = path.join(tempRoot, 'template');
    const blockJson = await readRemoteBlockJsonAsync(seed.blockDir);
    const sourceRoot = await getSeedSourceRoot(seed.blockDir);

    await fsp.mkdir(templateDir, { recursive: true });
    for (const layerDir of getBuiltInTemplateLayerDirs('basic')) {
      if (!(await pathExists(layerDir))) {
        if (isOmittableBuiltInTemplateLayerDir('basic', layerDir)) {
          continue;
        }
        throw new Error(`Built-in template layer is missing: ${layerDir}`);
      }
      await fsp.cp(layerDir, templateDir, {
        recursive: true,
        force: true,
      });
    }
    await removeSeedEntryConflicts(templateDir);
    await fsp.cp(sourceRoot, path.join(templateDir, 'src'), {
      recursive: true,
      force: true,
    });

    await rewriteSourceBlockIdentity(path.join(templateDir, 'src'), blockJson);

    const remoteRenderPath = await findSeedRenderPhp(seed);
    if (remoteRenderPath) {
      const renderPath = path.join(templateDir, 'render.php');
      await fsp.copyFile(remoteRenderPath, renderPath);
      await rewriteSourceBlockIdentity(renderPath, blockJson);
    }

    if (seed.assetsDir && (await pathExists(seed.assetsDir))) {
      await fsp.cp(seed.assetsDir, path.join(templateDir, 'assets'), {
        recursive: true,
        force: true,
      });
    }

    await fsp.writeFile(
      path.join(templateDir, 'src', 'types.ts'),
      buildRemoteTypesSource(blockJson, context),
      'utf8',
    );
    await fsp.writeFile(
      path.join(templateDir, 'src', 'block.json'),
      buildRemoteBlockJsonTemplate(blockJson),
      'utf8',
    );
    await rewriteBlockJsonImports(path.join(templateDir, 'src'));

    const needsInteractivity =
      typeof blockJson.viewScriptModule === 'string' ||
      typeof blockJson.viewScript === 'string' ||
      (
        await Promise.all(
          [
            'view.js',
            'view.jsx',
            'view.ts',
            'view.tsx',
            'interactivity.js',
            'interactivity.ts',
          ].map((filename) =>
            pathExists(path.join(templateDir, 'src', filename)),
          ),
        )
      ).some(Boolean);

    await patchRemotePackageJson(
      templateDir,
      needsInteractivity,
      await usesRegisterBlockTypeInTypeScript(path.join(templateDir, 'src')),
    );

    return {
      id: 'remote:create-block-subset',
      defaultCategory: getDefaultCategoryFromBlockJson(blockJson),
      description:
        'A wp-typia scaffold normalized from a create-block subset source',
      features: [
        'Remote source',
        'create-block adapter',
        'Typia metadata pipeline',
      ],
      format: 'create-block-subset',
      selectedVariant: seed.selectedVariant ?? null,
      templateDir,
      warnings: seed.warnings ?? [],
      cleanup: async () => cleanupSeedRootPair(cleanup, seed.cleanup),
    };
  } catch (error) {
    await Promise.allSettled([cleanup(), seed.cleanup?.()]);
    throw error;
  }
}
