import { spawnSync } from 'node:child_process';
import { afterAll, describe, expect, test } from 'bun:test';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  addLegacyVersion,
  cleanupMigrationTempRoot,
  createAmbiguousRenameProject,
  createManifestAttribute,
  createMigrationTempRoot,
  createMultiBlockMigrationProject,
  createNestedRenameProject,
  createRenameCandidateProject,
  createTypeCoercionProject,
  createUnionProject,
  createVersionedMigrationProject,
  entryPath,
  runCli,
  typecheckMigrationProject,
  writeCurrentSnapshot,
  writeFile,
  writeJson,
} from './helpers/migration-test-harness.js';
import { createMigrationDiff } from '../src/runtime/migration-diff.js';
import { loadMigrationProject } from '../src/runtime/migration-project.js';
import { createMigrationRiskSummary } from '../src/runtime/migration-risk.js';

describe('wp-typia migrate scaffold and diff', () => {
  const tempRoot = createMigrationTempRoot('wp-typia-migration-exec-');
  const GENERATED_MIGRATION_PROJECT_TIMEOUT_MS = 300_000;

  afterAll(() => {
    cleanupMigrationTempRoot(tempRoot);
  });

test('scaffold and verify generate auto-migration artifacts for additive schema changes', () => {
	const projectDir = path.join(tempRoot, 'verify-project');
	createVersionedMigrationProject(projectDir);

	const diffOutput = runCli('node', [entryPath, 'migrate', 'diff', '--from-migration-version', 'v1', '--format', 'text'], {
		cwd: projectDir,
	});
	expect(diffOutput).toContain('Migration diff: v1 -> v3');
	expect(diffOutput).toContain('add-default');

	runCli('node', [entryPath, 'migrate', 'scaffold', '--from-migration-version', 'v1'], {
		cwd: projectDir,
	});

	const rulePath = path.join(projectDir, 'src', 'migrations', 'rules', 'v1-to-v3.ts');
	const deprecatedPath = path.join(projectDir, 'src', 'migrations', 'generated', 'deprecated.ts');
	const fixturePath = path.join(projectDir, 'src', 'migrations', 'fixtures', 'v1-to-v3.json');
	const phpRegistryPath = path.join(projectDir, 'typia-migration-registry.php');

	expect(fs.existsSync(rulePath)).toBe(true);
	expect(fs.existsSync(deprecatedPath)).toBe(true);
	expect(fs.existsSync(fixturePath)).toBe(true);
	expect(fs.existsSync(phpRegistryPath)).toBe(true);

	const ruleSource = fs.readFileSync(rulePath, 'utf8');
	const deprecatedSource = fs.readFileSync(deprecatedPath, 'utf8');
	const fixtureSource = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
	const phpRegistrySource = fs.readFileSync(phpRegistryPath, 'utf8');
	expect(ruleSource).not.toContain('TODO MIGRATION:');
	expect(ruleSource).toContain('isVisible');
	expect(deprecatedSource).toContain('deprecated0');
	expect(Array.isArray(fixtureSource.cases)).toBe(true);
	expect(fixtureSource.cases[0].name).toBe('default');
	expect(phpRegistrySource).toContain("if ( ! defined( 'ABSPATH' ) ) {\n\texit;\n}");
	expect(phpRegistrySource).toContain("'currentMigrationVersion' => 'v3'");
	expect(phpRegistrySource).toContain("'legacyMigrationVersions' =>");
	expect(phpRegistrySource).toContain("'v1'");

	const verifyOutput = runCli('node', [entryPath, 'migrate', 'verify', '--all'], {
		cwd: projectDir,
	});
	expect(verifyOutput).toContain('Verified v1 -> v3');
	expect(verifyOutput).toContain('Migration verification passed for create-block/migration-smoke');
	typecheckMigrationProject(projectDir);
}, { timeout: GENERATED_MIGRATION_PROJECT_TIMEOUT_MS });

test('scaffold exposes renameMap and transforms helpers for rename candidates', () => {
	const projectDir = path.join(tempRoot, 'rename-project');
	createRenameCandidateProject(projectDir);

	const diffOutput = runCli('node', [entryPath, 'migrate', 'diff', '--from-migration-version', 'v1', '--format', 'text'], {
		cwd: projectDir,
	});
	expect(diffOutput).toContain('Auto-applied renames:');
	expect(diffOutput).toContain('content <- headline');

	runCli('node', [entryPath, 'migrate', 'scaffold', '--from-migration-version', 'v1'], {
		cwd: projectDir,
	});

	const rulePath = path.join(projectDir, 'src', 'migrations', 'rules', 'v1-to-v3.ts');
	const fixturePath = path.join(projectDir, 'src', 'migrations', 'fixtures', 'v1-to-v3.json');
	const ruleSource = fs.readFileSync(rulePath, 'utf8');
	const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));

	expect(ruleSource).toContain('export const renameMap');
	expect(ruleSource).toContain("content: 'headline'");
	expect(ruleSource).toContain('export const transforms');
	expect(ruleSource).not.toContain('content: rename candidate from headline');
	expect(ruleSource).toContain(
		[
			'content: resolveMigrationAttribute(',
			'      currentAttributes.content,',
			"      'content',",
		].join('\n'),
	);
	expect(fixture.cases.some((entry: { name: string }) => entry.name === 'rename:headline->content')).toBe(true);

	// The rule types the current manifest instead of using the widened JSON import.
	expect(ruleSource).toContain(
		'parseManifestDocument<ManifestDocument>(rawCurrentManifest).attributes ?? {}',
	);

	// The legacy `headline` attribute lets a block with valid markup migrate.
	const deprecatedSource = fs.readFileSync(
		path.join(projectDir, 'src', 'migrations', 'generated', 'deprecated.ts'),
		'utf8',
	);
	expect(deprecatedSource).toContain(
		"const legacyOnlyAttributes: readonly string[] = ['headline'];",
	);
	expect(deprecatedSource).toContain(
		'return selectLegacyVersion(attributes) === 0;',
	);
	expect(deprecatedSource).not.toMatch(/\b[a-z]+_\d+\b/);

	// verify runs in Node, so it must not load the legacy save components.
	const verifySource = fs.readFileSync(
		path.join(projectDir, 'src', 'migrations', 'generated', 'verify.ts'),
		'utf8',
	);
	expect(verifySource).not.toContain("from './deprecated'");

	const verifyOutput = runCli('node', [entryPath, 'migrate', 'verify', '--all'], {
		cwd: projectDir,
	});
	expect(verifyOutput).toContain('Verified v1 -> v3');
	typecheckMigrationProject(projectDir);
}, { timeout: GENERATED_MIGRATION_PROJECT_TIMEOUT_MS });

