import { expect, test } from 'bun:test';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { probeWordPressLint } from '../src/runtime/doctor/cli-doctor-lint-probe.js';
import { getTtsxImportWarning } from '../src/runtime/shared/ttsc-lint-config.js';
import { getDoctorChecks, runDoctor } from '../src/runtime/cli-doctor.js';
import { resolveWorkspaceBootstrapPath } from '../src/runtime/cli-doctor-workspace-shared.js';

const sourceRoot = resolve(import.meta.dir, '..', 'src', 'runtime', 'doctor');
const migrationRoot = resolve(
  import.meta.dir,
  '..',
  'src',
  'runtime',
  'migration',
);

test('cli-doctor keeps environment and workspace checks in dedicated modules', () => {
	const cliDoctorSource = readFileSync(resolve(sourceRoot, 'cli-doctor.ts'), 'utf8');
	const environmentSource = readFileSync(
		resolve(sourceRoot, 'cli-doctor-environment.ts'),
		'utf8',
	);
	const workspaceSource = readFileSync(
		resolve(sourceRoot, 'cli-doctor-workspace.ts'),
		'utf8',
	);
	const standaloneSource = readFileSync(
		resolve(sourceRoot, 'cli-doctor-standalone.ts'),
		'utf8',
	);
	const standaloneRestSource = readFileSync(
		resolve(sourceRoot, 'cli-doctor-standalone-rest.ts'),
		'utf8',
	);
	const standaloneSharedSource = readFileSync(
		resolve(sourceRoot, 'cli-doctor-standalone-shared.ts'),
		'utf8',
	);
	const workspaceBlocksSource = readFileSync(
		resolve(sourceRoot, 'cli-doctor-workspace-blocks.ts'),
		'utf8',
	);
	const workspaceBlockAddonsSource = readFileSync(
		resolve(sourceRoot, 'cli-doctor-workspace-block-addons.ts'),
		'utf8',
	);
	const workspaceBlockIframeSource = readFileSync(
		resolve(sourceRoot, 'cli-doctor-workspace-block-iframe.ts'),
		'utf8',
	);
	const workspaceBlockMetadataSource = readFileSync(
		resolve(sourceRoot, 'cli-doctor-workspace-block-metadata.ts'),
		'utf8',
	);
	const workspaceBindingsSource = readFileSync(
		resolve(sourceRoot, 'cli-doctor-workspace-bindings.ts'),
		'utf8',
	);
	const workspaceFeaturesSource = readFileSync(
		resolve(sourceRoot, 'cli-doctor-workspace-features.ts'),
		'utf8',
	);
	const workspaceFeatureAbilitiesSource = readFileSync(
		resolve(sourceRoot, 'cli-doctor-workspace-features-abilities.ts'),
		'utf8',
	);
	const workspaceFeatureAdminViewsSource = readFileSync(
		resolve(sourceRoot, 'cli-doctor-workspace-features-admin-views.ts'),
		'utf8',
	);
	const workspaceFeatureAiSource = readFileSync(
		resolve(sourceRoot, 'cli-doctor-workspace-features-ai.ts'),
		'utf8',
	);
	const workspaceFeatureEditorPluginsSource = readFileSync(
		resolve(sourceRoot, 'cli-doctor-workspace-features-editor-plugins.ts'),
		'utf8',
	);
	const workspaceFeaturePostMetaSource = readFileSync(
		resolve(sourceRoot, 'cli-doctor-workspace-features-post-meta.ts'),
		'utf8',
	);
	const workspaceFeatureRestSource = readFileSync(
		resolve(sourceRoot, 'cli-doctor-workspace-features-rest.ts'),
		'utf8',
	);
	const workspacePackageSource = readFileSync(
		resolve(sourceRoot, 'cli-doctor-workspace-package.ts'),
		'utf8',
	);
	const workspaceWordPressVersionSource = readFileSync(
		resolve(sourceRoot, 'cli-doctor-wordpress-version.ts'),
		'utf8',
	);
	const workspaceSharedSource = readFileSync(
		resolve(sourceRoot, 'cli-doctor-workspace-shared.ts'),
		'utf8',
	);
	const migrationDoctorSource = readFileSync(
		resolve(migrationRoot, 'migration-maintenance-verify.ts'),
		'utf8',
	);

	expect(cliDoctorSource).toContain("from './cli-doctor-environment.js'");
	expect(cliDoctorSource).toContain("from './cli-doctor-workspace.js'");
	expect(cliDoctorSource).toContain('await getWorkspaceDoctorChecks(cwd, {');
	expect(cliDoctorSource).toContain(
		'wordpressVersionCheck: options.wordpressVersionCheck,',
	);
	expect(cliDoctorSource).toContain('const defaultDoctorLinePrinter');
	expect(cliDoctorSource).toContain('process.stdout.write(`${line}\\n`)');
	expect(cliDoctorSource).not.toContain('console.log(formatDoctorCheckLine');
	expect(cliDoctorSource).not.toContain('console.log(summaryLine');
	expect(cliDoctorSource).not.toContain('function readCommandVersion(');
	expect(cliDoctorSource).not.toContain('function checkWorkspacePackageMetadata(');
	expect(cliDoctorSource).not.toContain('function checkWorkspaceBindingBootstrap(');
	expect(environmentSource).toContain('export async function getEnvironmentDoctorChecks(');
	expect(environmentSource).toContain("from './cli-doctor-workspace-shared.js'");
	expect(environmentSource).not.toContain('function createDoctorCheck(');
	expect(workspaceSource).toContain('export async function getWorkspaceDoctorChecks(');
	expect(workspaceSource).toContain('getStandaloneScaffoldDoctorChecks(');
	expect(workspaceSource).toContain('tryResolveStandaloneScaffoldProject(');
	expect(standaloneSource).toContain(
		'export async function getStandaloneScaffoldDoctorChecks(',
	);
	expect(standaloneSource).toContain(
		"from './cli-doctor-standalone-rest.js'",
	);
	expect(standaloneRestSource).toContain(
		'export function parseStandaloneRestConfig(',
	);
	expect(standaloneRestSource).toContain(
		'export async function checkStandaloneRestArtifacts(',
	);
	expect(standaloneSource).toContain(
		"from './cli-doctor-standalone-shared.js'",
	);
	expect(standaloneRestSource).toContain(
		"from './cli-doctor-standalone-shared.js'",
	);
	for (const helperName of [
		'hasTypeScriptSyntaxErrors',
		'isProjectLocalRelativePath',
		'isSafeProjectRelativePath',
	]) {
		expect(standaloneSharedSource).toContain(`export function ${helperName}(`);
		expect(standaloneSource).not.toContain(`function ${helperName}(`);
		expect(standaloneRestSource).not.toContain(`function ${helperName}(`);
	}
	expect(standaloneRestSource).not.toContain('execFileSync(');
	expect(standaloneRestSource).not.toContain('spawnSync(');
	expect(standaloneSource).toContain(
		'metadataCore.runSyncBlockMetadata(freshnessOptions, {',
	);
	expect(standaloneSource).not.toContain('execFileSync(');
	expect(standaloneSource).not.toContain('spawnSync(');
	expect(workspaceSource).toContain('readWorkspaceInventoryAsync(');
	expect(workspaceSource).toContain('prepareWorkspacePackageDoctorSnapshot(');
	expect(workspaceSource).toContain("from './cli-doctor-workspace-bindings.js'");
	expect(workspaceSource).toContain("from './cli-doctor-workspace-blocks.js'");
	expect(workspaceSource).toContain("from './cli-doctor-workspace-features.js'");
	expect(workspaceSource).toContain("from './cli-doctor-workspace-package.js'");
	expect(workspaceSource).toContain("from './cli-doctor-wordpress-version.js'");
	expect(workspaceSource).toContain('intentionally stay synchronous');
	expect(workspaceSharedSource).toContain('category collectors remain synchronous');
	expect(migrationDoctorSource).toContain('synchronous maintenance command');
	expect(workspaceSource).not.toContain('function checkWorkspaceBlockMetadata(');
	expect(workspaceSource).not.toContain('function checkWorkspaceBindingBootstrap(');
	expect(workspaceSource).not.toContain('function checkWorkspaceAbilityBootstrap(');
	expect(workspaceSource).toContain('getWorkspaceBlockDoctorChecks(workspace, inventory)');
	expect(workspaceSource).toContain(
		'getWorkspaceBindingDoctorChecks(workspace, inventory)',
	);
	expect(workspaceSource).toContain(
		'getWorkspaceFeatureDoctorChecks(workspace, inventory)',
	);
	expect(workspaceSource).toContain('getWorkspaceWordPressVersionDoctorChecks(');
	expect(workspaceWordPressVersionSource).toContain(
		'export function getWorkspaceWordPressVersionDoctorChecks(',
	);
	expect(workspaceBlocksSource).toContain('export function getWorkspaceBlockDoctorChecks(');
	expect(workspaceBlocksSource).toContain('getWorkspaceBlockCoreDoctorChecks(');
	expect(workspaceBlocksSource).toContain('getWorkspaceBlockIframeCompatibilityChecks(');
	expect(workspaceBlocksSource).toContain('getWorkspaceBlockAddonDoctorChecks(');
	expect(workspaceBlocksSource).not.toContain('function checkWorkspaceBlockMetadata(');
	expect(workspaceBlocksSource).not.toContain('function checkWorkspaceBlockIframeCompatibility(');
	expect(workspaceBlocksSource).not.toContain('function checkVariationEntrypoint(');
	expect(workspaceBlockMetadataSource).toContain(
		'export function getWorkspaceBlockCoreDoctorChecks(',
	);
	expect(workspaceBlockIframeSource).toContain(
		'export function getWorkspaceBlockIframeCompatibilityChecks(',
	);
	expect(workspaceBlockAddonsSource).toContain(
		'export function getWorkspaceBlockAddonDoctorChecks(',
	);
	expect(workspaceBindingsSource).toContain('export function getWorkspaceBindingDoctorChecks(');
	expect(workspaceFeaturesSource).toContain('export function getWorkspaceFeatureDoctorChecks(');
	expect(workspaceFeaturesSource).toContain('getWorkspaceRestResourceDoctorChecks(');
	expect(workspaceFeaturesSource).toContain('getWorkspacePostMetaDoctorChecks(');
	expect(workspaceFeaturesSource).toContain('getWorkspaceAbilityDoctorChecks(');
	expect(workspaceFeaturesSource).toContain('getWorkspaceAiFeatureDoctorChecks(');
	expect(workspaceFeaturesSource).toContain('getWorkspaceEditorPluginDoctorChecks(');
	expect(workspaceFeaturesSource).toContain('getWorkspaceAdminViewDoctorChecks(');
	expect(workspaceFeaturesSource).not.toContain('function checkWorkspaceRestResourceConfig(');
	expect(workspaceFeaturesSource).not.toContain('function checkWorkspaceAbilityBootstrap(');
	expect(workspaceFeaturesSource).not.toContain('function checkWorkspaceAdminViewConfig(');
	expect(workspaceFeatureRestSource).toContain(
		'export function getWorkspaceRestResourceDoctorChecks(',
	);
	expect(workspaceFeaturePostMetaSource).toContain(
		'export function getWorkspacePostMetaDoctorChecks(',
	);
	expect(workspaceFeatureAbilitiesSource).toContain(
		'export function getWorkspaceAbilityDoctorChecks(',
	);
	expect(workspaceFeatureAiSource).toContain(
		'export function getWorkspaceAiFeatureDoctorChecks(',
	);
	expect(workspaceFeatureEditorPluginsSource).toContain(
		'export function getWorkspaceEditorPluginDoctorChecks(',
	);
	expect(workspaceFeatureAdminViewsSource).toContain(
		'export function getWorkspaceAdminViewDoctorChecks(',
	);
	expect(workspacePackageSource).toContain(
		'export async function prepareWorkspacePackageDoctorSnapshot(',
	);
	expect(workspacePackageSource).toContain("from '../shared/fs-async.js'");
	expect(workspacePackageSource).toContain('Promise.all([');
	expect(workspacePackageSource).not.toMatch(
		/\bfs\.(?:existsSync|readFileSync|readdirSync)\b/u,
	);
	expect(workspacePackageSource).toContain('export function getWorkspacePackageMetadataCheck(');
});

