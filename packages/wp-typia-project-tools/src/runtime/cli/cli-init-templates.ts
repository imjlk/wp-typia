import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { quoteTsString } from '../add/cli-add-shared.js';
import { discoverMigrationInitLayout } from '../migration/migration-project.js';
import {
  findManagedWordPressSourcePaths,
  hasWordPressTtscLintConfigSource,
  TTSC_LINT_CONFIG_FILENAMES,
} from '../shared/ttsc-lint-config.js';
import {
  inspectWordPressLintScopes,
  lintScopeIssue,
} from '../shared/ttsc-lint-scopes.js';
import {
  SHARED_BASE_TEMPLATE_ROOT,
  SHARED_PERSISTENCE_TEMPLATE_ROOT,
} from '../templates/template-registry.js';
import {
  CLI_DIAGNOSTIC_CODES,
  createCliDiagnosticCodeError,
} from './cli-diagnostics.js';
import { upgradeGeneratedLintSource } from './cli-init-lint-signatures.js';
import type {
  ProjectPackageJson,
  RetrofitInitBlockTarget,
} from './cli-init-types.js';
import { updateWorkspaceInventorySource } from '../workspace/workspace-inventory.js';

const PREVIOUS_MANAGED_TSCONFIG = {
  compilerOptions: {
    target: 'ES2020',
    module: 'ESNext',
    lib: ['ES2020', 'DOM', 'DOM.Iterable'],
    jsx: 'react-jsx',
    strict: true,
    esModuleInterop: true,
    allowSyntheticDefaultImports: true,
    skipLibCheck: true,
    forceConsistentCasingInFileNames: true,
    moduleResolution: 'bundler',
    resolveJsonModule: true,
    isolatedModules: true,
    noEmit: true,
    rootDir: '.',
    types: ['node', 'wordpress__block-editor', 'wordpress__blocks'],
  },
  include: ['src/**/*', 'scripts/**/*'],
  exclude: ['node_modules', 'build'],
};

function normalizeLineEndings(source: string): string {
  return source.replace(/\r\n/gu, '\n');
}

export function getManagedLintConfigOutputFilename(
  existingLintConfigPath: string | null,
  previousManagedLintConfig: boolean,
): string {
  if (previousManagedLintConfig && existingLintConfigPath) {
    const basename = path.basename(existingLintConfigPath);
    if (/\.mts$/u.test(basename)) {
      return basename;
    }
  }
  return 'lint.config.mts';
}

export function findManagedLintConfigOutputConflict(
  projectDir: string,
  existingLintConfigPath: string | null,
  previousManagedLintConfig: boolean,
): string | null {
  if (existingLintConfigPath && !previousManagedLintConfig) {
    return null;
  }
  const { conflict } = inspectWordPressLintScopes(projectDir);
  if (conflict) return path.join(projectDir, conflict);
  if (!existingLintConfigPath) return null;
  const outputPath = path.join(
    projectDir,
    getManagedLintConfigOutputFilename(
      existingLintConfigPath,
      previousManagedLintConfig,
    ),
  );
  return path.resolve(outputPath) !== path.resolve(existingLintConfigPath) &&
    fs.lstatSync(outputPath, { throwIfNoEntry: false })
    ? outputPath
    : null;
}

/** Find the first ttsc lint config using the shared discovery precedence. */
export function findTtscLintConfigPath(projectDir: string): string | null {
  for (const filename of TTSC_LINT_CONFIG_FILENAMES) {
    const configPath = path.join(projectDir, filename);
    // A dangling link still reserves a project-owned destination.
    if (fs.lstatSync(configPath, { throwIfNoEntry: false })) {
      return configPath;
    }
  }

  return null;
}

/**
 * Check whether a readable config enables the WordPress preset for a project.
 */
