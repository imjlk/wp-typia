import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { getPackageVersions } from '../../wp-typia-project-tools/src/runtime/shared/package-versions.js';
import {
  PLUGIN_ARCHIVE_HELPER,
  PLUGIN_ARCHIVE_HELPER_SOURCE,
} from '../../wp-typia-project-tools/src/runtime/shared/plugin-package.js';
import { renderProjectAgentGuidance } from '../../wp-typia-project-tools/src/runtime/templates/scaffold-documents.js';
import { applyWordPressToolOverrides } from '../../wp-typia-project-tools/src/runtime/templates/wordpress-tool-overrides.js';
import { packageRoot } from './runtime-build-dependencies';
import type { CreateBlockTemplate } from '../src/create-block.cjs';

interface SharedTemplate {
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
  scripts: Record<string, string>;
}

async function version(directory: string): Promise<string> {
  const file = path.resolve(packageRoot, '..', directory, 'package.json');
  return JSON.parse(await fs.readFile(file, 'utf8')).version;
}

/** Package the same sync and Webpack helpers used by the basic scaffold. */
export async function buildCreateBlockTemplate(outdir: string) {
  const shared = path.resolve(
    packageRoot,
    '../wp-typia-project-tools/templates/_shared/base',
  );
  const template: SharedTemplate = JSON.parse(
    await fs.readFile(path.join(shared, 'package.json.mustache'), 'utf8'),
  );
  const dev = template.devDependencies;
  for (const directory of ['wp-typia-block-runtime', 'wp-typia-block-types']) {
    const name = directory.replace(/^wp-typia-/u, '');
    dev['@wp-typia/' + name] = `^${await version(directory)}`;
  }
  dev['@wp-typia/ttsc-lint-plugin-wp'] =
    getPackageVersions().ttscLintPluginWpPackageVersion;
  dev['wp-typia'] = await version('wp-typia');

  // Create Block installs from customPackageJSON before any scaffold script runs.
  const manifest = { devDependencies: dev, overrides: {} };
  applyWordPressToolOverrides(manifest, 'npm');

  const specs = (deps: Record<string, string>) =>
    Object.entries(deps).map(([name, range]) => {
      if (range.includes('{{') || range.startsWith('workspace:')) {
        throw new Error(`Unresolved create-block dependency ${name}@${range}`);
      }
      return `${name}@${range}`;
    });

  // Bundling folds module.path to the build machine's source directory.
  // Keep the CommonJS lookup relative to the installed package instead.
  const transpiler = new Bun.Transpiler({
    loader: 'ts',
    target: 'node',
    define: {
      BLOCK_DEPENDENCIES: JSON.stringify(specs(template.dependencies)),
      BLOCK_DEV_DEPENDENCIES: JSON.stringify(specs(dev)),
      BLOCK_TOOL_OVERRIDES: JSON.stringify(manifest.overrides),
      BLOCK_FORMAT_SCRIPTS: JSON.stringify({
        'check:format': template.scripts['check:format'],
        format: template.scripts.format,
      }),
    },
  });
  const source = await fs.readFile(
    path.join(packageRoot, 'src/create-block.cts'),
    'utf8',
  );
  await fs.writeFile(
    path.join(outdir, 'create-block.cjs'),
    transpiler.transformSync(source),
  );

  // create-block reads these files before discarding the temporary download.
  // Let it own block.json and package.json to preserve its CLI options.
  const target = path.join(outdir, 'create-block');
  await fs.cp(path.join(packageRoot, 'templates/create-block'), target, {
    recursive: true,
  });
  for (const file of [
    '.prettierignore',
    '{{slugKebabCase}}.php',
    'lint.config.mts',
    'lint.wp-tests.mts',
    'lint.wp-typescript.mts',
    'prettier.config.mjs',
    'scripts/apply-ttsc-lint-compat.mjs',
    'scripts/sync-types-to-block-json.ts',
    'scripts/sync-project.ts',
    'scripts/tsconfig.sync.json',
    'tsconfig.json',
    'webpack.config.js',
  ]) {
    const destination = path.join(target, 'plugin', file + '.mustache');
    await fs.mkdir(path.dirname(destination), { recursive: true });
    await fs.copyFile(path.join(shared, file + '.mustache'), destination);
  }
  // The plugin-zip script runs this after wp-scripts plugin-zip.
  await fs.copyFile(
    PLUGIN_ARCHIVE_HELPER_SOURCE,
    path.join(target, 'plugin', PLUGIN_ARCHIVE_HELPER + '.mustache'),
  );

  // create-block cannot run scaffold code after it writes files, so render
  // the CLI scaffold's agent guidance from the template scripts at build time.
  const { defaultValues } = createRequire(import.meta.url)(
    path.join(outdir, 'create-block.cjs'),
  ) as CreateBlockTemplate;
  const guidance = renderProjectAgentGuidance({
    // wp-typia is a local devDependency of the generated project.
    doctorCommand: 'npx wp-typia doctor',
    packageManager: 'npm',
    scripts: defaultValues.customScripts,
    templateId: 'basic',
  });
  await fs.writeFile(
    path.join(target, 'plugin', 'AGENTS.md.mustache'),
    guidance.agents,
  );
  await fs.writeFile(
    path.join(target, 'plugin', 'CLAUDE.md.mustache'),
    guidance.claude,
  );
}
