import { describe, expect, test } from 'bun:test';
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

import { toValidatorAccessExpression } from '../src/metadata-core-endpoint-client.js';

const importModule = (specifier: string) => import(specifier);

function writeMockPackage(
  projectRoot: string,
  packageName: string,
  version: string,
) {
  const packageDir = resolve(
    projectRoot,
    'node_modules',
    ...packageName.split('/'),
  );
  mkdirSync(packageDir, { recursive: true });
  writeFileSync(
    resolve(packageDir, 'package.json'),
    JSON.stringify({ name: packageName, version }, null, 2),
    'utf8',
  );
}

describe('@wp-typia/block-runtime', () => {
	test('supported self imports resolve through the published entrypoints', async () => {
		const [
			rootModule,
			blocksModule,
			schemaCoreModule,
			schemaTestModule,
			migrationTypesModule,
			metadataCoreModule,
			defaultsModule,
			editorModule,
			identifiersModule,
			inspectorModule,
			validationModule,
		] = await Promise.all([
			import('@wp-typia/block-runtime'),
			import('@wp-typia/block-runtime/blocks'),
			import('@wp-typia/block-runtime/schema-core'),
			import('@wp-typia/block-runtime/schema-test'),
			import('@wp-typia/block-runtime/migration-types'),
			import('@wp-typia/block-runtime/metadata-core'),
			import('@wp-typia/block-runtime/defaults'),
			import('@wp-typia/block-runtime/editor'),
			import('@wp-typia/block-runtime/identifiers'),
			import('@wp-typia/block-runtime/inspector'),
			import('@wp-typia/block-runtime/validation'),
		]);

		expect(typeof rootModule.buildScaffoldBlockRegistration).toBe('function');
		expect(typeof rootModule.assertManifestDefaultsDocument).toBe('function');
		expect(typeof rootModule.assertManifestDocument).toBe('function');
		expect(typeof rootModule.assertScaffoldBlockMetadata).toBe('function');
		expect(typeof rootModule.applyTemplateDefaultsFromManifest).toBe('function');
		expect(typeof rootModule.createEditorModel).toBe('function');
		expect(typeof rootModule.parseManifestDefaultsDocument).toBe('function');
		expect(typeof rootModule.parseManifestDocument).toBe('function');
		expect(typeof rootModule.parseScaffoldBlockMetadata).toBe('function');
		expect(typeof rootModule.createAttributeUpdater).toBe('function');
		expect(typeof rootModule.createNestedAttributeUpdater).toBe('function');
		expect(typeof blocksModule.createTypiaWebpackConfig).toBe('function');
		expect(typeof blocksModule.buildScaffoldBlockRegistration).toBe('function');
		expect(typeof blocksModule.defineScaffoldBlockMetadata).toBe('function');
		expect(typeof blocksModule.assertScaffoldBlockMetadata).toBe('function');
		expect(typeof blocksModule.parseScaffoldBlockMetadata).toBe('function');
		expect(typeof schemaCoreModule.manifestToJsonSchema).toBe('function');
		expect(typeof schemaCoreModule.manifestToOpenApi).toBe('function');
		expect(typeof schemaCoreModule.normalizeEndpointAuthDefinition).toBe('function');
		expect(typeof schemaTestModule.assertResponseMatchesSchema).toBe('function');
		expect(typeof schemaTestModule.createResponseSchemaValidator).toBe('function');
		expect(Object.keys(migrationTypesModule)).toEqual([]);
		expect(typeof metadataCoreModule.defineBlockNesting).toBe('function');
		expect(typeof metadataCoreModule.defineInnerBlocksTemplates).toBe('function');
		expect(typeof metadataCoreModule.defineEndpointManifest).toBe('function');
		expect(typeof metadataCoreModule.validateBlockPatternContentNesting).toBe(
			'function',
		);
		expect(
			typeof metadataCoreModule.formatBlockPatternContentNestingDiagnostics,
		).toBe('function');
		expect(typeof metadataCoreModule.syncInnerBlocksTemplateModule).toBe('function');
		expect(typeof metadataCoreModule.runSyncBlockMetadata).toBe('function');
		expect(typeof metadataCoreModule.resolveSyncBlockMetadataPaths).toBe(
			'function',
		);
		expect(typeof metadataCoreModule.syncEndpointClient).toBe('function');
		expect(typeof metadataCoreModule.syncRestOpenApi).toBe('function');
		expect(typeof defaultsModule.applyTemplateDefaultsFromManifest).toBe('function');
		expect(typeof defaultsModule.defineManifestDefaultsDocument).toBe('function');
		expect(typeof defaultsModule.assertManifestDefaultsDocument).toBe('function');
		expect(typeof defaultsModule.parseManifestDefaultsDocument).toBe('function');
		expect(typeof editorModule.createEditorModel).toBe('function');
		expect(typeof editorModule.defineManifestDocument).toBe('function');
		expect(typeof editorModule.assertManifestDocument).toBe('function');
		expect(typeof editorModule.parseManifestDocument).toBe('function');
		expect(typeof identifiersModule.collectPersistentBlockIdentityRepairs).toBe(
			'function',
		);
		expect(typeof identifiersModule.ensurePersistentBlockIdentity).toBe(
			'function',
		);
		expect(typeof identifiersModule.generateBlockId).toBe('function');
		expect(typeof identifiersModule.generatePublicWriteRequestId).toBe('function');
		expect(typeof inspectorModule.useEditorFields).toBe('function');
		expect(typeof inspectorModule.usePersistentBlockIdentity).toBe('function');
		expect(typeof inspectorModule.parseManifestDocument).toBe('function');
		expect(typeof validationModule.toValidationResult).toBe('function');
		expect(typeof blocksModule.assertTypiaWebpackCompatibility).toBe('function');
		expect(typeof blocksModule.loadCompatibleTypiaWebpackPlugin).toBe('function');

		expect('generateBlockId' in rootModule).toBe(false);
		expect('manifestToOpenApi' in rootModule).toBe(false);
		expect('syncRestOpenApi' in rootModule).toBe(false);
	});

	test('unsupported subpaths are not exported', async () => {
		await expect(importModule('@wp-typia/block-runtime/runtime')).rejects.toThrow();
	});

	test('built root entry preserves ESM-safe .js re-export specifiers', () => {
		const packageRoot = resolve(import.meta.dir, '..');
		const builtIndexJs = readFileSync(resolve(packageRoot, 'dist/index.js'), 'utf8');
		const builtIndexDts = readFileSync(resolve(packageRoot, 'dist/index.d.ts'), 'utf8');
		const builtBlocksJs = readFileSync(resolve(packageRoot, 'dist/blocks.js'), 'utf8');
		const builtBlocksDts = readFileSync(resolve(packageRoot, 'dist/blocks.d.ts'), 'utf8');

		expect(builtIndexJs).toContain("export * from './blocks.js';");
		expect(builtIndexJs).toContain("export * from './defaults.js';");
		expect(builtIndexJs).toContain("export * from './editor.js';");
		expect(builtIndexJs).toContain("export * from './validation.js';");
		expect(builtIndexDts).toContain("export * from './blocks.js';");
		expect(builtIndexDts).toContain("export * from './defaults.js';");
		expect(builtIndexDts).toContain("export * from './editor.js';");
		expect(builtIndexDts).toContain("export * from './validation.js';");
		expect(builtBlocksJs).toContain("export * from './blocks-registration.js';");
		expect(builtBlocksJs).toContain("export * from './blocks-webpack.js';");
		expect(builtBlocksDts).toContain("export * from './blocks-registration.js';");
		expect(builtBlocksDts).toContain("export * from './blocks-webpack.js';");
	});

	test('endpoint client generation supports optional named route captures', async () => {
		const { defineEndpointManifest, syncEndpointClient } = await import(
			'@wp-typia/block-runtime/metadata-core'
		);
		const projectRoot = mkdtempSync(resolve(tmpdir(), 'wp-typia-client-path-'));

		try {
			writeFileSync(
				resolve(projectRoot, 'api-types.ts'),
				[
					'export interface OptionalItemQuery {',
					'\tid?: string;',
					'\tslug?: string;',
					'}',
					'',
					'export interface OptionalItemResponse {',
					'\tok: boolean;',
					'}',
					'',
				].join('\n'),
				'utf8',
			);
			writeFileSync(
				resolve(projectRoot, 'api-validators.ts'),
				[
					'import type { OptionalItemQuery, OptionalItemResponse } from "./api-types.js";',
					'',
					'export const apiValidators = {',
					'\tquery: (input: unknown) => ({ data: input as OptionalItemQuery, errors: [], isValid: true }),',
					'\tresponse: (input: unknown) => ({ data: input as OptionalItemResponse, errors: [], isValid: true }),',
					'};',
					'',
				].join('\n'),
				'utf8',
			);

			await syncEndpointClient({
				clientFile: 'api-client.ts',
				manifest: defineEndpointManifest({
					contracts: {
						query: {
							sourceTypeName: 'OptionalItemQuery',
						},
						response: {
							sourceTypeName: 'OptionalItemResponse',
						},
					},
					endpoints: [
						{
							auth: 'public',
							method: 'GET',
							operationId: 'listOptionalPreviewItems',
							path: '/items(?:/preview)?',
							responseContract: 'response',
							tags: ['Items'],
						},
						{
							auth: 'public',
							method: 'GET',
							operationId: 'fetchOptionalItem',
							path: '/items(?:/(?P<id>[\\d]+(?:-[\\d]+)*)/(?P<slug>[a-z]+))?',
							queryContract: 'query',
							responseContract: 'response',
							tags: ['Items'],
						},
						{
							auth: 'public',
							method: 'GET',
							operationId: 'fetchOptionalItemWithNestedSlug',
							path: '/items(?:/(?P<id>[\\d]+)(?:/(?P<slug>[a-z]+))?)?',
							queryContract: 'query',
							responseContract: 'response',
							tags: ['Items'],
						},
						{
							auth: 'public',
							method: 'GET',
							operationId: 'fetchOptionalItemAlternative',
							path: '/items(?:/(?P<id>[\\d]+)|/(?P<slug>[a-z]+))?',
							queryContract: 'query',
							responseContract: 'response',
							tags: ['Items'],
						},
						{
							auth: 'public',
							method: 'GET',
							operationId: 'fetchLatestOrOptionalItem',
							path: '/items(?:/latest|/(?P<id>[\\d]+))?',
							queryContract: 'query',
							responseContract: 'response',
							tags: ['Items'],
						},
					],
				}),
				projectRoot,
				typesFile: 'api-types.ts',
				validatorsFile: 'api-validators.ts',
			});

			const clientSource = readFileSync(
				resolve(projectRoot, 'api-client.ts'),
				'utf8',
			);
			expect(clientSource).toContain('const rawPathParams = request as unknown;');
			expect(clientSource).not.toContain('Missing path parameter "id"');
			expect(clientSource).not.toContain('Missing path parameter "slug"');
			expect(clientSource).toContain('buildRequestOptions: () => {');
			expect(clientSource).toContain('path: `/items`,');
			expect(clientSource).toContain(
				"path: `/items${pathParam0 !== undefined && pathParam0 !== null && pathParam0 !== '' && pathParam1 !== undefined && pathParam1 !== null && pathParam1 !== '' ? `/${encodeURIComponent( String( pathParam0 ) )}/${encodeURIComponent( String( pathParam1 ) )}` : ''}`,",
			);
			expect(clientSource).toContain(
				"path: `/items${pathParam0 !== undefined && pathParam0 !== null && pathParam0 !== '' ? `/${encodeURIComponent( String( pathParam0 ) )}${pathParam1 !== undefined && pathParam1 !== null && pathParam1 !== '' ? `/${encodeURIComponent( String( pathParam1 ) )}` : ''}` : ''}`,",
			);
			expect(clientSource).toContain(
				"path: `/items${pathParam0 !== undefined && pathParam0 !== null && pathParam0 !== '' ? `/${encodeURIComponent( String( pathParam0 ) )}` : pathParam1 !== undefined && pathParam1 !== null && pathParam1 !== '' ? `/${encodeURIComponent( String( pathParam1 ) )}` : ''}`,",
			);
			expect(clientSource).toContain(
				"path: `/items${pathParam0 !== undefined && pathParam0 !== null && pathParam0 !== '' ? `/${encodeURIComponent( String( pathParam0 ) )}` : `/latest`}`,",
			);
			await expect(
				syncEndpointClient({
					clientFile: 'path-only-client.ts',
					manifest: defineEndpointManifest({
						contracts: {
							response: {
								sourceTypeName: 'OptionalItemResponse',
							},
						},
						endpoints: [
							{
								auth: 'public',
								method: 'GET',
								operationId: 'fetchPathOnlyItem',
								path: '/items/(?P<id>[\\d]+)',
								responseContract: 'response',
								tags: ['Items'],
							},
						],
					}),
					projectRoot,
					typesFile: 'api-types.ts',
					validatorsFile: 'api-validators.ts',
				}),
			).rejects.toThrow(
				'uses named path captures but does not define a query or body contract',
			);
		} finally {
			rmSync(projectRoot, { force: true, recursive: true });
		}
	});

	test('endpoint validator access strips trailing contract separators', () => {
		const seenPropertyNames = new Map<string, string>();
		expect(toValidatorAccessExpression('state-query', seenPropertyNames)).toBe(
			'apiValidators.stateQuery',
		);
		expect(() =>
			toValidatorAccessExpression('state-query-', seenPropertyNames),
		).toThrow(
			'Contract keys "state-query" and "state-query-" both normalize to apiValidators[\'stateQuery\']',
		);
	});

	test.each(['33.0.0', '35.0.0'])('Typia/Webpack compatibility preflight accepts WordPress Scripts %s', async (
    scriptsVersion,
  ) => {
		const blocksModule = await import('@wp-typia/block-runtime/blocks');
		const projectRoot = mkdtempSync(resolve(tmpdir(), 'wp-typia-compat-ok-'));

		try {
			writeFileSync(
				resolve(projectRoot, 'package.json'),
				JSON.stringify({ name: 'compat-ok', private: true }, null, 2),
				'utf8',
			);
			writeMockPackage(projectRoot, 'typia', '15.5.0');
			writeMockPackage(projectRoot, 'ttsc', '0.38.1');
			writeMockPackage(projectRoot, 'typescript', '7.0.2');
			writeMockPackage(projectRoot, '@ttsc/unplugin', '0.38.1');
			writeMockPackage(projectRoot, '@wordpress/scripts', scriptsVersion);
			writeMockPackage(projectRoot, 'webpack', '5.106.0');

			await expect(
				blocksModule.assertTypiaWebpackCompatibility({ projectRoot }),
			).resolves.toEqual(
				expect.objectContaining({
					'@ttsc/unplugin': '0.38.1',
					'@wordpress/scripts': scriptsVersion,
					ttsc: '0.38.1',
					typescript: '7.0.2',
					typia: '15.5.0',
					webpack: '5.106.0',
				}),
			);
			writeMockPackage(projectRoot, '@ttsc/unplugin', '0.30.4');
			await expect(
				blocksModule.assertTypiaWebpackCompatibility({ projectRoot }),
			).rejects.toThrow(/matching ttsc and @ttsc\/unplugin/u);
		} finally {
			rmSync(projectRoot, { force: true, recursive: true });
		}
	});

	test('Typia 15.6 requires both ttsc and the Webpack plugin on 0.40', async () => {
		const { assertTypiaWebpackCompatibility } = await import('@wp-typia/block-runtime/blocks');
		const projectRoot = mkdtempSync(resolve(tmpdir(), 'wp-typia-compat-040-'));
		try {
			writeFileSync(resolve(projectRoot, 'package.json'), '{}');
			writeMockPackage(projectRoot, 'typia', '15.6.0');
			writeMockPackage(projectRoot, 'typescript', '7.0.2');
			writeMockPackage(projectRoot, '@wordpress/scripts', '35.0.0');
			writeMockPackage(projectRoot, 'webpack', '5.106.0');
			writeMockPackage(projectRoot, 'ttsc', '0.38.5');
			writeMockPackage(projectRoot, '@ttsc/unplugin', '0.38.5');
			await expect(assertTypiaWebpackCompatibility({ projectRoot })).rejects.toThrow(/0\.40\.x/u);
			writeMockPackage(projectRoot, 'ttsc', '0.40.1');
			await expect(assertTypiaWebpackCompatibility({ projectRoot })).rejects.toThrow(/matching ttsc/u);
			writeMockPackage(projectRoot, '@ttsc/unplugin', '0.40.0');
			await expect(assertTypiaWebpackCompatibility({ projectRoot })).resolves.toMatchObject({
				typia: '15.6.0',
				ttsc: '0.40.1',
				'@ttsc/unplugin': '0.40.0',
			});
		} finally {
			rmSync(projectRoot, { force: true, recursive: true });
		}
	});

	test('Typia 15.7 pairs ttsc and @ttsc/unplugin 0.41 with TypeScript 7.1', async () => {
		const { assertTypiaWebpackCompatibility } = await import('@wp-typia/block-runtime/blocks');
		const projectRoot = mkdtempSync(resolve(tmpdir(), 'wp-typia-compat-157-'));
		const install = (versions: Record<string, string>) => {
			for (const [name, version] of Object.entries(versions)) {
				writeMockPackage(projectRoot, name, version);
			}
		};
		try {
			writeFileSync(resolve(projectRoot, 'package.json'), '{}');
			install({
				'@ttsc/unplugin': '0.40.1',
				'@wordpress/scripts': '30.27.0',
				ttsc: '0.40.1',
				typescript: '7.0.2',
				typia: '15.6.0',
				webpack: '5.105.4',
			});
			// The working typia 15.6 combination stays green.
			await expect(assertTypiaWebpackCompatibility({ projectRoot })).resolves.toMatchObject({
				typia: '15.6.0',
				ttsc: '0.40.1',
			});

			// typia 15.7 with ttsc 0.40 leaves the typia 15.7 peer floor unmet.
			install({ typia: '15.7.0' });
			await expect(assertTypiaWebpackCompatibility({ projectRoot })).rejects.toThrow(
				/Unmet requirements: typia 15\.7\.0 requires ttsc >=0\.41\.0 .*ttsc=0\.40\.1 is installed\./su,
			);
			await expect(assertTypiaWebpackCompatibility({ projectRoot })).rejects.toThrow(
				/@ttsc\/unplugin=0\.40\.1 is installed/u,
			);

			// The matching 0.41 pair is accepted with TypeScript 7.1.2.
			install({
				'@ttsc/unplugin': '0.41.2',
				ttsc: '0.41.2',
				typescript: '7.1.2',
			});
			await expect(assertTypiaWebpackCompatibility({ projectRoot })).resolves.toMatchObject({
				'@ttsc/unplugin': '0.41.2',
				ttsc: '0.41.2',
				typescript: '7.1.2',
				typia: '15.7.0',
			});
			install({ typia: '15.7.4' });
			await expect(assertTypiaWebpackCompatibility({ projectRoot })).resolves.toMatchObject({
				typia: '15.7.4',
			});

			// ttsc 0.41 requires TypeScript >=7.1.0.
			install({ typia: '15.7.0', typescript: '7.0.2' });
			await expect(assertTypiaWebpackCompatibility({ projectRoot })).rejects.toThrow(
				/ttsc 0\.41\.x requires typescript >=7\.1\.0, but typescript=7\.0\.2 is installed/u,
			);
			install({ typescript: '7.1.0' });
			await expect(assertTypiaWebpackCompatibility({ projectRoot })).resolves.toMatchObject({
				typescript: '7.1.0',
			});

			// A mismatched compiler/plugin pair is rejected in either direction.
			install({ typescript: '7.1.2', '@ttsc/unplugin': '0.40.3' });
			await expect(assertTypiaWebpackCompatibility({ projectRoot })).rejects.toThrow(
				/typia 15\.7\.0 is supported with @ttsc\/unplugin 0\.41\.x, but @ttsc\/unplugin=0\.40\.3 is installed/u,
			);
			install({ '@ttsc/unplugin': '0.41.2', ttsc: '0.40.3' });
			await expect(assertTypiaWebpackCompatibility({ projectRoot })).rejects.toThrow(
				/typia 15\.7\.0 requires ttsc >=0\.41\.0 .*ttsc=0\.40\.3 is installed/su,
			);

			// typia 15.6 keeps its 0.40 pair instead of moving to 0.41.
			install({ typia: '15.6.0', ttsc: '0.41.2' });
			await expect(assertTypiaWebpackCompatibility({ projectRoot })).rejects.toThrow(
				/typia 15\.6\.0 requires ttsc >=0\.40\.0 and is supported with ttsc 0\.40\.x/u,
			);
		} finally {
			rmSync(projectRoot, { force: true, recursive: true });
		}
	});

	test('Typia/Webpack compatibility preflight retains the patch-compatible 0.23 matrix', async () => {
		const blocksModule = await import('@wp-typia/block-runtime/blocks');
		const projectRoot = mkdtempSync(resolve(tmpdir(), 'wp-typia-compat-023-'));

		try {
			writeFileSync(
				resolve(projectRoot, 'package.json'),
				JSON.stringify({ name: 'compat-023', private: true }, null, 2),
				'utf8',
			);
			writeMockPackage(projectRoot, 'typia', '14.0.6');
			writeMockPackage(projectRoot, 'ttsc', '0.23.0');
			writeMockPackage(projectRoot, 'typescript', '7.0.2');
			writeMockPackage(projectRoot, '@ttsc/unplugin', '0.23.0');
			writeMockPackage(projectRoot, '@wordpress/scripts', '30.23.0');
			writeMockPackage(projectRoot, 'webpack', '5.106.0');

			await expect(
				blocksModule.assertTypiaWebpackCompatibility({ projectRoot }),
			).resolves.toEqual(
				expect.objectContaining({
					'@ttsc/unplugin': '0.23.0',
					ttsc: '0.23.0',
				}),
			);

			writeMockPackage(projectRoot, 'typia', '13.3.0');
			await expect(
				blocksModule.assertTypiaWebpackCompatibility({ projectRoot }),
			).rejects.toThrow(/Supported matrix: typia 15\.x/u);
			writeMockPackage(projectRoot, 'typia', '14.0.6');
			writeMockPackage(projectRoot, '@ttsc/unplugin', '0.30.4');
			await expect(
				blocksModule.assertTypiaWebpackCompatibility({ projectRoot }),
			).rejects.toThrow(/matching ttsc and @ttsc\/unplugin/u);
		} finally {
			rmSync(projectRoot, { force: true, recursive: true });
		}
	});

	test('Typia/Webpack compatibility preflight explains unsupported tuples', async () => {
		const blocksModule = await import('@wp-typia/block-runtime/blocks');
		const projectRoot = mkdtempSync(resolve(tmpdir(), 'wp-typia-compat-bad-'));

		try {
			writeFileSync(
				resolve(projectRoot, 'package.json'),
				JSON.stringify({ name: 'compat-bad', private: true }, null, 2),
				'utf8',
			);
			writeMockPackage(projectRoot, 'typia', '11.0.0');
			writeMockPackage(projectRoot, 'ttsc', '0.30.4');
			writeMockPackage(projectRoot, 'typescript', '7.0.2');
			writeMockPackage(projectRoot, '@ttsc/unplugin', '0.30.4');
			writeMockPackage(projectRoot, '@wordpress/scripts', '30.23.0');
			writeMockPackage(projectRoot, 'webpack', '5.106.0');

			await expect(
				blocksModule.assertTypiaWebpackCompatibility({ projectRoot }),
			).rejects.toThrow(
				/Installed versions: typia=11\.0\.0, ttsc=0\.30\.4, typescript=7\.0\.2, @ttsc\/unplugin=0\.30\.4, @wordpress\/scripts=30\.23\.0, webpack=5\.106\.0\..*Supported matrix: typia 15\.x requires matching ttsc and @ttsc\/unplugin versions\..*0\.40\.x for typia 15\.6.*0\.38\.x/s,
			);
		} finally {
			rmSync(projectRoot, { force: true, recursive: true });
		}
	});

	test('Typia/Webpack compatibility preflight prefers webpack resolved from @wordpress/scripts', async () => {
		const blocksModule = await import('@wp-typia/block-runtime/blocks');
		const projectRoot = mkdtempSync(resolve(tmpdir(), 'wp-typia-compat-nested-'));

		try {
			writeFileSync(
				resolve(projectRoot, 'package.json'),
				JSON.stringify({ name: 'compat-nested', private: true }, null, 2),
				'utf8',
			);
			writeMockPackage(projectRoot, 'typia', '14.0.6');
			writeMockPackage(projectRoot, 'ttsc', '0.30.4');
			writeMockPackage(projectRoot, 'typescript', '7.0.2');
			writeMockPackage(projectRoot, '@ttsc/unplugin', '0.30.4');
			writeMockPackage(projectRoot, '@wordpress/scripts', '30.23.0');
			writeMockPackage(projectRoot, 'webpack', '4.47.0');

			const wordpressScriptsNodeModules = resolve(
				projectRoot,
				'node_modules',
				'@wordpress',
				'scripts',
				'node_modules',
			);
			mkdirSync(resolve(wordpressScriptsNodeModules, 'webpack'), {
				recursive: true,
			});
			writeFileSync(
				resolve(wordpressScriptsNodeModules, 'webpack', 'package.json'),
				JSON.stringify({ name: 'webpack', version: '5.106.0' }, null, 2),
				'utf8',
			);

			await expect(
				blocksModule.assertTypiaWebpackCompatibility({ projectRoot }),
			).resolves.toEqual(
				expect.objectContaining({
					webpack: '5.106.0',
				}),
			);
		} finally {
			rmSync(projectRoot, { force: true, recursive: true });
		}
	});

	test('REST schemas and OpenAPI document write-only secret fields', async () => {
		const { defineEndpointManifest, syncRestOpenApi, syncTypeSchemas } =
			await import('@wp-typia/block-runtime/metadata-core');
		const packageRoot = resolve(import.meta.dir, '..');
		const projectRoot = mkdtempSync(resolve(packageRoot, '.tmp-secret-schema-'));

		try {
			writeFileSync(
				resolve(projectRoot, 'api-types.ts'),
				[
					"import type { tags } from '@wp-typia/block-runtime/typia-tags';",
					'',
					'export interface SettingsUpdateRequest {',
					"\tapiKey?: string & tags.MinLength< 1 > & tags.Secret< 'hasApiKey' > & tags.PreserveOnEmpty< true >;",
					'\twebhookSecret?: string & tags.WriteOnly< true >;',
					'}',
					'',
					'export interface SettingsResponse {',
					'\thasApiKey: boolean;',
					'\twebhookConfigured: boolean;',
					'}',
					'',
				].join('\n'),
				'utf8',
			);

			await syncTypeSchemas({
				jsonSchemaFile: 'request.schema.json',
				openApiFile: 'request.openapi.json',
				projectRoot,
				sourceTypeName: 'SettingsUpdateRequest',
				typesFile: 'api-types.ts',
			});
			await syncTypeSchemas({
				jsonSchemaFile: 'response.schema.json',
				projectRoot,
				sourceTypeName: 'SettingsResponse',
				typesFile: 'api-types.ts',
			});
			await syncRestOpenApi({
				manifest: defineEndpointManifest({
					contracts: {
						request: {
							sourceTypeName: 'SettingsUpdateRequest',
						},
						response: {
							sourceTypeName: 'SettingsResponse',
						},
					},
					endpoints: [
						{
							auth: 'authenticated',
							bodyContract: 'request',
							method: 'POST',
							operationId: 'updateSettings',
							path: '/demo/v1/settings',
							responseContract: 'response',
							tags: ['Settings'],
							wordpressAuth: {
								mechanism: 'rest-nonce',
							},
						},
					],
				}),
				openApiFile: 'api.openapi.json',
				projectRoot,
				typesFile: 'api-types.ts',
			});

			const requestSchema = JSON.parse(
				readFileSync(resolve(projectRoot, 'request.schema.json'), 'utf8'),
			) as {
				properties: Record<string, Record<string, unknown>>;
			};
			const responseSchema = JSON.parse(
				readFileSync(resolve(projectRoot, 'response.schema.json'), 'utf8'),
			) as {
				properties: Record<string, unknown>;
			};
			const openApi = JSON.parse(
				readFileSync(resolve(projectRoot, 'api.openapi.json'), 'utf8'),
			) as {
				components: {
					schemas: Record<string, { properties: Record<string, Record<string, unknown>> }>;
				};
			};

			expect(requestSchema.properties.apiKey).toMatchObject({
				description:
					'Write-only secret value. Responses should expose only masked state.',
				writeOnly: true,
				'x-wp-typia-preserveOnEmpty': true,
				'x-wp-typia-secret': true,
				'x-wp-typia-secretStateField': 'hasApiKey',
			});
			expect(requestSchema.properties.webhookSecret).toMatchObject({
				writeOnly: true,
			});
			expect(responseSchema.properties).not.toHaveProperty('apiKey');
			expect(responseSchema.properties).toHaveProperty('hasApiKey');
			expect(
				openApi.components.schemas.SettingsUpdateRequest.properties.apiKey,
			).toMatchObject({
				writeOnly: true,
				'x-wp-typia-preserveOnEmpty': true,
				'x-wp-typia-secret': true,
				'x-wp-typia-secretStateField': 'hasApiKey',
			});
			expect(
				openApi.components.schemas.SettingsResponse.properties,
			).not.toHaveProperty('apiKey');
		} finally {
			rmSync(projectRoot, { force: true, recursive: true });
		}
	});
});
