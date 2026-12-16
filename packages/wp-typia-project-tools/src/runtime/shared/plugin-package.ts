/** Options for {@link pluginArchive}. */
export interface PluginArchiveOptions {
  /**
   * Ship the project-root `typia-migration-registry.php`.
   *
   * Single-block and compound scaffolds copy that registry into `build/`, and
   * no PHP entrypoint loads the root copy, so their archives leave it out to
   * avoid a duplicate. Query-loop and workspace scaffolds do not copy it, so
   * they keep the root file.
   */
  rootMigrationRegistry?: boolean;
}

/** Share the PHP and generated asset allowlist with workspace release:zip. */
export function pluginArchive(
  packageName: string,
  { rootMigrationRegistry = true }: PluginArchiveOptions = {},
) {
  const slug = packageName.split('/').pop() ?? packageName;
  const zipRoot = slug !== packageName && /^[a-z0-9][a-z0-9._-]*$/iu.test(slug)
    ? ` --root-folder=${slug}`
    : '';
  // The wp-scripts defaults omit PHP entrypoints loaded from src and inc.
  const files = [
    'admin/**',
    'build/!(migrations)',
    'build/migrations/!(versions)',
    'inc/**/*.php',
    'inc/rest-schemas/**/*.json',
    'includes/**',
    'languages/**',
    'public/**',
    `${slug}.php`,
    'uninstall.php',
    ...(rootMigrationRegistry ? ['typia-migration-registry.php'] : []),
    'block.json',
    'changelog.*',
    'license.*',
    'readme.*',
    'src/blocks/wp-typia-modules.php',
    'src/blocks/*/server.php',
    'src/blocks/*/inc/**/*.php',
    'src/bindings/**/*.php',
    'src/patterns/**/*.php',
    'src/post-meta/*/meta.schema.json',
    'src/abilities/*/ability.config.json',
    'src/abilities/*/*.schema.json',
    'src/ai-features/*/*-schemas/*.schema.json',
    'src/typia-llm/*.llm.application.json',
  ];
  return { files, command: 'wp-scripts plugin-zip' + zipRoot };
}
