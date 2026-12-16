import { isPlainObject } from '../shared/object-utils.js';
import {
  acceptsManifestValue,
  isMigrationConversionKind,
} from './migration-diff-conversion.js';
import { getAttributeByCurrentPath } from './migration-manifest.js';
import { stripComments } from './migration-project-layout-paths.js';
import type {
  JsonValue,
  ManifestAttribute,
  ManifestDocument,
  MigrationConversionKind,
  MigrationDiff,
  MigrationFixtureDocument,
  ResolvedMigrationBlockTarget,
  RuleMetadata,
} from './migration-types.js';

export interface RuleConversionEntry {
  kind: MigrationConversionKind | string;
  map?: Record<string, JsonValue>;
}

export interface RuleConversions {
  entries: Record<string, RuleConversionEntry>;
  /** Set when the export exists but is not a plain data literal. */
  error?: string;
}

const CONVERSIONS_EXPORT = /export\s+const\s+conversions\b[^=]*=\s*/u;

/** Whether a rule source declares `export const conversions`. */
export function declaresConversions(source: string): boolean {
  return CONVERSIONS_EXPORT.test(stripComments(source));
}

class LiteralParser {
  index = 0;

  constructor(private readonly source: string) {}

  fail(message: string): never {
    throw new Error(`${message} at offset ${this.index}`);
  }

  skipSpace() {
    while (/\s/u.test(this.source[this.index] ?? '')) this.index += 1;
  }

  peek() {
    this.skipSpace();
    return this.source[this.index] ?? '';
  }

  expect(character: string) {
    if (this.peek() !== character) this.fail(`Expected ${character}`);
    this.index += 1;
  }

  readString(): string {
    const quote = this.source[this.index];
    let value = '';
    this.index += 1;
    while (this.index < this.source.length) {
      const character = this.source[this.index]!;
      this.index += 1;
      if (character === quote) return value;
      if (character === '\\') {
        value += this.readEscape();
        continue;
      }
      value += character;
    }
    return this.fail('Unterminated string');
  }

  /** Decodes one escape, including the \uXXXX that the renderer emits. */
  readEscape(): string {
    const escaped = this.source[this.index] ?? '';
    this.index += 1;
    const simple: Record<string, string> = {
      b: '\b',
      f: '\f',
      n: '\n',
      r: '\r',
      t: '\t',
      v: '\v',
      '0': '\0',
    };
    if (escaped === 'u') {
      if (this.source[this.index] === '{') {
        const end = this.source.indexOf('}', this.index);
        if (end < 0) return this.fail('Unterminated unicode escape');
        const code = Number.parseInt(
          this.source.slice(this.index + 1, end),
          16,
        );
        this.index = end + 1;
        return String.fromCodePoint(code);
      }
      const hex = this.source.slice(this.index, this.index + 4);
      this.index += 4;
      return String.fromCharCode(Number.parseInt(hex, 16));
    }
    if (escaped === 'x') {
      const hex = this.source.slice(this.index, this.index + 2);
      this.index += 2;
      return String.fromCharCode(Number.parseInt(hex, 16));
    }
    return simple[escaped] ?? escaped;
  }

  readWord(): string {
    const match = /^[A-Za-z_$][\w$]*/u.exec(this.source.slice(this.index));
    if (!match) this.fail('Expected a name');
    this.index += match[0].length;
    return match[0];
  }

  /** Skips `satisfies T` or `as T` up to the next top-level separator. */
  skipTypeSuffix() {
    for (;;) {
      this.skipSpace();
      const rest = this.source.slice(this.index);
      const keyword = /^(satisfies|as)\b/u.exec(rest);
      if (!keyword) return;
      this.index += keyword[0].length;
      let depth = 0;
      while (this.index < this.source.length) {
        const character = this.source[this.index]!;
        if ('<([{'.includes(character)) depth += 1;
        if ('>)]}'.includes(character)) {
          if (depth === 0) break;
          depth -= 1;
        }
        if (depth === 0 && (character === ',' || character === ';')) break;
        if (character === "'" || character === '"') {
          this.readString();
          continue;
        }
        this.index += 1;
      }
    }
  }