test('verify can exercise actual deprecations without importing a browser save', () => {
  const cwd = path.join(tempRoot, 'verify-deprecations');
  createRenameCandidateProject(cwd);
  runCli('node', [entryPath, 'migrate', 'scaffold', '--all'], { cwd });
  const root = path.join(cwd, 'src/migrations');
  const dir = path.join(root, 'generated');
  const file = path.join(dir, 'deprecated.ts');
  const source = fs.readFileSync(file, 'utf8');
  const files = fs.readdirSync(dir);
  const fixtures = path.join(root, 'fixtures/v1-to-v3.json');
  const document = JSON.parse(fs.readFileSync(fixtures, 'utf8'));
  document.cases.push({
    name: 'explicit null lock',
    input: { headline: 'No lock', lock: null },
    expected: { content: 'No lock' },
  });
  fs.writeFileSync(fixtures, JSON.stringify(document));
  fs.writeFileSync(
    path.join(root, 'versions/v1/save.tsx'),
    "throw new Error('a legacy save module was executed');\nexport default function Save() { return null; }\n",
  );
  const flags = [entryPath, 'migrate', 'verify', '--all', '--deprecations'];
  const output = runCli('node', flags, { cwd });
  expect(output).toContain('Verified deprecations');
  expect(output).toMatch(/[1-9] uniquely identifiable saved case/);
  expect(fs.readFileSync(file, 'utf8')).toBe(source);
  expect(fs.readdirSync(dir)).toEqual(files);

  for (const [broken, error] of [
    [source + '\nif (process.pid) process.exit(0);\n', 'without completing the deprecation checks'],
    [source.replace('=== 0;', '=== 42;'), 'isEligible'],
    [source.replace('...keepSupportAttributes(attributes),', '...keepSupportAttributes({}),'), 'lost the block lock'],
    [source.replace('...rule0.migrate(attributes),', "...rule0.migrate(attributes), content: 'overridden',"), 'migrate content'],
  ] as const) {
    expect(broken).not.toBe(source);
    fs.writeFileSync(file, broken);
    const attempt = spawnSync('node', [...flags, '--format', 'json'], { cwd, encoding: 'utf8' });
    expect(attempt.status).toBe(1);
    expect(attempt.stdout).toBe('');
    expect(JSON.parse(attempt.stderr).error.message).toContain(error);
    expect(fs.readFileSync(file, 'utf8')).toBe(broken);
    expect(fs.readdirSync(dir)).toEqual(files);
  }
  // The regular rule-only check has no dependency on the editor file.
  runCli('node', [entryPath, 'migrate', 'verify', '--all'], { cwd });
}, { timeout: GENERATED_MIGRATION_PROJECT_TIMEOUT_MS });

