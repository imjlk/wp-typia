type EntryMap = Record<string, string>;

export interface TypiaWebpackArtifactEntry {
  inputPath: string;
  outputPath: string;
}

export interface TypiaWebpackConfigOptions {
  defaultConfig: unknown;
  fs: {
    existsSync(path: string): boolean;
    readFileSync(path: string, encoding?: string): string | Buffer;
    writeFileSync(path: string, data: string): void;
  };
  getArtifactEntries: () => TypiaWebpackArtifactEntry[];
  getEditorEntries?: () => EntryMap;
  getOptionalModuleEntries?: () => EntryMap;
  importTypiaWebpackPlugin: () => Promise<{ default: () => unknown }>;
  isScriptModuleAsset?: (assetName: string) => boolean;
  moduleEntriesMode?: 'merge' | 'replace';
  nonModuleEntriesMode?: 'merge' | 'replace';
  path: {
    isAbsolute(path: string): boolean;
    join(...paths: string[]): string;
    relative(from: string, to: string): string;
    resolve(...paths: string[]): string;
  };
  projectRoot?: string;
}

export interface TypiaWebpackPluginLoaderOptions {
  importTypiaWebpackPlugin: () => Promise<{ default: () => unknown }>;
  projectRoot?: string;
}

interface TypiaWebpackVersionMatrix {
  '@ttsc/unplugin': string | null;
  '@wordpress/scripts': string | null;
  ttsc: string | null;
  typescript: string | null;
  typia: string | null;
  webpack: string | null;
}

type NodeFsModule = typeof import('node:fs');
type NodeModuleBuiltin = typeof import('node:module');
type NodePathBuiltin = typeof import('node:path');
type NodePathJoiner = {
  join(...paths: string[]): string;
  resolve(...paths: string[]): string;
};

interface WebpackAsset {
  name: string;
  source: { source(): unknown };
}

interface WebpackCompilationLike {
  getAsset(name: string): unknown;
  getAssets(): WebpackAsset[];
  emitAsset(name: string, source: unknown): void;
  hooks: {
    processAssets: {
      tap(options: { name: string; stage: number }, cb: () => void): void;
    };
  };
  outputOptions: { path?: string };
  updateAsset(name: string, source: unknown): void;
}

function normalizeScriptModuleAssetSource(source: string): string {
  // wp-scripts uses these IDs to build the browser import map. In particular,
  // dependencies can contain nested PHP arrays for dynamic imports.
  if (/'type'\s*=>\s*'module'/.test(source)) return source;

  // Older builds could put classic script handles in an untyped view asset.
  // Only clear a flat list made up entirely of those handles.
  return source.replace(
    /'dependencies'\s*=>\s*array\(\s*(?:'wp-[\w-]+'\s*,\s*)*'wp-[\w-]+'\s*,?\s*\)/,
    "'dependencies' => array()",
  );
}

function normalizeEntryMap(entry: unknown): Record<string, unknown> {
  if (typeof entry === 'string' || Array.isArray(entry)) {
    return { main: entry };
  }

  if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
    return { ...(entry as Record<string, unknown>) };
  }

  return {};
}

function toWebpackConfigs(config: unknown): unknown[] {
  return Array.isArray(config) ? config : [config];
}

function isModuleConfig(config: unknown): boolean {
  return (
    typeof config === 'object' &&
    config !== null &&
    (config as { output?: { module?: boolean } }).output?.module === true
  );
}

function parseMajorVersion(version: string | null): number | null {
  if (!version) {
    return null;
  }

  const match = /^(\d+)/u.exec(version);
  return match ? Number.parseInt(match[1], 10) : null;
}

function matchesMajorMinor(
  version: string | null,
  expectedMajor: number,
  expectedMinor: number,
): boolean {
  if (!version) {
    return false;
  }

  const match = /^(\d+)\.(\d+)/u.exec(version);
  return (
    match !== null &&
    Number.parseInt(match[1], 10) === expectedMajor &&
    Number.parseInt(match[2], 10) === expectedMinor
  );
}

function readPackageVersion(
  readFileSync: NodeFsModule['readFileSync'],
  packageJsonPath: string,
): string | null {
  try {
    return (
      JSON.parse(readFileSync(packageJsonPath, 'utf8')) as { version?: unknown }
    ).version as string | null;
  } catch {
    return null;
  }
}