export function hasWordPressTtscLintConfig(
  configPath: string | null,
  expectedTextDomain: string,
): boolean {
  if (!configPath) {
    return false;
  }

  let source: string;
  try {
    source = fs.readFileSync(configPath, 'utf8');
  } catch {
    return false;
  }
  let packageModuleType: 'commonjs' | 'module' = 'commonjs';
  let packageDirectory = path.dirname(configPath);
  while (true) {
    const packageJsonPath = path.join(packageDirectory, 'package.json');
    if (fs.existsSync(packageJsonPath)) {
      try {
        const packageJson = JSON.parse(
          fs.readFileSync(packageJsonPath, 'utf8'),
        ) as {
          type?: unknown;
        };
        packageModuleType =
          packageJson.type === 'module' ? 'module' : 'commonjs';
      } catch {
        return false;
      }
      break;
    }
    const parentDirectory = path.dirname(packageDirectory);
    if (parentDirectory === packageDirectory) {
      break;
    }
    packageDirectory = parentDirectory;
  }
  return hasWordPressTtscLintConfigSource(
    source,
    expectedTextDomain,
    path.basename(configPath),
    packageModuleType,
    findManagedWordPressSourcePaths(path.dirname(configPath)),
    inspectWordPressLintScopes(path.dirname(configPath)).verifiedEntries,
  );
}

/** Build the canonical WordPress-aware lint config for an existing workspace. */
export function buildWordPressTtscLintConfigSource(
  textDomain: string,
): string {
  const templatePath = path.join(
    SHARED_BASE_TEMPLATE_ROOT,
    'lint.config.mts.mustache',
  );
  const source = fs.readFileSync(templatePath, 'utf8');
  const placeholder = "'{{textDomain}}'";
  if (source.split(placeholder).length !== 2) {
    throw new Error(
      `${templatePath} must contain exactly one quoted textDomain placeholder.`,
    );
  }
  const rendered = source.replace(placeholder, () => quoteTsString(textDomain));
  if (/\{\{|\}\}/u.test(rendered)) {
    throw new Error(
      `${templatePath} must not contain unsupported Mustache placeholders.`,
    );
  }
  return rendered;
}

/** Recreate the exact WordPress lint config emitted by the previous template. */
export function buildPreviousManagedWordPressTtscLintConfigSource(
  textDomain: string,
): string {
  return `import type { ITtscLintConfig } from '@ttsc/lint';
import { configs } from '@wp-typia/ttsc-lint-plugin-wp';

export default {
  ...configs.recommended,
  ignores: ['build/**', 'node_modules/**'],
  format: {
    severity: 'error',
    printWidth: 80,
    tabWidth: 2,
    useTabs: false,
    semi: true,
    singleQuote: true,
    trailingComma: 'all',
    endOfLine: 'lf',
    sortImports: false,
    jsDoc: false,
  },
  rules: {
    ...configs.recommended.rules,
    'no-var': 'error',
    'prefer-const': 'error',
    eqeqeq: 'error',
    'wordpress/i18n-text-domain': [
      'error',
      { allowedTextDomain: ${quoteTsString(textDomain)} },
    ],
  },
} satisfies ITtscLintConfig;
`;
}

function readManagedLintConfigSource(configPath: string | null): string | null {
  if (!configPath || !/\.(?:c|m)?ts$/u.test(path.basename(configPath))) {
    return null;
  }
  try {
    const entry = fs.lstatSync(configPath);
    return entry.isFile() && entry.nlink === 1
      ? normalizeLineEndings(fs.readFileSync(configPath, 'utf8'))
      : null;
  } catch {
    return null;
  }
}

/** The scoped 0.8 template predates the opt-in migration rule. */
function scopedLintConfigBeforeConversions(textDomain: string): string {
  return buildWordPressTtscLintConfigSource(textDomain).replace(
    "    'wordpress/migration-conversions': 'error',\n",
    '',
  );
}

