/// <reference path="./external-template-modules.d.ts" />

import fs from 'node:fs';
import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  assertExternalTemplateFileSize,
  getExternalTemplateConfigMaxBytes,
  withExternalTemplateTimeout,
} from './external-template-guards.js';
import { isPlainObject, type UnknownRecord } from '../shared/object-utils.js';
import {
  toPascalCase,
  toSegmentPascalCase,
  toSnakeCase,
} from '../shared/string-case.js';
import { createManagedTempRoot } from '../shared/temp-roots.js';
import { copyRawDirectory, copyRenderedDirectory } from './template-render.js';
import { pathExists } from '../shared/fs-async.js';
import type {
  ExternalTemplateConfig,
  SeedSource,
  TemplateVariableContext,
} from './template-source-contracts.js';

/**
 * Candidate filenames for official external template config entrypoints.
 */
export const EXTERNAL_TEMPLATE_ENTRY_CANDIDATES = [
  'index.js',
  'index.cjs',
  'index.mjs',
] as const;
export const EXTERNAL_TEMPLATE_TRUST_WARNING =
  'External template configs execute trusted JavaScript during scaffolding. Review the template source before using local paths, GitHub repos, or npm packages you do not already trust.';
const TEMPLATE_WARNING_MESSAGE =
  'wp-typia owns package/tooling/sync setup for generated projects, so this external template setting is ignored.';

function getTemplateWarning(key: string): string {
  return `Ignoring external template config key "${key}": ${TEMPLATE_WARNING_MESSAGE}`;
}

function resolveSourceSubpath(sourceDir: string, relativePath: string): string {
  const targetPath = path.resolve(sourceDir, relativePath);
  const relativeTarget = path.relative(sourceDir, targetPath);
  if (relativeTarget.startsWith('..') || path.isAbsolute(relativeTarget)) {
    throw new Error(
      `Template path "${relativePath}" must stay within ${sourceDir}.`,
    );
  }
  return targetPath;
}

/**
 * Search a source directory for the first supported external template entry.
 *
 * @deprecated Since 0.22.10. Use `findExternalTemplateEntry()` from async
 * template-source paths. Removal target: not currently scheduled; this sync
 * compatibility helper remains available until release notes announce a
 * versioned target.
 *
 * @param sourceDir Directory that may contain an external template config entry.
 * @returns The first matching entry path, or null when no supported entry exists.
 */