async function loadNodeRuntimeHelpers() {
  const importNodeModule = Function(
    'specifier',
    'return import(specifier);',
  ) as (specifier: string) => Promise<unknown>;
  const [fsModule, moduleBuiltin, pathBuiltin] = (await Promise.all([
    importNodeModule('node:fs'),
    importNodeModule('node:module'),
    importNodeModule('node:path'),
  ])) as [NodeFsModule, NodeModuleBuiltin, NodePathBuiltin];

  return {
    createRequire: moduleBuiltin.createRequire,
    pathModule: pathBuiltin as unknown as NodePathJoiner,
    readFileSync: fsModule.readFileSync,
  };
}

function resolveInstalledPackageVersion(
  readFileSync: NodeFsModule['readFileSync'],
  requireFromProject: NodeJS.Require,
  packageName: string,
): string | null {
  try {
    return readPackageVersion(
      readFileSync,
      requireFromProject.resolve(`${packageName}/package.json`),
    );
  } catch {
    return null;
  }
}

function resolveWebpackVersion(
  readFileSync: NodeFsModule['readFileSync'],
  requireFromProject: NodeJS.Require,
  createRequire: NodeModuleBuiltin['createRequire'],
): string | null {
  try {
    const wordpressScriptsPackageJsonPath = requireFromProject.resolve(
      '@wordpress/scripts/package.json',
    );
    const requireFromWordPressScripts = createRequire(
      wordpressScriptsPackageJsonPath,
    );
    const bundledWebpackVersion = resolveInstalledPackageVersion(
      readFileSync,
      requireFromWordPressScripts,
      'webpack',
    );
    if (bundledWebpackVersion) {
      return bundledWebpackVersion;
    }
  } catch {
    // fall through to the project-level webpack resolution below
  }

  return resolveInstalledPackageVersion(
    readFileSync,
    requireFromProject,
    'webpack',
  );
}

async function getTypiaWebpackVersionMatrix(
  projectRoot = process.cwd(),
): Promise<TypiaWebpackVersionMatrix> {
  const { createRequire, pathModule, readFileSync } =
    await loadNodeRuntimeHelpers();
  const packageJsonPath = pathModule.resolve(projectRoot, 'package.json');
  const requireFromProject = createRequire(packageJsonPath);

  return {
    '@ttsc/unplugin': resolveInstalledPackageVersion(
      readFileSync,
      requireFromProject,
      '@ttsc/unplugin',
    ),
    '@wordpress/scripts': resolveInstalledPackageVersion(
      readFileSync,
      requireFromProject,
      '@wordpress/scripts',
    ),
    ttsc: resolveInstalledPackageVersion(
      readFileSync,
      requireFromProject,
      'ttsc',
    ),
    typescript: resolveInstalledPackageVersion(
      readFileSync,
      requireFromProject,
      'typescript',
    ),
    typia: resolveInstalledPackageVersion(
      readFileSync,
      requireFromProject,
      'typia',
    ),
    webpack: resolveWebpackVersion(
      readFileSync,
      requireFromProject,
      createRequire,
    ),
  };
}

function formatInstalledMatrix(
  versionMatrix: TypiaWebpackVersionMatrix,
): string {
  return [
    `typia=${versionMatrix.typia ?? 'missing'}`,
    `ttsc=${versionMatrix.ttsc ?? 'missing'}`,
    `typescript=${versionMatrix.typescript ?? 'missing'}`,
    `@ttsc/unplugin=${versionMatrix['@ttsc/unplugin'] ?? 'missing'}`,
    `@wordpress/scripts=${versionMatrix['@wordpress/scripts'] ?? 'missing'}`,
    `webpack=${versionMatrix.webpack ?? 'missing'}`,
  ].join(', ');
}

