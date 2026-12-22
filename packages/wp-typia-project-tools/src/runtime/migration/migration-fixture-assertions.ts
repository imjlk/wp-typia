import {
  inspectConversionCoverage,
  type ConversionCoverage,
} from './migration-conversion-fixtures.js';
import { isPlainObject } from '../shared/object-utils.js';
import { getSnapshotManifestPath } from './migration-project.js';
import { getValueAtPath, readJson } from './migration-utils.js';
import type {
  ManifestAttribute,
  ManifestDocument,
  MigrationDiff,
  MigrationFixtureCase,
  ResolvedMigrationBlockTarget,
  RuleMetadata,
} from './migration-types.js';

function scalarKind(manifest: ManifestDocument, path: string) {
  const [root, ...keys] = path.split('.');
  let attribute: ManifestAttribute | undefined = manifest.attributes?.[root];
  for (const key of keys) {
    // Array items and union branches do not name one saved property.
    if (attribute?.ts?.kind !== 'object') return;
    attribute = attribute.ts.properties?.[key];
  }
  const kind = attribute?.ts?.kind;
  if (kind === 'number' || kind === 'string' || kind === 'boolean') return kind;
}

type RuleInput = { source: string; kind: string; action: 'transform' | 'rename' };

// A suggestion becomes a decision only when it is active in the rule.
// Read the two contracts, never a result produced by the code under test.
export function readRuleAssertionSources(
  projectDir: string,
  block: ResolvedMigrationBlockTarget,
  version: string,
  metadata: Pick<RuleMetadata, 'renameMap' | 'transforms'>,
) {
  const sources = new Map<string, RuleInput>();
  if (!metadata.renameMap.length && !metadata.transforms.length) return sources;
  const legacy = readJson<ManifestDocument>(
    getSnapshotManifestPath(projectDir, block, version),
  );
  const targets = new Map(
    metadata.transforms.map((target) => [target, target]),
  );
  for (const { currentPath, legacyPath } of metadata.renameMap) {
    targets.set(currentPath, legacyPath);
  }
  for (const [target, source] of targets) {
    const kind = scalarKind(legacy, source);
    if (kind && scalarKind(block.currentManifest, target)) {
      sources.set(target, {
        source,
        kind,
        action: metadata.transforms.includes(target) ? 'transform' : 'rename',
      });
    }
  }
  return sources;
}

// verify reads each expected key as a dotted path. A whole-object assertion
// also checks its children because the comparison is recursive.
export function checksPath(expected: unknown, target: string): boolean {
  if (!isPlainObject(expected)) return false;
  return Object.entries(expected).some(([key, value]) =>
    key === target || (
      target.startsWith(key + '.') &&
      isPlainObject(value) &&
      getValueAtPath(value, target.slice(key.length + 1)) !== undefined
    ),
  );
}

/**
 * Compare assertions by target path, independently of case names and of the
 * actual output of user code. A custom conversion can legitimately produce
 * a different value from the suggested example.
 */
export function inspectFixtureAssertions(
  existing: MigrationFixtureCase[],
  generated: MigrationFixtureCase[],
  diff: MigrationDiff,
  ruleInputs: ReadonlyMap<string, RuleInput> = new Map(),
  reviewed: ReadonlyMap<string, MigrationFixtureCase> = new Map(),
  conversions: ConversionCoverage[] = [],
) {
  const cases = new Map(existing.map((entry) => [entry.name, entry]));
  const renames = new Map(
    diff.summary.renameCandidates
      .filter((candidate) => candidate.autoApply)
      .map(({ currentPath, legacyPath }) => [currentPath, legacyPath]),
  );
  const { additions, review } = inspectConversionCoverage(
    existing,
    conversions,
  );
  const converted = new Map(
    conversions.map(({ target, source }) => [target, source]),
  );
  const pending = new Map(ruleInputs);
  for (const target of converted.keys()) pending.delete(target);
  const base = generated.find((item) => item.name === 'default');
  function findGap(name: string, target: string, source: string, kind: string) {
    const isDefault = name === 'default';
    const covered = existing.some(({ input, expected }) =>
      isPlainObject(input) &&
      checksPath(expected, target) &&
      // Reusing the default input cannot detect a rename that falls back
      // to the same value. Exercise a distinct saved value if one is known.
      (!reviewed.has(target) || !base ||
        getValueAtPath(input, source) !== getValueAtPath(base.input, source)) &&
      (isDefault
        ? getValueAtPath(input, source) === undefined && getValueAtPath(input, target) === undefined
        : typeof getValueAtPath(input, source) === kind),
    );
    if (covered) return;
    const input = isDefault
      ? `omit ${source} from input`
      : `use a legacy ${kind} at input.${source}`;
    return `${name}: ${input} and check expected[${JSON.stringify(target)}] in the same case`;
  }
  for (const example of generated) {
    if (!example.expected) continue;
    const missing = new Map<string, string>();
    for (const target of Object.keys(example.expected)) {
      const conversionSource = converted.get(target);
      if (conversionSource && (example.name !== 'default' ||
        getValueAtPath(example.input, conversionSource) !== undefined)) continue;
      const source = conversionSource ?? renames.get(target) ?? target;
      const kind = typeof getValueAtPath(example.input, source);
      const decision = conversionSource ? undefined : ruleInputs.get(target);
      // Do not propose a generated default or a guess about another source
      // when the author chose a specific legacy value for this field.
      if (
        decision &&
        (example.name === 'default' ||
        decision.source !== source ||
        decision.kind !== kind)
      ) {
        continue;
      }
      pending.delete(target);
      const gap = findGap(example.name, target, source, kind);
      if (gap) missing.set(target, gap);
    }
    if (!missing.size) continue;

    // Offer an additive patch only for a legacy case with no assertions.
    // Never replace a partial expectation or an existing :expected case.
    const original = cases.get(example.name);
    const name = `${example.name}:expected`;
    if (original && original.expected === undefined && !cases.has(name)) {
      const expected = Object.fromEntries(
        Object.entries(example.expected).filter(([key]) => missing.has(key)),
      );
      additions.push({ ...example, expected, name });
    } else {
      review.push(...missing.values());
    }
  }
  for (const [target, { source, kind, action }] of pending) {
    const gap = findGap(`${action}:${source}->${target}`, target, source, kind);
    if (!gap) continue;
    const example = reviewed.get(target);
    if (action === 'rename' && example && !cases.has(example.name) &&
      typeof example.input[source] === kind) {
      additions.push(example);
    } else {
      review.push(gap);
    }
  }
  return { additions, review };
}
