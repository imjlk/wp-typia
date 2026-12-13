import { isPlainObject } from '../shared/object-utils.js';
import { getValueAtPath } from './migration-utils.js';
import type { MigrationDiff, MigrationFixtureCase } from './migration-types.js';

// verify reads each expected key as a dotted path. A whole-object assertion
// also checks its children because the comparison is recursive.
function checksPath(expected: unknown, target: string): boolean {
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
) {
  const cases = new Map(existing.map((entry) => [entry.name, entry]));
  const renames = new Map(
    diff.summary.renameCandidates
      .filter((candidate) => candidate.autoApply)
      .map(({ currentPath, legacyPath }) => [currentPath, legacyPath]),
  );
  const additions: MigrationFixtureCase[] = [];
  const review: string[] = [];
  for (const example of generated) {
    if (!example.expected) continue;
    const missing = new Map<string, string>();
    for (const target of Object.keys(example.expected)) {
      const isDefault = example.name === 'default';
      const source = renames.get(target) ?? target;
      const legacyType = typeof getValueAtPath(example.input, source);
      const covered = existing.some(({ input, expected }) =>
        isPlainObject(input) &&
        checksPath(expected, target) &&
        (isDefault
          ? getValueAtPath(input, target) === undefined
          : typeof getValueAtPath(input, source) === legacyType),
      );
      if (covered) continue;
      const input = isDefault
        ? `omit ${target} from input`
        : `use a legacy ${legacyType} at input.${source}`;
      missing.set(
        target,
        `${example.name}: ${input} and check expected[${JSON.stringify(target)}] in the same case`,
      );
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
  return { additions, review };
}
