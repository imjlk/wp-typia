import { isDeepStrictEqual } from 'node:util';
import { isPlainObject } from '../shared/object-utils.js';
import {
  acceptsManifestValue,
  createConversionSamples,
} from './migration-diff-conversion.js';
import {
  defaultValueForManifestAttribute,
  fixtureInputForManifestAttribute,
  getAttributeByCurrentPath,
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

function savedInput(
  base: JsonObject,
  legacy: ManifestDocument,
  source: string,
  value: JsonValue,
): JsonObject {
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
    if (attribute) setValueAtPath(input, parent, fixtureInputForManifestAttribute(attribute));
  }
  return setValueAtPath(input, source, value);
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
    const choices: Array<{ value: JsonValue; result: JsonValue }> = [];
    for (const value of candidates) {
      if (!acceptsManifestValue(before, value)) continue;
      const result = expectedValue(plan, spec, after, value);
      if (result === undefined || !acceptsManifestValue(after, result)) continue;
      if (plan.kind === 'valueMap') {
        cases.push({
          expected: { [target]: result },
          input: savedInput(base, legacy, source, value),
          name: `${name}:${JSON.stringify(value)}`,
        });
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
        cases.push({
          expected: { [target]: primary.result },
          input: savedInput(base, legacy, source, primary.value),
          name,
        });
        if (falsy && !isDeepStrictEqual(primary.value, falsy.value)) {
          cases.push({
            expected: { [target]: falsy.result },
            input: savedInput(base, legacy, source, falsy.value),
            name: name + ':falsy',
          });
        }
      }
    }
    return { cases, source, target };
  });
}

// An expected parent object also asserts the values of its descendants.
function readExpected(expected: unknown, target: string): unknown {
  if (!isPlainObject(expected)) return undefined;
  if (Object.prototype.hasOwnProperty.call(expected, target)) return expected[target];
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
  for (const { cases, source, target } of coverage) {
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
    for (const example of cases) {
      const saved = getValueAtPath(example.input, source);
      const expected = example.expected![target];
      const matches = observations.filter(({ value }) =>
        isDeepStrictEqual(value, saved),
      );
      if (matches.length) {
        for (const match of matches) {
          if (!isDeepStrictEqual(match.actual, expected)) {
            review.push(
              `${match.name}: saved ${source} = ${JSON.stringify(saved)} expects ${target} = ${JSON.stringify(match.actual)}, but the conversion specifies ${JSON.stringify(expected)}. Review both values`,
            );
          }
        }
        continue;
      }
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