export function getExternalTemplateEntry(sourceDir: string): string | null {
  for (const filename of EXTERNAL_TEMPLATE_ENTRY_CANDIDATES) {
    const candidate = path.join(sourceDir, filename);
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return null;
}

/**
 * Search a source directory for a supported external template entry asynchronously.
 *
 * @param sourceDir Directory that may contain an external template config entry.
 * @returns The first matching entry path, or null when no supported entry exists.
 */
export async function findExternalTemplateEntry(
  sourceDir: string,
): Promise<string | null> {
  for (const filename of EXTERNAL_TEMPLATE_ENTRY_CANDIDATES) {
    const candidate = path.join(sourceDir, filename);
    if (await pathExists(candidate)) {
      return candidate;
    }
  }

  return null;
}

async function loadExternalTemplateConfig<
  TView extends UnknownRecord = TemplateVariableContext,
>(
  sourceDir: string,
): Promise<{
  config: ExternalTemplateConfig<TView>;
  warnings: string[];
}> {
  const entryPath = await findExternalTemplateEntry(sourceDir);
  if (!entryPath) {
    throw new Error(`No external template config entry found in ${sourceDir}.`);
  }

  assertExternalTemplateFileSize(entryPath, {
    label: `External template config "${entryPath}"`,
    maxBytes: getExternalTemplateConfigMaxBytes(),
  });
  const entryStats = await fsp.stat(entryPath);
  const moduleUrl = `${pathToFileURL(entryPath).href}?mtime=${entryStats.mtimeMs}`;
  const loadedModule = (await withExternalTemplateTimeout(
    `loading external template config "${entryPath}"`,
    () => import(moduleUrl),
  )) as Record<string, unknown>;
  const loadedConfig = loadedModule.default ?? loadedModule;
  if (!isPlainObject(loadedConfig)) {
    throw new Error(
      `External template config must export an object: ${entryPath}`,
    );
  }

  const warnings: string[] = [EXTERNAL_TEMPLATE_TRUST_WARNING];
  for (const ignoredKey of [
    'wpScripts',
    'wpEnv',
    'customScripts',
    'npmDependencies',
    'npmDevDependencies',
    'customPackageJSON',
    'pluginReadme',
    'pluginHeader',
  ]) {
    if (ignoredKey in loadedConfig) {
      warnings.push(getTemplateWarning(ignoredKey));
    }
  }

  return {
    config: loadedConfig as ExternalTemplateConfig<TView>,
    warnings,
  };
}

/**
 * Block metadata defaults that `@wordpress/create-block` applies before it
 * writes `block.json` for a template without one.
 */
const CREATE_BLOCK_BLOCK_JSON_DEFAULTS = {
  $schema: 'https://schemas.wp.org/trunk/block.json',
  apiVersion: 3,
  version: '0.1.0',
  category: 'widgets',
  editorScript: 'file:./index.js',
  editorStyle: 'file:./index.css',
  style: 'file:./style-index.css',
} as const;

/**
 * Template values that `@wordpress/create-block` copies into `block.json`, in
 * the order it writes them. `name` and `icon` come from other values.
 */
const CREATE_BLOCK_BLOCK_JSON_KEYS = [
  'version',
  'title',
  'category',
  'icon',
  'description',
  'example',
  'attributes',
  'supports',
  'textdomain',
  'editorScript',
  'editorStyle',
  'style',
  'viewStyle',
  'render',
  'viewScriptModule',
  'viewScript',
] as const;

function getVariantFlagName(variantName: string): string {
  return `is${toSegmentPascalCase(variantName)}Variant`;
}

function getVariantKeys<TView extends UnknownRecord>(
  config: ExternalTemplateConfig<TView>,
): string[] {
  return isPlainObject(config.variants) ? Object.keys(config.variants) : [];
}

function getVariantConfig<TView extends UnknownRecord>(
  config: ExternalTemplateConfig<TView>,
  requestedVariant?: string,
): {
  selectedVariant: string | null;
  variantConfig: Partial<TView>;
} {
  const variantKeys = getVariantKeys(config);
  if (variantKeys.length === 0) {
    if (requestedVariant) {
      throw new Error(
        `Variant "${requestedVariant}" was requested, but the external template does not define any variants.`,
      );
    }

    return {
      selectedVariant: null,
      variantConfig: {},
    };
  }

  const selectedVariant = requestedVariant ?? variantKeys[0];
  if (!selectedVariant || !isPlainObject(config.variants?.[selectedVariant])) {
    throw new Error(
      `Unknown template variant "${requestedVariant}". Expected one of: ${variantKeys.join(', ')}`,
    );
  }

  return {
    selectedVariant,
    variantConfig: config.variants?.[selectedVariant] ?? {},
  };
}

function extractVariantRenderValues<TView extends UnknownRecord>(
  variantConfig: Partial<TView>,
): Partial<TView> {
  const values = { ...variantConfig };
  delete values.assetsPath;
  delete values.blockTemplatesPath;
  delete values.folderName;
  delete values.pluginTemplatesPath;
  delete values.transformer;
  return values;
}

function resolveConfiguredTemplatePath<TView extends UnknownRecord>(
  config: ExternalTemplateConfig<TView>,
  variantConfig: Partial<TView>,
): {
  folderName: string;
  formatHint: 'create-block-subset' | 'wp-typia';
  templatePath: string;
} {
  const variantPluginTemplatesPath =
    typeof variantConfig.pluginTemplatesPath === 'string'
      ? variantConfig.pluginTemplatesPath
      : null;
  const variantBlockTemplatesPath =
    typeof variantConfig.blockTemplatesPath === 'string'
      ? variantConfig.blockTemplatesPath
      : null;
  const configBlockTemplatesPath =
    typeof config.blockTemplatesPath === 'string'
      ? config.blockTemplatesPath
      : null;
  const configPluginTemplatesPath =
    typeof config.pluginTemplatesPath === 'string'
      ? config.pluginTemplatesPath
      : null;

  const templatePath =
    variantPluginTemplatesPath ??
    variantBlockTemplatesPath ??
    configBlockTemplatesPath ??
    configPluginTemplatesPath;
  if (!templatePath) {
    throw new Error(
      'External template config must define blockTemplatesPath or pluginTemplatesPath.',
    );
  }

  const configuredFolderName =
    (typeof variantConfig.folderName === 'string'
      ? variantConfig.folderName
      : config.folderName) ?? null;

  return {
    folderName: configuredFolderName || '.',
    formatHint:
      templatePath === variantPluginTemplatesPath ||
      templatePath === configPluginTemplatesPath
        ? 'wp-typia'
        : 'create-block-subset',
    templatePath,
  };
}

function templateOptsInToTypeScript<TView extends UnknownRecord>(
  config: ExternalTemplateConfig<TView>,
  variantConfig: Partial<TView>,
): boolean {
  return (
    (isPlainObject(config.defaultValues) &&
      config.defaultValues.typescript !== undefined) ||
    variantConfig.typescript !== undefined
  );
}

/**
 * Add the values that `@wordpress/create-block` derives for its templates, so
 * external templates that use them render the same file names and content.
 */
function addCreateBlockDerivedValues(
  view: TemplateVariableContext,
): TemplateVariableContext {
  const namespace = typeof view.namespace === 'string' ? view.namespace : '';
  const slug = typeof view.slug === 'string' ? view.slug : '';
  const typescript = Boolean(view.typescript);
  return {
    ...view,
    jsExt: typescript ? 'ts' : 'js',
    jsxExt: typescript ? 'tsx' : 'jsx',
    namespacePascalCase: toPascalCase(namespace),
    namespaceSnakeCase: toSnakeCase(namespace),
    slugPascalCase: toPascalCase(slug),
    slugSnakeCase: toSnakeCase(slug),
    typescript,
  };
}

async function buildExternalTemplateView(
  context: TemplateVariableContext,
  config: ExternalTemplateConfig<TemplateVariableContext>,
  selectedVariant: string | null,
  variantConfig: Partial<TemplateVariableContext>,
): Promise<TemplateVariableContext> {
  const mergedView: TemplateVariableContext = {
    ...(config.defaultValues ?? {}),
    ...extractVariantRenderValues(variantConfig),
    ...context,
    // create-block templates spell the text domain in lowercase.
    textdomain: context.textDomain,
  };

  // wp-typia projects are TypeScript, so a template that supports the
  // create-block `--typescript` option always renders its TypeScript files.
  if (templateOptsInToTypeScript(config, variantConfig)) {
    mergedView.typescript = true;
  }

  if (selectedVariant) {
    mergedView.variant = selectedVariant;
    mergedView[getVariantFlagName(selectedVariant)] = true;
  }

  const transformer = config.transformer;
  if (!transformer) {
    return addCreateBlockDerivedValues(mergedView);
  }

  const transformed = await withExternalTemplateTimeout(
    `running external template transformer for "${context.slug}"`,
    () => Promise.resolve(transformer(mergedView)),
  );
  if (!isPlainObject(transformed)) {
    throw new Error(
      'External template transformer(view) must return an object.',
    );
  }

  return addCreateBlockDerivedValues({
    ...mergedView,
    ...transformed,
  });
}

/**
 * Build the `block.json` that `@wordpress/create-block` writes from template
 * values. Official create-block templates do not ship a `block.json` file.
 */
export function buildCreateBlockBlockJson(
  view: UnknownRecord,
): Record<string, unknown> {
  const values: UnknownRecord = {
    ...CREATE_BLOCK_BLOCK_JSON_DEFAULTS,
    ...view,
    icon: view.dashicon,
  };
  const customBlockJson = isPlainObject(view.customBlockJSON)
    ? view.customBlockJSON
    : {};
  const entries: Array<[string, unknown]> = [
    ['$schema', values.$schema],
    ['apiVersion', values.apiVersion],
    ['name', `${String(view.namespace)}/${String(view.slug)}`],
    ...CREATE_BLOCK_BLOCK_JSON_KEYS.map(
      (key): [string, unknown] => [key, values[key]],
    ),
    ...Object.entries(customBlockJson),
  ];

  // Like create-block, drop empty values such as an unset `render`.
  return Object.fromEntries(entries.filter(([, value]) => Boolean(value)));
}

async function hasRenderedBlockJson(blockDir: string): Promise<boolean> {
  for (const candidate of [
    path.join(blockDir, 'block.json'),
    path.join(blockDir, 'src', 'block.json'),
  ]) {
    if (await pathExists(candidate)) {
      return true;
    }
  }
  return false;
}

/**
 * Load an official external template config and render its seed.
 *
 * @param sourceDir Source directory that contains the external template config.
 * @param context Template render context used for the selected variant.
 * @param requestedVariant Optional explicit variant override.
 * @returns A rendered temporary seed directory with optional assets and cleanup.
 */
export async function renderCreateBlockExternalTemplate(
  sourceDir: string,
  context: TemplateVariableContext,
  requestedVariant?: string,
): Promise<SeedSource> {
  const { config, warnings } = await loadExternalTemplateConfig(sourceDir);
  const { selectedVariant, variantConfig } = getVariantConfig(
    config,
    requestedVariant,
  );

  const { folderName, formatHint, templatePath } = resolveConfiguredTemplatePath(
    config,
    variantConfig,
  );

  const { path: tempRoot, cleanup } = await createManagedTempRoot(
    'wp-typia-create-block-external-',
  );

  try {
    const renderedRoot = path.join(tempRoot, 'rendered');
    const blockDir = resolveSourceSubpath(
      renderedRoot,
      folderName.replace(/\$slug/g, context.slug),
    );
    const view = await buildExternalTemplateView(
      context,
      config,
      selectedVariant,
      variantConfig,
    );
    const blockTemplateDir = resolveSourceSubpath(sourceDir, templatePath);
    await copyRenderedDirectory(blockTemplateDir, blockDir, view, {
      filter: async (sourcePath, _destinationPath, entry) => {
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
      skipEmptyRenderedTemplates: formatHint === 'create-block-subset',
    });

    if (
      formatHint === 'create-block-subset' &&
      !(await hasRenderedBlockJson(blockDir))
    ) {
      await fsp.mkdir(blockDir, { recursive: true });
      await fsp.writeFile(
        path.join(blockDir, 'block.json'),
        `${JSON.stringify(buildCreateBlockBlockJson(view), null, '\t')}\n`,
        'utf8',
      );
    }

    const assetsPath =
      typeof variantConfig.assetsPath === 'string'
        ? variantConfig.assetsPath
        : config.assetsPath;
    if (typeof assetsPath === 'string' && assetsPath.trim().length > 0) {
      await copyRawDirectory(
        resolveSourceSubpath(sourceDir, assetsPath),
        path.join(tempRoot, 'assets'),
      );
    }

    const assetsDir = path.join(tempRoot, 'assets');
    return {
      assetsDir: (await pathExists(assetsDir)) ? assetsDir : undefined,
      blockDir,
      cleanup,
      formatHint,
      rootDir: tempRoot,
      selectedVariant,
      warnings,
    };
  } catch (error) {
    await cleanup();
    throw error;
  }
}
