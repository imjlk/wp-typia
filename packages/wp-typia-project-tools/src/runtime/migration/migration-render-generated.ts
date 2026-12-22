import fs from 'node:fs';
import path from 'node:path';
import { isPlainObject } from '../shared/object-utils.js';

import {
  summarizeManifest,
  summarizeUnionBranches,
} from './migration-manifest.js';
import {
  getSnapshotBlockJsonPath,
  getSnapshotManifestPath,
  getSnapshotSavePath,
  readRuleMetadata,
} from './migration-project.js';
import {
  getGeneratedDir,
  normalizeImportPath,
} from './migration-render-support.js';
import { readJson, renderPhpValue } from './migration-utils.js';
import {
  quoteTypeScriptString,
  renderTypeScriptValue,
} from '../shared/ts-string-literals.js';
import type {
  GeneratedMigrationEntry,
  ManifestDocument,
  MigrationEntry,
  MigrationProjectState,
} from './migration-types.js';

/**
 * Renders the generated migration registry module for a block target.
 *
 * Prefers manifest wrapper modules when they are available in the project,
 * while still validating the imported manifest before the registry consumes it.
 *
 * @param state The resolved migration project state.
 * @param blockKey The stable key for the block whose registry is being generated.
 * @param entries The generated migration entries to include in the registry.
 * @returns The generated TypeScript source code for the migration registry file.
 */
export function renderMigrationRegistryFile(
	state: MigrationProjectState,
	blockKey: string,
	entries: GeneratedMigrationEntry[],
): string {
  const block = state.blocks.find((entry) => entry.key === blockKey);
  if (!block) {
    throw new Error(`Unknown migration block target: ${blockKey}`);
  }
  const currentTypeName =
		typeof block.currentManifest.sourceType === 'string' &&
		block.currentManifest.sourceType.length > 0
			? block.currentManifest.sourceType
			: 'Record<string, unknown>';
  const hasNamedCurrentType = currentTypeName !== 'Record<string, unknown>';
  const generatedDir = getGeneratedDir(block, state);
  const currentManifestWrapperCandidates = [
		block.manifestFile.replace(/typia\.manifest\.json$/u, 'manifest-document.ts'),
		path.join(path.dirname(block.typesFile), 'manifest-document.ts'),
	].filter(
		(candidate, index, allCandidates) =>
			candidate !== block.manifestFile && allCandidates.indexOf(candidate) === index,
	);
  const currentManifestWrapperFile =
		currentManifestWrapperCandidates.find((candidate) =>
      fs.existsSync(path.join(state.projectDir, candidate)),
    ) ?? null;
  const currentManifestSourceFile = currentManifestWrapperFile ??
    block.manifestFile;
  const currentManifestImport = normalizeImportPath(
    path.relative(
      generatedDir,
      path.join(state.projectDir, currentManifestSourceFile),
    ),
    currentManifestWrapperFile !== null,
  );
  const currentManifestImportAttributes =
    currentManifestWrapperFile === null ? " with { type: 'json' }" : '';
  const imports = [
    `import rawCurrentManifest from ${quoteTypeScriptString(currentManifestImport)}${currentManifestImportAttributes};`,
    [
      'import type {',
      '  ManifestDocument,',
      '  MigrationRiskSummary,',
      "} from '@wp-typia/block-runtime/migration-types';",
    ].join('\n'),
    ...(hasNamedCurrentType
      ? [
          `import type { ${currentTypeName} } from ${quoteTypeScriptString(normalizeImportPath(path.relative(generatedDir, path.join(state.projectDir, block.typesFile)), true))};`,
        ]
      : []),
    `import { parseManifestDocument } from '@wp-typia/block-runtime/editor';`,
  ];
  const body: string[] = [];

  entries.forEach(({ entry, riskSummary }, index) => {
    imports.push(
      `import manifest${index} from ${quoteTypeScriptString(entry.manifestImport)} with { type: 'json' };`,
    );
    imports.push(
      `import * as rule${index} from ${quoteTypeScriptString(entry.ruleImport)};`,
    );
    body.push(`  {`);
    body.push(
      `    fromMigrationVersion: ${quoteTypeScriptString(entry.fromVersion)},`,
    );
    body.push(
      `    manifest: parseManifestDocument<ManifestDocument>(manifest${index}),`,
    );
    body.push(
      `    riskSummary: ${renderTypeScriptValue(riskSummary, 60).replace(/\n/g, '\n    ')},`,
    );
    body.push(`    rule: rule${index},`);
    body.push(`  },`);
  });

  const renderedEntries =
    body.length === 0 ? '[]' : `[\n${body.join('\n')}\n]`;

  return `${imports.join('\n')}

interface MigrationRegistryEntry {
  fromMigrationVersion: string;
  manifest: ManifestDocument;
  riskSummary: MigrationRiskSummary;
  rule: {
    migrate: (input: Record<string, unknown>) => ${currentTypeName};
    unresolved?: readonly string[];
  };
}

export const migrationRegistry: {
  currentMigrationVersion: string;
  currentManifest: ManifestDocument;
  entries: MigrationRegistryEntry[];
} = {
  currentMigrationVersion: ${quoteTypeScriptString(state.config.currentMigrationVersion)},
  currentManifest: parseManifestDocument<ManifestDocument>(rawCurrentManifest),
  entries: ${renderedEntries.replace(/\n/g, '\n  ')},
};

export default migrationRegistry;
`;
}

