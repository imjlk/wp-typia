import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import {
  conversionCoverage,
  type ConversionCoverage,
} from './migration-conversion-fixtures.js';
import {
  decisionMetadata,
  readRuleDecisions,
} from './migration-reuse-source.js';
import { stringFormatExample } from '../shared/string-format-examples.js';
import {
  getProjectPaths,
  getRuleFilePath,
  readRuleMetadata,
  getFixtureFilePath,
  getSnapshotManifestPath,
} from './migration-project.js';
import {
  defaultValueForManifestAttribute,
  fixtureInputForManifestAttribute,
  getAttributeByCurrentPath,
  isOmittableManifestAttribute,
} from './migration-manifest.js';
import {
  cloneJsonValue,
  createFixtureScalarValue,
  deleteValueAtPath,
  readJson,
  setValueAtPath,
  getValueAtPath,
} from './migration-utils.js';
import type {
  JsonObject,
  JsonValue,
  ManifestAttribute,
  ManifestDocument,
  MigrationBlockConfig,
  MigrationDiff,
  MigrationFixtureCase,
  MigrationFixtureDocument,
  RenameCandidate,
  ResolvedMigrationBlockTarget,
  RuleMetadata,
  TransformSuggestion,
} from './migration-types.js';

export function ensureEdgeFixtureFile(
	projectDir: string,
	block: ResolvedMigrationBlockTarget,
	fromVersion: string,
	toVersion: string,
	diff: MigrationDiff,
	{ force = false }: { force?: boolean } = {},
): { fixturePath: string; written: boolean } {
  const fixturePath = getFixtureFilePath(
    getProjectPaths(projectDir),
    block,
    fromVersion,
    toVersion,
  );
  fs.mkdirSync(path.dirname(fixturePath), { recursive: true });
  if (!force && fs.existsSync(fixturePath)) {
    return { fixturePath, written: false };
  }

  const fixtureDocument = createEdgeFixtureDocument(
    projectDir,
    block,
    fromVersion,
    toVersion,
    diff,
  );

  const { reviewed, conversions } = readFixtureDecisions(
    projectDir,
    block,
    fixtureDocument,
    diff,
  );
  // An accepted rename supplies the field instead of its new default.
  const baseline = fixtureDocument.cases[0];
  if (baseline?.expected) {
    for (const key of reviewed.keys()) delete baseline.expected[key];
    // A conversion handles a supplied value. A missing optional source
    // still needs the independently generated assertion for a new default.
    for (const { target, source } of conversions) {
      if (getValueAtPath(baseline.input, source) !== undefined) {
        delete baseline.expected[target];
      }
    }
    if (!Object.keys(baseline.expected).length) delete baseline.expected;
  }
  fixtureDocument.cases.push(...reviewed.values());
  for (const conversion of conversions) {
    fixtureDocument.cases.push(...conversion.cases);
  }

  fs.writeFileSync(
    fixturePath,
    `${JSON.stringify(fixtureDocument, null, '\t')}\n`,
    'utf8',
  );
  return { fixturePath, written: true };
}

/**
 * A reviewed one-to-one rename preserves its input. Generate an independent
 * expectation from the two contracts, without evaluating the user's rule.
 * Other conversions and ambiguous paths still need a hand-written case.
 */
