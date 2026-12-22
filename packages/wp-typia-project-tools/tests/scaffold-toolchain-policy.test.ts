import { afterAll, describe, expect, test } from 'bun:test';
import * as fs from 'node:fs';
import * as path from 'node:path';

import { scaffoldProject } from '../src/runtime/index.js';
import { getPackageManager } from '../src/runtime/package-managers.js';
import type { GeneratedPackageJson } from '../src/runtime/shared/package-json-types.js';
import {
  apiClientPackageVersion,
  blockTypesPackageVersion,
  cleanupScaffoldTempRoot,
  createScaffoldTempRoot,
  normalizedBlockRuntimePackageVersion,
  restPackageVersion,
} from './helpers/scaffold-test-harness.js';

describe('@wp-typia/project-tools scaffold toolchain policy', () => {
	const tempRoot = createScaffoldTempRoot('wp-typia-scaffold-toolchain-policy-');

	afterAll(() => {
		cleanupScaffoldTempRoot(tempRoot);
	});

	test('npm scaffolds declare Node 24 without helper version files', async () => {
		const targetDir = path.join(tempRoot, 'demo-toolchain-npm');

		await scaffoldProject({
			projectDir: targetDir,
			templateId: 'basic',
			packageManager: 'npm',
			noInstall: true,
			answers: {
				author: 'Test Runner',
				description: 'Toolchain policy npm scaffold',
				namespace: 'demo-space',
				slug: 'demo-toolchain-npm',
				title: 'Demo Toolchain Npm',
			},
		});

		const packageJson = JSON.parse(
			fs.readFileSync(path.join(targetDir, 'package.json'), 'utf8'),
		) as {
			devDependencies: Record<string, string>;
			engines?: Record<string, string>;
			packageManager?: string;
		};

		expect(packageJson.packageManager).toBeUndefined();
		expect(packageJson.engines).toEqual({ node: '>=24.0.0' });
		expect(fs.existsSync(path.join(targetDir, '.nvmrc'))).toBe(false);
		expect(fs.existsSync(path.join(targetDir, '.node-version'))).toBe(false);
		expect(packageJson.devDependencies['@wp-typia/block-runtime']).toBe(
			normalizedBlockRuntimePackageVersion,
		);
		expect(packageJson.devDependencies['@wp-typia/block-types']).toBe(
			blockTypesPackageVersion,
		);
		expect(packageJson.devDependencies['@wp-typia/block-runtime']).toMatch(/^\^/);
		expect(packageJson.devDependencies['@wp-typia/block-types']).toMatch(/^\^/);
	});

	test('non-npm scaffolds keep package manager, Node 24, and ranged wp-typia deps', async () => {
		const targetDir = path.join(tempRoot, 'demo-toolchain-bun');

		await scaffoldProject({
			projectDir: targetDir,
			templateId: 'persistence',
			packageManager: 'bun',
			noInstall: true,
			answers: {
				author: 'Test Runner',
				dataStorageMode: 'custom-table',
				description: 'Toolchain policy bun scaffold',
				namespace: 'demo-space',
				persistencePolicy: 'authenticated',
				slug: 'demo-toolchain-bun',
				title: 'Demo Toolchain Bun',
			},
		});

		const packageJson = JSON.parse(
			fs.readFileSync(path.join(targetDir, 'package.json'), 'utf8'),
		) as {
			devDependencies: Record<string, string>;
			engines?: Record<string, string>;
			packageManager?: string;
		};

		expect(packageJson.packageManager).toBe(
			getPackageManager('bun').packageManagerField,
		);
		expect(packageJson.engines).toEqual({ node: '>=24.0.0' });
		expect(fs.existsSync(path.join(targetDir, '.nvmrc'))).toBe(false);
		expect(fs.existsSync(path.join(targetDir, '.node-version'))).toBe(false);
		expect(packageJson.devDependencies['@wp-typia/api-client']).toBe(
			apiClientPackageVersion,
		);
		expect(packageJson.devDependencies['@wp-typia/rest']).toBe(
			restPackageVersion,
		);
		expect(packageJson.devDependencies['@wp-typia/api-client']).toMatch(/^\^/);
		expect(packageJson.devDependencies['@wp-typia/rest']).toMatch(/^\^/);
	});

  const workspaceRoot = path.resolve(import.meta.dir, '../../..');
  const workspaceManifest = JSON.parse(
    fs.readFileSync(path.join(workspaceRoot, 'package.json'), 'utf8'),
  ) as { overrides: Record<string, Record<string, string>> };
  const answers = {
    author: 'Test Runner',
    description: 'Scaffold dependency test',
    namespace: 'demo-space',
    slug: 'audit-fixture',
    title: 'Audit fixture',
  };

  test.each(['bun', 'npm', 'pnpm', 'yarn'] as const)(
    '%s scaffolds apply the WordPress tool fixes in the native manifest field',
    async (manager) => {
      const projectDir = path.join(tempRoot, `audit-${manager}`);
      await scaffoldProject({
        projectDir,
        templateId: manager === 'yarn'
          ? path.join(workspaceRoot, 'packages/create-workspace-template')
          : 'basic',
        packageManager: manager,
        noInstall: true,
        answers,
      });

      const manifest: GeneratedPackageJson = JSON.parse(
        fs.readFileSync(path.join(projectDir, 'package.json'), 'utf8'),
      );
      expect(manifest.devDependencies?.['@wordpress/scripts']).toBe('^35.0.0');
      const patchFile = 'tar-8.0.5-node-gyp.patch';
      const generatedPatch = path.join(projectDir, 'scripts/patches', patchFile);
      if (manager === 'yarn') {
        expect(manifest.resolutions?.['node-gyp@npm:13.1.0/tar@^7.5.7']).toBe(
          `patch:tar@npm%3A8.0.5#./scripts/patches/${patchFile}`,
        );
        const source = path.join(
          workspaceRoot, 'packages/wp-typia-project-tools/templates/_shared/patches', patchFile,
        );
        expect(fs.readFileSync(generatedPatch, 'utf8')).toBe(
          fs.readFileSync(source, 'utf8'),
        );
      } else {
        expect(fs.existsSync(generatedPatch)).toBe(false);
      }
      for (
        const [selector, children] of
        Object.entries(workspaceManifest.overrides)
      ) {
        // TypeDoc is used only to build this repository's documentation.
        if (selector.startsWith('typedoc@')) continue;

        const versionSeparator = selector.lastIndexOf('@');
        const hasVersion = versionSeparator > 0;
        const parent = hasVersion ? selector.slice(0, versionSeparator) : selector;
        if (manager === 'npm' || manager === 'bun') {
          const directRange =
            manager === 'npm' && hasVersion ? manifest.devDependencies?.[parent] : undefined;
          const key = directRange ? `${parent}@${directRange}` : selector;
          expect(manifest.overrides?.[key]).toEqual(children);
          continue;
        }
        for (const [child, replacement] of Object.entries(children)) {
          if (manager === 'pnpm') {
            expect(manifest.pnpm?.overrides?.[`${selector}>${child}`]).toBe(replacement);
          } else {
            const yarnParent = hasVersion
              ? `${parent}@npm:${selector.slice(versionSeparator + 1)}`
              : parent;
            expect(manifest.resolutions?.[`${yarnParent}/${child}`]).toBe(replacement);
          }
        }
      }
    },
  );

  test('external templates retain their dependency resolutions', async () => {
    const template = path.join(tempRoot, 'external-source');
    const projectDir = path.join(tempRoot, 'external-project');
    const overrides = { 'custom-parent': { dependency: '2.0.0' } };
    fs.mkdirSync(template);
    fs.writeFileSync(
      path.join(template, 'package.json.mustache'),
      JSON.stringify({ name: '{{slug}}', devDependencies: { '@wordpress/scripts': '^35.0.0' }, overrides }),
    );
    await scaffoldProject({ projectDir, templateId: template, packageManager: 'npm', noInstall: true, answers });
    const manifest = JSON.parse(fs.readFileSync(path.join(projectDir, 'package.json'), 'utf8'));
    expect(manifest.overrides).toEqual(overrides);
  });
});
