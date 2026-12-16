import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  assertDistImportsDeclared,
  collectImportSpecifiers,
  findUndeclaredDistImports,
  toBarePackageName,
} from '../../scripts/lib/dist-bare-imports.mjs';
import { PUBLISH_PACKAGE_CHAIN } from '../../scripts/lib/publish-package-footprint.mjs';
import {
  RUNTIME_PACKAGE_COUPLINGS,
  WORKSPACE_PROTOCOL_POLICY_EXCEPTIONS,
} from '../../scripts/lib/runtime-package-policy.mjs';
import { validatePackageManifestPolicy } from '../../scripts/validate-package-manifest-policy.mjs';

function writeJson(filePath: string, value: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

const PUBLISH_MANIFEST_WRAPPER_SOURCE = `#!/usr/bin/env node

import { runPublishManifestCli } from "../../../scripts/lib/publish-manifest-workspace-protocol.mjs";

process.exitCode = runPublishManifestCli({
	packageRoot: process.cwd(),
});
`;

function createManifestRepo() {
  const repoRoot = fs.mkdtempSync(
    path.join(os.tmpdir(), 'wp-typia-manifest-policy-'),
  );

  writeJson(path.join(repoRoot, 'package.json'), {
    devDependencies: {
      '@wp-typia/api-client': 'workspace:*',
    },
    engines: {
      bun: '>=1.4.5',
      node: '>=24.0.0',
      npm: '>=10.0.0',
    },
    name: '@wp-typia/repo',
    packageManager: 'bun@1.4.5',
    private: true,
    version: '1.0.0',
  });
  writeJson(path.join(repoRoot, 'packages/wp-typia-api-client/package.json'), {
    dependencies: {},
    engines: {
      node: '>=24.0.0',
      npm: '>=10.0.0',
    },
    name: '@wp-typia/api-client',
    version: '0.4.3',
  });
  writeJson(path.join(repoRoot, 'packages/wp-typia-block-types/package.json'), {
    dependencies: {},
    engines: {
      node: '>=24.0.0',
      npm: '>=10.0.0',
    },
    name: '@wp-typia/block-types',
    peerDependencies: {
      '@types/wordpress__blocks': '^12.5.18',
      '@wordpress/blocks': '^15.2.0 || ^16.0.0 || ^17.0.0',
    },
    peerDependenciesMeta: {
      '@types/wordpress__blocks': {
        optional: true,
      },
      '@wordpress/blocks': {
        optional: true,
      },
    },
    version: '0.2.1',
  });
  writeJson(
    path.join(repoRoot, 'packages/wp-typia-block-runtime/package.json'),
    {
      dependencies: {
        '@wp-typia/api-client': '^0.4.3',
      },
      engines: {
        node: '>=24.0.0',
        npm: '>=10.0.0',
      },
      name: '@wp-typia/block-runtime',
      version: '0.4.6',
    },
  );
  writeJson(path.join(repoRoot, 'packages/wp-typia-rest/package.json'), {
    dependencies: {
      '@wp-typia/api-client': 'workspace:*',
    },
    engines: {
      node: '>=24.0.0',
      npm: '>=10.0.0',
    },
    name: '@wp-typia/rest',
    scripts: {
      postpack: 'node ./scripts/publish-manifest.mjs restore',
      prepack: 'bun run build && node ./scripts/publish-manifest.mjs prepare',
    },
    version: '0.3.6',
  });
  writeJson(
    path.join(repoRoot, 'packages/wp-typia-project-tools/package.json'),
    {
      dependencies: {
        '@wp-typia/api-client': '^0.4.3',
        '@wp-typia/block-runtime': 'workspace:*',
        '@wp-typia/block-types': 'workspace:*',
        '@wp-typia/rest': '^0.3.6',
      },
      devDependencies: {
        react: '^19.2.0',
      },
      engines: {
        node: '>=24.0.0',
        npm: '>=10.0.0',
      },
      name: '@wp-typia/project-tools',
      scripts: {
        postpack: 'node ./scripts/publish-manifest.mjs restore',
        prepack: 'bun run build && node ./scripts/publish-manifest.mjs prepare',
      },
      version: '0.16.6',
    },
  );
  writeJson(path.join(repoRoot, 'packages/wp-typia/package.json'), {
    dependencies: {
      '@wp-typia/api-client': '^0.4.3',
      '@wp-typia/project-tools': '0.16.6',
    },
    engines: {
      node: '>=24.0.0',
      npm: '>=10.0.0',
    },
    name: 'wp-typia',
    packageManager: 'bun@1.4.5',
    version: '0.16.7',
  });

  fs.mkdirSync(path.join(repoRoot, 'packages/wp-typia-rest/scripts'), {
    recursive: true,
  });
  fs.writeFileSync(
    path.join(repoRoot, 'packages/wp-typia-rest/scripts/publish-manifest.mjs'),
    PUBLISH_MANIFEST_WRAPPER_SOURCE,
    'utf8',
  );
  fs.mkdirSync(path.join(repoRoot, 'packages/wp-typia-project-tools/scripts'), {
    recursive: true,
  });
  fs.writeFileSync(
    path.join(
      repoRoot,
      'packages/wp-typia-project-tools/scripts/publish-manifest.mjs',
    ),
    PUBLISH_MANIFEST_WRAPPER_SOURCE,
    'utf8',
  );

  return repoRoot;
}

describe('validatePackageManifestPolicy', () => {
	test('passes when the repo follows the documented manifest policy', () => {
		const repoRoot = createManifestRepo();

		expect(validatePackageManifestPolicy(repoRoot)).toEqual({
			errors: [],
			valid: true,
		});
	});

	test('fails when a runtime package keeps an unsanctioned workspace protocol dependency', () => {
		const repoRoot = createManifestRepo();
		const packageJsonPath = path.join(
			repoRoot,
			'packages/wp-typia-block-runtime/package.json',
		);
		const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
		packageJson.dependencies['@wp-typia/api-client'] = 'workspace:*';
		writeJson(packageJsonPath, packageJson);

		const result = validatePackageManifestPolicy(repoRoot);

		expect(result.valid).toBe(false);
		expect(result.errors).toContain(
			'packages/wp-typia-block-runtime/package.json must use dependencies.@wp-typia/api-client="^0.4.3" to match the caret runtime package policy, found "workspace:*".',
		);
	});

	test('fails when engines drift or project-tools keeps removed devDependencies', () => {
		const repoRoot = createManifestRepo();
		const rootPackageJsonPath = path.join(repoRoot, 'package.json');
		const rootPackageJson = JSON.parse(fs.readFileSync(rootPackageJsonPath, 'utf8'));
		rootPackageJson.engines.node = '>=22.0.0';
		writeJson(rootPackageJsonPath, rootPackageJson);

		const projectToolsPackageJsonPath = path.join(
			repoRoot,
			'packages/wp-typia-project-tools/package.json',
		);
		const projectToolsPackageJson = JSON.parse(
			fs.readFileSync(projectToolsPackageJsonPath, 'utf8'),
		);
		projectToolsPackageJson.devDependencies['react-devtools-core'] = '^7.0.1';
		writeJson(projectToolsPackageJsonPath, projectToolsPackageJson);

		const result = validatePackageManifestPolicy(repoRoot);

		expect(result.valid).toBe(false);
		expect(result.errors).toContain(
			'package.json must declare engines.node=">=24.0.0", found ">=22.0.0".',
		);
		expect(result.errors).toContain(
			'@wp-typia/project-tools should not keep unused devDependencies.react-devtools-core.',
		);
	});

	test('requires Bun only at the private repository root', () => {
		const repoRoot = createManifestRepo();
		const rootPackageJsonPath = path.join(repoRoot, 'package.json');
		const rootPackageJson = JSON.parse(fs.readFileSync(rootPackageJsonPath, 'utf8'));
		delete rootPackageJson.engines.bun;
		writeJson(rootPackageJsonPath, rootPackageJson);

		const cliPackageJsonPath = path.join(repoRoot, 'packages/wp-typia/package.json');
		const cliPackageJson = JSON.parse(fs.readFileSync(cliPackageJsonPath, 'utf8'));
		cliPackageJson.engines.bun = '>=1.4.5';
		writeJson(cliPackageJsonPath, cliPackageJson);

		const result = validatePackageManifestPolicy(repoRoot);

		expect(result.valid).toBe(false);
		expect(result.errors).toContain(
			'package.json must declare engines.bun=">=1.4.5", found null.',
		);
		expect(result.errors).toContain(
			'packages/wp-typia/package.json must not declare engines.bun; published packages run on Node.js and only the repository root requires Bun.',
		);
	});

	test('fails when block-types registration facade peers drift from the documented baseline', () => {
		const repoRoot = createManifestRepo();
		const packageJsonPath = path.join(
			repoRoot,
			'packages/wp-typia-block-types/package.json',
		);
		const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
		delete packageJson.peerDependencies['@wordpress/blocks'];
		writeJson(packageJsonPath, packageJson);

		const result = validatePackageManifestPolicy(repoRoot);

		expect(result.valid).toBe(false);
		expect(result.errors).toContain(
			'packages/wp-typia-block-types/package.json must declare peerDependencies.@wordpress/blocks="^15.2.0 || ^16.0.0 || ^17.0.0" to match the owned block registration facade baseline, found null.',
		);
	});

	test('fails when block-types registration facade peers are not optional', () => {
		const repoRoot = createManifestRepo();
		const packageJsonPath = path.join(
			repoRoot,
			'packages/wp-typia-block-types/package.json',
		);
		const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
		packageJson.peerDependenciesMeta['@wordpress/blocks'].optional = false;
		writeJson(packageJsonPath, packageJson);

		const result = validatePackageManifestPolicy(repoRoot);

		expect(result.valid).toBe(false);
		expect(result.errors).toContain(
			'packages/wp-typia-block-types/package.json must declare peerDependenciesMeta.@wordpress/blocks.optional=true so CLI-only installs do not auto-install the WordPress registration peer graph, found false.',
		);
	});

	test('fails when publishable packages keep removed Bunli/OpenTUI runtime leftovers', () => {
		const repoRoot = createManifestRepo();
		const cliPackageJsonPath = path.join(repoRoot, 'packages/wp-typia/package.json');
		const cliPackageJson = JSON.parse(fs.readFileSync(cliPackageJsonPath, 'utf8'));
		cliPackageJson.dependencies['@bunli/core'] = '^0.8.0';
		cliPackageJson.devDependencies = {
			'@opentui/core': '^0.1.0',
		};
		writeJson(cliPackageJsonPath, cliPackageJson);

		const restConfigPath = path.join(repoRoot, 'packages/wp-typia-rest/bunli.config.ts');
		fs.writeFileSync(restConfigPath, 'export default {};\n', 'utf8');

		const result = validatePackageManifestPolicy(repoRoot);

		expect(result.valid).toBe(false);
		expect(result.errors).toContain(
			'packages/wp-typia-rest/bunli.config.ts should not exist; publishable packages must not keep Bunli/OpenTUI runtime config files.',
		);
		expect(result.errors).toContain(
			'packages/wp-typia/package.json must not declare dependencies.@bunli/core; Bunli/OpenTUI runtime packages were removed from publishable packages.',
		);
		expect(result.errors).toContain(
			'packages/wp-typia/package.json must not declare devDependencies.@opentui/core; Bunli/OpenTUI runtime packages were removed from publishable packages.',
		);
	});

	test('fails when a sanctioned workspace protocol wrapper is a no-op', () => {
		const repoRoot = createManifestRepo();
		const publishManifestPath = path.join(
			repoRoot,
			'packages/wp-typia-rest/scripts/publish-manifest.mjs',
		);
		fs.writeFileSync(publishManifestPath, 'export {};\n', 'utf8');

		const result = validatePackageManifestPolicy(repoRoot);

		expect(result.valid).toBe(false);
		expect(result.errors).toContain(
			'packages/wp-typia-rest/package.json depends on workspace protocol rewriting but scripts/publish-manifest.mjs does not delegate to the shared publish-manifest helper.',
		);
	});
});

describe('package manifest policy doc', () => {
  const policyDoc = fs.readFileSync(
    path.join(
      import.meta.dir,
      '..',
      '..',
      'apps',
      'docs',
      'src',
      'content',
      'docs',
      'maintainers',
      'package-manifest-policy.md',
    ),
    'utf8',
  );

  function getSection(heading: string): string {
    const start = policyDoc.indexOf(`\n${heading}\n`);
    if (start === -1) {
      throw new Error(`Missing heading ${JSON.stringify(heading)}.`);
    }
    const body = policyDoc.slice(start + heading.length + 2);
    const end = body.search(/^## /mu);

    return end === -1 ? body : body.slice(0, end);
  }

  function listEdges(section: string): string[] {
    return [...section.matchAll(/^- `([^`]+) -> ([^`]+)`$/gmu)]
      .map((match) => `${match[1]} -> ${match[2]}`)
      .sort();
  }

  function toEdges(
    couplings: ReadonlyArray<{ dependencyName: string; dependentName: string }>,
  ): string[] {
    return couplings
      .map(
        ({ dependencyName, dependentName }) =>
          `${dependentName} -> ${dependencyName}`,
      )
      .sort();
  }

  test('lists exactly the runtime coupling edges validated in CI', () => {
    expect(listEdges(getSection('## Internal Dependency Policy'))).toEqual(
      toEdges(RUNTIME_PACKAGE_COUPLINGS),
    );
  });

  test('lists exactly the sanctioned workspace protocol exceptions', () => {
    expect(
      listEdges(getSection('## Sanctioned `workspace:*` Exceptions')),
    ).toEqual(toEdges(WORKSPACE_PROTOCOL_POLICY_EXCEPTIONS));
  });

  test('states the current release package count', () => {
    const numberWords = [
      'zero',
      'one',
      'two',
      'three',
      'four',
      'five',
      'six',
      'seven',
      'eight',
      'nine',
      'ten',
      'eleven',
      'twelve',
    ];
    const match = getSection('## Published Package Footprint Budgets').match(
      /`PUBLISH_PACKAGE_CHAIN` \((\w+) today\)/u,
    );

    expect(match).not.toBeNull();
    expect(numberWords.indexOf(match?.[1] ?? '')).toBe(
      PUBLISH_PACKAGE_CHAIN.length,
    );
  });
});

describe('built dist bare imports', () => {
  function createDistPackage(files: Record<string, string>) {
    const packageRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), 'wp-typia-dist-imports-'),
    );
    writeJson(path.join(packageRoot, 'package.json'), {
      dependencies: {
        '@wp-typia/project-tools': '0.30.3',
        gunshi: '0.37.3',
      },
      devDependencies: {
        mustache: '^4.2.0',
      },
      name: 'wp-typia',
      optionalDependencies: {
        'optional-pkg': '^1.0.0',
      },
      peerDependencies: {
        'peer-pkg': '^1.0.0',
      },
      version: '0.0.0',
    });
    for (const [relativePath, source] of Object.entries(files)) {
      const filePath = path.join(packageRoot, 'dist', relativePath);
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, source, 'utf8');
    }
    return packageRoot;
  }

  test('maps specifiers to their owning package', () => {
    expect(toBarePackageName('mustache')).toBe('mustache');
    expect(toBarePackageName('@wp-typia/project-tools/cli-init')).toBe(
      '@wp-typia/project-tools',
    );
    expect(toBarePackageName('zod/v4')).toBe('zod');
    expect(toBarePackageName('node:fs')).toBeNull();
    expect(toBarePackageName('fs')).toBeNull();
    expect(toBarePackageName('fs/promises')).toBeNull();
    // Bun lists these as builtins, but Node.js does not provide them.
    expect(toBarePackageName('ws')).toBe('ws');
    expect(toBarePackageName('undici')).toBe('undici');
    expect(toBarePackageName('bun')).toBe('bun');
    expect(toBarePackageName('./chunk.js')).toBeNull();
    expect(toBarePackageName('/abs/chunk.js')).toBeNull();
    expect(toBarePackageName('#internal')).toBeNull();
  });

  test('collects static, re-export, dynamic, and require specifiers but not string contents', () => {
    expect(
      collectImportSpecifiers(
        [
          'import a from "static-pkg";',
          'import "side-effect-pkg";',
          'export { b } from "reexport-pkg";',
          'const c = await import("dynamic-pkg");',
          'const d = require("require-pkg");',
          'const e = await import(`${process.argv[2]}`);',
          'const template = `import leak from "template-pkg";`;',
          'const quoted = \'import leak from "string-pkg"\';',
          'console.log(a, b, c, d, e, template, quoted);',
        ].join('\n'),
      ).sort(),
    ).toEqual(
      [
        'dynamic-pkg',
        'reexport-pkg',
        'require-pkg',
        'side-effect-pkg',
        'static-pkg',
      ].sort(),
    );
  });

  test('accepts imports declared as dependencies, optional, or peer dependencies', () => {
    const packageRoot = createDistPackage({
      'cli.js': [
        'import fs from "node:fs";',
        'import path from "path";',
        'import { cli } from "gunshi";',
        'import "./chunk.js";',
        'import "optional-pkg";',
        'import "peer-pkg";',
        'await import("@wp-typia/project-tools/cli-init");',
        'await import("wp-typia/self-reference");',
        'console.log(fs, path, cli);',
      ].join('\n'),
      'chunk.js': 'export const value = 1;',
    });

    expect(findUndeclaredDistImports(packageRoot)).toEqual([]);
  });

  test('reports undeclared and devDependency-only imports in nested dist files', () => {
    const packageRoot = createDistPackage({
      'cli.js': 'import Mustache from "mustache";\nconsole.log(Mustache);',
      'nested/chunk.mjs':
        'const semver = await import("semver/functions/valid");\nconsole.log(semver);',
      'nested/runtime.cjs': 'const bun = require("bun:sqlite");\nmodule.exports = bun;',
      'node-only.js': [
        'import fs from "fs";',
        'import WebSocket from "ws";',
        'import { fetch } from "undici";',
        'import { file } from "bun";',
        'console.log(fs, WebSocket, fetch, file);',
      ].join('\n'),
    });

    expect(findUndeclaredDistImports(packageRoot)).toEqual([
      { file: 'dist/cli.js', packageName: 'mustache', specifier: 'mustache' },
      {
        file: 'dist/nested/chunk.mjs',
        packageName: 'semver',
        specifier: 'semver/functions/valid',
      },
      {
        file: 'dist/nested/runtime.cjs',
        packageName: 'bun:sqlite',
        specifier: 'bun:sqlite',
      },
      { file: 'dist/node-only.js', packageName: 'ws', specifier: 'ws' },
      { file: 'dist/node-only.js', packageName: 'undici', specifier: 'undici' },
      { file: 'dist/node-only.js', packageName: 'bun', specifier: 'bun' },
    ]);
  });

  test('assertDistImportsDeclared passes clean output and names each violation', () => {
    const cleanRoot = createDistPackage({
      'cli.js': 'import { cli } from "gunshi";\nconsole.log(cli);',
    });
    expect(() => assertDistImportsDeclared(cleanRoot)).not.toThrow();

    const dirtyRoot = createDistPackage({
      'cli.js': 'import Mustache from "mustache";\nconsole.log(Mustache);',
    });
    expect(() => assertDistImportsDeclared(dirtyRoot)).toThrow(
      '  - dist/cli.js imports "mustache" (package "mustache")',
    );
  });

  test('fails fast when the dist directory is missing', () => {
    const packageRoot = createDistPackage({});
    fs.rmSync(path.join(packageRoot, 'dist'), { force: true, recursive: true });

    expect(() => findUndeclaredDistImports(packageRoot)).toThrow(
      'Cannot check built imports: missing',
    );
  });
});