export async function assertTypiaWebpackCompatibility({
  projectRoot = process.cwd(),
}: {
  projectRoot?: string;
} = {}): Promise<TypiaWebpackVersionMatrix> {
  const versionMatrix = await getTypiaWebpackVersionMatrix(projectRoot);
  const typiaMajor = parseMajorVersion(versionMatrix.typia);
  let supportedTtscMinors: number[] = [];
  if (typiaMajor === 15) {
    // Typia 15.6 raised its ttsc peer floor within the same major version.
    const typiaMinor = Number(versionMatrix.typia?.split('.')[1]);
    supportedTtscMinors = typiaMinor >= 6 ? [40] : [38];
  } else if (typiaMajor === 14) {
    supportedTtscMinors = [23, 26, 30];
  }
  const hasSupportedTtscPair = supportedTtscMinors.some(
    (minor) =>
      matchesMajorMinor(versionMatrix.ttsc, 0, minor) &&
      matchesMajorMinor(versionMatrix['@ttsc/unplugin'], 0, minor),
  );
  const wpScriptsMajor = parseMajorVersion(versionMatrix['@wordpress/scripts']);
  const hasSupportedWpScripts =
    wpScriptsMajor === 30 ||
    wpScriptsMajor === 33 ||
    (wpScriptsMajor === 35 && typiaMajor === 15);
  const isSupported =
    hasSupportedTtscPair &&
    parseMajorVersion(versionMatrix.typescript) === 7 &&
    hasSupportedWpScripts &&
    parseMajorVersion(versionMatrix.webpack) === 5;

  if (isSupported) {
    return versionMatrix;
  }

  throw new Error(
    [
      'Unsupported Typia/Webpack toolchain for generated wp-typia projects.',
      `Installed versions: ${formatInstalledMatrix(versionMatrix)}.`,
      'Supported matrix: typia 15.x requires matching ttsc and @ttsc/unplugin versions. Use 0.40.x for typia 15.6 and later in 15.x, or 0.38.x for earlier 15.x releases. For typia 14.x use 0.23.x, 0.26.x, or 0.30.x. TypeScript 7.x and webpack 5.x are required. Use @wordpress/scripts 30.x or 33.x, or 35.x with typia 15.x.',
      'Generated project defaults were tested against this matrix.',
    ].join(' '),
  );
}

export async function loadCompatibleTypiaWebpackPlugin({
  importTypiaWebpackPlugin,
  projectRoot = process.cwd(),
}: TypiaWebpackPluginLoaderOptions): Promise<() => unknown> {
  await assertTypiaWebpackCompatibility({ projectRoot });
  const { default: UnpluginTypia } = await importTypiaWebpackPlugin();
  return UnpluginTypia;
}

function mergeEntries(
  existingEntries: Record<string, unknown>,
  nextEntries: EntryMap | undefined,
  mode: 'merge' | 'replace',
): Record<string, unknown> {
  if (!nextEntries) {
    return existingEntries;
  }

  return mode === 'replace'
    ? { ...nextEntries }
    : {
        ...existingEntries,
        ...nextEntries,
      };
}

/**
 * Extend a WordPress webpack config with Typia-generated artifact handling.
 *
 * @remarks
 * This helper keeps emitted validator assets and script-module manifests aligned
 * with the generated scaffold runtime without rewriting the caller's config by hand.
 *
 * @param options - Default config plus artifact, module-entry, and plugin loaders.
 * @returns A webpack config or config array augmented with Typia support.
 * @example
 * ```ts
 * const config = await createTypiaWebpackConfig({
 *   defaultConfig,
 *   fs,
 *   getArtifactEntries,
 *   importTypiaWebpackPlugin,
 *   path,
 * });
 * ```
 * @category Scaffolding
 */