test('cli-doctor resolves workspace bootstrap paths for scoped and unscoped packages', () => {
  const projectDir = resolve('/tmp', 'wp-typia-doctor-demo');

  expect(resolveWorkspaceBootstrapPath(projectDir, '@example/demo-plugin')).toBe(
    join(projectDir, 'demo-plugin.php'),
  );
  expect(resolveWorkspaceBootstrapPath(projectDir, 'demo-plugin')).toBe(
    join(projectDir, 'demo-plugin.php'),
  );
});

test('cli-doctor default output writes through the stdout line printer', async () => {
	const tempDir = mkdtempSync(join(tmpdir(), 'wp-typia-doctor-printer-'));
	const originalLog = console.log;
	const originalWrite = process.stdout.write;
	const stdoutChunks: string[] = [];

	console.log = () => {
		throw new Error('runDoctor should not use console.log as its default printer');
	};
	process.stdout.write = ((chunk: unknown, ...args: unknown[]) => {
		stdoutChunks.push(Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk));
		const callback = args.find(
			(arg): arg is (error?: Error | null) => void => typeof arg === 'function',
		);
		callback?.();
		return true;
	}) as typeof process.stdout.write;

	try {
		await runDoctor(tempDir, { exitPolicy: 'workspace-only' });
	} finally {
		process.stdout.write = originalWrite;
		console.log = originalLog;
		rmSync(tempDir, { force: true, recursive: true });
	}

	expect(stdoutChunks.length).toBeGreaterThan(0);
	expect(stdoutChunks.every((chunk) => chunk.endsWith('\n'))).toBe(true);
	expect(stdoutChunks.join('')).toContain('wp-typia doctor summary:');
});

