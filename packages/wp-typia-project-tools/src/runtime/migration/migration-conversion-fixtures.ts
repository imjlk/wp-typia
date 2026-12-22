import { isDeepStrictEqual } from 'node:util';
import { isPlainObject } from '../shared/object-utils.js';
import {
  acceptsManifestValue,
  createConversionSamples,
  sampleConversionScalars,
} from './migration-diff-conversion.js';
import {
  defaultValueForManifestAttribute,
  fixtureInputForManifestAttribute,
  getAttributeByCurrentPath,
  isOmittableManifestAttribute,
} from './migration-manifest.js';
import {
  activeConversionPlans,
  readRuleConversions,
  type RuleConversionEntry,
} from './migration-rule-conversions.js';
import type {
  JsonObject,
  JsonValue,
  ManifestAttribute,
  ManifestDocument,
  MigrationConversionPlan,
  MigrationFixtureCase,
  RuleMetadata,
} from './migration-types.js';
import {
  cloneJsonValue,
  getValueAtPath,
  setValueAtPath,
} from './migration-utils.js';

export interface ConversionCoverage {
  source: string;
  target: string;
  cases: MigrationFixtureCase[];
  expectedFor: (value: unknown) => JsonValue | undefined;
}

// Produce expectations from the saved contract and literal decisions only.
// Never import a migration or use its output to bless the conversion.
function expectedValue(
  plan: MigrationConversionPlan,
  spec: RuleConversionEntry,
  current: ManifestAttribute,
  value: JsonValue,
): JsonValue | undefined {
  const limits = current.typia.constraints;
  switch (plan.kind) {
    case 'valueMap': {
      const key = String(value);
      if (!spec.map) return undefined;
      if (!Object.prototype.hasOwnProperty.call(spec.map, key)) return value;
      return spec.map[key] ?? undefined;
    }
    case 'stringFromNumber':
      return typeof value === 'number' ? String(value) : undefined;
    case 'numberFromString': {
      if (typeof value !== 'string') return undefined;
      const number = Number(value);
      return Number.isSafeInteger(number) && String(number) === value
        ? number
        : undefined;
    }
    case 'wrapArray':
      return [value];
    case 'firstItem':
      return Array.isArray(value) ? value[0] : undefined;
    case 'clamp':
      return typeof value === 'number'
        ? Math.min(
            limits.maximum ?? Infinity,
            Math.max(limits.minimum ?? -Infinity, value),
          )
        : undefined;
    case 'truncate':
      return typeof value === 'string'
        ? Array.from(value).slice(0, limits.maxLength ?? undefined).join('')
        : undefined;
  }
}

// A synthesized optional parent must satisfy its saved contract too.
// Leave a manual review gap when a required sibling cannot be sampled.
function completeObject(attribute: ManifestAttribute, value: unknown): boolean {
  if (!isPlainObject(value) || !attribute.ts.properties) return false;
  for (const [name, child] of Object.entries(attribute.ts.properties)) {
    const item = value[name];
    if (item === undefined && isOmittableManifestAttribute(child)) continue;
    if (child.ts.kind === 'object') {
      if (!completeObject(child, item)) return false;
    } else if (child.ts.kind === 'union') {
      return false;
    } else if (!acceptsManifestValue(child, item)) {
      const replacement = sampleConversionScalars(child).find((sample) =>
        acceptsManifestValue(child, sample),
      );
      if (replacement === undefined) return false;
      value[name] = replacement;
    }
  }
  return true;
}

function savedInput(
  base: JsonObject,
  legacy: ManifestDocument,
  source: string,
  value: JsonValue,
): JsonObject | undefined {
  const input = cloneJsonValue(base) as JsonObject;
  // A missing optional parent may have required siblings when supplied.
  const segments = source.split('.');
  for (let i = 1; i < segments.length; i += 1) {
    const parent = segments.slice(0, i).join('.');
    if (getValueAtPath(input, parent) !== undefined) continue;
    const attribute = getAttributeByCurrentPath(
      legacy.attributes ?? {},
      parent,
    );
    if (attribute) {
      setValueAtPath(
        input,
        parent,
        cloneJsonValue(fixtureInputForManifestAttribute(attribute)),
      );
    }
  }
  setValueAtPath(input, source, value);
  const root = segments[0]!;
  if (
    segments.length > 1 &&
    !completeObject(legacy.attributes![root]!, input[root])
  ) {
    return undefined;
  }
  return input;
}

function sampleValues(
  plan: MigrationConversionPlan,
  legacy: ManifestAttribute,
  current: ManifestAttribute,
): JsonValue[] {
  const samples = createConversionSamples(plan, legacy, current);
  const numbers = [42, 7, 1, 2, 0];
  const start = legacy.typia.constraints.minimum;
  if (typeof start === 'number') numbers.push(start, start + 1);
  switch (plan.kind) {
    case 'numberFromString':
      return [...numbers.map(String), ...samples];
    case 'stringFromNumber':
      return [...numbers, ...samples];
    case 'wrapArray':
      return [...samples, fixtureInputForManifestAttribute(legacy)];
    case 'truncate':
    case 'firstItem':
    case 'clamp':
      return [...samples].reverse();
    default:
      return samples;
  }
}