test('only one legacy version is eligible for a saved block', () => {
	// v1 stores `headline`; v2 stores `headline` and `summary`; v3 stores
	// `content` and `summary`. WordPress checks every deprecation against the
	// same saved attributes, so if v1 were eligible too, it would replace the
	// v2 result and lose `summary`.
	const projectDir = path.join(tempRoot, 'eligibility-project');
	createRenameCandidateProject(projectDir);
	writeFile(
		path.join(projectDir, 'src', 'types.ts'),
		`export interface RenameAttributes {\n\tcontent: string;\n\tsummary: string;\n}\n`,
	);
	writeJson(path.join(projectDir, 'block.json'), {
		apiVersion: 3,
		attributes: {
			content: { type: 'string' },
			summary: { type: 'string' },
		},
		name: 'create-block/rename-smoke',
		title: 'Rename Smoke',
	});
	writeJson(path.join(projectDir, 'typia.manifest.json'), {
		attributes: {
			content: createManifestAttribute('string', { required: true }),
			summary: createManifestAttribute('string', { required: true }),
		},
		manifestVersion: 2,
		sourceType: 'RenameAttributes',
	});
	writeCurrentSnapshot(projectDir);
	// v1 declares `align` itself; v3 gets it from `supports.align`.
	writeJson(
		path.join(projectDir, 'src', 'migrations', 'versions', 'v1', 'block.json'),
		{
			apiVersion: 3,
			attributes: {
				align: { type: 'string' },
				headline: { type: 'string' },
			},
			name: 'create-block/rename-smoke',
			title: 'Rename Smoke',
		},
	);
	const configPath = path.join(projectDir, 'src', 'migrations', 'config.ts');
	fs.writeFileSync(
		configPath,
		fs
			.readFileSync(configPath, 'utf8')
			.replace('["v1", "v3"]', '["v1", "v2", "v3"]'),
	);
	const v2Dir = path.join(projectDir, 'src', 'migrations', 'versions', 'v2');
	writeJson(path.join(v2Dir, 'block.json'), {
		apiVersion: 3,
		attributes: {
			headline: { type: 'string' },
			summary: { type: 'string' },
		},
		name: 'create-block/rename-smoke',
		title: 'Rename Smoke',
	});
	writeJson(path.join(v2Dir, 'typia.manifest.json'), {
		attributes: {
			headline: createManifestAttribute('string', { required: true }),
			summary: createManifestAttribute('string', { required: true }),
		},
		manifestVersion: 2,
		sourceType: 'RenameAttributes',
	});
	// The same markup as v1's save.
	writeFile(
		path.join(v2Dir, 'save.tsx'),
		`export default function Save({ attributes }: { attributes: any }) {\n\treturn attributes.headline ?? null;\n}\n`,
	);
	for (const version of ['v1', 'v2']) {
		runCli('node', [entryPath, 'migrate', 'scaffold', '--from-migration-version', version], {
			cwd: projectDir,
		});
	}

	const deprecatedSource = fs.readFileSync(
		path.join(projectDir, 'src', 'migrations', 'generated', 'deprecated.ts'),
		'utf8',
	);
	expect(deprecatedSource).toContain('return selectLegacyVersion(attributes) === 0;');
	expect(deprecatedSource).toContain('return selectLegacyVersion(attributes) === 1;');
	// `align` comes from block supports, so it is no evidence of v1.
	expect(deprecatedSource).toContain(
		"const legacyOnlyAttributes: readonly string[] = ['headline'];",
	);
	expect(deprecatedSource).toContain(
		[
			'const schemaAttributeNames: readonly string[] = [',
			"  'content',",
			"  'headline',",
			"  'summary',",
			'];',
		].join('\n'),
	);

	// Run the generated selection against the two snapshots' attributes:
	// entry 0 is v2, entry 1 is v1.
	const selectionStart = deprecatedSource.indexOf('const schemaAttributeNames');
	const selectionEnd =
		deprecatedSource.indexOf(
			'\n}\n',
			deprecatedSource.indexOf('function selectLegacyVersion'),
		) + 3;
	const selectionSource = new Bun.Transpiler({ loader: 'ts' }).transformSync(
		deprecatedSource.slice(selectionStart, selectionEnd),
	);
	const { keepSupportAttributes, selectLegacyVersion } = new Function(
		'block0',
		'block1',
		`${selectionSource}\nreturn { keepSupportAttributes, selectLegacyVersion };`,
	)(
		// The snapshots' attributes: v2, then v1, which declares `align` itself.
		{ attributes: { headline: {}, summary: {} } },
		{ attributes: { align: {}, headline: {} } },
	) as {
		keepSupportAttributes: (
			attributes: Record<string, unknown>,
		) => Record<string, unknown>;
		selectLegacyVersion: (attributes: Record<string, unknown>) => number;
	};

	// `migrate` keeps the attributes that block supports add, which the rules
	// do not return.
	expect(
		keepSupportAttributes({ headline: 'Hi', lock: { move: true }, align: 'wide' }),
	).toEqual({ align: 'wide', lock: { move: true } });
	expect(deprecatedSource).toContain('...keepSupportAttributes(attributes),');

	const saved = { headline: 'Hello', summary: 'Keep me' };
	expect(selectLegacyVersion(saved)).toBe(0);
	// Both versions define `headline` alone: the newer one wins.
	expect(selectLegacyVersion({ headline: 'Hi' })).toBe(0);
	// Attributes that block supports add do not decide the version.
	expect(selectLegacyVersion({ ...saved, align: 'wide' })).toBe(0);
	expect(selectLegacyVersion({ headline: 'Hi', align: 'wide' })).toBe(0);
	// A block saved by the current version matches none, with or without
	// `align`, so opening it keeps `content`.
	expect(selectLegacyVersion({ content: 'Hi', summary: 'Keep me' })).toBe(-1);
	expect(selectLegacyVersion({ content: 'Keep me', align: 'wide' })).toBe(-1);

	// The selected v2 migration keeps `summary`.
	const checkPath = path.join(projectDir, 'check-summary.ts');
	fs.writeFileSync(
		checkPath,
		[
			"import { migrate } from './src/migrations/rules/v2-to-v3';",
			`console.log(JSON.stringify(migrate(${JSON.stringify(saved)})));`,
		].join('\n'),
	);
	const migratedOutput = runCli(
		path.join(projectDir, 'node_modules', '.bin', 'ttsx'),
		[checkPath],
		{ cwd: projectDir },
	);
	fs.rmSync(checkPath);
	const outputLines = migratedOutput.trim().split('\n');
	expect(JSON.parse(outputLines[outputLines.length - 1] ?? '')).toEqual({
		content: 'Hello',
		summary: 'Keep me',
	});
	typecheckMigrationProject(projectDir);
}, { timeout: GENERATED_MIGRATION_PROJECT_TIMEOUT_MS });