/** Check whether a lint config is the untouched preceding managed template. */
export function hasPreviousManagedWordPressTtscLintConfig(
  configPath: string | null,
  expectedTextDomain: string,
): boolean {
  const source = readManagedLintConfigSource(configPath);
  if (!configPath || !source) return false;
  const previous = buildPreviousManagedWordPressTtscLintConfigSource(
    expectedTextDomain,
  );
  // Reconstruct the previously shipped templates without matching
  // arbitrary configs that happen to import the same contributor.
  const unscoped = previous
    .replace('...configs.recommended,', '...configs.wpScriptsRecommended,')
    .replace("severity: 'error'", "severity: 'off'")
    .replace('    ...configs.recommended.rules,\n', '');
  if (source === previous || source === unscoped ||
    source === scopedLintConfigBeforeConversions(expectedTextDomain)) return true;
  return (
    source === buildWordPressTtscLintConfigSource(expectedTextDomain) &&
    lintScopeIssue(inspectWordPressLintScopes(path.dirname(configPath))) !== null
  );
}

/** Use the same file list for the preview and both apply paths. */
export function buildManagedWordPressLintFiles(
  projectDir: string,
  textDomain: string,
  existingLintConfigPath = findTtscLintConfigPath(projectDir),
  generated = false,
): Record<string, string> {
  const previous = hasPreviousManagedWordPressTtscLintConfig(
    existingLintConfigPath,
    textDomain,
  );
  const filename = getManagedLintConfigOutputFilename(
    existingLintConfigPath,
    previous,
  );
  const config = buildWordPressTtscLintConfigSource(textDomain);
  const current =
    existingLintConfigPath !== null &&
    path.basename(existingLintConfigPath) === filename &&
    readManagedLintConfigSource(existingLintConfigPath) === config;
  if (
    (existingLintConfigPath && !previous && !current) ||
    findManagedLintConfigOutputConflict(projectDir, existingLintConfigPath, previous)
  ) {
    return {};
  }
  const files: Record<string, string> = {
    ...(current ? {} : { [filename]: config }),
    ...inspectWordPressLintScopes(projectDir).missing,
  };
  // A pinned older migration command may regenerate legacy helpers even
  // when the project already has the scoped lint configuration.
  if (generated) {
    for (const file of findManagedWordPressSourcePaths(projectDir)) {
      const update = upgradeGeneratedLintSource(file, () => {
        const location = path.join(projectDir, file);
        if (hasUnsafeExistingParent(projectDir, location)) return null;
        const entry = fs.lstatSync(location);
        return entry.isFile() && entry.nlink === 1
          ? fs.readFileSync(location, 'utf8')
          : null;
      });
      if (update !== null) files[file] = update;
    }
  }
  return files;
}

/** Check whether tsconfig.json is the untouched preceding managed template. */
export function hasPreviousManagedTtsconfig(projectDir: string): boolean {
  const configPath = path.join(projectDir, 'tsconfig.json');
  try {
    if (!fs.lstatSync(configPath).isFile()) {
      return false;
    }
    const source = fs.readFileSync(configPath, 'utf8');
    return isDeepStrictEqual(JSON.parse(source), PREVIOUS_MANAGED_TSCONFIG);
  } catch {
    return false;
  }
}

/** Read the current managed tsconfig source used for a safe baseline upgrade. */
export function getCurrentManagedTtsconfigSource(): string {
  const templatePath = path.join(
    SHARED_BASE_TEMPLATE_ROOT,
    'tsconfig.json.mustache',
  );
  const source = fs.readFileSync(templatePath, 'utf8');
  if (/\{\{|\}\}/u.test(source)) {
    throw new Error(
      `${templatePath} must remain interpolation-free for managed upgrades.`,
    );
  }
  return source;
}

/**
 * Resolve a retrofit text domain from wpTypia metadata, block metadata,
 * package name, the first block slug, then the project directory name.
 * Conflicting block metadata fails closed until the project supplies one
 * explicit wpTypia text domain or aligns its block metadata.
 */
