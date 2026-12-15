import assert from 'node:assert/strict';
import {
  execFileSync,
  spawnSync,
  type ExecFileSyncOptions,
} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  getNpmCommand,
  readJson,
  withTempDir,
} from '../publish-package-utils.mjs';
import { smokeWordPressLint } from './wordpress-lint-smoke.mts';

type PackageManager = 'bun' | 'npm' | 'pnpm' | 'yarn';

export function run(
  command: string,
  args: readonly string[],
  options: ExecFileSyncOptions = {},
) {
  return execFileSync(command, args, {
    stdio: 'inherit',
    ...options,
  });
}

export function getRunScriptCommand(
  packageManager: PackageManager,
  scriptName: string,
  extraArgs: readonly string[] = [],
): [string, string[]] {
  const scriptArgs = [
    scriptName,
    ...(packageManager === 'npm' && extraArgs.length > 0 ? ['--'] : []),
    ...extraArgs,
  ];

  switch (packageManager) {
    case 'bun':
      return ['bun', ['run', ...scriptArgs]];
    case 'npm':
      return [getNpmCommand(), ['run', ...scriptArgs]];
    case 'pnpm':
      return ['corepack', ['pnpm', 'run', ...scriptArgs]];
    default:
      return ['corepack', ['yarn', 'run', ...scriptArgs]];
  }
}

export function runGeneratedProjectBuild(
  projectDir: string,
  packageManager: PackageManager,
): void {
  const [command, args] = getRunScriptCommand(packageManager, 'build');
	// Generated projects can resolve a different @ttsc/unplugin version than
	// the checkout. Keep their webpack session records private to this build.
  withTempDir('wp-typia-webpack-', (tempDir) => {
    const root = fs.realpathSync(tempDir);
    run(command, args, {
      cwd: projectDir,
      env: { ...process.env, TEMP: root, TMP: root, TMPDIR: root },
    });
  });
  assert.equal(
    fs.existsSync(path.join(projectDir, 'build/migrations/versions')),
    false,
    'Plugin build contains snapshot metadata under build/migrations/versions.',
  );
}

/** Build both PHP-rendered families in one workspace with the local CLI. */
export function buildPersistenceEditorFixture(
  repoRoot: string,
  fixtureRoot: string,
  install: (projectDir: string) => void,
): string {
  const projectDir = path.join(fixtureRoot, 'migration-persistence');
  const cli = path.join(repoRoot, 'packages/wp-typia/bin/wp-typia.js');
  fs.rmSync(projectDir, { recursive: true, force: true });
  run(process.execPath, [
    cli,
    'create',
    projectDir,
    '--template',
    path.join(repoRoot, 'packages/create-workspace-template'),
    '--namespace',
    'wp-typia-e2e',
    '--package-manager',
    'npm',
    '--yes',
    '--no-install',
  ]);
  install(projectDir);
  for (const [slug, template, policy, storage] of [
    ['saved-steps', 'compound', 'public', 'custom-table'],
    ['saved-note', 'persistence', 'authenticated', 'post-meta'],
  ]) {
    run(
      process.execPath,
      [
        cli,
        'add',
        'block',
        slug,
        '--template',
        template,
        '--persistence-policy',
        policy,
        '--data-storage',
        storage,
      ],
      { cwd: projectDir },
    );
  }
  run(getNpmCommand(), ['run', 'sync'], { cwd: projectDir });
  runGeneratedProjectBuild(projectDir, 'npm');
  for (const slug of ['saved-steps', 'saved-note']) {
    const asset = path.join(
      projectDir,
      'build/blocks',
      slug,
      'interactivity.asset.php',
    );
    assert.match(
      fs.readFileSync(asset, 'utf8'),
      /@wordpress\/interactivity/u,
      asset,
    );
  }
  return projectDir;
}