test('scaffold auto-applies nested leaf rename candidates', () => {
	const projectDir = path.join(tempRoot, 'nested-rename-project');
	createNestedRenameProject(projectDir);

	const diffOutput = runCli('node', [entryPath, 'migrate', 'diff', '--from-migration-version', 'v1', '--format', 'text'], {
		cwd: projectDir,
	});
	expect(diffOutput).toContain('settings.label <- settings.title');

	runCli('node', [entryPath, 'migrate', 'scaffold', '--from-migration-version', 'v1'], {
		cwd: projectDir,
	});

	const rulePath = path.join(projectDir, 'src', 'migrations', 'rules', 'v1-to-v3.ts');
	const fixturePath = path.join(projectDir, 'src', 'migrations', 'fixtures', 'v1-to-v3.json');
	const ruleSource = fs.readFileSync(rulePath, 'utf8');
	const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));

	expect(ruleSource).toContain("'settings.label': 'settings.title'");
	expect(ruleSource).toContain(
		[
			'settings: resolveMigrationAttribute(',
			'      currentAttributes.settings,',
			"      'settings',",
		].join('\n'),
	);
	expect(
		fixture.cases.some((entry: { name: string }) => entry.name === 'rename:settings.title->settings.label'),
	).toBe(true);

	const verifyOutput = runCli('node', [entryPath, 'migrate', 'verify', '--all'], {
		cwd: projectDir,
	});
	expect(verifyOutput).toContain('Verified v1 -> v3');
});