export function resolveRetrofitTextDomain(options: {
  blockTargets: readonly RetrofitInitBlockTarget[];
  generatedProject?: boolean;
  packageJson: ProjectPackageJson | null;
  projectDir: string;
}): string {
  const configuredTextDomainValue = options.packageJson?.wpTypia?.textDomain;
  const configuredTextDomain =
    typeof configuredTextDomainValue === 'string'
      ? configuredTextDomainValue.trim()
      : '';
  if (configuredTextDomain) {
    return configuredTextDomain;
  }

  const files = options.blockTargets.map((target) => target.blockJsonFile);
  if (!files.length && options.generatedProject) {
    // A generated attributes alias can block retrofit type inference even
    // though the editor and managed lint config already share a text domain.
    try {
      const layout = discoverMigrationInitLayout(options.projectDir);
      const blocks = layout.mode === 'multi' ? layout.blocks : [layout.block];
      files.push(...blocks.map((block) => block.blockJsonFile));
    } catch {
      // Custom layouts without readable block metadata use the package name.
    }
  }
  const blockTextDomains = new Set<string>();
  for (const file of files) {
    try {
      const blockJson = JSON.parse(
        fs.readFileSync(path.join(options.projectDir, file), 'utf8'),
      ) as { textdomain?: unknown };
      if (
        typeof blockJson.textdomain === 'string' &&
        blockJson.textdomain.trim().length > 0
      ) {
        blockTextDomains.add(blockJson.textdomain.trim());
      }
    } catch {
      // Layout discovery owns malformed block metadata diagnostics. Keep the
      // lint fallback deterministic if this helper is called independently.
    }
  }
  if (blockTextDomains.size > 1) {
    throw createCliDiagnosticCodeError(
      CLI_DIAGNOSTIC_CODES.INVALID_ARGUMENT,
      `Conflicting WordPress text domains in block metadata: ${[...blockTextDomains].sort().join(', ')}. Align the block.json textdomain values before running wp-typia init.`,
    );
  }
  const blockTextDomain = blockTextDomains.values().next().value;
  if (blockTextDomain) {
    return blockTextDomain;
  }

  const packageNameValue = options.packageJson?.name;
  const packageName =
    typeof packageNameValue === 'string' ? packageNameValue.trim() : '';
  if (packageName) {
    return packageName.includes('/')
      ? packageName.slice(packageName.lastIndexOf('/') + 1)
      : packageName;
  }

  return options.blockTargets[0]?.slug ?? path.basename(options.projectDir);
}

function buildRetrofitBlockConfigEntry(
	target: RetrofitInitBlockTarget,
): string {
  return [
		'\t{',
		`\t\tslug: ${quoteTsString(target.slug)},`,
		`\t\tattributeTypeName: ${quoteTsString(target.attributeTypeName)},`,
		`\t\tblockJsonFile: ${quoteTsString(target.blockJsonFile)},`,
		`\t\tmanifestFile: ${quoteTsString(target.manifestFile)},`,
		`\t\ttypesFile: ${quoteTsString(target.typesFile)},`,
		'\t},',
	].join('\n');
}

/**
 * Generate the `scripts/block-config.ts` source for retrofit block targets.
 *
 * @param targets Existing block targets detected by the init plan.
 * @returns Complete TypeScript source for the generated block config helper.
 */
export function buildRetrofitBlockConfigSource(
	targets: RetrofitInitBlockTarget[],
): string {
  const blockEntries = targets.map(buildRetrofitBlockConfigEntry).join('\n');
  const baseSource = `export interface WorkspaceBlockConfig {
\tattributeTypeName: string;
\tapiTypesFile?: string;
\tblockJsonFile?: string;
\tmanifestFile?: string;
\topenApiFile?: string;
\trestManifest?: ReturnType<
\t\ttypeof import( '@wp-typia/block-runtime/metadata-core' ).defineEndpointManifest
\t>;
\tslug: string;
\ttypesFile: string;
}

export const BLOCKS: WorkspaceBlockConfig[] = [
${blockEntries}
];
`;

  return `${updateWorkspaceInventorySource(baseSource)}\n`;
}

/**
 * Retrofit scripts run on Node. A project tsconfig.json can leave Node types
 * out, for example the `"types": []` that `@wordpress/create-block
 * --typescript` writes, so each script names them itself.
 */
