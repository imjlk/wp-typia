import fs from 'node:fs';
import path from 'node:path';

/** Only activate the fixtures mounted by this build, even with a reused wp-env home. */
export function requiredMigrationPlugins(
  root: string,
  required: boolean,
): string[] {
  if (!required) return [];

  const file = path.join(root, '.wp-env.test.override.json');
  const plugins: unknown = fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, 'utf8'))?.plugins
    : [];
  const slugs = new Set<string>();
  if (Array.isArray(plugins)) {
    for (const mount of plugins) {
      if (typeof mount !== 'string') continue;
      const portable = mount.split('\\').join('/');
      const slug = /^\.\/\.e2e\/(migration-[a-z0-9-]+)$/u.exec(portable)?.[1];
      if (slug) slugs.add(slug);
    }
  }
  if (!slugs.has('migration-fixture') || !slugs.has('migration-compound')) {
    throw new Error(
      'Missing migration plugin mounts. Run `node scripts/build-migration-e2e-fixture.mjs` before starting wp-env.',
    );
  }
  return [...slugs];
}