function getBlockJsonAttributeNames(
  blockJson: Record<string, unknown>,
): string[] {
  const attributes = blockJson.attributes;
  return attributes !== null &&
    typeof attributes === 'object' &&
    !Array.isArray(attributes)
    ? Object.keys(attributes)
    : [];
}

// Attributes that block supports and the editor add to any block, such as
// `align` from `supports.align`. A saved block can store them whatever its
// version, so they are no evidence of a legacy version.
const SUPPORT_ATTRIBUTE_NAMES = new Set([
  'align',
  'anchor',
  'backgroundColor',
  'borderColor',
  'className',
  'fontFamily',
  'fontSize',
  'gradient',
  'layout',
  'lock',
  'metadata',
  'style',
  'textColor',
]);

// Render `const <name>: readonly string[] = [...]` as the project formatter
// does: on one line when it fits in 80 columns, otherwise one item per line.
function renderStringListConstant(name: string, values: string[]): string {
  const items = values.map((value) => quoteTypeScriptString(value));
  const singleLine = `const ${name}: readonly string[] = [${items.join(', ')}];`;
  if (singleLine.length <= 80) {
    return singleLine;
  }
  return [
    `const ${name}: readonly string[] = [`,
    ...items.map((item) => `  ${item},`),
    '];',
  ].join('\n');
}

/**
 * List the attribute names that the current or a legacy version defines,
 * leaving out the attributes that block supports add.
 */
export function collectSchemaAttributeNames(
  currentBlockJson: Record<string, unknown>,
  legacyBlockJsons: Array<Record<string, unknown>>,
): string[] {
  const names = new Set<string>();
  for (const blockJson of [currentBlockJson, ...legacyBlockJsons]) {
    for (const name of getBlockJsonAttributeNames(blockJson)) {
      if (!SUPPORT_ATTRIBUTE_NAMES.has(name)) {
        names.add(name);
      }
    }
  }
  return [...names].sort();
}

/**
 * List the attribute names that some legacy version stores and the current
 * version does not, leaving out the attributes that block supports add. A saved block that still has one of them needs a
 * migration even when its markup is valid, which WordPress only runs through
 * a deprecation's `isEligible`.
 */
export function collectLegacyOnlyAttributeNames(
	currentBlockJson: Record<string, unknown>,
	legacyBlockJsons: Array<Record<string, unknown>>,
): string[] {
  const currentNames = new Set(getBlockJsonAttributeNames(currentBlockJson));
  const legacyOnlyNames = new Set<string>();
  for (const legacyBlockJson of legacyBlockJsons) {
    for (const name of getBlockJsonAttributeNames(legacyBlockJson)) {
      if (!currentNames.has(name) && !SUPPORT_ATTRIBUTE_NAMES.has(name)) {
        legacyOnlyNames.add(name);
      }
    }
  }
  return [...legacyOnlyNames].sort();
}