  readValue(): JsonValue {
    const character = this.peek();
    let value: JsonValue;
    if (character === '{') {
      value = this.readObject();
    } else if (character === '[') {
      this.index += 1;
      const items: JsonValue[] = [];
      while (this.peek() !== ']') {
        items.push(this.readValue());
        if (this.peek() === ',') this.index += 1;
        else break;
      }
      this.expect(']');
      value = items;
    } else if (character === "'" || character === '"') {
      value = this.readString();
    } else {
      const match = /^-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/iu.exec(
        this.source.slice(this.index),
      );
      if (match) {
        this.index += match[0].length;
        value = Number(match[0]);
      } else {
        const word = this.readWord();
        if (word === 'true' || word === 'false') value = word === 'true';
        else if (word === 'null') value = null;
        else this.fail(`Use plain data instead of ${word}`);
      }
    }
    this.skipTypeSuffix();
    return value;
  }

  readObject(): Record<string, JsonValue> {
    this.expect('{');
    const result: Record<string, JsonValue> = {};
    while (this.peek() !== '}') {
      const character = this.peek();
      let key: string;
      if (character === "'" || character === '"') key = this.readString();
      else if (/[0-9]/u.test(character)) key = String(this.readValue());
      else key = this.readWord();
      this.expect(':');
      result[key] = this.readValue();
      if (this.peek() === ',') this.index += 1;
      else break;
    }
    this.expect('}');
    return result;
  }
}

/**
 * Reads the `conversions` export of a rule without running it. The value
 * must be a data literal: strings, numbers, booleans, null, objects and
 * arrays, optionally followed by `satisfies` or `as` type annotations.
 *
 * @param source Rule file source.
 */
