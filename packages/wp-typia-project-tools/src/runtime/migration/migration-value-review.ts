import { isPlainObject } from '../shared/object-utils.js';
import { checksPath } from './migration-fixture-assertions.js';
import {
  flattenManifestLeafAttributes,
  getAttributeByCurrentPath,
} from './migration-manifest.js';
import {
  getArrayItemRoot,
  getValueAtPath,
  isArrayItemPath,
} from './migration-utils.js';
import type {
  ManifestDocument,
  MigrationDiff,
  MigrationFixtureDocument,
  ResolvedMigrationBlockTarget,
  RuleMetadata,
} from './migration-types.js';

type Decisions = Pick<RuleMetadata, 'renameMap' | 'transforms'>;

function containsPath(parent: string, path: string) {
  return path === parent ||
    path.startsWith(parent + '.') ||
    path.startsWith(parent + '[].');
}

/**
 * Follow the destination tree as the generated resolver does. A more
 * specific child entry overrides an inherited source. Only a destination
 * leaf can keep a source value when the two object shapes differ.
 */
function missingPaths(
  diff: MigrationDiff,
  legacy: ManifestDocument,
  block: ResolvedMigrationBlockTarget,
  decisions: Decisions,
  claimed: ReadonlySet<string>,
) {
  const removed = new Set(
    diff.summary.autoItems.filter((item) => item.kind === 'drop').map(
      (item) => item.path,
    ),
  );
  // Diffing assumes automatic renames were kept. Check the active rule.
  for (const candidate of diff.summary.renameCandidates) {
    if (candidate.autoApply) removed.add(candidate.legacyPath);
  }
  const mappings = [...decisions.renameMap].sort(
    (a, b) => b.currentPath.length - a.currentPath.length,
  );
  const mapped = new Set<string>();
  for (const { currentPath } of flattenManifestLeafAttributes(
    block.currentManifest.attributes ?? {},
  )) {
    const entry = mappings.find((candidate) =>
      containsPath(candidate.currentPath, currentPath),
    );
    if (!entry) continue;
    mapped.add(entry.legacyPath + currentPath.slice(entry.currentPath.length));
  }

  const legacyLeaves = flattenManifestLeafAttributes(legacy.attributes ?? {});
  const missing = new Set<string>();
  for (const root of removed) {
    const leaves = legacyLeaves.filter((leaf) =>
      containsPath(root, leaf.currentPath),
    );
    const partial = leaves.some((leaf) => claimed.has(leaf.currentPath)) ||
      mappings.some(({ legacyPath }) =>
        containsPath(root, legacyPath) || containsPath(legacyPath, root),
      );
    if (!partial || !leaves.length) {
      missing.add(root);
      continue;
    }
    for (const { currentPath } of leaves) {
      if (!mapped.has(currentPath)) missing.add(currentPath);
    }
  }
  return missing;
}

/**
 * Whether a saved input has a value at `path`. A `[]` segment looks inside
 * each item of the saved array, as the transform on that array does.
 */
function hasSavedValue(value: unknown, path: string): boolean {
  const index = path.indexOf('[]');
  if (index === -1) {
    return isPlainObject(value) && getValueAtPath(value, path) !== undefined;
  }
  const items = isPlainObject(value)
    ? getValueAtPath(value, path.slice(0, index))
    : undefined;
  const rest = path.slice(index + 2).replace(/^\./u, '');
  return Array.isArray(items) && items.some((item) =>
    rest ? hasSavedValue(item, rest) : item !== undefined,
  );
}

/**
 * A transform can use its second argument to combine several old values.
 * Checking the declaration and a saved example avoids guessing from the
 * function's source or executing arbitrary rule code during doctor.
 */