test('ambiguous rename candidates stay unresolved', () => {
	const projectDir = path.join(tempRoot, 'ambiguous-rename-project');
	createAmbiguousRenameProject(projectDir);

	runCli('node', [entryPath, 'migrate', 'scaffold', '--from-migration-version', 'v1'], {
		cwd: projectDir,
	});

	const rulePath = path.join(projectDir, 'src', 'migrations', 'rules', 'v1-to-v3.ts');
	const ruleSource = fs.readFileSync(rulePath, 'utf8');

	expect(ruleSource).toContain("// content: 'headline',");
	expect(ruleSource).toContain('rename candidate from');
});

async function eligibleVersions(cwd: string) {
  runCli('node', [entryPath, 'migrate', 'scaffold', '--all'], { cwd });
  const module = path.join(cwd, 'src/migrations/generated/deprecated.ts');
  const { deprecated }: {
    deprecated: Array<{ isEligible?: (
      attributes: Record<string, unknown>,
    ) => boolean }>;
  } = await import(module);
  return (attributes: Record<string, unknown>) =>
    deprecated.map((entry) => entry.isEligible?.(attributes) ?? false);
}

test('a saved scalar type can select exactly one deprecation without a rename', async () => {
  const cwd = path.join(tempRoot, 'saved-kind');
  createTypeCoercionProject(cwd);
  addLegacyVersion(cwd, 'v2', 'v1');
  const dir = path.join(cwd, 'src/migrations/versions/v2');
  writeJson(path.join(dir, 'block.json'), {
    apiVersion: 3,
    name: 'create-block/coercion-smoke',
    attributes: { clickCount: { type: 'boolean' } },
  });
  writeJson(path.join(dir, 'typia.manifest.json'), {
    attributes: { clickCount: createManifestAttribute('boolean') },
    manifestVersion: 2,
    sourceType: 'CoercionAttributes',
  });
  const eligible = await eligibleVersions(cwd);
  expect(eligible({ clickCount: false, lock: { move: true } })).toEqual([true, false]);
  expect(eligible({ clickCount: '42', align: 'wide' })).toEqual([false, true]);
  expect(eligible({ clickCount: '' })).toEqual([false, true]);
  for (const value of [0, 42, null, [], {}, undefined]) {
    expect(eligible({ clickCount: value })).toEqual([false, false]);
  }
  expect(eligible({})).toEqual([false, false]);
});

