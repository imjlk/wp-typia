import fs from 'node:fs';
import path from 'node:path';

import { declaresConversions } from './migration-rule-conversions.js';
import { getGeneratedDirForBlock } from './migration-project-layout-paths.js';
import { normalizeImportPath } from './migration-render-support.js';
import type {
  GeneratedMigrationEntry,
  MigrationEntry,
  MigrationProjectState,
} from './migration-types.js';
import {
  quoteTypeScriptString,
  renderTypeScriptValue,
} from '../shared/ts-string-literals.js';

export function renderVerifyFile(
	state: MigrationProjectState,
	blockKey: string,
	entries: MigrationEntry[],
): string {
  const block = state.blocks.find((entry) => entry.key === blockKey);
  if (!block) {
    throw new Error(`Unknown migration block target: ${blockKey}`);
  }
  if (entries.length === 0) {
    return `/* eslint-disable no-console */
console.log(
  'Run \`wp-typia migrate scaffold --from-migration-version <label>\` before verify.',
);
`;
  }

  // The script does not import ./deprecated: that module loads the legacy
  // save components and the WordPress editor packages, which do not run in
  // Node. `wp-typia migrate doctor` checks that the generated files agree.
  const imports = [
    `import { validators } from ${quoteTypeScriptString(entries[0]?.validatorImport ?? './validators')};`,
  ];
  const checks: string[] = [];
  const conversionEdges = new Set(
    entries.filter((entry) => ruleDeclaresConversions(entry.rulePath)),
  );
  if (conversionEdges.size > 0) {
    imports.push(
      'import {',
      '  assertNoConversionFailures,',
      '  checkRuleConversions,',
      `} from ${quoteTypeScriptString(getConversionRuntimeImport(state, block))};`,
    );
  }

  entries.forEach((entry, index) => {
    const usesConversions = conversionEdges.has(entry);
    if (usesConversions) {
      imports.push(
        `import legacyManifest${index} from ${quoteTypeScriptString(entry.manifestImport)} with { type: 'json' };`,
      );
    }
    imports.push(
      `import fixture${index} from ${quoteTypeScriptString(entry.fixtureImport)} with { type: 'json' };`,
    );
    imports.push(
      `import * as rule${index} from ${quoteTypeScriptString(entry.ruleImport)};`,
    );
    checks.push(
      `if (selectedMigrationVersions.length === 0 || selectedMigrationVersions.includes(`,
      `  ${quoteTypeScriptString(entry.fromVersion)},`,
      ')) {',
    );
    checks.push(`  if (rule${index}.unresolved.length > 0) {`);
    checks.push(
      '    throw new Error(',
      `      ${quoteTypeScriptString(`Unresolved migration TODOs remain for ${entry.fromVersion} -> ${entry.toVersion}: `)} +`,
      `        rule${index}.unresolved.join(', '),`,
      '    );',
    );
    checks.push('  }');
    checks.push(
      `  const cases${index} = Array.isArray(fixture${index}.cases) ? fixture${index}.cases : [];`,
    );
    if (usesConversions) {
      // The same saved input as `migrate fuzz`: the default case fills every
      // attribute, while a case listed first may leave out an object that a
      // nested value is then added to.
      checks.push(
        `  const conversionInput${index} =`,
        `    cases${index}.find((fixtureCase) => fixtureCase.name === 'default')?.input ??`,
        `    cases${index}.find((fixtureCase) => fixtureCase.input)?.input ??`,
        '    {};',
        `  const conversionProblems${index} = checkRuleConversions(`,
        `    rule${index},`,
        `    legacyManifest${index},`,
        `    conversionInput${index},`,
        '    (migrated) => isValidationSuccess(validators.validate(migrated)),',
        '  );',
        `  if (conversionProblems${index}.length > 0) {`,
        '    throw new Error(',
        `      ${quoteTypeScriptString(`Conversions failed for ${entry.fromVersion} -> ${entry.toVersion}: `)} +`,
        `        conversionProblems${index}.join(' '),`,
        '    );',
        '  }',
      );
    }
    checks.push(`  for (const fixtureCase of cases${index}) {`);
    checks.push(
      `    const migrated${index} = rule${index}.migrate(fixtureCase.input ?? {});`,
    );
    if (usesConversions) {
      checks.push(
        '    assertNoConversionFailures(',
        `      ${quoteTypeScriptString(`${entry.fromVersion} case `)} + String(fixtureCase.name ?? 'unknown'),`,
        '    );',
      );
    }
    checks.push(
      `    const validation${index} = validators.validate(migrated${index});`,
    );
    checks.push(`    if (!isValidationSuccess(validation${index})) {`);
    checks.push(
      '      throw new Error(',
      `        ${quoteTypeScriptString(`Current validator rejected migrated fixture for ${entry.fromVersion} case `)} +`,
      `          String(fixtureCase.name ?? 'unknown') +`,
      "          ': ' +",
      `          JSON.stringify(getValidationErrors(validation${index})),`,
      '      );',
    );
    checks.push('    }');
    // Match the project formatter: one line when it fits in 80 columns.
    const expectedCall = `    assertExpectedValues(${quoteTypeScriptString(entry.fromVersion)}, fixtureCase, migrated${index});`;
    if (expectedCall.length <= 80) {
      checks.push(expectedCall);
    } else {
      checks.push(
        '    assertExpectedValues(',
        `      ${quoteTypeScriptString(entry.fromVersion)},`,
        '      fixtureCase,',
        `      migrated${index},`,
        '    );',
      );
    }
    checks.push('  }');
    checks.push(
      '  console.log(',
      `    ${quoteTypeScriptString(`Verified ${entry.fromVersion} -> ${entry.toVersion} (`)} +`,
      `      cases${index}.length +`,
      "      ' case(s))',",
      '  );',
    );
    checks.push('}');
  });

  return `/* eslint-disable no-console */
${imports.join('\n')}

function isValidationSuccess(result: unknown): boolean {
  return (
    result !== null &&
    typeof result === 'object' &&
    ((result as { isValid?: unknown }).isValid === true ||
      (result as { success?: unknown }).success === true)
  );
}

function getValidationErrors(result: unknown): unknown[] {
  if (
    result !== null &&
    typeof result === 'object' &&
    Array.isArray((result as { errors?: unknown[] }).errors)
  ) {
    return (result as { errors: unknown[] }).errors;
  }

  return [];
}

function readPath(value: unknown, path: string): unknown {
  let current = value;
  for (const segment of path.split('.')) {
    if (current === null || typeof current !== 'object') {
      return undefined;
    }
    current = (current as Record<string, unknown>)[segment];
  }

  return current;
}

// Compares JSON values: object keys in any order, array items in order.
function isSameJsonValue(left: unknown, right: unknown): boolean {
  if (left === right) {
    return true;
  }
  if (Array.isArray(left) || Array.isArray(right)) {
    return (
      Array.isArray(left) &&
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((item, index) => isSameJsonValue(item, right[index]))
    );
  }
  if (
    left === null ||
    right === null ||
    typeof left !== 'object' ||
    typeof right !== 'object'
  ) {
    return false;
  }
  const leftRecord = left as Record<string, unknown>;
  const rightRecord = right as Record<string, unknown>;
  const keys = Object.keys(leftRecord);
  return (
    keys.length === Object.keys(rightRecord).length &&
    keys.every(
      (key) =>
        Object.prototype.hasOwnProperty.call(rightRecord, key) &&
        isSameJsonValue(leftRecord[key], rightRecord[key]),
    )
  );
}

// A fixture case may list values the migrated attributes must hold, keyed by
// attribute path. Paths that are not listed are not compared.
function assertExpectedValues(
  fromVersion: string,
  fixtureCase: { expected?: unknown; name?: unknown },
  migrated: unknown,
): void {
  const expected = fixtureCase.expected;
  if (expected === null || typeof expected !== 'object') {
    return;
  }
  for (const [path, value] of Object.entries(expected)) {
    const actual = readPath(migrated, path);
    if (!isSameJsonValue(actual, value)) {
      throw new Error(
        'Migrated fixture for ' +
          fromVersion +
          ' case ' +
          String(fixtureCase.name ?? 'unknown') +
          ' has ' +
          path +
          ' = ' +
          JSON.stringify(actual) +
          ', expected ' +
          JSON.stringify(value),
      );
    }
  }
}

const args = process.argv.slice(2);
// \`--all\` and no arguments both select every legacy version.
const selectedMigrationVersions =
  args[0] === '--from-migration-version' && args[1] ? [args[1]] : [];

${checks.join('\n')}

console.log(${quoteTypeScriptString(`Migration verification passed for ${block.blockName}`)});
`;
}

export function renderFuzzFile(
	state: MigrationProjectState,
	blockKey: string,
	entries: GeneratedMigrationEntry[],
): string {
  const block = state.blocks.find((entry) => entry.key === blockKey);
  if (!block) {
    throw new Error(`Unknown migration block target: ${blockKey}`);
  }
  if (entries.length === 0) {
    return `/* eslint-disable no-console */
console.log(
  'Run \`wp-typia migrate scaffold --from-migration-version <label>\` before fuzz.',
);
`;
  }

  const imports = [
    `import { validators } from ${quoteTypeScriptString(entries[0]?.entry.validatorImport ?? './validators')};`,
  ];
  const edgeDefinitions: string[] = [];
  // Projects without declarative conversions keep the same generated file.
  // Declared conversions can record failures even when no samples exist.
  const fuzzesConversions = entries.some(({ entry }) =>
    ruleDeclaresConversions(entry.rulePath),
  );
  if (fuzzesConversions) {
    imports.push(
      'import {',
      '  assertNoConversionFailures,',
      '  checkRuleConversions,',
      `} from ${quoteTypeScriptString(getConversionRuntimeImport(state, block))};`,
    );
  }
  const conversionPlanType = fuzzesConversions
    ? '\n\t\tconversionSamples?: Array<{ legacyPath: string; values: JsonValue[] }>;'
    : '';
  const conversionSweep = fuzzesConversions
    ? `\tconst problems = checkRuleConversions(
\t\tedge.rule,
\t\tedge.legacyManifest,
\t\tfixtureCases.find((item) => item.name === 'default')?.input ??
\t\t\tfixtureCases.find((item) => item.input)?.input ??
\t\t\tcreateDefaultInput(edge.legacyManifest),
\t\t(migrated) => isValidationSuccess(validators.validate(migrated)),
\t);
\tif (problems.length > 0) {
\t\tthrow new Error(
\t\t\t'Conversions failed for ' + edge.fromMigrationVersion + ': ' +
\t\t\t\tproblems.join(' '),
\t\t);
\t}
\t// Sweep legacy samples before the seeded iterations.
\tfor (const sample of edge.plan.conversionSamples ?? []) {
\t\tfor (const value of sample.values) {
\t\t\tconst sweepInput = cloneJsonValue(
\t\t\t\tfixtureCases.find((item) => item.name === 'default')?.input ??
\t\t\t\t\tfixtureCases.find((item) => item.input)?.input ??
\t\t\t\t\tcreateDefaultInput(edge.legacyManifest),
\t\t\t);
\t\t\tsetValueAtPath(sweepInput, sample.legacyPath, cloneJsonValue(value));
\t\t\tconst migrated = edge.rule.migrate(sweepInput);
\t\t\tconst label = 'conversion ' +
\t\t\t\tsample.legacyPath +
\t\t\t\t' = ' +
\t\t\t\tJSON.stringify(value);
\t\t\tassertNoConversionFailures(label);
\t\t\tassertValidMigration(
\t\t\t\tedge,
\t\t\t\tsweepInput,
\t\t\t\tmigrated,
\t\t\t\tvalidators.validate(migrated),
\t\t\t\tbaseSeed,
\t\t\t\tlabel,
\t\t\t);
\t\t}
\t}
`
    : '';
  const conversionIterationInput = fuzzesConversions
    ? `
\t\tfor (
\t\t\tconst [sampleIndex, sample] of
\t\t\t(edge.plan.conversionSamples ?? []).entries()
\t\t) {
\t\t\tif (sample.values.length > 0) {
\t\t\t\tconst value = sample.values[(iteration +
\t\t\t\t\tsampleIndex) %
\t\t\t\t\tsample.values.length];
\t\t\t\tsetValueAtPath(legacyInput, sample.legacyPath, cloneJsonValue(value));
\t\t\t}
\t\t}`
    : '';
  const conversionFixtureAssert = fuzzesConversions
    ? `
\t\tassertNoConversionFailures(
\t\t\t'fixture ' + String(fixtureCase.name ?? 'unknown'),
\t\t);`
    : '';
  const conversionIterationAssert = fuzzesConversions
    ? `
\t\tassertNoConversionFailures(
\t\t\t'seed ' + String(iterationSeed) + ', iteration ' + String(iteration),
\t\t);`
    : '';

  entries.forEach(({ entry, fuzzPlan }, index) => {
    imports.push(
      `import fixture${index} from ${quoteTypeScriptString(entry.fixtureImport)} with { type: 'json' };`,
    );
    imports.push(
      `import manifest${index} from ${quoteTypeScriptString(entry.manifestImport)} with { type: 'json' };`,
    );
    imports.push(
      `import * as rule${index} from ${quoteTypeScriptString(entry.ruleImport)};`,
    );
    const renderedPlan = renderTypeScriptValue(fuzzPlan);
    edgeDefinitions.push(`  {
    fromMigrationVersion: ${quoteTypeScriptString(entry.fromVersion)},
    toMigrationVersion: ${quoteTypeScriptString(entry.toVersion)},
    fixture: fixture${index},
    legacyManifest: manifest${index},
    rule: rule${index},
    plan: ${renderedPlan.replace(/\n/gu, '\n    ')},
  },`);
  });

  return `/* eslint-disable no-console, no-bitwise */
${imports.join('\n')}

type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

type ManifestAttribute = {
\ttypia?: {
\t\tdefaultValue?: JsonValue | null;
\t\thasDefault?: boolean;
\t};
\tts?: {
\t\titems?: ManifestAttribute | null;
\t\tkind?: string | null;
\t\tproperties?: Record<string, ManifestAttribute> | null;
\t\trequired?: boolean;
\t\tunion?: {
\t\t\tbranches?: Record<string, ManifestAttribute> | null;
\t\t\tdiscriminator?: string | null;
\t\t} | null;
\t} | null;
\twp?: {
\t\tdefaultValue?: JsonValue | null;
\t\tenum?: JsonValue[] | null;
\t\thasDefault?: boolean;
\t} | null;
};

type ManifestDocument = {
\tattributes?: Record<string, ManifestAttribute>;
};

type FixtureDocument = {
\tcases?: Array<{ input?: Record<string, unknown>; name?: string }>;
};

type FuzzEdge = {
\tfixture: FixtureDocument;
\tfromMigrationVersion: string;
\tlegacyManifest: ManifestDocument;
\tplan: {
\t\tblockedPaths: string[];
\t\tcompatibleMappings: Array<{ currentPath: string; legacyPath: string }>;${conversionPlanType}
\t};
\trule: {
\t\tmigrate: (input: Record<string, unknown>) => unknown;
\t};
\ttoMigrationVersion: string;
};

const edges: FuzzEdge[] = [
${edgeDefinitions.join('\n')}
];

function cloneJsonValue<T>(value: T): T {
\treturn JSON.parse(JSON.stringify(value));
}

function toRecord(value: unknown, label: string): Record<string, unknown> {
\tif (value === null || typeof value !== 'object' || Array.isArray(value)) {
\t\tthrow new Error(label + ' must be a JSON object.');
\t}
\treturn value as Record<string, unknown>;
}

function getValueAtPath(
\tinput: Record<string, unknown>,
\tpathLabel: string,
): unknown {
\treturn String(pathLabel)
\t\t.split('.')
\t\t.reduce<unknown>(
\t\t\t(value, segment) => (value && typeof value === 'object' ? (value as Record<string, unknown>)[segment] : undefined),
\t\t\tinput,
\t\t);
}

function setValueAtPath(
\tinput: Record<string, unknown>,
\tpathLabel: string,
\tvalue: unknown,
): void {
\tconst segments = String(pathLabel).split('.').filter(Boolean);
\tif (segments.length === 0) {
\t\treturn;
\t}

\tlet target: Record<string, unknown> = input;
\twhile (segments.length > 1) {
\t\tconst segment = segments.shift();
\t\tif (!segment) {
\t\t\tcontinue;
\t\t}
\t\tconst nestedValue = target[segment];
\t\tif (nestedValue === null || typeof nestedValue !== 'object' || Array.isArray(
\t\t\tnestedValue,
\t\t)) {
\t\t\tconst nextTarget: Record<string, unknown> = {};
\t\t\ttarget[segment] = nextTarget;
\t\t\ttarget = nextTarget;
\t\t\tcontinue;
\t\t}
\t\ttarget = nestedValue as Record<string, unknown>;
\t}

\ttarget[segments[0]!] = value;
}

function createDefaultValue(
\tattribute: ManifestAttribute,
): JsonValue | Record<string, JsonValue> | null {
\tif (attribute?.typia?.hasDefault) {
\t\treturn cloneJsonValue(attribute.typia.defaultValue ?? null);
\t}
\tif (attribute?.wp?.hasDefault) {
\t\treturn cloneJsonValue(attribute.wp.defaultValue ?? null);
\t}
\tif (Array.isArray(attribute?.wp?.enum) && attribute.wp.enum.length > 0) {
\t\treturn cloneJsonValue(attribute.wp.enum[0] ?? null);
\t}

\tswitch (attribute?.ts?.kind) {
\t\tcase 'string':
\t\t\treturn '';
\t\tcase 'number':
\t\t\treturn 0;
\t\tcase 'boolean':
\t\t\treturn false;
\t\tcase 'array':
\t\t\treturn [];
\t\tcase 'object':
\t\t\treturn Object.fromEntries(
\t\t\t\tObject.entries(attribute?.ts?.properties ?? {}).map(
\t\t\t\t\t([key, property]) => [key, createDefaultValue(property)],
\t\t\t\t),
\t\t\t);
\t\tcase 'union': {
\t\t\tconst firstBranch = Object.values(
\t\t\t\tattribute?.ts?.union?.branches ?? {},
\t\t\t)[0];
\t\t\treturn firstBranch ? createDefaultValue(firstBranch) : null;
\t\t}
\t\tdefault:
\t\t\treturn null;
\t}
}

function isOmittableAttribute(attribute: ManifestAttribute): boolean {
\treturn (
\t\tattribute?.ts?.required === false &&
\t\tattribute?.typia?.hasDefault !== true &&
\t\tattribute?.wp?.hasDefault !== true
\t);
}

function createDefaultInput(
\tmanifest: ManifestDocument,
): Record<string, unknown> {
\treturn Object.fromEntries(
\t\tObject.entries(manifest?.attributes ?? {})
\t\t\t.filter(([, attribute]) => !isOmittableAttribute(attribute))
\t\t\t.map(([key, attribute]) => [key, createDefaultValue(attribute)]),
\t);
}

function isValidationSuccess(result: unknown): boolean {
\tconst typedResult =
\t\tresult !== null && typeof result === 'object'
\t\t\t? (result as { isValid?: unknown; success?: unknown })
\t\t\t: null;

\treturn (
\t\ttypedResult !== null &&
\t\t(
\t\t\ttypedResult.isValid === true ||
\t\t\ttypedResult.success === true
\t\t)
\t);
}

function getValidationErrors(result: unknown): unknown[] {
\tif (
\t\tresult !== null &&
\t\ttypeof result === 'object' &&
\t\tArray.isArray((result as { errors?: unknown[] }).errors)
\t) {
\t\treturn (result as { errors: unknown[] }).errors;
\t}

\treturn [];
}

function createSeededRandom(seed: number): () => number {
\tlet state = seed >>> 0;
\treturn () => {
\t\tstate = (state * 1664525 + 1013904223) >>> 0;
\t\treturn state / 4294967296;
\t};
}

function withSeededRandom<T>(seed: number, callback: () => T): T {
\tconst originalRandom = Math.random;
\tMath.random = createSeededRandom(seed);
\ttry {
\t\treturn callback();
\t} finally {
\t\tMath.random = originalRandom;
\t}
}

function parseArgs(argv: string[]): {
\tall: boolean;
\tfromMigrationVersion?: string;
\titerations: number;
\tseed?: number;
} {
\tlet all = false;
\tlet fromMigrationVersion: string | undefined;
\tlet iterations = 25;
\tlet seed: number | undefined;

\tfor (let index = 0; index < argv.length; index += 1) {
\t\tconst arg = argv[index];
\t\tconst next = argv[index + 1];

\t\tif (arg === '--all') {
\t\t\tall = true;
\t\t\tcontinue;
\t\t}
\t\tif (arg === '--from-migration-version') {
\t\t\tfromMigrationVersion = next;
\t\t\tindex += 1;
\t\t\tcontinue;
\t\t}
\t\tif (arg === '--iterations') {
\t\t\titerations = Number.parseInt(next ?? '', 10) || 25;
\t\t\tindex += 1;
\t\t\tcontinue;
\t\t}
\t\tif (arg === '--seed') {
\t\t\tseed = Number.parseInt(next ?? '', 10);
\t\t\tindex += 1;
\t\t}
\t}

\treturn { all, fromMigrationVersion, iterations, seed };
}

function applyCompatibleMappings(
\tbaseInput: Record<string, unknown>,
\tcurrentSample: Record<string, unknown>,
\tmappings: Array<{ currentPath: string; legacyPath: string }>,
): Record<string, unknown> {
\tfor (const mapping of mappings) {
\t\tconst value = getValueAtPath(currentSample, mapping.currentPath);
\t\tif (value !== undefined) {
\t\t\tsetValueAtPath(baseInput, mapping.legacyPath, cloneJsonValue(value));
\t\t}
\t}
\treturn baseInput;
}

function assertValidMigration(
\tedge: FuzzEdge,
\tcandidateInput: Record<string, unknown>,
\tmigratedOutput: unknown,
\tvalidation: unknown,
\titerationSeed: number,
\titeration: number | string,
): void {
\tif (isValidationSuccess(validation)) {
\t\treturn;
\t}

\tthrow new Error(
\t\t'Migration fuzz failed for ' +
\t\t\tedge.fromMigrationVersion +
\t\t\t' -> ' +
\t\t\tedge.toMigrationVersion +
\t\t\t' (seed ' +
\t\t\tString(iterationSeed) +
\t\t\t', iteration ' +
\t\t\tString(iteration) +
\t\t\t'): ' +
\t\t\tJSON.stringify({
\t\t\t\tinput: candidateInput,
\t\t\t\tmigrated: migratedOutput,
\t\t\t\terrors: getValidationErrors(validation),
\t\t\t}),
\t\t);
}

const parsed = parseArgs(process.argv.slice(2));
function resolveSelectedMigrationVersions(): string[] {
\tif (parsed.all) {
\t\treturn [];
\t}
\tif (parsed.fromMigrationVersion) {
\t\treturn [parsed.fromMigrationVersion];
\t}
\treturn edges.map((edge) => edge.fromMigrationVersion);
}

const selectedMigrationVersions = resolveSelectedMigrationVersions();
const baseSeed = typeof parsed.seed === 'number' ? parsed.seed : Date.now();

if (!Number.isInteger(parsed.seed)) {
\tconsole.log('Using migration fuzz seed ' + String(baseSeed));
}

if (edges.length === 0) {
\tconsole.log('No legacy migration versions configured for migration fuzzing.');
\tprocess.exit(0);
}

let executedEdges = 0;

for (const [edgeIndex, edge] of edges.entries()) {
\tif (selectedMigrationVersions.length > 0 && !selectedMigrationVersions.includes(
\t\tedge.fromMigrationVersion,
\t)) {
\t\tcontinue;
\t}

\texecutedEdges += 1;

\tconst fixtureCases = Array.isArray(edge.fixture?.cases)
\t\t? edge.fixture.cases
\t\t: [];
\tfor (const fixtureCase of fixtureCases) {
\t\tconst migrated = edge.rule.migrate(fixtureCase.input ?? {});${conversionFixtureAssert}
\t\tconst validation = validators.validate(migrated);
\t\tassertValidMigration(
\t\t\tedge,
\t\t\tfixtureCase.input ?? {},
\t\t\tmigrated,
\t\t\tvalidation,
\t\t\tbaseSeed,
\t\t\tfixtureCase.name ?? 'fixture',
\t\t);
\t}

${conversionSweep}\tfor (let iteration = 0; iteration < parsed.iterations; iteration += 1) {
\t\tconst iterationSeed = (baseSeed + edgeIndex * 100003 + iteration) >>> 0;
\t\tconst currentSample = toRecord(
\t\t\twithSeededRandom(iterationSeed, () => validators.random()),
\t\t\t'Current validator random sample',
\t\t);
\t\tconst baseFixture = fixtureCases.find(
\t\t\t(fixtureCase) => fixtureCase.name === 'default',
\t\t)?.input;
\t\tconst legacyInput = applyCompatibleMappings(
\t\t\tcloneJsonValue(baseFixture ?? createDefaultInput(edge.legacyManifest)),
\t\t\tcurrentSample,
\t\t\tedge.plan.compatibleMappings,
\t\t);${conversionIterationInput}
\t\tconst migrated = edge.rule.migrate(legacyInput);${conversionIterationAssert}
\t\tconst validation = validators.validate(migrated);
\t\tassertValidMigration(
\t\t\tedge,
\t\t\tlegacyInput,
\t\t\tmigrated,
\t\t\tvalidation,
\t\t\titerationSeed,
\t\t\titeration,
\t\t);
\t}

\tconsole.log(
\t\t'Fuzzed ' +
\t\t\tedge.fromMigrationVersion +
\t\t\t' -> ' +
\t\t\tedge.toMigrationVersion +
\t\t\t' (' +
\t\t\tString(fixtureCases.length) +
\t\t\t' fixture case(s), ' +
\t\t\tString(parsed.iterations) +
\t\t\t' fuzz iteration(s))',
\t);
}

if (selectedMigrationVersions.length > 0 && executedEdges === 0) {
\tthrow new Error(
\t\t'Requested migration version was not exercised by fuzz: ' +
\t\t\tselectedMigrationVersions.join(', '),
\t);
}

console.log(${quoteTypeScriptString(`Migration fuzzing passed for ${block.blockName}`)});
`.replace(/\t/gu, '  ');
}

function ruleDeclaresConversions(rulePath: string): boolean {
  return (
    fs.existsSync(rulePath) &&
    declaresConversions(fs.readFileSync(rulePath, 'utf8'))
  );
}

function getConversionRuntimeImport(
  state: MigrationProjectState,
  block: MigrationProjectState['blocks'][number],
): string {
  return normalizeImportPath(
    path.relative(
      getGeneratedDirForBlock(state.paths, block),
      path.join(state.paths.generatedDir, 'conversions.ts'),
    ),
    true,
  );
}