export function inspectDroppedValues(
  diff: MigrationDiff,
  legacy: ManifestDocument,
  block: ResolvedMigrationBlockTarget,
  decisions: Decisions,
  fixture: MigrationFixtureDocument,
) {
  const problems: string[] = [];
  const sources = fixture.transformSources;
  const claimed = new Set<string>();
  if (isPlainObject(sources)) {
    for (const paths of Object.values(sources)) {
      if (!Array.isArray(paths)) continue;
      for (const key of paths) {
        if (typeof key === 'string') claimed.add(key);
      }
    }
  }
  const missing = missingPaths(diff, legacy, block, decisions, claimed);
  if (sources !== undefined && !isPlainObject(sources)) {
    problems.push(
      'transformSources must map transform targets to arrays of removed paths.',
    );
  } else {
    for (const [target, paths] of Object.entries(sources ?? {})) {
      const destination = getAttributeByCurrentPath(
        block.currentManifest.attributes ?? {},
        target,
      );
      // migrate() never runs a transform keyed inside array items. Any other
      // active transform can keep a value, including one that converts a
      // whole object or union value.
      if (isArrayItemPath(target)) {
        problems.push(
          `Move transformSources[${JSON.stringify(target)}] to transformSources[${JSON.stringify(getArrayItemRoot(target))}]: migrate() does not run transforms inside array items, so only the transform on the array keeps these values.`,
        );
        continue;
      }
      if (!decisions.transforms.includes(target) || !destination?.ts) {
        problems.push(
          `Expected an active transform for transformSources[${JSON.stringify(target)}].`,
        );
        continue;
      }
      if (!Array.isArray(paths) || !paths.length || new Set(paths).size !== paths.length ||
          paths.some((key) => typeof key !== 'string' || !missing.has(key))) {
        problems.push(
          `List exact, distinct removed input paths for transformSources[${JSON.stringify(target)}].`,
        );
        continue;
      }
      const checked = fixture.cases.some(({ input, expected }) =>
        isPlainObject(input) && paths.every((key) => hasSavedValue(input, key)) &&
        checksPath(expected, target),
      );
      if (!checked) {
        problems.push(
          `Include ${paths.join(', ')} in input and check expected[${JSON.stringify(target)}] in the same case.`,
        );
        continue;
      }
      for (const key of paths) missing.delete(key);
    }
  }
  return { droppedPaths: [...missing], problems };
}

/**
 * Approvals live in the same per-block fixture as the saved values. Never
 * infer an approval from a previous edge, a missing assertion or a CLI flag.
 */
export function reviewSavedValues(
  fixture: MigrationFixtureDocument,
  diff: MigrationDiff,
  block: ResolvedMigrationBlockTarget,
  decisions: Decisions,
  dropped: string[],
  scalarTargets: ReadonlyMap<string, unknown>,
): string[] {
  const problems: string[] = [];
  if (
    fixture.fromVersion !== diff.fromVersion ||
    fixture.toVersion !== diff.toVersion
  ) {
    problems.push(
      `Expected fixture versions ${diff.fromVersion} -> ${diff.toVersion}.`,
    );
  }
  const approved = new Set<string>();
  if (fixture.approvedDrops !== undefined) {
    if (!isPlainObject(fixture.approvedDrops)) {
      problems.push('approvedDrops must map exact removed paths to reasons.');
    } else {
      for (const [key, reason] of Object.entries(fixture.approvedDrops)) {
        if (!dropped.includes(key)) {
          problems.push(
            `Remove the unused approvedDrops entry for ${JSON.stringify(key)}.`,
          );
        } else if (typeof reason !== 'string' || !reason.trim()) {
          problems.push(`Give a reason for dropping ${JSON.stringify(key)}.`);
        } else {
          approved.add(key);
        }
      }
    }
  }
  for (const key of dropped) {
    if (!approved.has(key)) {
      // renameMap cannot reach inside array items. Point to the transform
      // that maps the items instead.
      problems.push(
        isArrayItemPath(key)
          ? `Map ${JSON.stringify(key)} in the transform on the current array, for example transforms[${JSON.stringify(getArrayItemRoot(key))}], and list it in transformSources under the same key to preserve it. For an intentional removal, record the reason in approvedDrops[${JSON.stringify(key)}].`
          : `Map ${JSON.stringify(key)} in renameMap or declare its transform in transformSources to preserve it. For an intentional removal, record the reason in approvedDrops[${JSON.stringify(key)}].`,
      );
    }
  }

  // inspectFixtureAssertions checks individual scalar inputs and values.
  // For custom conversions and collections require an explicit example,
  // using the complete destination for an array or a union branch.
  const sources = new Map(
    decisions.renameMap.map(({ currentPath, legacyPath }) => [
      currentPath,
      legacyPath,
    ]),
  );
  for (const target of new Set([...decisions.transforms, ...sources.keys()])) {
    if (scalarTargets.has(target)) continue;
    if (!getAttributeByCurrentPath(
      block.currentManifest.attributes ?? {},
      target,
    )?.ts) {
      problems.push(`Unknown rule target ${JSON.stringify(target)}.`);
      continue;
    }
    const source = sources.get(target);
    const root = target.split(/[.[]/u)[0];
    const checked = fixture.cases.some(({ input, expected }) =>
      isPlainObject(input) &&
      (source === undefined || Object.prototype.hasOwnProperty.call(input, source.split(/[.[]/u)[0])) &&
      (checksPath(expected, target) || checksPath(expected, root)),
    );
    if (!checked) {
      problems.push(
        `Add a saved input and check ${JSON.stringify(target)} in expected in the same case.`,
      );
    }
  }
  return problems;
}