export function addMigrationReleaseAttribute(projectDir: string): void {
  const typesPath = path.join(projectDir, 'src', 'types.ts');
  if (!fs.existsSync(typesPath)) {
    throw new Error(
      `The migration release scenario expects a single-block project with ${typesPath}.`,
    );
  }

  const typesSource = fs.readFileSync(typesPath, 'utf8');
  const interfacePattern = /(export interface \w+Attributes \{\n)([\s\S]*?)(\n\})/u;
  if (!interfacePattern.test(typesSource) || !typesSource.includes('tags')) {
    throw new Error(
      `Expected ${typesPath} to declare one *Attributes interface that uses typia tags.`,
    );
  }
  fs.writeFileSync(
    typesPath,
    typesSource.replace(
      interfacePattern,
      "$1$2\n  /**\n   * Added in the second schema version.\n   */\n  releaseNote?: string & tags.Default<''>;$3",
    ),
    'utf8',
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function assertMigrationPins(manifest: unknown, specifier: string): void {
  if (!isRecord(manifest) || !isRecord(manifest.scripts)) {
    throw new Error('Expected package.json to contain a scripts object.');
  }
  for (const name of ['release', 'scaffold', 'doctor', 'verify', 'fuzz']) {
    const key = `migration:${name}`;
    const script = manifest.scripts[key];
    if (typeof script !== 'string' || !script.split(/\s+/u).includes(specifier)) {
      throw new Error(`Expected ${key} to pin ${specifier}.`);
    }
  }
}

/** Exercise the same edits a block author makes in the basic scaffold. */
export function editPublishedBlock(cwd: string): void {
  const source = (name: string) => path.join(cwd, 'src', name);
  const types = fs.readFileSync(source('types.ts'), 'utf8')
    .replace(/\bcontent:/u, 'headline:')
    .replace(/\bisVisible\?:/u, 'show?:')
    .replace(/className\?:[^;]+;/u, "subtitle?: string & tags.Default<''>;\n  size?: number & tags.Default<3>;")
    .replace(/schemaVersion\?:[^;]+;/u, "schemaVersion?: string & tags.Default<'1'>;");
  for (const key of [
    'headline:',
    'show?:',
    'subtitle?:',
    'size?:',
    'schemaVersion?: string',
  ]) {
    assert.ok(types.includes(key), `Could not prepare ${key} in src/types.ts`);
  }
  fs.writeFileSync(source('types.ts'), types);

  for (const name of ['edit.tsx', 'save.tsx']) {
    const updated = fs.readFileSync(source(name), 'utf8')
      .replace(/\bisVisible\b/gu, 'show')
      .replace(/attributes\.content\b/gu, 'attributes.headline')
      .replace(/'content'/gu, "'headline'")
      .replace(/\bcontent: __/gu, 'headline: __')
      .replace(/classNameField/gu, 'subtitleField')
      .replace(/attributes\.className\b/gu, 'attributes.subtitle')
      .replace(/'className'/gu, "'subtitle'")
      .replace(/className: __\('CSS Class'/gu, "subtitle: __('Subtitle'")
      .replace(/'CSS Class'/gu, "'Subtitle'")
      .replace('Add an optional CSS class name.', 'Add an optional subtitle.');
    assert.ok(
      updated.includes('attributes.headline') && updated.includes('attributes.show'),
      name,
    );
    fs.writeFileSync(source(name), updated);
  }
}

export function assertPublishedFixtures(
  document: unknown,
): asserts document is Record<string, unknown> {
  assert.ok(
    isRecord(document) && Array.isArray(document.cases),
    'Expected fixture cases',
  );
  assert.equal(document.fromVersion, 'v1');
  assert.equal(document.toVersion, 'v2');
  assert.equal(document.approvedDrops, undefined, 'A removal needs review');
  const cases: unknown[] = document.cases;
  function check(name: string) {
    const item = cases.find((entry) => isRecord(entry) && entry.name === name);
    assert.ok(
      isRecord(item) && isRecord(item.input) && isRecord(item.expected),
      name,
    );
    return { input: item.input, expected: item.expected };
  }
  assert.equal(check('default').expected.size, 3);
  const title = check('rename:content->headline');
  assert.ok(
    typeof title.input.content === 'string' && title.input.content.length > 0,
  );
  assert.equal(title.expected.headline, title.input.content);
  const visibility = check('rename:isVisible->show');
  assert.equal(visibility.input.isVisible, false);
  assert.equal(visibility.expected.show, false);
  const conversion = check('transform:schemaVersion->schemaVersion');
  const legacy = conversion.input.schemaVersion;
  assert.ok(
    typeof legacy === 'number' && Number.isInteger(legacy) && legacy !== 1,
    'Expected a non-default numeric schemaVersion from v1',
  );
  assert.equal(conversion.expected.schemaVersion, String(legacy));
}

export function reviewPublishedRule(source: string): string {
  assert.match(source, /headline: 'content'/u);
  assert.match(source, /show: 'isVisible'/u);
  const unresolved = /export const unresolved = \[([\s\S]*?)\] as const;/u;
  const items = unresolved.exec(source)?.[1];
  assert.match(
    items ?? '',
    /^\s*'schemaVersion: type-change \(number -> string\); transform suggested',?\s*$/u,
  );
  assert.doesNotMatch(source, /subtitle: '(?:content|className)'/u);

  // Only the number conversion needs a decision. A shared type should not
  // produce another rename when a string is removed and a new one is added.
  const reviewed = source
    .replace(unresolved, 'export const unresolved = [] as const;')
    .replace(/^ *\/\/ TODO MIGRATION:.*(?:\r?\n|$)/gmu, '')
    .replace(/  \/\/ schemaVersion: \(legacyValue, legacyInput\) => \{[\s\S]*?  \/\/ \},/u,
      "  schemaVersion: (legacyValue) => String(legacyValue ?? ''),");
  assert.ok(reviewed.includes('schemaVersion: (legacyValue) => String('));
  return reviewed;
}

/** Exercise an expected failure without swallowing an install or compiler error. */
function expectMigrationFailure(
  cwd: string,
  script: 'migration:release' | 'migration:verify',
  flags: string[],
  expected: RegExp,
): string {
  // Agent shells default to JSON, which escapes the quoted values we check.
  const args = ['run', script, '--', ...flags, '--format', 'text'];
  const result = spawnSync(getNpmCommand(), args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 4 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  const output = result.stdout + result.stderr;
  assert.ok(result.status !== null && result.status !== 0, output);
  assert.match(output, expected);
  console.log(output);
  return output;
}

/** Review one generated migration before running the production build. */
export function reviewPublishedMigration(cwd: string, slug: string): void {
  const runScript = (...args: string[]) =>
    run(getNpmCommand(), ['run', ...args], { cwd });
  const review = expectMigrationFailure(
    cwd,
    'migration:release',
    ['--migration-version', 'v2'],
    /Migration release v2 needs review/,
  );
  assert.match(review, /WARN Value loss .*className/u);

  const root = path.join(cwd, 'src/migrations');
  const rule = path.join(root, 'rules', slug, 'v1-to-v2.ts');
  const fixture = path.join(root, 'fixtures', slug, 'v1-to-v2.json');
  const reviewed = reviewPublishedRule(fs.readFileSync(rule, 'utf8'));
  const generated: unknown = readJson(fixture);
  assertPublishedFixtures(generated);
  fs.writeFileSync(rule, reviewed);
  runScript('migration:scaffold', '--', '--all');
  expectMigrationFailure(
    cwd,
    'migration:verify',
    ['--strict'],
    /FAIL Saved values .*approvedDrops\["className"\]/u,
  );
  assert.deepEqual(readJson(fixture), generated);
  const approved = {
    ...generated,
    approvedDrops: {
      className: 'This demo retires its legacy CSS class field.',
    },
  };
  fs.writeFileSync(fixture, JSON.stringify(approved, null, '\t') + '\n');
  runScript('migration:doctor', '--', '--strict');

  // Prove verify checks values, even when a constant string passes the new type.
  const broken = reviewed.replace(
    "(legacyValue) => String(legacyValue ?? '')",
    "() => 'dropped'",
  );
  assert.notEqual(broken, reviewed);
  try {
    fs.writeFileSync(rule, broken);
    expectMigrationFailure(
      cwd,
      'migration:verify',
      ['--strict'],
      /case transform:schemaVersion->schemaVersion has schemaVersion = "dropped", expected/u,
    );
  } finally {
    fs.writeFileSync(rule, reviewed);
  }

  runScript('migration:verify', '--', '--strict', '--deprecations');
  runScript('migration:fuzz', '--', '--iterations', '25', '--seed', '1');
  const config = path.join(root, 'config.ts');
  const previous = fs.readFileSync(config, 'utf8');
  expectMigrationFailure(
    cwd,
    'migration:release',
    ['--migration-version', 'v3'],
    /No migration changes since v2/u,
  );
  assert.deepEqual(readJson(fixture), approved);
  assert.equal(fs.readFileSync(config, 'utf8'), previous);
  assert.equal(fs.existsSync(path.join(root, 'versions/v3')), false);
  assert.equal(fs.readFileSync(rule, 'utf8'), reviewed);
}

export function exercisePublishedMigration(cwd: string, slug: string): void {
  editPublishedBlock(cwd);
  reviewPublishedMigration(cwd, slug);
  smokeWordPressLint(cwd, slug);
  run(getNpmCommand(), ['run', 'check:code'], { cwd });
  runGeneratedProjectBuild(cwd, 'npm');
}

export function smokePublishedMigration(argv: readonly string[]): void {
  const [version, ...extra] = argv;
  if (!version || !/^\d+\.\d+\.\d+$/u.test(version) || extra.length) {
    throw new Error(
      'Usage: node scripts/smoke-published-migration.mjs <x.y.z>',
    );
  }

  // Run the public CLI outside the checkout to avoid workspace links.
  withTempDir('wp-typia-published-migration-', (root) => {
    const specifier = `wp-typia@${version}`;
    const slug = 'migration-smoke';
    const cwd = path.join(root, slug);
    const npm = getNpmCommand();
    run(
      npm,
      [
        'exec',
        '--yes',
        '--',
        specifier,
        'create',
        slug,
        '--template',
        'basic',
        '--with-migration-ui',
        '--package-manager',
        'npm',
        '--yes',
        '--no-install',
      ],
      { cwd: root },
    );

    assertMigrationPins(readJson(path.join(cwd, 'package.json')), specifier);
    run(npm, ['install', '--no-audit', '--no-fund'], { cwd });
    exercisePublishedMigration(cwd, slug);
    console.log(`Verified the published ${specifier} migration from v1 to v2.`);
  });
}