// isEligible sees raw delimiter attributes. Only compare top-level scalars
// stored there, with matching WordPress metadata and TypeScript manifests.
export function storedType(
  block: Record<string, unknown>,
  manifest: ManifestDocument,
  name: string,
) {
  const spec = isPlainObject(block.attributes) ? block.attributes[name] : null;
  const kind = manifest.attributes?.[name]?.ts.kind;
  if (!isPlainObject(spec) || spec.source || spec.role === 'local' ||
    (kind !== 'string' && kind !== 'number' && kind !== 'boolean') ||
    kind !== spec.type) {
    return null;
  }
  return kind;
}

function renderTypeSelector(
  changes: Array<{ name: string; current: string; previous: Array<string | null> }>,
): string[] {
  if (!changes.length) {
    return [
      '// WordPress runs a deprecation for a block with valid markup only when',
      '// `isEligible` returns true, and it checks the later deprecations against',
      '// the same saved attributes after one has migrated the block. A saved',
      '// block that stores legacy-only attributes therefore selects at most one',
      '// version: the newest that defines every attribute the block stores.',
      '// Only the attributes in `schemaAttributeNames` count, and a block that',
      '// stores a current-only attribute selects none.',
      'function selectLegacyVersion(attributes: Record<string, unknown>): number {',
      '  const savedNames = Object.keys(attributes).filter((name) =>',
      '    schemaAttributeNames.includes(name),',
      '  );',
      '  if (!savedNames.some((name) => legacyOnlyAttributes.includes(name))) {',
      '    return -1;',
      '  }',
      '  return versionAttributeNames.findIndex((names) =>',
      '    savedNames.every((name) => names.includes(name)),',
      '  );',
      '}',
    ];
  }
  return [
    '// Only use a stored value when the current type cannot have produced it.',
    `const typeChanges = ${renderTypeScriptValue(changes, 50)};`,
    '',
    'function selectLegacyVersion(attributes: Record<string, unknown>): number {',
    '  const savedNames = Object.keys(attributes).filter((name) =>',
    '    schemaAttributeNames.includes(name),',
    '  );',
    '  const legacyKey = savedNames.some((name) =>',
    '    legacyOnlyAttributes.includes(name),',
    '  );',
    '  const stored = typeChanges.filter(({ name }) => savedNames.includes(name));',
    '  if (',
    '    !legacyKey &&',
    '    !stored.some(({ name, current }) => typeof attributes[name] !== current)',
    '  ) {',
    '    return -1;',
    '  }',
    '',
    '  let match = -1;',
    '  for (const [index, names] of versionAttributeNames.entries()) {',
    '    if (!savedNames.every((name) => names.includes(name))) {',
    '      continue;',
    '    }',
    '    const compatible = stored.every(',
    '      ({ name, previous }) => typeof attributes[name] === previous[index],',
    '    );',
    '    if (!compatible) {',
    '      continue;',
    '    }',
    '    if (legacyKey) {',
    '      return index;',
    '    }',
    '    // The same type in two historical versions is ambiguous.',
    '    if (match !== -1) {',
    '      return -1;',
    '    }',
    '    match = index;',
    '  }',
    '  return match;',
    '}',
  ];
}

/**
 * Renders the generated deprecated module for a block target.
 *
 * The emitted module exposes the ordered deprecation array consumed by block
 * registration and migration helpers.
 *
 * @param state The resolved migration project state.
 * @param blockKey The stable key for the block whose deprecated entries are being generated.
 * @param entries The migration entries that define deprecated manifest versions.
 * @returns The generated TypeScript source code for the deprecated module.
 */
