import { afterAll, describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  addLegacyVersion,
  addOfficialWorkspaceInventory,
  cleanupMigrationTempRoot,
  createAmbiguousRenameProject,
  createMigrationTempRoot,
  createMultiBlockMigrationProject,
  createRemovalProject,
  createRenameCandidateProject,
  createTypeCoercionProject,
  createVersionedMigrationProject,
  entryPath,
  runCli,
  writeJson,
} from './helpers/migration-test-harness.js';
import {
  doctorProjectMigrations,
  scaffoldProjectMigrations,
} from '../src/runtime/migrations.js';

describe('wp-typia migrate doctor', () => {
  const tempRoot = createMigrationTempRoot('wp-typia-migration-doctor-');

  afterAll(() => {
    cleanupMigrationTempRoot(tempRoot);
  });

  test('JSON doctor keeps checks and dropped-value warnings in one document', () => {
    const cwd = path.join(tempRoot, 'json-doctor');
    createRemovalProject(cwd);
    scaffoldProjectMigrations(cwd, { fromMigrationVersion: 'v1', renderLine: () => {} });
    const output = runCli('node', [
      entryPath, 'migrate', 'doctor', '--all', '--format', 'json',
    ], { cwd });
    const { ok, data } = JSON.parse(output);
    expect(ok).toBe(true);
    expect(data).toMatchObject({
      command: 'migrate', subcommand: 'doctor', mode: 'check',
      report: { checkedVersions: ['v1'] },
    });
    expect(data.report.checks[0].status).toBe('pass');
    expect(data.report.warnings.join('\n')).toContain('Value loss v1: title');
  });

  test('JSON doctor returns failing checks on stderr without progress on stdout', () => {
    const cwd = path.join(tempRoot, 'json-doctor-failure');
    createVersionedMigrationProject(cwd);
    scaffoldProjectMigrations(cwd, { fromMigrationVersion: 'v1', renderLine: () => {} });
    fs.unlinkSync(path.join(cwd, 'src/migrations/fixtures/v1-to-v3.json'));
    const failed = spawnSync('node', [entryPath, 'migrate', 'doctor', '--all'], {
      cwd, encoding: 'utf8', env: { ...process.env, CODEX_CI: '1' },
    });
    expect(failed.status).not.toBe(0);
    expect(failed.stdout).toBe('');
    const result = JSON.parse(failed.stderr);
    expect(result).toMatchObject({ ok: false, error: { command: 'migrate' } });
    expect(result.error.userMessage).toContain('older posts');
    expect(result.error.nextAction).toContain('Keep any version already used');
    expect(result.error.data.subcommand).toBe('doctor');
    expect(result.error.data.report.failures.join('\n')).toContain('v1-to-v3.json');
  });

  test('strict verification requires an exact, reasoned approval in this fixture before executing rules', () => {
    const cwd = path.join(tempRoot, 'strict-loss');
    createRemovalProject(cwd);
    const renderLine = () => {};
    scaffoldProjectMigrations(cwd, { fromMigrationVersion: 'v1', renderLine });
    const file = path.join(cwd, 'src/migrations/fixtures/v1-to-v3.json');
    const original = fs.readFileSync(file, 'utf8');
    const fixture = JSON.parse(original);
    const failed = spawnSync('node', [
      entryPath, 'migrate', 'doctor', '--strict', '--all', '--format', 'json',
    ], { cwd, encoding: 'utf8' });
    expect(failed.status).toBe(1);
    expect(failed.stdout).toBe('');
    const { report } = JSON.parse(failed.stderr).error.data;
    expect(report.failures.join(' ')).toContain('approvedDrops["title"]');
    expect(report.warnings.join(' ')).toContain('Value loss v1: title');
    const args = [entryPath, 'migrate', 'verify', '--all', '--strict', '--format', 'text'];
    const verifyJson = [...args.slice(0, -1), 'json'];
    const review = spawnSync('node', verifyJson, { cwd, encoding: 'utf8' });
    expect(review.status).toBe(1);
    expect(review.stdout).toBe('');
    const problem = JSON.parse(review.stderr).error;
    expect(problem.data.subcommand).toBe('verify');
    expect(problem.data.report.failures).toEqual(report.failures);
    expect(problem.nextAction).toContain('block owner');
    const blocked = spawnSync('node', args, { cwd, encoding: 'utf8' });
    expect(blocked.status).toBe(1);
    expect(blocked.stdout).not.toContain('Verified v1');
    expect(fs.readFileSync(file, 'utf8')).toBe(original);
    const approvedDrops = { title: 'This block only uses its body in v3.' };
    for (const invalid of [
      { approvedDrops: null },
      { approvedDrops: ['title'] },
      { approvedDrops: { title: true } },
      { approvedDrops: { title: '   ' } },
      { approvedDrops: { '*': 'any' } },
      { approvedDrops: { ...approvedDrops, content: 'stale' } },
      { approvedDrops, toVersion: 'v2' },
    ]) {
      writeJson(file, { ...fixture, ...invalid });
      expect(() => doctorProjectMigrations(cwd, { strict: true, all: true, renderLine }))
        .toThrow('Migration doctor failed');
    }
    writeJson(file, { ...fixture, approvedDrops });
    const approved = spawnSync('node', verifyJson, { cwd, encoding: 'utf8' });
    expect(approved.status).toBe(0);
    expect(approved.stderr).toBe('');
    const verified = JSON.parse(approved.stdout).data;
    expect(verified.report.verifiedVersions).toEqual(['v1']);
    expect(verified.report.failures).toEqual([]);
    expect(verified.output).toContain('Verified v1 -> v3');
    const output = runCli('node', args, { cwd });
    expect(output).toContain('Reviewed 1 intentional removal');
    expect(output).toContain('Verified v1 -> v3');
  }, 120_000);

  test('a declared transform keeps removed inputs with an independent output check', () => {
    const cwd = path.join(tempRoot, 'strict-transform-sources');
    createRemovalProject(cwd);
    const root = path.join(cwd, 'src/migrations');
    const legacy = path.join(root, 'versions/v1/typia.manifest.json');
    const manifest = JSON.parse(fs.readFileSync(legacy, 'utf8'));
    manifest.attributes.suffix = manifest.attributes.title;
    writeJson(legacy, manifest);
    const lines: string[] = [];
    const renderLine = (line: string) => lines.push(line);
    const options = { all: true, strict: true, renderLine };
    scaffoldProjectMigrations(cwd, { fromMigrationVersion: 'v1', renderLine });
    const rule = path.join(root, 'rules/v1-to-v3.ts');
    const fixture = path.join(root, 'fixtures/v1-to-v3.json');
    const initial = JSON.parse(fs.readFileSync(fixture, 'utf8'));
    const source = fs.readFileSync(rule, 'utf8');
    fs.writeFileSync(rule, source.replace(
      /export const transforms: TransformMap = \{[\s\S]*?\};/u,
      "export const transforms: TransformMap = { content: (value, input) => String(input.title) + ': ' + String(value) + String(input.suffix) };",
    ));
    const transformSources = { content: ['title', 'suffix'] };
    const example = {
      name: 'default',
      input: { content: 'Hello', title: 'Saved', suffix: '!' },
      expected: { content: 'Saved: Hello!' },
    };
    scaffoldProjectMigrations(cwd, { fromMigrationVersion: 'v1', renderLine });
    const reviewed = { ...initial, transformSources, cases: [example] };
    writeJson(fixture, reviewed);
    for (const strict of [false, true]) {
      lines.length = 0;
      doctorProjectMigrations(cwd, { ...options, strict });
      expect(lines.join('\n')).not.toContain('WARN Value loss');
    }
    expect(runCli('node', [entryPath, 'migrate', 'verify', '--strict', '--all'], { cwd }))
      .toContain('Verified v1 -> v3');
    for (const patch of [
      { transformSources: { absent: ['title'] } },
      { transformSources: { content: [] } },
      { transformSources: { content: ['title', 'title'] } },
      { transformSources: { content: ['missing'] } },
      { transformSources: true },
      { approvedDrops: { title: 'Stale' } },
      { cases: [{ ...example, input: { content: 'Hello', title: 'Saved' } }] },
      { cases: [{ ...example, expected: undefined }] },
    ]) {
      writeJson(fixture, { ...reviewed, ...patch });
      expect(() => doctorProjectMigrations(cwd, options)).toThrow('Migration doctor failed');
    }
    writeJson(fixture, reviewed);
    fs.writeFileSync(rule, source);
    scaffoldProjectMigrations(cwd, { fromMigrationVersion: 'v1', renderLine });
    expect(() => doctorProjectMigrations(cwd, options)).toThrow('Migration doctor failed');
  }, 120_000);

  test('strict doctor checks saved inputs and their expectations even when the case still exists', () => {
    const cwd = path.join(tempRoot, 'strict-expectation');
    createVersionedMigrationProject(cwd);
    const options = { strict: true, fromMigrationVersion: 'v1', renderLine: () => {} };
    scaffoldProjectMigrations(cwd, options);
    doctorProjectMigrations(cwd, options);
    const file = path.join(cwd, 'src/migrations/fixtures/v1-to-v3.json');
    const fixture = JSON.parse(fs.readFileSync(file, 'utf8'));
    delete fixture.cases[0].expected;
    writeJson(file, fixture);
    doctorProjectMigrations(cwd, { ...options, strict: false });
    const lines: string[] = [];
    expect(() => doctorProjectMigrations(cwd, {
      ...options,
      renderLine: (line) => lines.push(line),
    })).toThrow('Migration doctor failed');
    expect(lines.join('\n')).toContain('FAIL Fixture assertions');
    expect(lines.join('\n')).toContain('isVisible');
  });

  test('a missing automatic rename is a dropped value even when the schema suggests a match', () => {
    const cwd = path.join(tempRoot, 'strict-missing-map');
    createRenameCandidateProject(cwd);
    const lines: string[] = [];
    const options = { strict: true, fromMigrationVersion: 'v1', renderLine: (
      line: string,
    ) => lines.push(line) };
    scaffoldProjectMigrations(cwd, options);
    doctorProjectMigrations(cwd, options);
    const file = path.join(cwd, 'src/migrations/rules/v1-to-v3.ts');
    const source = fs.readFileSync(file, 'utf8');
    for (
      const body of
      ["// content: 'headline',", "unknown: 'headline',", '...legacyMapping,']
    ) {
      lines.length = 0;
      fs.writeFileSync(file, source.replace(/export const renameMap: RenameMap = \{[\s\S]*?\};/u,
        'export const renameMap: RenameMap = {\n' + body + '\n};'));
      expect(() => doctorProjectMigrations(cwd, options)).toThrow('Migration doctor failed');
      expect(lines.join('\n')).toContain(body.includes('...')
        ? 'Cannot check saved values'
        : 'approvedDrops["headline"]');
    }
  });

  function supportsNotes(projectDir: string) {
    const lines: string[] = [];
    doctorProjectMigrations(projectDir, {
      all: true,
      renderLine: (line) => lines.push(line),
    });
    return lines.filter((line) => line.startsWith('NOTE Supports'));
  }

  test('doctor finds missing widths in pre-0.30.1 basic projects without running their editor code', () => {
    const dir = path.join(tempRoot, 'old-basic');
    createVersionedMigrationProject(dir);
    const entry = path.join(dir, 'src/index.tsx');
    fs.writeFileSync(entry, `
      throw new Error('doctor must not execute the entry');
      const scaffoldSupports = {
        html: false, multiple: true, align: ['wide', 'full'],
      } satisfies BlockSupports;
      const registration = buildScaffoldBlockRegistration(
        parseScaffoldBlockMetadata(metadata),
        { supports: scaffoldSupports, edit: Edit, save: Save },
      );
    `);
    scaffoldProjectMigrations(dir, { fromMigrationVersion: 'v1', renderLine() {} });
    const v1 = path.join(dir, 'src/migrations/versions/v1/block.json');
    const before = fs.readFileSync(v1, 'utf8');
    const notes = supportsNotes(dir);
    expect(notes.join('\n')).toContain('src/index.tsx');
    expect(notes.join('\n')).toContain('supports.align');
    expect(notes.join('\n')).toContain('src/migrations/versions/v1/block.json');
    expect(notes.join('\n')).toContain('src/migrations/versions/v3/block.json');
    expect(fs.readFileSync(v1, 'utf8')).toBe(before);

    for (const file of [
      'block.json',
      'src/migrations/versions/v1/block.json',
      'src/migrations/versions/v3/block.json',
    ]) {
      const target = path.join(dir, file);
      writeJson(target, {
        ...JSON.parse(fs.readFileSync(target, 'utf8')),
        supports: { html: false, align: ['wide', 'full'] },
      });
    }
    scaffoldProjectMigrations(dir, { fromMigrationVersion: 'v1', renderLine() {} });
    expect(supportsNotes(dir)).toEqual([]);
  });

  test('doctor scopes metadata differences to the affected block and skips a later child', () => {
    const dir = path.join(tempRoot, 'supports-multi');
    createMultiBlockMigrationProject(dir, { includeLegacyChild: false });
    for (const key of ['multi-parent', 'multi-parent-item']) {
      for (const base of ['src/blocks', 'src/migrations/versions/v3']) {
        const target = path.join(dir, base, key, 'block.json');
        writeJson(target, {
          ...JSON.parse(fs.readFileSync(target, 'utf8')),
          supports: { align: ['wide'], anchor: true },
        });
      }
    }
    scaffoldProjectMigrations(dir, { fromMigrationVersion: 'v1', renderLine() {} });
    const notes = supportsNotes(dir);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toContain('create-block/multi-parent @ v1');
    expect(notes[0]).toContain('supports.align');
    expect(notes[0]).toContain('supports.anchor');
    expect(notes[0]).toContain('src/migrations/versions/v1/multi-parent/block.json');
    expect(notes[0]).toContain('original registration');
  });

  test('doctor ignores unreferenced, commented and dynamic registration settings', () => {
    const dir = path.join(tempRoot, 'unrelated-supports');
    createVersionedMigrationProject(dir);
    fs.writeFileSync(path.join(dir, 'src/index.tsx'), `
      const scaffoldSupports = { align: ['wide', 'full'] } satisfies BlockSupports;
      // buildScaffoldBlockRegistration(metadata, { supports: scaffoldSupports });
      const registration = buildScaffoldBlockRegistration(metadata, {
        supports: { align: getWidths() }
      });
    `);
    scaffoldProjectMigrations(dir, { fromMigrationVersion: 'v1', renderLine() {} });
    expect(supportsNotes(dir)).toEqual([]);
  });

  test('doctor limits support notes to the selected history and still fails on broken metadata', () => {
    const dir = path.join(tempRoot, 'selected-supports');
    createVersionedMigrationProject(dir);
    addLegacyVersion(dir, 'v2');
    const v1 = path.join(dir, 'src/migrations/versions/v1/block.json');
    writeJson(v1, {
      ...JSON.parse(fs.readFileSync(v1, 'utf8')),
      supports: { anchor: true },
    });
    for (const version of ['v1', 'v2']) {
      scaffoldProjectMigrations(dir, {
        fromMigrationVersion: version,
        renderLine() {},
      });
    }
    const lines: string[] = [];
    const renderLine = (line: string) => lines.push(line);
    doctorProjectMigrations(dir, { fromMigrationVersion: 'v2', renderLine });
    expect(lines.join('\n')).not.toContain('NOTE Supports');
    expect(supportsNotes(dir).join('\n')).toContain('supports.anchor');
    fs.writeFileSync(v1, '{');
    expect(() => doctorProjectMigrations(dir, { all: true, renderLine })).toThrow(
      'Migration doctor failed.',
    );
    expect(lines.join('\n')).toContain('FAIL Snapshot metadata');
    expect(fs.readFileSync(v1, 'utf8')).toBe('{');
  });

test('doctor tolerates block targets that appear only in later versions', () => {
	const projectDir = path.join(tempRoot, 'multi-block-late-child-project');
	createMultiBlockMigrationProject(projectDir, { includeLegacyChild: false });

	runCli('node', [entryPath, 'migrate', 'scaffold', '--from-migration-version', 'v1'], {
		cwd: projectDir,
	});

	const output = runCli('node', [entryPath, 'migrate', 'doctor', '--all', '--format', 'text'], {
		cwd: projectDir,
	});
	expect(output).toContain('PASS Snapshot create-block/multi-parent-item @ v1: Not present for this version');
	expect(output).toContain('PASS Migration doctor summary:');
});

test('doctor fails when a current multi-block snapshot root is missing after introduction', () => {
	const projectDir = path.join(tempRoot, 'multi-block-missing-current-snapshot-project');
	createMultiBlockMigrationProject(projectDir, { includeLegacyChild: true });

	runCli('node', [entryPath, 'migrate', 'scaffold', '--from-migration-version', 'v1'], {
		cwd: projectDir,
	});
	fs.rmSync(
		path.join(projectDir, 'src', 'migrations', 'versions', 'v3', 'multi-parent-item'),
		{ force: true, recursive: true },
	);

	expect(() =>
		runCli('node', [entryPath, 'migrate', 'doctor', '--all'], {
			cwd: projectDir,
		}),
	).toThrow(/Migration doctor failed/);
});

test('doctor passes on a healthy migration workspace', () => {
	const projectDir = path.join(tempRoot, 'doctor-success-project');
	createVersionedMigrationProject(projectDir);

	runCli('node', [entryPath, 'migrate', 'scaffold', '--from-migration-version', 'v1'], {
		cwd: projectDir,
	});

	const output = runCli('node', [entryPath, 'migrate', 'doctor', '--all', '--format', 'text'], {
		cwd: projectDir,
	});
	expect(output).toContain('PASS Migration config:');
	expect(output).toContain('PASS Fixture coverage v1:');
	expect(output).toContain('PASS Risk summary v1:');
	expect(output).toContain('PASS Migration doctor summary:');
});

test('doctor passes when official workspace inventory and migration targets align', () => {
	const projectDir = path.join(tempRoot, 'doctor-workspace-target-pass-project');
	createMultiBlockMigrationProject(projectDir, { includeLegacyChild: true });
	addOfficialWorkspaceInventory(projectDir, ['multi-parent', 'multi-parent-item']);

	runCli('node', [entryPath, 'migrate', 'scaffold', '--from-migration-version', 'v1'], {
		cwd: projectDir,
	});

	const result = doctorProjectMigrations(projectDir, {
		all: true,
		renderLine() {},
	});

	expect(
		result.checks.find((check) => check.label === 'Workspace migration targets')?.status,
	).toBe('pass');
});

test('doctor fails when workspace inventory blocks are missing from migration config', () => {
	const projectDir = path.join(tempRoot, 'doctor-workspace-target-missing-project');
	createMultiBlockMigrationProject(projectDir, { includeLegacyChild: true });
	addOfficialWorkspaceInventory(projectDir, ['multi-parent', 'multi-parent-item']);

	const migrationConfigPath = path.join(projectDir, 'src', 'migrations', 'config.ts');
	const migrationConfigSource = fs.readFileSync(migrationConfigPath, 'utf8');
	fs.writeFileSync(
		migrationConfigPath,
		migrationConfigSource.replace(
			'blockName: "create-block/multi-parent-item"',
			'blockName: "create-block/multi-parent-item-renamed"',
		),
		'utf8',
	);

	runCli('node', [entryPath, 'migrate', 'scaffold', '--from-migration-version', 'v1'], {
		cwd: projectDir,
	});

	const lines: string[] = [];
	expect(() =>
		doctorProjectMigrations(projectDir, {
			all: true,
			renderLine: (line) => lines.push(line),
		}),
	).toThrow(/Migration doctor failed/);
	expect(lines.join('\n')).toContain('Workspace migration targets');
	expect(lines.join('\n')).toContain('Missing from migration config: create-block/multi-parent-item');
	expect(lines.join('\n')).toContain(
		'Not present in scripts/block-config.ts: create-block/multi-parent-item-renamed',
	);
});

test('doctor fails when migration config keeps workspace-removed block targets', () => {
	const projectDir = path.join(tempRoot, 'doctor-workspace-target-stale-project');
	createMultiBlockMigrationProject(projectDir, { includeLegacyChild: true });
	addOfficialWorkspaceInventory(projectDir, ['multi-parent']);

	runCli('node', [entryPath, 'migrate', 'scaffold', '--from-migration-version', 'v1'], {
		cwd: projectDir,
	});

	const lines: string[] = [];
	expect(() =>
		doctorProjectMigrations(projectDir, {
			all: true,
			renderLine: (line) => lines.push(line),
		}),
	).toThrow(/Migration doctor failed/);
	expect(lines.join('\n')).toContain('Workspace migration targets');
	expect(lines.join('\n')).toContain(
		'Not present in scripts/block-config.ts: create-block/multi-parent-item',
	);
});

test('doctor fails when a snapshot file is missing', () => {
	const projectDir = path.join(tempRoot, 'doctor-missing-snapshot-project');
	createVersionedMigrationProject(projectDir);

	runCli('node', [entryPath, 'migrate', 'scaffold', '--from-migration-version', 'v1'], {
		cwd: projectDir,
	});
	fs.rmSync(path.join(projectDir, 'src', 'migrations', 'versions', 'v1', 'save.tsx'));

	expect(() =>
		runCli('node', [entryPath, 'migrate', 'doctor', '--all'], {
			cwd: projectDir,
		}),
	).toThrow(/Migration doctor failed/);
});

test('doctor fails when a fixture file is missing', () => {
	const projectDir = path.join(tempRoot, 'doctor-missing-fixture-project');
	createVersionedMigrationProject(projectDir);

	runCli('node', [entryPath, 'migrate', 'scaffold', '--from-migration-version', 'v1'], {
		cwd: projectDir,
	});
	fs.rmSync(path.join(projectDir, 'src', 'migrations', 'fixtures', 'v1-to-v3.json'));

	expect(() =>
		runCli('node', [entryPath, 'migrate', 'doctor', '--all'], {
			cwd: projectDir,
		}),
	).toThrow(/Migration doctor failed/);
});

test('doctor fails when unresolved migration markers remain', () => {
	const projectDir = path.join(tempRoot, 'doctor-unresolved-project');
	createAmbiguousRenameProject(projectDir);

	runCli('node', [entryPath, 'migrate', 'scaffold', '--from-migration-version', 'v1'], {
		cwd: projectDir,
	});

	expect(() =>
		runCli('node', [entryPath, 'migrate', 'doctor', '--all'], {
			cwd: projectDir,
		}),
	).toThrow(/Migration doctor failed/);
});

test('doctor fails while a rule lists unresolved items', () => {
	const projectDir = path.join(tempRoot, 'doctor-unresolved-list-project');
	createAmbiguousRenameProject(projectDir);

	runCli('node', [entryPath, 'migrate', 'scaffold', '--from-migration-version', 'v1'], {
		cwd: projectDir,
	});
	// Clear the TODO markers so that only the `unresolved` list remains.
	const rulePath = path.join(projectDir, 'src', 'migrations', 'rules', 'v1-to-v3.ts');
	const ruleSource = fs.readFileSync(rulePath, 'utf8');
	fs.writeFileSync(
		rulePath,
		ruleSource
			.split('\n')
			.filter((line) => !line.includes('TODO MIGRATION'))
			.join('\n'),
	);

	const lines: string[] = [];
	expect(() =>
		doctorProjectMigrations(projectDir, {
			all: true,
			renderLine: (line) => lines.push(line),
		}),
	).toThrow(/Migration doctor failed/);
	expect(lines.join('\n')).toContain('PASS Rule TODOs v1:');
	expect(lines.join('\n')).toMatch(/FAIL Rule unresolved v1: .*rename candidate/);
});

test('doctor fails on a rule that passes the untyped manifest import', () => {
	const projectDir = path.join(tempRoot, 'doctor-untyped-manifest-project');
	createVersionedMigrationProject(projectDir);

	runCli('node', [entryPath, 'migrate', 'scaffold', '--from-migration-version', 'v1'], {
		cwd: projectDir,
	});
	// Rewrite the rule as `migrate scaffold` wrote it before the manifest was typed.
	const rulePath = path.join(projectDir, 'src', 'migrations', 'rules', 'v1-to-v3.ts');
	const ruleSource = fs.readFileSync(rulePath, 'utf8');
	fs.writeFileSync(
		rulePath,
		ruleSource
			.replace(/^.*parseManifestDocument.*$/gm, '')
			.replace(/currentAttributes\./g, 'currentManifest.attributes.'),
	);

	const lines: string[] = [];
	expect(() =>
		doctorProjectMigrations(projectDir, {
			all: true,
			renderLine: (line) => lines.push(line),
		}),
	).toThrow(/Migration doctor failed/);
	expect(lines.join('\n')).toContain(
		'FAIL Rule manifest v1: src/migrations/rules/v1-to-v3.ts passes the untyped JSON manifest',
	);
});

test('doctor explains which saved types can migrate with valid markup', () => {
	const projectDir = path.join(tempRoot, 'doctor-type-change-note-project');
	createTypeCoercionProject(projectDir);

	runCli('node', [entryPath, 'migrate', 'scaffold', '--from-migration-version', 'v1'], {
		cwd: projectDir,
	});
	const rulePath = path.join(projectDir, 'src', 'migrations', 'rules', 'v1-to-v3.ts');
	fs.writeFileSync(
		rulePath,
		fs
			.readFileSync(rulePath, 'utf8')
			.split('\n')
			.filter((line) => !line.includes('TODO MIGRATION'))
			.join('\n')
			.replace(/export const unresolved = \[[\s\S]*?\] as const;/, 'export const unresolved = [] as const;'),
	);
	// The generated registry reads the rule, so regenerate it.
	runCli('node', [entryPath, 'migrate', 'scaffold', '--from-migration-version', 'v1'], {
		cwd: projectDir,
	});

	const lines: string[] = [];
	doctorProjectMigrations(projectDir, {
		all: true,
		renderLine: (line) => lines.push(line),
	});
	expect(lines.join('\n')).toContain(
		'NOTE Valid markup v1: no attribute name is unique to v1. The editor needs a stored scalar type',
	);
});

test('doctor fails when generated deprecated files drift from discovered edges', () => {
	const projectDir = path.join(tempRoot, 'doctor-drift-project');
	createVersionedMigrationProject(projectDir);

	runCli('node', [entryPath, 'migrate', 'scaffold', '--from-migration-version', 'v1'], {
		cwd: projectDir,
	});
	fs.appendFileSync(
		path.join(projectDir, 'src', 'migrations', 'generated', 'deprecated.ts'),
		'\n// drift\n',
		'utf8',
	);

	expect(() =>
		runCli('node', [entryPath, 'migrate', 'doctor', '--all'], {
			cwd: projectDir,
		}),
	).toThrow(/Migration doctor failed/);
});
	test('doctor accepts generated TypeScript that a formatter only rewrapped', () => {
		const projectDir = path.join(tempRoot, 'doctor-formatted-generated-project');
		createVersionedMigrationProject(projectDir);

		runCli('node', [entryPath, 'migrate', 'scaffold', '--from-migration-version', 'v1'], {
			cwd: projectDir,
		});

		const generatedDir = path.join(projectDir, 'src', 'migrations', 'generated');
		const registryPath = fs.existsSync(path.join(generatedDir, 'registry.ts'))
			? path.join(generatedDir, 'registry.ts')
			: path.join(
					generatedDir,
					fs.readdirSync(generatedDir).find((entry) =>
						fs.existsSync(path.join(generatedDir, entry, 'registry.ts')),
					) ?? '',
					'registry.ts',
				);
		const original = fs.readFileSync(registryPath, 'utf8');
		// Simulate a formatter: break after every `{` and `[`, and drop trailing commas.
		const rewrapped = original
			.replace(/([\[{])\s*\n?/gu, '$1\n')
			.replace(/,(\s*[\]}])/gu, '$1');
		fs.writeFileSync(registryPath, rewrapped, 'utf8');
		expect(rewrapped).not.toBe(original);

		const output = runCli(
			'node',
			[entryPath, 'migrate', 'doctor', '--all', '--strict', '--format', 'text'],
			{ cwd: projectDir },
		);
		expect(output).toContain('PASS Generated ');
		expect(output).not.toContain('FAIL Generated');

		fs.writeFileSync(
			registryPath,
			rewrapped.replace(/currentMigrationVersion:/u, "currentMigrationVersion: 'v"),
			'utf8',
		);
		expect(() =>
			runCli('node', [entryPath, 'migrate', 'doctor', '--all', '--format', 'text'], {
				cwd: projectDir,
			}),
		).toThrow(/Migration doctor failed/);
	});
});
