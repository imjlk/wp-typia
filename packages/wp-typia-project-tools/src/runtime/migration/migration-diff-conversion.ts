import { stringFormatExample } from '../shared/string-format-examples.js';
import { hasStricterConstraints } from './migration-diff-rename.js';
import type {
  DiffOutcome,
  JsonPrimitive,
  ManifestAttribute,
  MigrationConversionKind,
  MigrationConversionPlan,
  MigrationConversionSafety,
  RenameCandidate,
} from './migration-types.js';

/** Conversion kinds and how much review each one needs. */
export const MIGRATION_CONVERSION_SAFETY: Record<
  MigrationConversionKind,
  MigrationConversionSafety
> = {
  clamp: 'lossy',
  firstItem: 'lossy',
  numberFromString: 'safe',
  stringFromNumber: 'safe',
  truncate: 'lossy',
  valueMap: 'mapping',
  wrapArray: 'safe',
};

const UUID_FORMAT =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
// Keep saved JSON integers within both the tag and JavaScript's exact range.
export const INTEGER_BOUNDS: ReadonlyMap<string, readonly [number, number]> = new Map([
  ['int32', [-2147483648, 2147483647]],
  ['uint32', [0, 4294967295]],
  ['int64', [Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER]],
  ['uint64', [0, Number.MAX_SAFE_INTEGER]],
] as const);
const SCALAR_KINDS = new Set(['string', 'number', 'boolean']);

export function isMigrationConversionKind(
  value: unknown,
): value is MigrationConversionKind {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(MIGRATION_CONVERSION_SAFETY, value)
  );
}

/**
 * Whether a value satisfies the manifest metadata of an attribute. This
 * mirrors the generated conversion runtime, so doctor can check value maps
 * without running rule code.
 *
 * @param attribute Manifest attribute.
 * @param value Candidate value.
 */
export function acceptsManifestValue(
  attribute: ManifestAttribute,
  value: unknown,
): boolean {
  const constraints = attribute.typia.constraints;
  const enumValues = attribute.wp.enum;
  if (
    enumValues &&
    enumValues.length > 0 &&
    !enumValues.includes(value as JsonPrimitive)
  ) {
    return false;
  }
  switch (attribute.ts.kind) {
    case 'string': {
      if (typeof value !== 'string') return false;
      const length = Array.from(value).length;
      if (isNumber(constraints.minLength) && length < constraints.minLength) {
        return false;
      }
      if (isNumber(constraints.maxLength) && length > constraints.maxLength) {
        return false;
      }
      if (constraints.pattern) {
        try {
          if (!new RegExp(constraints.pattern, 'u').test(value)) {
            return false;
          }
        } catch {
          return false;
        }
      }
      // The migration helper rejects other uuid text and uses the default.
      return constraints.format !== 'uuid' || UUID_FORMAT.test(value);
    }
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return false;
      if (isNumber(constraints.minimum) && value < constraints.minimum) {
        return false;
      }
      if (isNumber(constraints.maximum) && value > constraints.maximum) {
        return false;
      }
      if (
        isNumber(constraints.exclusiveMinimum) &&
        value <= constraints.exclusiveMinimum
      ) {
        return false;
      }
      if (
        isNumber(constraints.exclusiveMaximum) &&
        value >= constraints.exclusiveMaximum
      ) {
        return false;
      }
      if (isNumber(constraints.multipleOf) && constraints.multipleOf > 0) {
        const ratio = value / constraints.multipleOf;
        if (Math.abs(ratio - Math.round(ratio)) > 1e-9) return false;
      }
      const bounds = constraints.typeTag &&
        INTEGER_BOUNDS.get(constraints.typeTag);
      return !bounds ||
        (Number.isInteger(value) &&
        value >= bounds[0] &&
        value <= bounds[1]);
    }
    case 'boolean':
      return typeof value === 'boolean';
    case 'array': {
      if (!Array.isArray(value)) return false;
      if (isNumber(constraints.minItems) && value.length < constraints.minItems) {
        return false;
      }
      if (isNumber(constraints.maxItems) && value.length > constraints.maxItems) {
        return false;
      }
      const items = attribute.ts.items;
      return !items || value.every((item) => acceptsManifestValue(items, item));
    }
    default:
      return true;
  }
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Recognize a small, provably reversible subset of integer patterns. A
 * digit-only regex can still accept empty text, leading zeroes and integers
 * that round in JavaScript. Fifteen decimal digits always fit a safe integer.
 */