export function renderGeneratedDeprecatedFile(
	state: MigrationProjectState,
	blockKey: string,
	entries: MigrationEntry[],
): string {
  const block = state.blocks.find((entry) => entry.key === blockKey);
  if (!block) {
    throw new Error(`Unknown migration block target: ${blockKey}`);
  }
  const currentTypeName =
		typeof block.currentManifest.sourceType === 'string' &&
		block.currentManifest.sourceType.length > 0
			? block.currentManifest.sourceType
			: 'Record<string, unknown>';
  const hasNamedCurrentType = currentTypeName !== 'Record<string, unknown>';
  const generatedDir = getGeneratedDir(block, state);
  const typesImport = normalizeImportPath(
    path.relative(generatedDir, path.join(state.projectDir, block.typesFile)),
    true,
  );

  if (entries.length === 0) {
    const imports = [
      "import type { BlockDeprecationList } from '@wp-typia/block-types/blocks/registration';",
      ...(hasNamedCurrentType
        ? [
            `import type { ${currentTypeName} } from ${quoteTypeScriptString(typesImport)};`,
          ]
        : []),
    ];
    return `${imports.join('\n')}

export const deprecated: BlockDeprecationList<${currentTypeName}> = [];
`;
  }

  const migratesInnerBlocks = entries.map(
    (entry) =>
      fs.existsSync(entry.rulePath) &&
      readRuleMetadata(entry.rulePath).migratesInnerBlocks,
  );
  const imports = [
		`import type {
  BlockConfiguration,
  BlockDeprecationList,${migratesInnerBlocks.some(Boolean) ? '\n  BlockInstance,' : ''}
} from '@wp-typia/block-types/blocks/registration';`,
		...(hasNamedCurrentType
			? [
					`import type { ${currentTypeName} } from ${quoteTypeScriptString(typesImport)};`,
				]
			: []),
	];
  const definitions: string[] = [];
  const arrayEntries: string[] = [];
  const legacyBlockJsons = entries.map((entry) =>
    readJson<Record<string, unknown>>(
      getSnapshotBlockJsonPath(state.projectDir, entry.block, entry.fromVersion),
    ),
  );
  const legacyOnlyAttributeNames = collectLegacyOnlyAttributeNames(
    block.currentBlockJson,
    legacyBlockJsons,
  );
  const manifests = entries.map((entry) =>
    readJson<ManifestDocument>(
      getSnapshotManifestPath(state.projectDir, entry.block, entry.fromVersion),
    ),
  );
  const changes = getBlockJsonAttributeNames(block.currentBlockJson).flatMap(
    (name) => {
      if (SUPPORT_ATTRIBUTE_NAMES.has(name)) return [];
      const current = storedType(
        block.currentBlockJson,
        block.currentManifest,
        name,
      );
      if (!current) return [];
      const previous = legacyBlockJsons.map((snapshot, index) =>
        storedType(snapshot, manifests[index], name),
      );
      return previous.some((type) => type && type !== current)
        ? [{ name, current, previous }]
        : [];
    },
  );
  const needsEligibility =
    legacyOnlyAttributeNames.length > 0 || changes.length > 0;
  definitions.push(
    [
      '// Attributes that the current or a legacy version defines, leaving out',
      '// the ones block supports add, such as `align` or `lock`.',
      renderStringListConstant(
        'schemaAttributeNames',
        collectSchemaAttributeNames(block.currentBlockJson, legacyBlockJsons),
      ),
      '',
      '// WordPress replaces the attributes of a migrated block with what',
      '// `migrate` returns, and the rules return only the block attributes.',
      '// Keep the ones that block supports add, such as `lock` or `metadata`.',
      'function keepSupportAttributes(',
      '  attributes: Record<string, unknown>,',
      '): Record<string, unknown> {',
      '  return Object.fromEntries(',
      '    Object.entries(attributes).filter(',
      '      ([name]) => !schemaAttributeNames.includes(name),',
      '    ),',
      '  );',
      '}',
    ].join('\n'),
  );
  if (needsEligibility) {
    definitions.push(
      [
        '// Attributes that legacy versions store and the current version does not.',
        renderStringListConstant('legacyOnlyAttributes', legacyOnlyAttributeNames),
        '',
        '// The attributes each entry of `deprecated` defines, newest version first.',
        'const versionAttributeNames: readonly (readonly string[])[] = [',
        ...legacyBlockJsons.map((legacyBlockJson, index) =>
          getBlockJsonAttributeNames(legacyBlockJson).length > 0
            ? `  Object.keys(block${index}.attributes),`
            : '  [],',
        ),
        '];',
        '',
        ...renderTypeSelector(changes),
      ].join('\n'),
    );
  }

  entries.forEach((entry, index) => {
    const legacyBlockJson = legacyBlockJsons[index] ?? {};
    imports.push(
      `import block${index} from ${quoteTypeScriptString(entry.blockJsonImport)} with { type: 'json' };`,
    );
    imports.push(
      `import save${index} from ${quoteTypeScriptString(entry.saveImport)};`,
    );
    imports.push(
      `import * as rule${index} from ${quoteTypeScriptString(entry.ruleImport)};`,
    );
    // WordPress does not carry `supports` or `apiVersion` from the current
    // block type into a deprecation, so each legacy version declares its own.
    const hasLegacyAttributes = getBlockJsonAttributeNames(legacyBlockJson).length > 0;
    definitions.push(
      [
        `const deprecated${index}: BlockDeprecationList<${currentTypeName}>[number] & {`,
        '  apiVersion?: number;',
        '} = {',
        ...(typeof legacyBlockJson.apiVersion === 'number'
          ? [`  apiVersion: block${index}.apiVersion,`]
          : []),
        hasLegacyAttributes
          ? `  attributes: block${index}.attributes as BlockConfiguration['attributes'],`
          : '  attributes: {},',
        ...(legacyBlockJson.supports !== undefined
          ? [`  supports: block${index}.supports as BlockConfiguration['supports'],`]
          : []),
        '',
        `  save: save${index} as NonNullable<BlockConfiguration['save']>,`,
        ...(needsEligibility
          ? [
              '',
              '  isEligible(attributes: Record<string, unknown>) {',
              `    return selectLegacyVersion(attributes) === ${index};`,
              '  },',
            ]
          : []),
        '',
        ...(migratesInnerBlocks[index]
          ? [
              '  migrate(',
              '    attributes: Record<string, unknown>,',
              '    innerBlocks: BlockInstance[],',
              `  ): [${currentTypeName}, BlockInstance[]] {`,
              '    return [',
              '      {',
              '        ...keepSupportAttributes(attributes),',
              `        ...rule${index}.migrate(attributes),`,
              '      },',
              `      rule${index}.migrateInnerBlocks(innerBlocks, attributes),`,
              '    ];',
              '  },',
            ]
          : [
              '  migrate(attributes: Record<string, unknown>) {',
              '    return {',
              '      ...keepSupportAttributes(attributes),',
              `      ...rule${index}.migrate(attributes),`,
              '    };',
              '  },',
            ]),
        '};',
      ].join('\n'),
    );
    arrayEntries.push(`deprecated${index}`);
  });

  // Match the project formatter: one line when it fits in 80 columns.
  const singleLineExport = `export const deprecated: BlockDeprecationList<${currentTypeName}> = [${arrayEntries.join(', ')}];`;
  const deprecatedExport =
    singleLineExport.length <= 80
      ? singleLineExport
      : [
          `export const deprecated: BlockDeprecationList<${currentTypeName}> = [`,
          ...arrayEntries.map((entry) => `  ${entry},`),
          '];',
        ].join('\n');

  return `${imports.join('\n')}

${definitions.join('\n\n')}

${deprecatedExport}
`;
}