test('a type shared by two historical versions is ambiguous', async () => {
  const cwd = path.join(tempRoot, 'ambiguous-kind');
  createTypeCoercionProject(cwd);
  addLegacyVersion(cwd, 'v2', 'v1');
  const eligible = await eligibleVersions(cwd);
  expect(eligible({ clickCount: '42' })).toEqual([false, false]);
  expect(eligible({ clickCount: 42 })).toEqual([false, false]);
});

test('markup attributes and inconsistent snapshots cannot trigger a type-only migration', async () => {
  for (const [name, attribute] of [
    ['html', { type: 'string', source: 'html', selector: 'span' }],
    ['local', { type: 'string', role: 'local' }],
    ['mismatch', { type: 'boolean' }],
  ] as const) {
    const cwd = path.join(tempRoot, 'unsupported-' + name);
    createTypeCoercionProject(cwd);
    writeJson(path.join(cwd, 'src/migrations/versions/v1/block.json'), {
      apiVersion: 3,
      name: 'create-block/coercion-smoke',
      attributes: { clickCount: attribute },
    });
    const eligible = await eligibleVersions(cwd);
    expect(eligible({ clickCount: '42' })).toEqual([false]);
    expect(eligible({ clickCount: false })).toEqual([false]);
  }
});

test('scaffold suggests transform bodies for semantic coercion', () => {
	const projectDir = path.join(tempRoot, 'coercion-project');
	createTypeCoercionProject(projectDir);

	runCli('node', [entryPath, 'migrate', 'scaffold', '--from-migration-version', 'v1'], {
		cwd: projectDir,
	});

	const rulePath = path.join(projectDir, 'src', 'migrations', 'rules', 'v1-to-v3.ts');
	const ruleSource = fs.readFileSync(rulePath, 'utf8');

	expect(ruleSource).toContain('export const transforms');
	expect(ruleSource).toContain(
		'// clickCount: (legacyValue, legacyInput) => {',
	);
	expect(ruleSource).toContain(
		"//   const numericValue = typeof legacyValue === 'number'",
	);
	// The type change and its transform suggestion are one unresolved item.
	expect(ruleSource).toContain(
		"'clickCount: type-change (string -> number); transform suggested',",
	);
	expect(ruleSource).not.toContain('clickCount: transform suggested from');
	typecheckMigrationProject(projectDir);
}, { timeout: GENERATED_MIGRATION_PROJECT_TIMEOUT_MS });

test('union diff distinguishes additive and removal changes', () => {
	const additiveProjectDir = path.join(tempRoot, 'union-additive-project');
	createUnionProject(additiveProjectDir, { removeBranch: false });
	const additiveOutput = runCli('node', [entryPath, 'migrate', 'diff', '--from-migration-version', 'v1', '--format', 'text'], {
		cwd: additiveProjectDir,
	});
	expect(additiveOutput).toContain('union-branch-addition');

	const removalProjectDir = path.join(tempRoot, 'union-removal-project');
	createUnionProject(removalProjectDir, { removeBranch: true });
	const removalOutput = runCli('node', [entryPath, 'migrate', 'diff', '--from-migration-version', 'v1', '--format', 'text'], {
		cwd: removalProjectDir,
	});
	expect(removalOutput).toContain('union-branch-removal');
});

test('risk summary classifies additive, rename, transform, and union-breaking edges', () => {
	const additiveProjectDir = path.join(tempRoot, 'risk-additive-project');
	createVersionedMigrationProject(additiveProjectDir);
	const additiveSummary = createMigrationRiskSummary(
		createMigrationDiff(loadMigrationProject(additiveProjectDir), 'v1', 'v3'),
	);
	expect(additiveSummary.additive.count).toBeGreaterThan(0);

	const renameProjectDir = path.join(tempRoot, 'risk-rename-project');
	createRenameCandidateProject(renameProjectDir);
	const renameSummary = createMigrationRiskSummary(
		createMigrationDiff(loadMigrationProject(renameProjectDir), 'v1', 'v3'),
	);
	expect(renameSummary.rename.count).toBeGreaterThan(0);

	const transformProjectDir = path.join(tempRoot, 'risk-transform-project');
	createTypeCoercionProject(transformProjectDir);
	const transformSummary = createMigrationRiskSummary(
		createMigrationDiff(loadMigrationProject(transformProjectDir), 'v1', 'v3'),
	);
	expect(transformSummary.semanticTransform.count).toBeGreaterThan(0);

	const unionProjectDir = path.join(tempRoot, 'risk-union-project');
	createUnionProject(unionProjectDir, { removeBranch: true });
	const unionSummary = createMigrationRiskSummary(
		createMigrationDiff(loadMigrationProject(unionProjectDir), 'v1', 'v3'),
	);
	expect(unionSummary.unionBreaking.count).toBeGreaterThan(0);
});