const RETROFIT_SCRIPT_NODE_TYPES_REFERENCE = '/// <reference types="node" />\n';

/**
 * Generate the `scripts/sync-types-to-block-json.ts` helper source.
 *
 * @returns Complete TypeScript source for the metadata sync helper.
 */
export function buildRetrofitSyncTypesScriptSource(): string {
  return `${RETROFIT_SCRIPT_NODE_TYPES_REFERENCE}/* eslint-disable no-console */
import path from 'node:path';

import { syncBlockMetadata } from '@wp-typia/block-runtime/metadata-core';

import { BLOCKS } from './block-config';

function parseCliOptions( argv: string[] ) {
\tconst options = {
\t\tcheck: false,
\t};

\tfor ( const argument of argv ) {
\t\tif ( argument === '--check' ) {
\t\t\toptions.check = true;
\t\t\tcontinue;
\t\t}

\t\tthrow new Error( \`Unknown sync-types flag: \${ argument }\` );
\t}

\treturn options;
}

async function main() {
\tconst options = parseCliOptions( process.argv.slice( 2 ) );

\tif ( BLOCKS.length === 0 ) {
\t\tconsole.log(
\t\t\toptions.check
\t\t\t\t? 'ℹ️ No retrofit blocks are registered yet. \`sync-types --check\` is already clean.'
\t\t\t\t: 'ℹ️ No retrofit blocks are registered yet. Add one block target to scripts/block-config.ts before rerunning sync-types.'
\t\t);
\t\treturn;
\t}

\tfor ( const block of BLOCKS ) {
\t\tconst blockDir = path.dirname( block.typesFile );
\t\tconst blockJsonFile =
\t\t\tblock.blockJsonFile ?? path.join( blockDir, 'block.json' );
\t\tconst manifestFile =
\t\t\tblock.manifestFile ?? path.join( blockDir, 'typia.manifest.json' );
\t\tconst manifestDir = path.dirname( manifestFile );
\t\tconst result = await syncBlockMetadata(
\t\t\t{
\t\t\t\tblockJsonFile,
\t\t\t\tjsonSchemaFile: path.join( manifestDir, 'typia.schema.json' ),
\t\t\t\tmanifestFile,
\t\t\t\topenApiFile: path.join( manifestDir, 'typia.openapi.json' ),
\t\t\t\tsourceTypeName: block.attributeTypeName,
\t\t\t\ttypesFile: block.typesFile,
\t\t\t},
\t\t\t{
\t\t\t\tcheck: options.check,
\t\t\t}
\t\t);
\t\tfor ( const warning of result.lossyProjectionWarnings ) {
\t\t\tconsole.warn( \`⚠️ \${ block.slug }: \${ warning }\` );
\t\t}
\t\tfor ( const warning of result.phpGenerationWarnings ) {
\t\t\tconsole.warn( \`⚠️ \${ block.slug }: \${ warning }\` );
\t\t}

\t\tconsole.log(
\t\t\toptions.check
\t\t\t\t? \`✅ \${ block.slug }: block.json, typia.manifest.json, typia-validator.php, typia.schema.json, and typia.openapi.json are already up to date with the TypeScript types!\`
\t\t\t\t: \`✅ \${ block.slug }: block.json, typia.manifest.json, typia-validator.php, typia.schema.json, and typia.openapi.json were generated from TypeScript types!\`
\t\t);
\t\tconsole.log( '📝 Generated attributes:', result.attributeNames );
\t}
}

main().catch( ( error ) => {
\tconsole.error( '❌ Type sync failed:', error );
\tprocess.exit( 1 );
} );
`;
}

