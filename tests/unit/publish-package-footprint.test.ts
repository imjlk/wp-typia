import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import ts from '@typescript/typescript6';

import {
  PUBLISH_PACKAGE_CHAIN,
  PUBLISH_PACKAGE_FOOTPRINT_BUDGETS,
  formatPublishPackageFootprintReport,
  validatePublishPackageFootprint,
} from '../../scripts/lib/publish-package-footprint.mjs';
import {
  packWorkspacePackage,
  packWorkspacePackageDetailed,
  removeTempDir,
  withTempDir,
} from '../../scripts/publish-package-utils.mjs';

const PACKAGE_NAME = '@wp-typia/api-client';
const BUDGET = PUBLISH_PACKAGE_FOOTPRINT_BUDGETS[PACKAGE_NAME];
const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..',
);

/** Creates valid pack metadata with optional per-test overrides. */
function createPackMetadata(overrides: Record<string, unknown> = {}) {
  return {
    entryCount: BUDGET.maxFileCount,
    name: PACKAGE_NAME,
    size: 9_999_999,
    unpackedSize: BUDGET.maxUnpackedBytes,
    ...overrides,
  };
}

/** Reads the declaration shim to keep its package keys aligned with runtime. */
function readDeclaredBudgetPackageNames(): string[] {
  const declarationPath = path.join(
    repoRoot,
    'scripts/lib/publish-package-footprint.d.mts',
  );
  const sourceFile = ts.createSourceFile(
    declarationPath,
    fs.readFileSync(declarationPath, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const declaration = sourceFile.statements.find(
		(statement): statement is ts.InterfaceDeclaration =>
			ts.isInterfaceDeclaration(statement) &&
			statement.name.text === 'PublishPackageFootprintBudgetMap',
	);
  if (!declaration) {
    throw new Error('Missing PublishPackageFootprintBudgetMap declaration.');
  }

  return declaration.members
		.map((member) => {
			if (
				!ts.isPropertySignature(member) ||
				!ts.isStringLiteral(member.name)
			) {
				throw new Error(
					'Budget map must contain only string-literal properties.',
				);
			}
			return member.name.text;
		})
		.sort();
}

describe('publish package footprint policy', () => {
	test('preserves callback failures while cleaning temporary directories', () => {
		const marker = new Error('callback failed');
		expect(() =>
			withTempDir('wp-typia-callback-failure-', () => {
				throw marker;
			}),
		).toThrow(marker);
	});

	test('rejects cleanup targets outside the OS temporary directory', () => {
		expect(() => removeTempDir(repoRoot)).toThrow(
			'Refusing to remove a directory outside',
		);
	});

	test('rejects cleanup targets reached through an escaping symlink', () => {
		const outsideDir = fs.mkdtempSync(
			path.join(repoRoot, '.publish-cleanup-boundary-'),
		);
		const tempDir = fs.mkdtempSync(
			path.join(os.tmpdir(), 'wp-typia-rm-symlink-'),
		);
		const linkedDir = path.join(tempDir, 'outside');
		const cleanupTarget = path.join(linkedDir, 'fixture');
		try {
			fs.mkdirSync(path.join(outsideDir, 'fixture'));
			fs.writeFileSync(
				path.join(outsideDir, 'fixture', 'probe.txt'),
				'probe',
			);
			fs.symlinkSync(outsideDir, linkedDir, 'dir');

			expect(() => removeTempDir(cleanupTarget)).toThrow(
				'Refusing to remove a directory outside',
			);
			expect(fs.existsSync(path.join(cleanupTarget, 'probe.txt'))).toBe(true);
		} finally {
			fs.rmSync(tempDir, { force: true, recursive: true });
			fs.rmSync(outsideDir, { force: true, recursive: true });
		}
	});

	test('falls back to Node cleanup when the native remover is unavailable', () => {
		const tempDir = fs.mkdtempSync(
			path.join(os.tmpdir(), 'wp-typia-rm-fallback-'),
		);
		fs.writeFileSync(path.join(tempDir, 'probe.txt'), 'probe');

		removeTempDir(tempDir, 'wp-typia-missing-rm-command');

		expect(fs.existsSync(tempDir)).toBe(false);
	});

	test('surfaces cleanup failures after a successful callback', () => {
		const cleanupFailure = new Error('cleanup failed');
		let tempDir = '';
		try {
			expect(() =>
				withTempDir(
					'wp-typia-cleanup-failure-',
					(directory) => {
						tempDir = directory;
						return 'completed';
					},
					() => {
						throw cleanupFailure;
					},
				),
			).toThrow(cleanupFailure);
		} finally {
			if (tempDir.length > 0) {
				fs.rmSync(tempDir, { force: true, recursive: true });
			}
		}
	});

	test(
		'returns npm pack metadata without changing the tarball-only wrapper',
		() => {
			withTempDir('wp-typia-pack-metadata-', (tempRoot) => {
				const packageDir = path.join(tempRoot, 'package');
				const detailedDestination = path.join(tempRoot, 'detailed');
				fs.mkdirSync(packageDir, { recursive: true });
				fs.writeFileSync(
					path.join(packageDir, 'package.json'),
					JSON.stringify({
						files: ['index.js'],
						name: 'wp-typia-pack-fixture',
						version: '1.0.0',
					}),
				);
				fs.writeFileSync(path.join(packageDir, 'index.js'), 'export {};\n');

				const detailed = packWorkspacePackageDetailed(
					packageDir,
					detailedDestination,
				);

				expect(detailed.metadata.name).toBe('wp-typia-pack-fixture');
				expect(detailed.metadata.filename).toBe(
					'wp-typia-pack-fixture-1.0.0.tgz',
				);
				expect(detailed.tarballPath).toBe(
					path.join(detailedDestination, detailed.metadata.filename),
				);
				expect(fs.existsSync(detailed.tarballPath)).toBe(true);

				const wrappedTarballPath = packWorkspacePackage(
					packageDir,
					path.join(tempRoot, 'wrapped'),
				);
				expect(path.basename(wrappedTarballPath)).toBe(
					'wp-typia-pack-fixture-1.0.0.tgz',
				);
				expect(fs.existsSync(wrappedTarballPath)).toBe(true);
			});
		},
		{ timeout: 30_000 },
	);

	test('passes exact unpacked byte and file-count boundaries', () => {
		const result = validatePublishPackageFootprint(createPackMetadata());

		expect(result.valid).toBe(true);
		expect(result.errors).toEqual([]);
		expect(formatPublishPackageFootprintReport(result)).toContain(
			'9,999,999 compressed bytes (report only)',
		);
	});

	test('fails when unpacked bytes exceed the budget by one', () => {
		const result = validatePublishPackageFootprint(
			createPackMetadata({ unpackedSize: BUDGET.maxUnpackedBytes + 1 }),
		);

		expect(result.valid).toBe(false);
		expect(result.errors).toEqual([
			`${PACKAGE_NAME} unpacked size 65,001 bytes exceeds the 65,000 byte budget.`,
		]);
	});

	test('fails when file count exceeds the budget by one', () => {
		const result = validatePublishPackageFootprint(
			createPackMetadata({ entryCount: BUDGET.maxFileCount + 1 }),
		);

		expect(result.valid).toBe(false);
		expect(result.errors).toEqual([
			`${PACKAGE_NAME} file count 18 exceeds the 17 file budget.`,
		]);
	});

	test('fails closed when a configured budget is malformed', () => {
		const malformedBudgets = {
			[PACKAGE_NAME]: {
				maxFileCount: undefined,
				maxUnpackedBytes: undefined,
			},
		} as unknown as typeof PUBLISH_PACKAGE_FOOTPRINT_BUDGETS;
		const result = validatePublishPackageFootprint(
			createPackMetadata(),
			malformedBudgets,
		);

		expect(result.valid).toBe(false);
		expect(result.errors).toEqual([
			`${PACKAGE_NAME} budget is missing a valid maxUnpackedBytes.`,
			`${PACKAGE_NAME} budget is missing a valid maxFileCount.`,
		]);
		expect(formatPublishPackageFootprintReport(result)).toContain(
			'65,000 / invalid unpacked bytes; 17 / invalid files',
		);
	});

	test('rejects missing identity and unknown package budgets', () => {
		const missingName = validatePublishPackageFootprint(
			createPackMetadata({ name: '' }),
		);
		const unknownPackage = validatePublishPackageFootprint(
			createPackMetadata({ name: '@wp-typia/unknown' }),
		);

		expect(missingName.valid).toBe(false);
		expect(missingName.errors).toEqual([
			'Packed package metadata is missing a valid package name.',
			'No publish package footprint budget is defined for <unknown>.',
		]);
		expect(unknownPackage.valid).toBe(false);
		expect(unknownPackage.errors).toEqual([
			'No publish package footprint budget is defined for @wp-typia/unknown.',
		]);
		expect(formatPublishPackageFootprintReport(unknownPackage)).toContain(
			'no configured budget',
		);
	});

	test('requires installed footprint metadata but treats compressed size as report only', () => {
		const missingInstalledFootprint = validatePublishPackageFootprint(
			createPackMetadata({ entryCount: undefined, unpackedSize: undefined }),
		);
		const missingCompressedSize = validatePublishPackageFootprint(
			createPackMetadata({ size: undefined }),
		);

		expect(missingInstalledFootprint.valid).toBe(false);
		expect(missingInstalledFootprint.errors).toEqual([
			`${PACKAGE_NAME} pack metadata is missing a valid unpackedSize.`,
			`${PACKAGE_NAME} pack metadata is missing a valid entryCount.`,
		]);
		expect(missingCompressedSize.valid).toBe(true);
		expect(missingCompressedSize.compressedBytes).toBeNull();
		expect(formatPublishPackageFootprintReport(missingCompressedSize)).toContain(
			'unknown compressed bytes (report only)',
		);
	});

	test('ships the same license from every public workspace, even when pack scripts are skipped', () => {
		const license = fs.readFileSync(path.join(repoRoot, 'LICENSE'));
		for (const [packageDir] of PUBLISH_PACKAGE_CHAIN) {
			const dir = path.join(repoRoot, packageDir);
			const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
			expect(manifest.license).toBe('GPL-2.0-or-later');
			expect(manifest.files).toContain('LICENSE');
			const file = path.join(dir, 'LICENSE');
			expect(fs.lstatSync(file).isFile()).toBe(true);
			expect(fs.readFileSync(file).equals(license)).toBe(true);
		}
	});

	test('covers every current release package in both the pack chain and budgets', () => {
		const releasePackageNames = fs
			.readdirSync(path.join(repoRoot, 'packages'), { withFileTypes: true })
			.filter((entry) => entry.isDirectory())
			.map((entry) => path.join(repoRoot, 'packages', entry.name, 'package.json'))
			.filter((manifestPath) => fs.existsSync(manifestPath))
			.map((manifestPath) => JSON.parse(fs.readFileSync(manifestPath, 'utf8')))
			.filter(
				(manifest) =>
					manifest.private !== true &&
					typeof manifest.name === 'string' &&
					manifest.name.length > 0,
			)
			.map((manifest) => manifest.name as string)
			.sort();
		const budgetPackageNames = Object.keys(
			PUBLISH_PACKAGE_FOOTPRINT_BUDGETS,
		).sort();
		const chainPackageNames: string[] = PUBLISH_PACKAGE_CHAIN.map(
			([packageDir, packageName]) => {
				const manifest = JSON.parse(
					fs.readFileSync(path.join(repoRoot, packageDir, 'package.json'), 'utf8'),
				);
				expect(manifest.private).not.toBe(true);
				expect(manifest.name).toBe(packageName);
				return packageName;
			},
		).sort();

		expect(new Set(chainPackageNames).size).toBe(chainPackageNames.length);
		expect(chainPackageNames).toEqual(releasePackageNames);
		expect(budgetPackageNames).toEqual(releasePackageNames);
		expect(readDeclaredBudgetPackageNames()).toEqual(budgetPackageNames);
	});
});