export function renderGeneratedMigrationIndexFile(
	state: MigrationProjectState,
	entries: MigrationEntry[],
): string {
  if (state.blocks.length === 0) {
    return `export const migrationBlocks = [] as const;\nexport default migrationBlocks;\n`;
  }

  const generatedDir = state.paths.generatedDir;
  const imports: string[] = [];
  const definitions: string[] = [];

  state.blocks.forEach((block, index) => {
		const scopedEntries = entries.filter((entry) => entry.block.key === block.key);
		const registryImport =
			block.layout === 'legacy' ? './registry' : `./${block.key}/registry`;
		const deprecatedImport =
			block.layout === 'legacy' ? './deprecated' : `./${block.key}/deprecated`;
		const validatorsImport = normalizeImportPath(
			path.relative(
				generatedDir,
				path.join(
					state.projectDir,
					block.typesFile.replace(/types\.ts$/u, 'validators.ts'),
				),
			),
			true,
		);
		imports.push(
			`import registry${index} from ${quoteTypeScriptString(registryImport)};`,
		);
		imports.push(
			`import { deprecated as deprecated${index} } from ${quoteTypeScriptString(deprecatedImport)};`,
		);
		imports.push(
			`import { validators as validators${index} } from ${quoteTypeScriptString(validatorsImport)};`,
		);
		definitions.push(`  {`);
		definitions.push(`    key: ${quoteTypeScriptString(block.key)},`);
		definitions.push(`    blockName: ${quoteTypeScriptString(block.blockName)},`);
		definitions.push(`    registry: registry${index},`);
		definitions.push(`    deprecated: deprecated${index},`);
		definitions.push(`    validators: validators${index},`);
		definitions.push(
			`    legacyMigrationVersions: ${renderTypeScriptValue(
				scopedEntries.map((entry) => entry.fromVersion),
			).replace(/\n/g, '\n    ')},`,
		);
		definitions.push(`  },`);
	});

  return `${imports.join('\n')}

export const migrationBlocks = [
${definitions.join('\n')}
] as const;

export default migrationBlocks;
`;
}