// A generated Query Loop variation has neither a block.json nor a sync
// script. Limit the lint upgrade to the managed variation, never a generic
// plugin that merely registers a variation for core/query.
export function generatedQueryLoopDomain(projectDir: string): string | null {
  const configPath = findTtscLintConfigPath(projectDir);
  const config = readManagedLintConfigSource(configPath);
  const domain = config?.match(/allowedTextDomain: '([^']+)'/u)?.[1];
  if (!domain || (config !== buildWordPressTtscLintConfigSource(domain) &&
    config !== scopedLintConfigBeforeConversions(domain))) {
    return null;
  }
  try {
    const entry = path.join(projectDir, 'src/index.ts');
    const runtime = path.join(projectDir, 'inc/query-runtime.php');
    const extension = path.join(projectDir, 'src/query-extension.ts');
    for (const file of [entry, runtime, extension]) {
      if (
        hasUnsafeExistingParent(projectDir, file) ||
        !fs.lstatSync(file).isFile()
      ) {
        return null;
      }
    }
    const source = fs.readFileSync(entry, 'utf8');
    return source.includes("registerBlockVariation('core/query', queryLoopVariation)") &&
      source.includes('wpTypiaVariation: VARIATION_NAME') &&
      source.includes("from './query-extension'")
      ? domain
      : null;
  } catch {
    return null;
  }
}

/** Single-block scaffolds can put the target directly in the sync helper. */
export function hasGeneratedSingleBlockSync(projectDir: string): boolean {
  const name = 'sync-types-to-block-json.ts';
  const file = path.join(projectDir, 'scripts', name);
  if (
    !fs.existsSync(path.join(projectDir, 'src', 'block.json')) ||
    !fs.existsSync(path.join(projectDir, 'src', 'types.ts')) ||
    hasUnsafeExistingParent(projectDir, file)
  ) {
    return false;
  }
  try {
    if (!fs.lstatSync(file).isFile()) return false;
    const source = normalizeLineEndings(fs.readFileSync(file, 'utf8'));
    const typeName = /sourceTypeName: '([\w$]+)Attributes'/u.exec(source);
    if (!typeName) return false;
    return [
      SHARED_BASE_TEMPLATE_ROOT,
      path.join(SHARED_PERSISTENCE_TEMPLATE_ROOT, 'core'),
    ].some((root) => {
      const template = fs.readFileSync(
        path.join(root, 'scripts', name + '.mustache'),
        'utf8',
      );
      return source === normalizeLineEndings(template).replace(
        '{{pascalCase}}',
        () => typeName[1],
      );
    });
  } catch {
    return false;
  }
}

/** Read the canonical managed ttsc lint compatibility helper source. */
export function getTtscLintCompatSource(): string {
  const templatePath = path.join(
    SHARED_BASE_TEMPLATE_ROOT,
    'scripts',
    'apply-ttsc-lint-compat.mjs.mustache',
  );
  const source = fs.readFileSync(templatePath, 'utf8');
  if (/\{\{|\}\}/u.test(source)) {
    throw new Error(
      `${templatePath} must remain interpolation-free because retrofit init writes it without Mustache rendering.`,
    );
  }
  return source;
}

// Hash the exact LF-normalized scripts. Keep past releases in test fixtures
// so init can recognize them without shipping or reading every previous copy.
const PREVIOUS_TTSC_LINT_HELPERS = new Set([
  '96d0ab208206d7101fa01032a87d42118f573eab8dfd2cc5f5d079949bc0b942', // 0.23.0
  '5cdceab1095c66b8e861e38d931fa7848c5addb69d700caf1dc4e0d51285861a', // 0.30.4
  '88d65280786e9cf88add5e75fa3ea0876e9643b983732e5f3f2378b2c6e31c33', // 0.38.1
  '0f98989a934c43b0085c76d9bfc595c78d92b25cb1bd162f3859bec24f4f477d', // 0.40.0
  'd5bcbd933d1a97ebaacb54c2c08b1917fc529a44b2af4987115692b8febbbbee', // 0.40.1
]);

export interface TtscLintCompatFileState {
  conflictPath: string | null;
  current: boolean;
}