export function readRuleConversions(source: string): RuleConversions | null {
  const stripped = stripComments(source);
  const match = CONVERSIONS_EXPORT.exec(stripped);
  if (!match) return null;
  const parser = new LiteralParser(stripped);
  parser.index = match.index + match[0].length;
  try {
    const value = parser.readValue();
    if (!isPlainObject(value)) {
      return { entries: {}, error: 'conversions must be an object literal' };
    }
    const entries: Record<string, RuleConversionEntry> = {};
    for (const [path, entry] of Object.entries(value)) {
      if (!isPlainObject(entry) || typeof entry.kind !== 'string') {
        return {
          entries: {},
          error: `conversions[${JSON.stringify(path)}] needs a kind`,
        };
      }
      entries[path] = {
        kind: entry.kind,
        ...(isPlainObject(entry.map) ? { map: entry.map } : {}),
      };
    }
    return { entries };
  } catch (error) {
    return {
      entries: {},
      error: `conversions must be plain data: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

export interface RuleConversionReport {
  /** Missing or unused approvedLossy reasons. `--strict` fails on these. */
  approvals: string[];
  /** Conversions that would migrate saved values incorrectly. */
  problems: string[];
}

const LOSSY_KINDS = new Set(['clamp', 'firstItem', 'truncate']);

function describeKindMismatch(
  kind: MigrationConversionKind,
  legacy: ManifestAttribute | null,
  current: ManifestAttribute,
): string | null {
  const currentKind = current.ts.kind;
  switch (kind) {
    case 'numberFromString':
    case 'clamp':
      return currentKind === 'number' ? null : 'needs a number attribute';
    case 'stringFromNumber':
      return currentKind === 'string' ? null : 'needs a string attribute';
    case 'truncate':
      return currentKind === 'string' &&
        typeof current.typia.constraints.maxLength === 'number'
        ? null
        : 'needs a string attribute with MaxLength';
    case 'wrapArray':
      return currentKind === 'array' ? null : 'needs an array attribute';
    case 'firstItem':
      return legacy?.ts.kind === 'array' ? null : 'needs a legacy array value';
    default:
      return null;
  }
}

/**
 * Checks the `conversions` of one migration edge against both manifests and
 * the edge fixture.
 *
 * Every conversion the diff needs must exist unless a hand-written transform
 * with the same key replaces it. Value maps must cover each legacy value the
 * current type rejects, with no `null` left and only values the current
 * type accepts. Lossy conversions need an `approvedLossy` reason.
 */
export function inspectRuleConversions({
  block,
  conversions,
  diff,
  fixture,
  legacyManifest,
  metadata,
}: {
  block: ResolvedMigrationBlockTarget;
  conversions: RuleConversions | null;
  diff: MigrationDiff;
  fixture: MigrationFixtureDocument;
  legacyManifest: ManifestDocument;
  metadata: Pick<RuleMetadata, 'renameMap' | 'transforms'>;
}): RuleConversionReport {
  const problems: string[] = [];
  const approvals: string[] = [];
  if (conversions?.error) {
    return { approvals, problems: [conversions.error + '.'] };
  }
  const entries = conversions?.entries ?? {};
  const transforms = new Set(metadata.transforms);
  const currentAttributes = block.currentManifest.attributes ?? {};
  const legacyAttributes = legacyManifest.attributes ?? {};

  for (const plan of diff.summary.conversions ?? []) {
    // A lossy suggestion stays in `unresolved` until the author decides.
    if (plan.safety === 'lossy') continue;
    if (transforms.has(plan.currentPath) || entries[plan.currentPath]) continue;
    problems.push(
      `Add conversions[${JSON.stringify(plan.currentPath)}] (${plan.kind}) or a transform for it.`,
    );
  }

  const approved = isPlainObject(fixture.approvedLossy)
    ? fixture.approvedLossy
    : {};
  if (fixture.approvedLossy !== undefined && !isPlainObject(fixture.approvedLossy)) {
    problems.push('approvedLossy must map conversion paths to reasons.');
  }
  const lossyPaths = new Set<string>();

  for (const [path, entry] of Object.entries(entries)) {
    const label = `conversions[${JSON.stringify(path)}]`;
    if (!isMigrationConversionKind(entry.kind)) {
      problems.push(
        `${label} has an unknown kind ${JSON.stringify(entry.kind)}.`,
      );
      continue;
    }
    const current = getAttributeByCurrentPath(currentAttributes, path);
    if (!current) {
      problems.push(`${label} is not an attribute of the current schema.`);
      continue;
    }
    if (transforms.has(path)) continue;
    const legacyPath =
      metadata.renameMap.find((item) => item.currentPath === path)
        ?.legacyPath ?? path;
    const legacy = getAttributeByCurrentPath(legacyAttributes, legacyPath);
    const mismatch = describeKindMismatch(entry.kind, legacy, current);
    if (mismatch) {
      problems.push(`${label} (${entry.kind}) ${mismatch}.`);
      continue;
    }
    // Lossiness depends on the matching plan: numberFromString is lossy
    // without a numeric pattern or when the new number has constraints.
    const plan = (diff.summary.conversions ?? []).find(
      (candidate) => candidate.currentPath === path,
    );
    const lossy = plan ? plan.safety === 'lossy' : LOSSY_KINDS.has(entry.kind);
    if (lossy) {
      lossyPaths.add(path);
      const reason = approved[path];
      if (typeof reason !== 'string' || !reason.trim()) {
        approvals.push(
          `Record why ${entry.kind} may lose saved ${JSON.stringify(legacyPath)} values in approvedLossy[${JSON.stringify(path)}], or write a transform.`,
        );
      }
    }
    if (entry.kind !== 'valueMap') continue;
    if (!entry.map) {
      problems.push(`${label} needs a map object.`);
      continue;
    }
    const members = (legacy?.wp.enum ?? []).filter(
      (member): member is string | number =>
        typeof member === 'string' || typeof member === 'number',
    );
    for (const member of members) {
      if (
        !Object.prototype.hasOwnProperty.call(entry.map, String(member)) &&
        !acceptsManifestValue(current, member)
      ) {
        problems.push(
          `${label}.map has no value for saved ${JSON.stringify(member)}, which the current type rejects.`,
        );
      }
    }
    for (const [key, value] of Object.entries(entry.map)) {
      if (members.length > 0 && !members.some((member) => String(member) === key)) {
        problems.push(
          `${label}.map[${JSON.stringify(key)}] is not a saved ${legacyPath} value.`,
        );
      } else if (value === null) {
        problems.push(`Fill ${label}.map[${JSON.stringify(key)}].`);
      } else if (!acceptsManifestValue(current, value)) {
        problems.push(
          `${label}.map[${JSON.stringify(key)}] = ${JSON.stringify(value)} does not satisfy the current ${path} type.`,
        );
      }
    }
  }

  for (const key of Object.keys(approved)) {
    if (!lossyPaths.has(key)) {
      approvals.push(
        `Remove the unused approvedLossy entry for ${JSON.stringify(key)}.`,
      );
    }
  }
  return { approvals, problems };
}