export function readFixtureDecisions(
  projectDir: string,
  block: ResolvedMigrationBlockTarget,
  generated: MigrationFixtureDocument,
  diff: MigrationDiff,
  requireStatic = false,
) {
  const reviewed = new Map<string, MigrationFixtureCase>();
  const conversions: ConversionCoverage[] = [];
  const metadata: Pick<RuleMetadata, 'renameMap' | 'transforms'> = {
    renameMap: [],
    transforms: [],
  };
  const { fromVersion, toVersion } = generated;
  const file = getRuleFilePath(
    getProjectPaths(projectDir),
    block,
    fromVersion,
    toVersion,
  );
  const base = generated.cases.find((item) => item.name === 'default');
  if (!fs.existsSync(file)) return { reviewed, metadata, conversions };
  let rule;
  try {
    rule = readRuleDecisions(file, fromVersion, toVersion);
  } catch (error) {
    if (requireStatic) {
      throw new Error(
        `Cannot check saved values in ${path.relative(projectDir, file)}. ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    // Dynamic maps, helpers and legacy declarations require manual review.
    return { reviewed, metadata: readRuleMetadata(file), conversions };
  }
  const entries = [...rule.renameMap.values()];
  Object.assign(metadata, decisionMetadata(rule));
  if (!base) return { reviewed, metadata, conversions };
  const manifest = readJson<ManifestDocument>(
    getSnapshotManifestPath(projectDir, block, fromVersion),
  );
  conversions.push(...conversionCoverage(
    rule.text, manifest, block.currentManifest, metadata, base.input,
  ));
  if (rule.unresolved || !entries.length) return { reviewed, metadata, conversions };
  const legacy = manifest.attributes ?? {};
  const current = block.currentManifest.attributes ?? {};
  const auto = new Set(diff.summary.renameCandidates
    .filter((item) => item.autoApply).map((item) => item.currentPath));
  const converted = new Set(conversions.map(({ target }) => target));
  const directKey = (name: string) =>
    /^[a-zA-Z_$][a-zA-Z0-9_$]*$/u.test(name) &&
    !['__proto__', 'prototype', 'constructor'].includes(name);
  for (const { key: target, value: source, needsReview } of entries) {
    if (needsReview || auto.has(target) || !directKey(target) || !directKey(source) ||
      rule.transforms.has(target) || converted.has(target) || source in current || target in legacy ||
      entries.some((item) => item.key !== target && item.value === source)) continue;
    const from = legacy[source];
    const to = current[target];
    if (!from || !to || from.ts.kind !== to.ts.kind ||
      !['number', 'string', 'boolean'].includes(from.ts.kind) ||
      !isDeepStrictEqual(from.wp.enum, to.wp.enum) ||
      !isDeepStrictEqual(from.typia.constraints, to.typia.constraints)) continue;
    // Do not guess at samples when the numeric generator cannot prove
    // an exclusive bound. Keep those contracts in the manual review list.
    const bounds = from.typia.constraints ?? {};
    if (typeof bounds.exclusiveMinimum === 'number' ||
      typeof bounds.exclusiveMaximum === 'number') continue;
    const sample = createDistinctFixtureValue(from, base.input[source]);
    if (typeof sample !== from.ts.kind || sample === undefined ||
      (typeof sample === 'number' && !Number.isFinite(sample)) ||
      sample === to.typia.defaultValue || sample === to.wp.defaultValue) continue;
    reviewed.set(target, {
      name: `rename:${source}->${target}:expected`,
      input: { ...base.input, [source]: sample },
      expected: { [target]: sample },
    });
  }
  return { reviewed, metadata, conversions };
}

export function createEdgeFixtureDocument(
	projectDir: string,
	block: MigrationBlockConfig,
	fromVersion: string,
	toVersion: string,
	diff: MigrationDiff,
): MigrationFixtureDocument {
  const manifest = readJson<ManifestDocument>(
    getSnapshotManifestPath(projectDir, block, fromVersion),
  );

  const attributes: JsonObject = {};
  for (const [key, attribute] of Object.entries(manifest.attributes ?? {})) {
    // A saved block leaves out an optional attribute without a default, and an
    // empty value can fail its constraints, such as a `uuid` format.
    if (isOmittableManifestAttribute(attribute)) {
      continue;
    }
    attributes[key] = fixtureInputForManifestAttribute(attribute);
  }

  const addedDefaults = readAddedDefaults(projectDir, block, toVersion, diff);
  const defaultCase: MigrationFixtureCase = {
    ...(Object.keys(addedDefaults).length > 0
      ? { expected: addedDefaults }
      : {}),
    input: attributes,
    name: 'default',
  };

  const cases: MigrationFixtureCase[] = [
    defaultCase,
    ...createRenameFixtureCases(
      attributes,
      manifest.attributes ?? {},
      diff.summary.renameCandidates,
    ),
    ...createTransformFixtureCases(
      attributes,
      manifest.attributes ?? {},
      diff.summary.transformSuggestions,
    ),
    ...createUnionFixtureCases(attributes, manifest.attributes ?? {}, diff.summary.renameCandidates),
  ];

  return {
    cases,
    fromVersion,
    toVersion,
  };
}

/**
 * Reads the defaults the target version gives to attributes it adds, so the
 * default case can check that migration fills them in.
 */
function readAddedDefaults(
	projectDir: string,
	block: MigrationBlockConfig,
	toVersion: string,
	diff: MigrationDiff,
): JsonObject {
  const targetManifestPath = getSnapshotManifestPath(
    projectDir,
    block,
    toVersion,
  );
  if (!fs.existsSync(targetManifestPath)) {
    return {};
  }
  const targetAttributes =
    readJson<ManifestDocument>(targetManifestPath).attributes ?? {};
  const expected: JsonObject = {};
  // A suggested rename may be accepted, and then the value comes from the
  // legacy attribute, not the default.
  const suggestedRenameTargets = new Set(
    diff.summary.renameCandidates
      .filter((candidate) => !candidate.autoApply && !candidate.informational)
      .map((candidate) => candidate.currentPath),
  );
  for (const item of diff.summary.autoItems) {
    if (
      item.kind !== 'add-default' ||
      suggestedRenameTargets.has(item.path) ||
      isArrayItemPath(item.path)
    ) {
      continue;
    }
    const attribute = getAttributeByCurrentPath(targetAttributes, item.path);
    const value = attribute
      ? defaultValueForManifestAttribute(attribute)
      : undefined;
    if (value !== undefined && value !== null) {
      expected[item.path] = value;
    }
  }
  return expected;
}

export function createRenameFixtureCases(
	baseAttributes: JsonObject,
	legacyAttributes: Record<string, ManifestAttribute>,
	renameCandidates: RenameCandidate[],
): MigrationFixtureCase[] {
  return renameCandidates
		.filter((candidate) => candidate.autoApply)
		.map((candidate) => {
			const nextInput = cloneJsonValue(baseAttributes) as JsonObject;
			const name = `rename:${candidate.legacyPath}->${candidate.currentPath}`;
			// Array item paths such as `rows[].title` name no single value, so
			// the case keeps the base input and expects nothing.
			if (
				isArrayItemPath(candidate.legacyPath) ||
				isArrayItemPath(candidate.currentPath)
			) {
				return { input: nextInput, name };
			}
			const legacyValue = getValueAtPath(nextInput, candidate.legacyPath);
			deleteValueAtPath(nextInput, candidate.currentPath);
			// A value that differs from the default shows that the rename moved
			// it, not that the current default filled it in.
			const distinctValue = createDistinctFixtureValue(
				getAttributeByCurrentPath(legacyAttributes, candidate.legacyPath),
				legacyValue,
			);
			if (distinctValue !== undefined) {
				setValueAtPath(nextInput, candidate.legacyPath, distinctValue);
				return {
					expected: { [candidate.currentPath]: distinctValue },
					input: nextInput,
					name,
				};
			}
			if (legacyValue === undefined) {
				setValueAtPath(nextInput, candidate.legacyPath, createFixtureScalarValue(candidate.currentPath));
			}

			return {
				input: nextInput,
				name,
			};
		});
}

function isArrayItemPath(attributePath: string): boolean {
  return attributePath.includes('[]');
}

// Bounds of the integer type tags, kept within safe integers.
const TYPE_TAG_BOUNDS: Record<string, [number, number]> = {
  int32: [-2147483648, 2147483647],
  int64: [Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER],
  uint32: [0, 4294967295],
  uint64: [0, Number.MAX_SAFE_INTEGER],
};

/**
 * Picks a value the attribute accepts that differs from `currentValue`, or
 * `undefined` when its constraints make that unsafe to guess.
 */
export function createDistinctFixtureValue(
	attribute: ManifestAttribute | null,
	currentValue: unknown,
): JsonValue | undefined {
  if (!attribute) {
    return undefined;
  }
  const enumValues = attribute.wp.enum ?? null;
  if (enumValues && enumValues.length > 0) {
    return enumValues.find((value) => value !== currentValue);
  }

  const constraints = attribute.typia.constraints ?? {};
  switch (attribute.ts.kind) {
    case 'boolean':
      return typeof currentValue === 'boolean' ? !currentValue : true;
    case 'number': {
      const tagBounds =
        typeof constraints.typeTag === 'string'
          ? TYPE_TAG_BOUNDS[constraints.typeTag]
          : undefined;
      const minimum = Math.max(
        typeof constraints.minimum === 'number'
          ? constraints.minimum
          : -Infinity,
        tagBounds?.[0] ?? -Infinity,
      );
      const maximum = Math.min(
        typeof constraints.maximum === 'number' ? constraints.maximum : Infinity,
        tagBounds?.[1] ?? Infinity,
      );
      const multipleOf =
        typeof constraints.multipleOf === 'number' && constraints.multipleOf > 0
          ? constraints.multipleOf
          : undefined;
      const step = multipleOf ?? 1;
      const base =
        typeof currentValue === 'number'
          ? currentValue
          : Number.isFinite(minimum)
            ? minimum
            : 0;
      for (const candidate of [base + step, base - step]) {
        if (
          candidate !== currentValue &&
          candidate >= minimum &&
          candidate <= maximum &&
          (multipleOf === undefined ||
            Number.isInteger(candidate / multipleOf))
        ) {
          return candidate;
        }
      }
      return undefined;
    }
    case 'string': {
      if (constraints.pattern) {
        return undefined;
      }
      const minLength = typeof constraints.minLength === 'number'
        ? constraints.minLength
        : 0;
      const maxLength = typeof constraints.maxLength === 'number'
        ? constraints.maxLength
        : undefined;
      if (constraints.format) {
        const sample = stringFormatExample(constraints.format);
        return sample !== undefined &&
          sample !== currentValue &&
          sample.length >= minLength &&
          (maxLength === undefined || sample.length <= maxLength)
          ? sample
          : undefined;
      }
      const value = 'renamed value'.padEnd(minLength, 'x').slice(0, maxLength);
      return value !== currentValue && value.length >= minLength
        ? value
        : undefined;
    }
    default:
      return undefined;
  }
}

function createTransformFixtureCases(
  baseAttributes: JsonObject,
  legacyAttributes: Record<string, ManifestAttribute>,
  transformSuggestions: TransformSuggestion[],
): MigrationFixtureCase[] {
  return transformSuggestions.map(({ attribute, currentPath, legacyPath }) => {
    const input = cloneJsonValue(baseAttributes) as JsonObject;
    const source = legacyPath ?? currentPath;
    const name = `transform:${source}->${currentPath}`;
    // A suggested rename is still a decision for the author. Array item and
    // union branch paths do not identify a single property in a saved block.
    if (!attribute || source !== currentPath || isArrayItemPath(source)) {
      return { input, name };
    }
    const [root, ...properties] = source.split('.');
    let legacy: ManifestAttribute | undefined = legacyAttributes[root];
    for (const key of properties) {
      if (legacy?.ts.kind !== 'object') return { input, name };
      legacy = legacy.ts.properties?.[key];
    }
    if (!legacy) return { input, name };

    const base = getValueAtPath(input, source);
    const candidates = [
      ...(attribute.ts.kind === 'number' ? ['42', '1'] : ['1']),
      createDistinctFixtureValue(legacy, base),
      base ?? fixtureInputForManifestAttribute(legacy),
    ];
    // Model the commented example in buildTransformBodyLines independently
    // of the user's rule. Running that rule here would bless a broken result.
    let example: MigrationFixtureCase | undefined;
    for (const value of candidates) {
      if (!acceptsScalar(legacy, value)) continue;
      const result = coerceFixtureValue(value, attribute.ts.kind);
      if (!acceptsScalar(attribute, result)) continue;
      setValueAtPath(input, source, value);
      example = { expected: { [currentPath]: result }, input, name };
      if (result !== defaultValueForManifestAttribute(attribute)) break;
    }
    return example ?? { input, name };
  });
}

function coerceFixtureValue(
  value: string | number | boolean,
  target: ManifestAttribute['ts']['kind'],
) {
  switch (target) {
    case 'string':
      return String(value);
    case 'number':
      return Number(value);
    case 'boolean':
      return Boolean(value);
    default:
      return undefined;
  }
}

function acceptsScalar(
  attribute: ManifestAttribute,
  value: unknown,
): value is string | number | boolean {
  if (attribute.ts.kind !== typeof value) return false;
  const allowed = attribute.wp.enum;
  if (allowed?.length && !allowed.some((item) => item === value)) return false;
  const c = attribute.typia.constraints ?? {};
  if (typeof value === 'string') {
    return !c.pattern && !c.format && value.length >= (c.minLength ?? 0) &&
      value.length <= (c.maxLength ?? Infinity);
  }
  if (typeof value === 'number') {
    const bounds = c.typeTag && TYPE_TAG_BOUNDS[c.typeTag];
    return Number.isFinite(value) &&
      (!bounds || (Number.isInteger(value) && value >= bounds[0] && value <= bounds[1])) &&
      value >= (c.minimum ?? -Infinity) && value <= (c.maximum ?? Infinity) &&
      value > (c.exclusiveMinimum ?? -Infinity) && value < (c.exclusiveMaximum ?? Infinity) &&
      (!c.multipleOf || Number.isInteger(value / c.multipleOf));
  }
  return typeof value === 'boolean';
}

function createUnionFixtureCases(
	baseAttributes: JsonObject,
	manifestAttributes: Record<string, ManifestAttribute>,
	renameCandidates: RenameCandidate[],
): MigrationFixtureCase[] {
  const cases: MigrationFixtureCase[] = [];

  for (const [key, attribute] of Object.entries(manifestAttributes)) {
    if (attribute.ts.kind !== 'union' || !attribute.ts.union) {
      continue;
    }

    for (const [branchKey, branch] of Object.entries(
      attribute.ts.union.branches ?? {},
    )) {
      const nextInput = cloneJsonValue(baseAttributes) as JsonObject;
      const legacyPath =
				renameCandidates.find(
          (candidate) => candidate.autoApply && candidate.currentPath === key,
        )?.legacyPath ??
				key;
      setValueAtPath(
        nextInput,
        legacyPath,
        createUnionBranchFixtureValue(
          attribute.ts.union.discriminator,
          branchKey,
          branch,
        ),
      );
      cases.push({
        input: nextInput,
        name: `union:${key}:${branchKey}`,
      });
    }
  }

  return cases;
}

function createUnionBranchFixtureValue(
	discriminator: string,
	branchKey: string,
	branchAttribute: ManifestAttribute,
): Record<string, JsonValue> {
  const branchValue = fixtureInputForManifestAttribute(branchAttribute);
  if (typeof branchValue === 'object' && branchValue !== null && !Array.isArray(
    branchValue,
  )) {
    return {
      ...(branchValue as Record<string, JsonValue>),
      [discriminator]: branchKey,
    };
  }

  return {
    [discriminator]: branchKey,
  };
}
