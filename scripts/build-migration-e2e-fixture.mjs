#!/usr/bin/env node
/**
 * Build the WordPress plugin that `tests/e2e/migration-deprecations.spec.ts`
 * opens in the block editor.
 *
 * The plugin is a basic block scaffolded with the local CLI and released twice:
 * v2 renames `isVisible` to `show` and `schemaVersion` to `schemaRevision`.
 * `wp-typia migrate release` applies the first rename and only suggests the
 * second, so the script accepts it the way a maintainer would. The
 * deprecations come from the generated rule, so the e2e test runs the
 * generated `deprecated.ts` in a real editor:
 *
 * - `isVisible` changes the saved markup, so a hidden v1 block is invalid in v2
 *   and WordPress tries the deprecations.
 * - `schemaVersion` does not change the markup, so a v1 block that stores it is
 *   valid in v2 and only migrates through `isEligible`.
 *
 * The script writes the project to `.e2e/migration-fixture` and adds it to the
 * test environment through `.wp-env.test.override.json`. Both are ignored by
 * git. Run it after `bun run packages:build` and before starting wp-env.
 */
import fs from 'node:fs';
import path from 'node:path';

import {
  getInstallCommand,
  getRunCommand,
  refreshCurrentMigrationSnapshot,
  repoRoot,
  rewriteWorkspaceDependencies,
  run,
  runScaffoldRefreshScripts,
} from './lib/generated-project-smoke-core.mjs';

const entryPath = path.join(repoRoot, 'packages/wp-typia/bin/wp-typia.js');
const fixtureRoot = path.join(repoRoot, '.e2e');
const projectDir = path.join(fixtureRoot, 'migration-fixture');
const packageManager = 'npm';
const runtime = 'node';

const RENAMES = [
  ['isVisible', 'show'],
  ['schemaVersion', 'schemaRevision'],
];

function runCli(args) {
  run(runtime, [entryPath, ...args], { cwd: projectDir });
}

function runScript(scriptName) {
  run('npm', ['run', scriptName], { cwd: projectDir });
}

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

// Rename the attributes in the source the maintainer edits. `sync` then
// regenerates block.json, the manifest and the PHP validator.
function renameAttributes() {
  for (const filePath of listSourceFiles(path.join(projectDir, 'src'))) {
    const source = fs.readFileSync(filePath, 'utf8');
    const renamed = RENAMES.reduce(
      (text, [from, to]) => text.replace(new RegExp(`\\b${from}\\b`, 'gu'), to),
      source,
    );
    if (renamed !== source) {
      fs.writeFileSync(filePath, renamed, 'utf8');
    }
  }
}

function findRulePath() {
  const rulesDir = path.join(projectDir, 'src', 'migrations', 'rules');
  const rulePath = fs
    .readdirSync(rulesDir, { recursive: true })
    .map((entry) => path.join(rulesDir, String(entry)))
    .find((entry) => entry.endsWith('v1-to-v2.ts'));
  if (!rulePath) {
    throw new Error(`migrate release did not write a v1-to-v2 rule in ${rulesDir}.`);
  }
  return rulePath;
}

/**
 * Review the rule as a maintainer would: accept the suggested renames, delete
 * the TODO comments and empty `unresolved`.
 */
function acceptSuggestedRenames() {
  const rulePath = findRulePath();
  let ruleSource = fs.readFileSync(rulePath, 'utf8');
  for (const [from, to] of RENAMES) {
    ruleSource = ruleSource.replace(`  // ${to}: '${from}',`, `  ${to}: '${from}',`);
  }
  ruleSource = ruleSource
    .split('\n')
    .filter((line) => !line.includes('TODO MIGRATION'))
    .join('\n')
    .replace(
      /export const unresolved = \[[\s\S]*?\] as const;/,
      'export const unresolved = [] as const;',
    );
  fs.writeFileSync(rulePath, ruleSource);
}

function assertRuleRenames() {
  const rulePath = findRulePath();
  const ruleSource = fs.readFileSync(rulePath, 'utf8');
  for (const [from, to] of RENAMES) {
    if (!ruleSource.includes(`${to}: '${from}',`)) {
      throw new Error(
        `Expected ${rulePath} to rename ${from} to ${to} in renameMap.\n${ruleSource}`,
      );
    }
  }
}

function writeWpEnvOverride() {
  const testConfig = JSON.parse(
    fs.readFileSync(path.join(repoRoot, '.wp-env.test.json'), 'utf8'),
  );
  const fixturePlugin = `./${path.relative(repoRoot, projectDir)}`;
  fs.writeFileSync(
    path.join(repoRoot, '.wp-env.test.override.json'),
    `${JSON.stringify(
      { plugins: [...testConfig.plugins, fixturePlugin] },
      null,
      2,
    )}\n`,
    'utf8',
  );
}

fs.rmSync(projectDir, { force: true, recursive: true });
fs.mkdirSync(fixtureRoot, { recursive: true });

run(runtime, [
  entryPath,
  projectDir,
  '--template',
  'basic',
  '--namespace',
  'wp-typia-e2e',
  '--with-migration-ui',
  '--yes',
  '--no-install',
  '--package-manager',
  packageManager,
]);

rewriteWorkspaceDependencies(projectDir, packageManager);
const [installCommand, installArgs] = getInstallCommand(packageManager);
run(installCommand, installArgs, { cwd: projectDir });

const packageJson = JSON.parse(
  fs.readFileSync(path.join(projectDir, 'package.json'), 'utf8'),
);
runScaffoldRefreshScripts(projectDir, packageManager, packageJson);
refreshCurrentMigrationSnapshot(projectDir, runtime);

renameAttributes();
runScript('sync');
try {
  runCli(['migrate', 'release', '--migration-version', 'v2']);
} catch {
  // The release stops while a rule needs review; review it and regenerate.
  acceptSuggestedRenames();
  runCli(['migrate', 'scaffold', '--all']);
}
assertRuleRenames();
runCli(['migrate', 'doctor', '--all']);
runCli(['migrate', 'verify', '--all']);

const [buildCommand, buildArgs] = getRunCommand(packageManager);
run(buildCommand, buildArgs, { cwd: projectDir });

writeWpEnvOverride();
console.log(`Built the migration e2e fixture in ${projectDir}`);