/** One field at a time. Every enum member includes unchanged pass-throughs. */
export function conversionCoverage(
  text: string,
  legacy: ManifestDocument,
  current: ManifestDocument,
  metadata: Pick<RuleMetadata, 'renameMap' | 'transforms'>,
  base: JsonObject,
): ConversionCoverage[] {
  const declarations = readRuleConversions(text);
  if (!declarations || declarations.error) return [];
  const plans = activeConversionPlans(declarations, legacy, current, metadata);
  return plans.map((plan) => {
    const { currentPath: target, legacyPath: source } = plan;
    const before = getAttributeByCurrentPath(legacy.attributes ?? {}, source)!;
    const after = getAttributeByCurrentPath(current.attributes ?? {}, target)!;
    const spec = declarations.entries[target]!;
    const name = `conversion:${source}->${target}`;
    const cases: MigrationFixtureCase[] = [];
    const candidates = sampleValues(plan, before, after);
    const fallback = defaultValueForManifestAttribute(after);
    const expectedFor = (value: unknown) => {
      if (!acceptsManifestValue(before, value)) return undefined;
      const result = expectedValue(plan, spec, after, value as JsonValue);
      return result !== undefined && acceptsManifestValue(after, result) ? result : undefined;
    };
    const choices: Array<{ value: JsonValue; result: JsonValue }> = [];
    const addCase = (value: JsonValue, result: JsonValue, suffix = '') => {
      const input = savedInput(base, legacy, source, value);
      if (input)
        cases.push({ expected: { [target]: result }, input, name: name + suffix });
    };
    for (const value of candidates) {
      const result = expectedFor(value);
      if (result === undefined) continue;
      if (plan.kind === 'valueMap') {
        addCase(value, result, ':' + JSON.stringify(value));
      } else {
        choices.push({ value, result });
      }
    }
    if (plan.kind !== 'valueMap') {
      const distinct = choices.filter((item) => !isDeepStrictEqual(item.result, fallback));
      const primary = distinct.find((item) =>
        !isDeepStrictEqual(item.value, getValueAtPath(base, source)) &&
        (plan.safety !== 'lossy' || !isDeepStrictEqual(item.value, item.result)),
      ) ?? distinct[0] ?? choices[0];
      const falsy = choices.find(({ value }) =>
        value === 0 || value === '0' || value === false || value === '',
      );
      if (primary) {
        addCase(primary.value, primary.result);
        if (falsy && !isDeepStrictEqual(primary.value, falsy.value)) {
          addCase(falsy.value, falsy.result, ':falsy');
        }
      }
    }
    return { cases, source, target, expectedFor };
  });
}

// An expected parent object also asserts the values of its descendants.
function readExpected(expected: unknown, target: string): unknown {
  if (!isPlainObject(expected)) return undefined;
  if (Object.prototype.hasOwnProperty.call(expected, target))
    return expected[target];
  for (const [key, value] of Object.entries(expected)) {
    if (target.startsWith(key + '.') && isPlainObject(value)) {
      return getValueAtPath(value, target.slice(key.length + 1));
    }
  }
  return undefined;
}

/** Add missing examples, report contradictions and keep author edits intact. */
export function inspectConversionCoverage(
  existing: MigrationFixtureCase[],
  coverage: ConversionCoverage[],
) {
  const names = new Set(existing.map((item) => item.name));
  const additions: MigrationFixtureCase[] = [];
  const review: string[] = [];
  for (const { cases, source, target, expectedFor } of coverage) {
    const observations = existing.flatMap(({ input, expected, name }) => {
      if (!isPlainObject(input)) return [];
      const value = getValueAtPath(input, source);
      const actual = readExpected(expected, target);
      return value === undefined || actual === undefined
        ? []
        : [{ actual, name, value }];
    });
    if (!cases.length && !observations.length) {
      review.push(
        `Add a saved input.${source} and check expected[${JSON.stringify(target)}] in the same case`,
      );
    }
    // A previously reviewed input can fall outside the new sample set, for
    // example after a clamp boundary moves. Compare it before proposing cases.
    for (const { actual, name, value } of observations) {
      const expected = expectedFor(value);
      if (expected !== undefined && !isDeepStrictEqual(actual, expected)) {
        review.push(
          `${name}: saved ${source} = ${JSON.stringify(value)} expects ${target} = ${JSON.stringify(actual)}, but the conversion specifies ${JSON.stringify(expected)}. Review both values`,
        );
      }
    }
    for (const example of cases) {
      const saved = getValueAtPath(example.input, source);
      if (observations.some(({ value }) => isDeepStrictEqual(value, saved)))
        continue;
      const name = names.has(example.name)
        ? example.name + ':expected'
        : example.name;
      if (names.has(name)) {
        review.push(
          `${name}: check expected[${JSON.stringify(target)}] for saved ${source} = ${JSON.stringify(saved)}`,
        );
      } else {
        additions.push({ ...example, name });
        names.add(name);
      }
    }
  }
  return { additions, review };
}