function hasUnsafeExistingParent(
  projectDir: string,
  targetPath: string,
): boolean {
  const relativePath = path.relative(projectDir, targetPath);
  if (
    relativePath === '' ||
    path.isAbsolute(relativePath) ||
    relativePath.split(path.sep).includes('..')
  ) {
    return true;
  }
  let currentPath = projectDir;
  for (const segment of path.dirname(relativePath).split(path.sep)) {
    if (!segment || segment === '.') {
      continue;
    }
    currentPath = path.join(currentPath, segment);
    try {
      const entry = fs.lstatSync(currentPath);
      if (entry.isSymbolicLink() || !entry.isDirectory()) {
        return true;
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return false;
      }
      return true;
    }
  }
  return false;
}

/** Inspect the managed compatibility helper with one project-file read. */
export function inspectTtscLintCompatFile(
  projectDir: string,
): TtscLintCompatFileState {
  const compatPath = path.join(
    projectDir,
    'scripts',
    'apply-ttsc-lint-compat.mjs',
  );
  if (hasUnsafeExistingParent(projectDir, compatPath)) {
    return { conflictPath: compatPath, current: false };
  }
  try {
    if (!fs.lstatSync(compatPath).isFile()) {
      return { conflictPath: compatPath, current: false };
    }
    const normalizeLineEndings = (source: string) =>
      source.replace(/\r\n/gu, '\n');
    const source = normalizeLineEndings(fs.readFileSync(compatPath, 'utf8'));
    const current =
      source === normalizeLineEndings(getTtscLintCompatSource());
    if (current) {
      return { conflictPath: null, current: true };
    }
    const precedingManaged = PREVIOUS_TTSC_LINT_HELPERS.has(
      createHash('sha256').update(source).digest('hex'),
    );
    return {
      conflictPath: precedingManaged ? null : compatPath,
      current: false,
    };
  } catch {
    return {
      conflictPath: fs.existsSync(compatPath) ? compatPath : null,
      current: false,
    };
  }
}

/** Check whether the generated ttsc compatibility helper is current. */
export function hasCurrentTtscLintCompatFile(projectDir: string): boolean {
  return inspectTtscLintCompatFile(projectDir).current;
}

/** Find a project-owned compatibility helper that init must not overwrite. */
export function findTtscLintCompatOutputConflict(
  projectDir: string,
): string | null {
  return inspectTtscLintCompatFile(projectDir).conflictPath;
}

/**
 * Generate the `scripts/sync-project.ts` orchestration helper source.
 *
 * @returns Complete TypeScript source for the project sync entrypoint.
 */