test('multi-block configs load and scaffold per-target migration artifacts', () => {
	const projectDir = path.join(tempRoot, 'multi-block-project');
	createMultiBlockMigrationProject(projectDir, { includeLegacyChild: true });

	const state = loadMigrationProject(projectDir);
	expect(state.blocks).toHaveLength(2);
	expect(state.blocks.map((block) => block.key)).toEqual([
		'multi-parent',
		'multi-parent-item',
	]);

	runCli('node', [entryPath, 'migrate', 'scaffold', '--from-migration-version', 'v1'], {
		cwd: projectDir,
	});

	expect(
		fs.existsSync(
			path.join(projectDir, 'src', 'migrations', 'rules', 'multi-parent', 'v1-to-v3.ts'),
		),
	).toBe(true);
	expect(
		fs.existsSync(
			path.join(projectDir, 'src', 'migrations', 'rules', 'multi-parent-item', 'v1-to-v3.ts'),
		),
	).toBe(true);
	expect(
		fs.existsSync(
			path.join(projectDir, 'src', 'migrations', 'generated', 'multi-parent', 'registry.ts'),
		),
	).toBe(true);
	expect(
		fs.existsSync(
			path.join(projectDir, 'src', 'migrations', 'generated', 'multi-parent-item', 'registry.ts'),
		),
	).toBe(true);
	expect(
		fs.existsSync(path.join(projectDir, 'src', 'migrations', 'generated', 'index.ts')),
	).toBe(true);
	const phpRegistry = fs.readFileSync(
		path.join(projectDir, 'typia-migration-registry.php'),
		'utf8',
	);
	expect(phpRegistry).toContain("'blocks' =>");
	expect(phpRegistry).toContain("'multi-parent'");
	expect(phpRegistry).toContain("'multi-parent-item'");
	typecheckMigrationProject(projectDir);
}, { timeout: GENERATED_MIGRATION_PROJECT_TIMEOUT_MS });

test('createMigrationDiff requires an explicit block key for multi-block projects', () => {
	const projectDir = path.join(tempRoot, 'multi-block-diff-project');
	createMultiBlockMigrationProject(projectDir, { includeLegacyChild: true });
	const state = loadMigrationProject(projectDir);

	expect(() =>
		createMigrationDiff(state, 'v1', 'v3'),
	).toThrow(/block key is required/i);
	expect(() =>
		createMigrationDiff(
			state,
			{ key: 'missing-block' } as any,
			'v1',
			'v3',
		),
	).toThrow(/Unknown migration block key: missing-block/);
});

test('plan, diff, and scaffold reject same-version migration edges early', () => {
	const projectDir = path.join(tempRoot, 'same-version-edge-project');
	createVersionedMigrationProject(projectDir);

	expect(() =>
		runCli('node', [entryPath, 'migrate', 'plan', '--from-migration-version', 'v3'], {
			cwd: projectDir,
		}),
	).toThrow(/migrate plan` requires different source and target migration versions[\s\S]*v3/);

	expect(() =>
		runCli('node', [entryPath, 'migrate', 'diff', '--from-migration-version', 'v3'], {
			cwd: projectDir,
		}),
	).toThrow(/migrate diff` requires different source and target migration versions[\s\S]*v3/);

	expect(() =>
		runCli('node', [entryPath, 'migrate', 'scaffold', '--from-migration-version', 'v1', '--to-migration-version', 'v1'], {
			cwd: projectDir,
		}),
	).toThrow(/migrate scaffold` requires different source and target migration versions[\s\S]*v1/);
});
});