export async function createTypiaWebpackConfig(
  options: TypiaWebpackConfigOptions,
) {
  const {
    defaultConfig,
    fs,
    getArtifactEntries,
    getEditorEntries,
    getOptionalModuleEntries,
    importTypiaWebpackPlugin,
    isScriptModuleAsset = (assetName: string) =>
      /(^|\/)(interactivity|view)\.asset\.php$/.test(assetName),
    moduleEntriesMode = 'merge',
    nonModuleEntriesMode = 'merge',
    path,
    projectRoot = process.cwd(),
  } = options;
  const UnpluginTypia = await loadCompatibleTypiaWebpackPlugin({
    importTypiaWebpackPlugin,
    projectRoot,
  });
  const resolvedDefaultConfig =
    typeof defaultConfig === 'function'
      ? await (defaultConfig as () => Promise<unknown> | unknown)()
      : defaultConfig;

  class TypiaArtifactAssetPlugin {
    apply(compiler: {
      outputFileSystem?: {
        mkdirSync?(path: string, options: { recursive: true }): unknown;
      };
      hooks: {
        afterEmit: {
          tap(
            name: string,
            cb: (compilation: WebpackCompilationLike) => void,
          ): void;
        };
        thisCompilation: {
          tap(
            name: string,
            cb: (compilation: WebpackCompilationLike) => void,
          ): void;
        };
      };
      webpack: {
        Compilation: { PROCESS_ASSETS_STAGE_ADDITIONS: number };
        sources: { RawSource: new (source: unknown) => unknown };
      };
    }) {
      compiler.hooks.thisCompilation.tap(
        'TypiaArtifactAssetPlugin',
        (compilation) => {
          // One compiler can emit while the other is still loading the lint
          // config. Keep the project directory listing stable across both.
          const output = compilation.outputOptions.path;
          if (output === path.resolve(projectRoot, 'build')) {
            compiler.outputFileSystem?.mkdirSync?.(output, { recursive: true });
          }
          compilation.hooks.processAssets.tap(
            {
              name: 'TypiaArtifactAssetPlugin',
              stage:
                compiler.webpack.Compilation.PROCESS_ASSETS_STAGE_ADDITIONS,
            },
            () => {
              const artifactEntries = getArtifactEntries();
              for (const entry of artifactEntries) {
                if (compilation.getAsset(entry.outputPath)) {
                  continue;
                }

                compilation.emitAsset(
                  entry.outputPath,
                  new compiler.webpack.sources.RawSource(
                    fs.readFileSync(entry.inputPath),
                  ),
                );
              }

              for (const asset of compilation.getAssets()) {
                if (!isScriptModuleAsset(asset.name)) {
                  continue;
                }

                const source = String(asset.source.source());
                const normalized = normalizeScriptModuleAssetSource(source);
                if (source !== normalized) {
                  compilation.updateAsset(
                    asset.name,
                    new compiler.webpack.sources.RawSource(normalized),
                  );
                }
              }
            },
          );
        },
      );

      compiler.hooks.afterEmit.tap(
        'TypiaArtifactAssetPlugin',
        (compilation) => {
          const outputPath = compilation.outputOptions.path;
          if (!outputPath) {
            return;
          }
          const outputRoot = path.resolve(outputPath);

          for (const asset of compilation.getAssets()) {
            if (!isScriptModuleAsset(asset.name)) {
              continue;
            }

            const assetPath = path.resolve(outputRoot, asset.name);
            const relativeAssetPath = path.relative(outputRoot, assetPath);
            if (
              relativeAssetPath.startsWith('..') ||
              path.isAbsolute(relativeAssetPath)
            ) {
              continue;
            }
            if (!fs.existsSync(assetPath)) {
              continue;
            }

            const source = String(fs.readFileSync(assetPath, 'utf8'));
            const normalized = normalizeScriptModuleAssetSource(source);
            if (source !== normalized) {
              fs.writeFileSync(assetPath, normalized);
            }
          }
        },
      );
    }
  }

  const configs = toWebpackConfigs(resolvedDefaultConfig).map((config) => ({
    ...(config as Record<string, unknown>),
    entry: async () => {
      const existingEntries = normalizeEntryMap(
        typeof (config as { entry?: unknown }).entry === 'function'
          ? await (
              config as { entry: () => Promise<unknown> | unknown }
            ).entry()
          : (config as { entry?: unknown }).entry,
      );
      const editorEntries = getEditorEntries?.();
      const optionalModuleEntries = getOptionalModuleEntries?.();

      if (isModuleConfig(config)) {
        return mergeEntries(
          existingEntries,
          optionalModuleEntries,
          moduleEntriesMode,
        );
      }

      return mergeEntries(existingEntries, editorEntries, nonModuleEntriesMode);
    },
    plugins: [
      UnpluginTypia(),
      ...(((config as { plugins?: unknown[] }).plugins ?? []) as unknown[]),
      new TypiaArtifactAssetPlugin(),
    ],
  }));

  return configs.length === 1 ? configs[0] : configs;
}