function isCanonicalIntegerPattern(
  pattern: string | null | undefined,
): boolean {
  if (!pattern) return false;
  const digits = pattern.replace(/\\d/gu, '[0-9]');
  if (digits === '^[0-9]$') return true;
  const match = /^\^\((?:\?:)?0\|\[1-9\]\[0-9\]\{0,(\d{1,2})\}\)\$$/u.exec(
    digits,
  );
  return !!match && Number(match[1]) <= 14;
}

/** Whether a number attribute restricts which numbers it accepts. */
function hasNumberRestrictions(attribute: ManifestAttribute): boolean {
  const c = attribute.typia.constraints;
  return (
    Boolean(attribute.wp.enum?.length) ||
    [
      c.minimum,
      c.maximum,
      c.exclusiveMinimum,
      c.exclusiveMaximum,
      c.multipleOf,
    ].some(isNumber) ||
    Boolean(c.typeTag && INTEGER_BOUNDS.has(c.typeTag))
  );
}

/** Whether two scalar attributes accept the same values, ignoring defaults. */
function sameScalarConstraints(
  legacy: ManifestAttribute,
  item: ManifestAttribute,
): boolean {
  const strip = (attribute: ManifestAttribute) => {
    const { defaultValue: _ignored, ...constraints } = attribute.typia
      .constraints as Record<string, unknown>;
    return JSON.stringify({
      constraints,
      enum: attribute.wp.enum ?? null,
      kind: attribute.ts.kind,
    });
  };
  return strip(legacy) === strip(item);
}

function withConstraints(
  attribute: ManifestAttribute,
  overrides: Partial<ManifestAttribute['typia']['constraints']>,
): ManifestAttribute {
  return {
    ...attribute,
    typia: {
      ...attribute.typia,
      constraints: { ...attribute.typia.constraints, ...overrides },
    },
  };
}

type ConversionClassification = Omit<
  MigrationConversionPlan,
  'currentPath' | 'legacyPath'
>;

function plan(
  kind: MigrationConversionKind,
  detail: string,
  extra: Partial<ConversionClassification> = {},
): ConversionClassification {
  return { detail, kind, safety: MIGRATION_CONVERSION_SAFETY[kind], ...extra };
}

/**
 * Picks a declarative conversion for a changed attribute, or `null` when the
 * change still needs a hand-written transform.
 *
 * @param legacy Attribute in the older manifest.
 * @param current Attribute in the newer manifest.
 */
