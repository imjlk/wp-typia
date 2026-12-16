#!/usr/bin/env node
/**
 * Build the WordPress plugins that `tests/e2e/migration-deprecations.spec.ts`
 * opens in the block editor. Each is scaffolded with the local CLI and
 * upgraded with `wp-typia migrate release`, so the e2e test runs the
 * generated `deprecated.ts` in a real editor.
 *
 * `migration-fixture` is a basic block. v2 renames `isVisible` to `show` and
 * `schemaVersion` to `schemaRevision`. The release applies the first rename
 * and only suggests the second, so the script accepts it the way a maintainer
 * would.
 *
 * - `isVisible` changes the saved markup, so a hidden v1 block is invalid in v2
 *   and WordPress tries the deprecations.
 * - `schemaVersion` does not change the markup, so a v1 block that stores it is
 *   valid in v2 and only migrates through `isEligible`.
 *
 * `migration-dynamic` uses a PHP render file and saves only a block comment.
 * Its v3 schema renames `show` to `visible` and removes the `justify` option.
 * All three save functions return null, so only the stored attributes can
 * tell WordPress which value map to use.
 *
 * `migration-compound` is a compound block whose parent saves its items as
 * inner blocks. v2 renames `showDividers` to `dividers`, and the parent's rule
 * exports `migrateInnerBlocks()` to prefix each item's title.
 *
 * `migration-type` keeps all names and markup. Only the stored scalar type
 * changes. It exercises both the legacy and current parse in the editor.
 *
 * `migration-persistence` checks what the generated PHP-rendered parents
 * and their children actually store when a post is saved.
 *
 * The script writes the projects to `.e2e/` and adds them to the test
 * environment through `.wp-env.test.override.json`. Both are ignored by git.
 * Run it after `bun run packages:build` and before starting wp-env.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { reviewDynamicAlignment, typeChangeFixture } from './lib/migration-type-fixture.mts';
import { buildPersistenceEditorFixture, narrowAlignment } from './lib/migration-smoke.mts';

import {
  getInstallCommand,
  refreshCurrentMigrationSnapshot,
  repoRoot,
  rewriteWorkspaceDependencies,
  run,
  runGeneratedProjectBuild,
  runScaffoldRefreshScripts,
} from './lib/generated-project-smoke-core.mjs';

const entryPath = path.join(repoRoot, 'packages/wp-typia/bin/wp-typia.js');
const fixtureRoot = path.join(repoRoot, '.e2e');
const packageManager = 'npm';
const runtime = 'node';

const INNER_BLOCKS_HOOK = `
export function migrateInnerBlocks(
  innerBlocks: BlockInstance[],
  input: Record<string, unknown>,
): BlockInstance[] {
  const prefix = input.showDividers === false ? 'Plain' : 'Migrated';
  return innerBlocks.map((block) => ({
    ...block,
    attributes: {
      ...block.attributes,
      title: \`\${prefix}: \${String(block.attributes.title ?? '')}\`,
    },
  }));
}
`;

function updateBlockMetadata(projectDir, update) {
  const file = path.join(projectDir, 'src', 'block.json');
  const metadata = JSON.parse(fs.readFileSync(file, 'utf8'));
  update(metadata);
  fs.writeFileSync(file, JSON.stringify(metadata, null, '\t'));
}

const FIXTURES = [
  typeChangeFixture,
  {
    expectedReview: 'schemaRevision: rename candidate from schemaVersion',
    renames: [
      ['isVisible', 'show'],
      ['schemaVersion', 'schemaRevision'],
    ],
    ruleKey: 'migration-fixture',
    slug: 'migration-fixture',
    template: 'basic',
  },
  {
    prepareV1(projectDir) {
      updateBlockMetadata(projectDir, (metadata) => {
        metadata.render = 'file:./render.php';
      });
      fs.writeFileSync(
        path.join(projectDir, 'src', 'save.tsx'),
        'export default function Save() {\n  return null;\n}\n',
      );
      fs.writeFileSync(
        path.join(projectDir, 'src', 'render.php'),
        `<?php
defined( 'ABSPATH' ) || exit;
?>
<p <?php echo get_block_wrapper_attributes(); ?>>
  <?php echo esc_html( ( $attributes['visible'] ? 'Visible: ' : 'Hidden: ' ) . $attributes['content'] ); ?>
</p>
`,
      );
    },
    renames: [['isVisible', 'show']],
    releaseV3(projectDir, runCli, rulesDir) {
      narrowAlignment(projectDir);
      renameAttributes(projectDir, [['show', 'visible']]);
      releaseFixture(projectDir, 'v3', 'Fill conversions["alignment"].map["justify"]');
      reviewDynamicAlignment(projectDir, rulesDir);
      runCli(['migrate', 'scaffold', '--all']);
    },
    ruleKey: 'migration-dynamic',
    slug: 'migration-dynamic',
    template: 'basic',
  },
  {
    // The release applies this rename; the hook needs a second scaffold.
    reviewRule(ruleSource) {
      return [
        'import type {',
        '  BlockInstance,',
        "} from '@wp-typia/block-types/blocks/registration';",
        ruleSource.trimEnd(),
        INNER_BLOCKS_HOOK,
      ].join('\n');
    },
    renames: [['showDividers', 'dividers']],
    ruleKey: 'migration-compound',
    slug: 'migration-compound',
    template: 'compound',
  },
];

function listSourceFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      // Migration code and snapshots belong to the migration tooling.
      return entry.name === 'migrations' ? [] : listSourceFiles(entryPath);
    }
    return /\.(ts|tsx)$/u.test(entry.name) ? [entryPath] : [];
  });
}

function renameAttributes(projectDir, renames) {
  // Rename the attributes in the source the maintainer edits. `sync` then
  // regenerates block.json, the manifest and the PHP validator.
  for (const filePath of listSourceFiles(path.join(projectDir, 'src'))) {
    const source = fs.readFileSync(filePath, 'utf8');
    const renamed = renames.reduce(
      (text, [from, to]) => text.replace(new RegExp(`\\b${from}\\b`, 'gu'), to),
      source,
    );
    if (renamed !== source) {
      fs.writeFileSync(filePath, renamed, 'utf8');
    }
  }
  run('npm', ['run', 'sync'], { cwd: projectDir });
}

function installFixture(projectDir) {
  rewriteWorkspaceDependencies(projectDir, packageManager);
  const [installCommand, installArgs] = getInstallCommand(packageManager);
  // Reuse dependencies fetched by the earlier fixture plugins. Revalidating
  // the same metadata mid-run can select a new version before npm serves
  // its tarball. A cache miss still goes to the registry.
  run(installCommand, [...installArgs, '--prefer-offline'], { cwd: projectDir });
}

function releaseFixture(projectDir, version, expectedReview) {
  const release = [
    'migrate',
    'release',
    '--migration-version',
    version,
    '--format',
    'text',
  ];
  if (expectedReview) {
    try {
      run(runtime, [entryPath, ...release], { cwd: projectDir, stdio: 'pipe' });
      throw new Error(
        `Expected migrate release ${version} to stop for ${expectedReview}.`,
      );
    } catch (error) {
      const output = `${error.stdout}\n${error.stderr}`;
      if (
        error.status !== 1 ||
        !output.includes(expectedReview) ||
        !output.includes(`Migration release ${version} needs review.`)
      ) {
        throw error;
      }
    }
  } else {
    run(runtime, [entryPath, ...release], { cwd: projectDir });
  }
}

function buildFixture({
  expectedReview,
  prepareV1,
  prepareV2,
  releaseV3,
  renames,
  reviewRule,
  ruleKey,
  slug,
  template,
}) {
  const projectDir = path.join(fixtureRoot, slug);
  const runCli = (args) =>
    run(runtime, [entryPath, ...args], { cwd: projectDir });
  const rulePath = path.join(
    projectDir,
    'src',
    'migrations',
    'rules',
    ruleKey,
    'v1-to-v2.ts',
  );

  fs.rmSync(projectDir, { force: true, recursive: true });
  run(runtime, [
    entryPath,
    projectDir,
    '--template',
    template,
    '--namespace',
    'wp-typia-e2e',
    '--with-migration-ui',
    '--yes',
    '--no-install',
    '--package-manager',
    packageManager,
  ]);

  prepareV1?.(projectDir);
  installFixture(projectDir);

  const packageJson = JSON.parse(
    fs.readFileSync(path.join(projectDir, 'package.json'), 'utf8'),
  );
  runScaffoldRefreshScripts(projectDir, packageManager, packageJson);
  refreshCurrentMigrationSnapshot(projectDir, runtime);

  prepareV2?.(projectDir);
  renameAttributes(projectDir, renames);

  releaseFixture(projectDir, 'v2', expectedReview);
  if (!fs.existsSync(rulePath)) {
    throw new Error(`migrate release did not write ${rulePath}.`);
  }

  // Review the rule as a maintainer would: accept the suggested renames,
  // delete the TODO comments, empty `unresolved`, and add what the release
  // cannot generate.
  let ruleSource = fs.readFileSync(rulePath, 'utf8');
  for (const [from, to] of renames) {
    ruleSource = ruleSource.replace(
      `  // ${to}: '${from}',`,
      `  ${to}: '${from}',`,
    );
  }
  ruleSource = ruleSource
    .split('\n')
    .filter((line) => !line.includes('TODO MIGRATION'))
    .join('\n')
    .replace(
      /export const unresolved = \[[\s\S]*?\] as const;/,
      'export const unresolved = [] as const;',
    );
  ruleSource = reviewRule ? reviewRule(ruleSource) : ruleSource;
  fs.writeFileSync(rulePath, ruleSource);
  if (expectedReview || reviewRule) {
    runCli(['migrate', 'scaffold', '--all']);
  }

  for (const [from, to] of renames) {
    if (!ruleSource.includes(`${to}: '${from}',`)) {
      throw new Error(
        `Expected ${rulePath} to rename ${from} to ${to} in renameMap.\n${ruleSource}`,
      );
    }
  }
  releaseV3?.(projectDir, runCli, path.dirname(rulePath));
  const strict = releaseV3 ? ['--strict'] : [];
  runCli(['migrate', 'doctor', '--all', ...strict]);
  runCli(['migrate', 'verify', '--all', '--deprecations', ...strict]);

  runGeneratedProjectBuild(projectDir, packageManager);
  console.log(`Built the migration e2e fixture in ${projectDir}`);
  return projectDir;
}

fs.mkdirSync(fixtureRoot, { recursive: true });
const projectDirs = [
  ...FIXTURES.map(buildFixture),
  buildPersistenceEditorFixture(repoRoot, fixtureRoot, installFixture),
];

// Exercise the real preview hook in wp-env. The fixture plugin is already
// mounted by the test environment, so the placeholder URL is never fetched.
const preview = JSON.parse(
  execFileSync(
    runtime,
    [
      entryPath,
      'playground',
      '--plugin-url',
      'https://example.invalid/migration-fixture.zip',
      '--block',
      'wp-typia-e2e/migration-fixture',
      '--format',
      'json',
    ],
    { encoding: 'utf8' },
  ),
);
const fragment = new URL(preview.data.url).hash.slice(1);
const blueprint = JSON.parse(decodeURIComponent(fragment));
const hook = blueprint.steps.find((step) => step.step === 'writeFile');
fs.writeFileSync(path.join(fixtureRoot, 'wp-typia-preview.php'), hook.data);

const testConfig = JSON.parse(
  fs.readFileSync(path.join(repoRoot, '.wp-env.test.json'), 'utf8'),
);
fs.writeFileSync(
  path.join(repoRoot, '.wp-env.test.override.json'),
  `${JSON.stringify(
    {
      mappings: {
        'wp-content/mu-plugins/wp-typia-preview.php':
          './.e2e/wp-typia-preview.php',
      },
      plugins: [
        ...testConfig.plugins,
        ...projectDirs.map(
          (projectDir) => `./${path.relative(repoRoot, projectDir)}`,
        ),
      ],
    },
    null,
    2,
  )}\n`,
  'utf8',
);