test('the lint probe runs only on request and requires the right file and diagnostic IDs', async () => {
  const root = mkdtempSync(join(tmpdir(), 'wp typia lint '));
  try {
    const src = join(root, 'src');
    mkdirSync(src);
    writeFileSync(join(src, 'keep.ts'), 'export const keep = true;');
    writeFileSync(join(root, 'package.json'), '{"private":true}');
    writeFileSync(join(root, 'lint.config.mjs'), 'export default {};');
    writeFileSync(
      join(root, 'base.json'),
      '{"compilerOptions":{"allowImportingTsExtensions":true,"noEmit":true}}',
    );
    const config = join(root, 'tsconfig.json');
    writeFileSync(config, '{"extends":"./base.json"}');
    expect(probeWordPressLint(root).code).toBe('wordpress-lint-probe-compiler');

    const pkg = join(root, 'node_modules', 'ttsc');
    mkdirSync(pkg, { recursive: true });
    const manifest = join(pkg, 'package.json');
    writeFileSync(manifest, '{"bin":{"ttsc":"run.cjs"},"version":"0.40.1"}');
    const script = join(pkg, 'run.cjs');
    writeFileSync(script, `
      const fs = require('node:fs');
      const path = require('node:path');
      const assert = require('node:assert/strict');
      fs.writeFileSync('ran.txt', 'yes');
      assert.deepEqual(process.argv.slice(2), ['check', '--noEmit', '--pretty', 'false']);
      const dir = fs.readdirSync('src').find((name) => name.startsWith('wp-typia-probe-'));
      const file = path.join('src', dir, 'check.tsx');
      const text = fs.readFileSync(file, 'utf8');
      assert.ok(text.includes('wp-typia-wrong-domain') && text.includes('useSelect('));
      assert.ok(text.includes('<div onClick'));
      const mode = fs.readFileSync('mode', 'utf8');
      if (mode === 'ignored') process.exit(0);
      if (mode === 'crash') process.exit(2);
      if (mode === 'types') console.error('src/keep.ts:1:1 - error TS2322: mismatch');
      console.log(file + ":3:1 - error TS101: [wordpress/i18n-text-domain] Invalid text domain 'wp-typia-wrong-domain'");
      console.log(file + ":6:1 - warning TS102: [wordpress/exhaustive-deps] useSelect has a missing dependency: 'postId'");
      console.error((mode === 'other' ? 'src/keep.ts' : path.resolve(file)) +
        ':8:1 - error TS103: [wordpress/click-events-have-key-events] Add keyboard support.');
      process.exitCode = 2;
    `);
    const initial = await getDoctorChecks(root);
    expect(initial.some((check) => check.code === 'ttsx-import-extensions')).toBe(true);
    expect(initial.some((check) => check.label === 'WordPress lint probe')).toBe(false);
    expect(existsSync(join(root, 'ran.txt'))).toBe(false);

    for (const [mode, code] of [
      ['ignored', 'missing'],
      ['other', 'missing'],
      ['crash', 'execution'],
      ['types', 'typescript'],
      ['active', 'active'],
    ] as const) {
      writeFileSync(join(root, 'mode'), mode);
      const check = probeWordPressLint(root);
      expect(check.code).toBe('wordpress-lint-probe-' + code);
      expect(check.status).toBe(mode === 'active' ? 'pass' : 'fail');
      expect(readdirSync(src)).toEqual(['keep.ts']);
    }
    const checks = await getDoctorChecks(root, { probeLint: true });
    expect(checks[checks.length - 1]).toMatchObject({
      code: 'wordpress-lint-probe-active',
      scope: 'workspace',
      status: 'pass',
    });
    expect(readFileSync(config, 'utf8')).toBe('{"extends":"./base.json"}');
    writeFileSync(manifest, '{"version":"0.40.2"}');
    expect(getTtsxImportWarning(root)).toBeNull();
    writeFileSync(manifest, '{"version":"0.40.1"}');
    writeFileSync(config, JSON.stringify({
      extends: './base.json',
      compilerOptions: { rewriteRelativeImportExtensions: true },
    }));
    expect(getTtsxImportWarning(root)).toBeNull();
    writeFileSync(config, JSON.stringify({
      extends: './base.json',
      compilerOptions: { allowImportingTsExtensions: false },
    }));
    expect(getTtsxImportWarning(root)).toBeNull();
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
}, { timeout: 30_000 });