export function classifyConversion(
  legacy: ManifestAttribute,
  current: ManifestAttribute,
  requestedKind?: string,
): ConversionClassification | null {
  const legacyKind = legacy.ts.kind;
  const currentKind = current.ts.kind;
  const legacyEnum = (legacy.wp.enum ?? []).filter(
    (member): member is string | number =>
      typeof member === 'string' || typeof member === 'number',
  );

  if (
    legacyEnum.length > 0 &&
    legacyEnum.length === (legacy.wp.enum ?? []).length &&
    SCALAR_KINDS.has(currentKind)
  ) {
    const requiredMembers = legacyEnum.filter(
      (member) => !acceptsManifestValue(current, member),
    );
    if (requiredMembers.length === 0 && requestedKind !== 'valueMap')
      return null;
    return plan(
      'valueMap',
      requiredMembers.length
        ? `map ${requiredMembers.map((member) => JSON.stringify(member)).join(', ')} to ${currentKind}`
        : 'apply the explicit map and preserve other saved members',
      { legacyMembers: legacyEnum, requiredMembers },
    );
  }

  if (legacyKind === 'string' && currentKind === 'number') {
    if (!isCanonicalIntegerPattern(legacy.typia.constraints.pattern)) {
      return plan(
        'numberFromString',
        'saved text may be empty or change spelling. For integers outside the safe range use a custom transform with an expected-value fixture',
        { safety: 'lossy' },
      );
    }
    return hasNumberRestrictions(current)
      ? plan(
          'numberFromString',
          'numeric strings outside the new number constraints fall back to the default',
          { safety: 'lossy' },
        )
      : plan('numberFromString', 'numeric strings become numbers');
  }
  if (
    legacyKind === 'number' &&
    currentKind === 'string' &&
    !current.wp.enum?.length &&
    !current.typia.constraints.pattern &&
    !current.typia.constraints.format
  ) {
    // Saved numbers can stringify to text the new length limits reject.
    const { maxLength, minLength } = current.typia.constraints;
    return isNumber(maxLength) || isNumber(minLength)
      ? plan(
          'stringFromNumber',
          'numbers whose text breaks the new length limits fall back to the default',
          { safety: 'lossy' },
        )
      : plan('stringFromNumber', 'numbers become strings');
  }
  if (
    SCALAR_KINDS.has(legacyKind) &&
    currentKind === 'array' &&
    current.ts.items?.ts.kind === legacyKind &&
    !current.wp.enum?.length &&
    current.typia.constraints.maxItems !== 0
  ) {
    // The legacy value must fit the item type, and a one-item array must fit
    // the array length limits.
    const { maxItems, minItems } = current.typia.constraints;
    const keepsEveryValue =
      !(isNumber(minItems) && minItems > 1) &&
      !(isNumber(maxItems) && maxItems < 1) &&
      sameScalarConstraints(legacy, current.ts.items);
    return keepsEveryValue
      ? plan('wrapArray', 'a single value becomes a one-item array')
      : plan(
          'wrapArray',
          'saved values the new array rejects fall back to the default',
          { safety: 'lossy' },
        );
  }
  if (
    legacyKind === 'array' &&
    SCALAR_KINDS.has(currentKind) &&
    legacy.ts.items?.ts.kind === currentKind
  ) {
    return plan('firstItem', 'keeps the first item and drops the rest');
  }
  if (legacyKind !== currentKind) return null;

  const before = legacy.typia.constraints;
  const after = current.typia.constraints;
  if (
    legacyKind === 'string' &&
    isNumber(after.maxLength) &&
    (!isNumber(before.maxLength) || after.maxLength < before.maxLength) &&
    !hasStricterConstraints(
      legacy,
      withConstraints(current, { maxLength: before.maxLength ?? null }),
    )
  ) {
    return plan('truncate', `cuts saved text to ${after.maxLength} characters`);
  }
  if (
    legacyKind === 'number' &&
    (isNumber(after.minimum) || isNumber(after.maximum)) &&
    !hasStricterConstraints(
      legacy,
      withConstraints(current, {
        maximum: before.maximum ?? null,
        minimum: before.minimum ?? null,
      }),
    )
  ) {
    return plan(
      'clamp',
      `moves saved numbers into ${after.minimum ?? '-Infinity'}..${after.maximum ?? 'Infinity'}`,
    );
  }
  return null;
}

/**
 * Only object keys describe the same path in a manifest and in saved JSON.
 * Branch names and array items need discriminator or index information.
 */
export function getConversionAttribute(
  attributes: Record<string, ManifestAttribute>,
  path: string,
): ManifestAttribute | null {
  let fields: Record<string, ManifestAttribute> | null = attributes;
  let attribute: ManifestAttribute | null = null;
  for (const key of path.split('.')) {
    if (!fields || !key || key.includes('[]') ||
      ['constructor', 'prototype', '__proto__'].includes(key) ||
      !Object.prototype.hasOwnProperty.call(fields, key)) return null;
    attribute = fields[key] ?? null;
    fields =
      attribute?.ts.kind === 'object' ? (attribute.ts.properties ?? null) : null;
  }
  return attribute;
}

interface CreateConversionPlansOptions {
  manualItems: DiffOutcome[];
  newAttributes: Record<string, ManifestAttribute>;
  oldAttributes: Record<string, ManifestAttribute>;
  renameCandidates: RenameCandidate[];
}

const CONVERTIBLE_DIFF_KINDS = new Set(['type-change', 'stricter-constraints']);

/**
 * Creates declarative conversions for manual type and constraint changes.
 *
 * @param options Diff items and both manifests.
 */
export function createConversionPlans({
  manualItems,
  newAttributes,
  oldAttributes,
  renameCandidates,
}: CreateConversionPlansOptions): MigrationConversionPlan[] {
  const plans: MigrationConversionPlan[] = [];
  const seen = new Set<string>();
  for (const item of manualItems) {
    if (
      !CONVERTIBLE_DIFF_KINDS.has(item.kind) ||
      item.path.includes('[]') ||
      seen.has(item.path)
    ) {
      continue;
    }
    const legacyPath =
      renameCandidates.find(
        (candidate) => candidate.autoApply && candidate.currentPath === item.path,
      )?.legacyPath ?? item.path;
    const legacy = getConversionAttribute(oldAttributes, legacyPath);
    const current = getConversionAttribute(newAttributes, item.path);
    if (
      !legacy ||
      !current ||
      ['object', 'union'].includes(legacy.ts.kind) ||
      ['object', 'union'].includes(current.ts.kind)
    ) {
      continue;
    }
    const classification = classifyConversion(legacy, current);
    if (!classification) continue;
    seen.add(item.path);
    plans.push({ ...classification, currentPath: item.path, legacyPath });
  }
  return plans;
}