export function renderPhpMigrationRegistryFile(
	state: MigrationProjectState,
	entries: MigrationEntry[],
): string {
  const blocks = state.blocks.map((block) => {
		const snapshots = Object.fromEntries(
			state.config.supportedMigrationVersions.map((version) => {
				const manifestPath = getSnapshotManifestPath(state.projectDir, block, version);
				const blockJsonPath = getSnapshotBlockJsonPath(state.projectDir, block, version);
				const savePath = getSnapshotSavePath(state.projectDir, block, version);

				return [
					version,
					{
						blockJson: fs.existsSync(blockJsonPath)
							? {
									attributeNames: Object.keys(
										(readJson<{ attributes?: Record<string, unknown> }>(blockJsonPath).attributes ?? {}),
									),
									name: readJson<{ name?: string | null }>(blockJsonPath).name ?? null,
								}
							: null,
						hasSaveSnapshot: fs.existsSync(savePath),
						manifest: fs.existsSync(manifestPath)
							? summarizeManifest(readJson<ManifestDocument>(manifestPath))
							: null,
					},
				] as const;
			}),
		);

		const edgeSummaries = entries
			.filter((entry) => entry.block.key === block.key)
			.map((entry) => {
				const ruleMetadata = readRuleMetadata(entry.rulePath);
				const snapshotManifest = snapshots[entry.fromVersion]?.manifest ?? null;
				return {
					autoAppliedRenameCount: ruleMetadata.renameMap.length,
					autoAppliedRenames: ruleMetadata.renameMap,
					fromMigrationVersion: entry.fromVersion,
					nestedPathRenames: ruleMetadata.renameMap.filter((item) => item.currentPath.includes('.')),
					ruleFile: path.relative(state.projectDir, entry.rulePath).replace(/\\/g, '/'),
					toMigrationVersion: entry.toVersion,
					transformKeys: ruleMetadata.transforms,
					unionBranches: snapshotManifest ? summarizeUnionBranches(snapshotManifest) : [],
					unresolved: ruleMetadata.unresolved,
				};
			});

		return {
			blockName: block.blockName,
			currentManifest: summarizeManifest(block.currentManifest),
			edges: edgeSummaries,
			key: block.key,
			legacyMigrationVersions: state.config.supportedMigrationVersions.filter(
				(version) => version !== state.config.currentMigrationVersion,
			),
			snapshots,
		};
	});

  return `<?php
declare(strict_types=1);

if ( ! defined( 'ABSPATH' ) ) {
\texit;
}

/**
 * Generated from advanced migration snapshots. Do not edit manually.
 */
return ${renderPhpValue(
		{
			currentMigrationVersion: state.config.currentMigrationVersion,
			blocks,
			snapshotDir: state.config.snapshotDir,
			supportedMigrationVersions: state.config.supportedMigrationVersions,
		},
		0,
	)};
`;
}