export function buildRetrofitSyncProjectScriptSource(): string {
  return `${RETROFIT_SCRIPT_NODE_TYPES_REFERENCE}/* eslint-disable no-console */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

interface SyncCliOptions {
\tcheck: boolean;
}

function parseCliOptions( argv: string[] ): SyncCliOptions {
\tconst options: SyncCliOptions = {
\t\tcheck: false,
\t};

\tfor ( const argument of argv ) {
\t\tif ( argument === '--check' ) {
\t\t\toptions.check = true;
\t\t\tcontinue;
\t\t}

\t\tthrow new Error( \`Unknown sync flag: \${ argument }\` );
\t}

\treturn options;
}

function getSyncScriptEnv() {
\tconst binaryDirectory = path.join( process.cwd(), 'node_modules', '.bin' );
\tconst inheritedPath =
\t\tprocess.env.PATH ??
\t\tprocess.env.Path ??
\t\tObject.entries( process.env ).find(
\t\t\t( [ key ] ) => key.toLowerCase() === 'path'
\t\t)?.[ 1 ] ??
\t\t'';
\tconst nextPath = fs.existsSync( binaryDirectory )
\t\t? \`\${ binaryDirectory }\${ path.delimiter }\${ inheritedPath }\`
\t\t: inheritedPath;
\tconst env: NodeJS.ProcessEnv = {
\t\t...process.env,
\t};

\tfor ( const key of Object.keys( env ) ) {
\t\tif ( key.toLowerCase() === 'path' ) {
\t\t\tdelete env[ key ];
\t\t}
\t}

\tenv.PATH = nextPath;

\treturn env;
}

function getOptionalNodeErrorCode( error: unknown ): string | undefined {
\treturn typeof error === 'object' && error !== null && 'code' in error
\t\t? String( ( error as { code: unknown } ).code )
\t\t: undefined;
}

function isFileNotFoundError( error: unknown ): boolean {
\treturn getOptionalNodeErrorCode( error ) === 'ENOENT';
}

function runSyncScript( scriptPath: string, options: SyncCliOptions ) {
\tconst args = [ scriptPath ];
\tif ( options.check ) {
\t\targs.push( '--check' );
\t}

\tconst result = spawnSync( 'ttsx', args, {
\t\tcwd: process.cwd(),
\t\tenv: getSyncScriptEnv(),
\t\tshell: process.platform === 'win32',
\t\tstdio: 'inherit',
\t} );

\tif ( result.error ) {
\t\tif ( isFileNotFoundError( result.error ) ) {
\t\t\tthrow new Error(
\t\t\t\t'Unable to resolve \`ttsx\` for project sync. Install project dependencies or rerun the command through your package manager.'
\t\t\t);
\t\t}

\t\tthrow result.error;
\t}

\tif ( result.status !== 0 ) {
\t\tthrow new Error( \`Sync script failed: \${ scriptPath }\` );
\t}
}

async function main() {
\tconst options = parseCliOptions( process.argv.slice( 2 ) );
\tconst syncTypesScriptPath = path.join( 'scripts', 'sync-types-to-block-json.ts' );

\trunSyncScript( syncTypesScriptPath, options );

\tconsole.log(
\t\toptions.check
\t\t\t? '✅ Generated project metadata is already synchronized.'
\t\t\t: '✅ Generated project metadata was synchronized.'
\t);
}

main().catch( ( error ) => {
\tconsole.error( '❌ Project sync failed:', error );
\tprocess.exit( 1 );
} );
`;
}

/**
 * Build the helper file source map written by `wp-typia init --apply`.
 *
 * @param blockTargets Existing block targets detected by the init plan.
 * @returns Relative helper file paths mapped to their generated source.
 */
export function buildRetrofitHelperFiles(
	blockTargets: RetrofitInitBlockTarget[],
	options?: {
		projectDir: string;
		textDomain: string;
	},
): Record<string, string> {
  const ttscLintCompatOutputConflict = options
    ? inspectTtscLintCompatFile(options.projectDir).conflictPath
    : null;
  return {
		...(ttscLintCompatOutputConflict
      ? {}
      : {
          [path.join('scripts', 'apply-ttsc-lint-compat.mjs')]:
            getTtscLintCompatSource(),
        }),
		[path.join('scripts', 'block-config.ts')]:
			buildRetrofitBlockConfigSource(blockTargets),
		[path.join('scripts', 'sync-project.ts')]:
			buildRetrofitSyncProjectScriptSource(),
		[path.join('scripts', 'sync-types-to-block-json.ts')]:
			buildRetrofitSyncTypesScriptSource(),
    ...(options
      ? buildManagedWordPressLintFiles(options.projectDir, options.textDomain)
      : {}),
	};
}

/**
 * Build only the managed code-quality files that are safe to add to an
 * official workspace. Exact preceding lint and tsconfig templates are
 * upgraded; all project-owned variants remain untouched.
 */
export function buildOfficialWorkspaceLintFiles(options: {
  projectDir: string;
  textDomain: string;
}): Record<string, string> {
  const ttscLintCompatFileState = inspectTtscLintCompatFile(options.projectDir);
  return {
    ...(ttscLintCompatFileState.current ||
      ttscLintCompatFileState.conflictPath
      ? {}
      : {
          [path.join('scripts', 'apply-ttsc-lint-compat.mjs')]:
            getTtscLintCompatSource(),
        }),
    ...buildManagedWordPressLintFiles(
      options.projectDir,
      options.textDomain,
      undefined,
      true,
    ),
    ...(hasPreviousManagedTtsconfig(options.projectDir)
      ? { 'tsconfig.json': getCurrentManagedTtsconfigSource() }
      : {}),
  };
}
