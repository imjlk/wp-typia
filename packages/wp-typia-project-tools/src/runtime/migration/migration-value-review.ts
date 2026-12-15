import { isPlainObject } from '../shared/object-utils.js';
import { checksPath } from './migration-fixture-assertions.js';
import { getAttributeByCurrentPath } from './migration-manifest.js';
import type {
  MigrationDiff,
  MigrationFixtureDocument,
  ResolvedMigrationBlockTarget,
  RuleMetadata,
} from './migration-types.js';

type Decisions = Pick<RuleMetadata, 'renameMap' | 'transforms'>;

/** Diffing assumes automatic renames were kept. Check the actual rule as well. */
export function removedValues(
  diff: MigrationDiff,
  block: ResolvedMigrationBlockTarget,
  decisions: Decisions,
) {
  const removed = new Set(
    diff.summary.autoItems.filter((item) => item.kind === 'drop').map(
      (item) => item.path,
    ),
  );
  for (const candidate of diff.summary.renameCandidates) {
    if (candidate.autoApply) removed.add(candidate.legacyPath);
  }
  for (const { currentPath, legacyPath } of decisions.renameMap) {
    if (getAttributeByCurrentPath(
      block.currentManifest.attributes ?? {},
      currentPath,
    )?.ts) {
      removed.delete(legacyPath);
    }
  }
  return [...removed];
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
  if (fixture.fromVersion !== diff.fromVersion || fixture.toVersion !== diff.toVersion) {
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
      problems.push(
        `Map ${JSON.stringify(key)} in renameMap to preserve it. For an intentional removal, record the reason in approvedDrops[${JSON.stringify(key)}].`,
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