function sampleNumbers(attribute: ManifestAttribute): number[] {
  const { maximum, minimum, typeTag } = attribute.typia.constraints;
  const integer = Boolean(typeTag && INTEGER_BOUNDS.has(typeTag));
  const low = isNumber(minimum) ? minimum : 0;
  const high = isNumber(maximum) ? maximum : low + 100;
  const middle = integer ? Math.round((low + high) / 2) : (low + high) / 2;
  return [...new Set([low, middle, high])].filter((value) =>
    acceptsManifestValue(attribute, value),
  );
}

export function sampleConversionScalars(
  attribute: ManifestAttribute,
): JsonPrimitive[] {
  const enumValues = (attribute.wp.enum ?? []).filter(
    (member): member is JsonPrimitive =>
      member === null || typeof member !== 'object',
  );
  if (enumValues.length > 0) return enumValues;
  switch (attribute.ts.kind) {
    case 'number':
      return sampleNumbers(attribute);
    case 'boolean':
      return [true, false];
    case 'string': {
      const { format, maxLength, minLength } = attribute.typia.constraints;
      if (format) {
        const sample = stringFormatExample(format);
        return sample && acceptsManifestValue(attribute, sample)
          ? [sample]
          : [];
      }
      const length = isNumber(minLength) ? Math.max(minLength, 1) : 1;
      const size = isNumber(maxLength) ? Math.min(length, maxLength) : length;
      return [...new Set(['x'.repeat(size), 'y'.repeat(size), ''])].filter(
        (value) => acceptsManifestValue(attribute, value),
      );
    }
    default:
      return [];
  }
}

/**
 * Saved legacy values for fuzzing a conversion. Value maps use every legacy
 * member, and lossy conversions include values the new type rejects.
 *
 * @param conversion Conversion plan.
 * @param legacy Attribute in the older manifest.
 * @param current Attribute in the newer manifest.
 */
export function createConversionSamples(
  conversion: MigrationConversionPlan,
  legacy: ManifestAttribute,
  current: ManifestAttribute,
): Array<JsonPrimitive | JsonPrimitive[]> {
  return rawConversionSamples(conversion, legacy, current).filter((value) =>
    acceptsManifestValue(legacy, value),
  );
}

function rawConversionSamples(
  conversion: MigrationConversionPlan,
  legacy: ManifestAttribute,
  current: ManifestAttribute,
): Array<JsonPrimitive | JsonPrimitive[]> {
  switch (conversion.kind) {
    case 'valueMap':
      return [...(conversion.legacyMembers ?? [])];
    case 'numberFromString':
      return sampleNumbers(current).map((value) => String(value));
    case 'stringFromNumber':
      return sampleNumbers(legacy);
    case 'wrapArray':
      return sampleConversionScalars(legacy);
    case 'firstItem': {
      const values = sampleConversionScalars(legacy.ts.items ?? current);
      if (!values.length) return [[]];
      // Exercise both a distinct first value and a discarded tail. Never
      // allocate an unbounded fixture from a manifest's array constraints.
      const heads = values.slice(0, 2);
      const samples = [[], ...heads.map((item) => [item])];
      const length = Math.max(2, legacy.typia.constraints.minItems ?? 0);
      if (Number.isSafeInteger(length) && length <= 1024 &&
        length <= (legacy.typia.constraints.maxItems ?? Infinity)) {
        for (const [index, head] of heads.entries()) {
          const tail = heads[1 - index] ?? head;
          samples.push([head, ...Array<JsonPrimitive>(length - 1).fill(tail)]);
        }
      }
      return samples;
    }
    case 'truncate': {
      const maxLength = current.typia.constraints.maxLength ?? 0;
      const legacyMax = legacy.typia.constraints.maxLength;
      // Include the longest saved text that needs truncation, even when the
      // legacy limit is only one character above the new one.
      const overLimit =
        isNumber(legacyMax) && legacyMax > maxLength
          ? legacyMax
          : maxLength + 5;
      return ['', 'x'.repeat(maxLength), 'x'.repeat(overLimit)];
    }
    case 'clamp': {
      const { maximum, minimum } = current.typia.constraints;
      return [
        0,
        ...(isNumber(minimum) ? [minimum - 1, minimum] : []),
        ...(isNumber(maximum) ? [maximum, maximum + 1] : []),
      ];
    }
    default:
      return [];
  }
}
