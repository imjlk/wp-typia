import fs from 'node:fs';
import { readRuleDecisions } from './migration-reuse-source.js';
import { isArrayItemPath, isNumber } from './migration-utils.js';
import type {
  FlattenedAttributeDescriptor,
  ManifestAttribute,
  RenameCandidate,
} from './migration-types.js';

/** Only trust complete literal declarations for the expected edge. */
export function readResolvedRenames(
  file: string,
  from: string,
  to: string,
): Array<[string, string]> | undefined {
  if (!fs.existsSync(file)) return;
  try {
    const earlier = readRuleDecisions(file, from, to);
    if (earlier.unresolved) return;
    return [...earlier.renameMap.values()]
      .filter((entry) => !earlier.transforms.has(entry.key))
      .map((entry) => [entry.value, entry.key]);
  } catch {
    // A custom historical rule cannot establish that a removed value survived.
    return;
  }
}

interface CreateRenameCandidatesOptions {
  addedKeys: string[];
  canPair?: (legacy: string, current: string) => boolean;
  isUnionRenameCompatible: (
		oldAttribute: ManifestAttribute,
		newAttribute: ManifestAttribute,
	) => boolean;
  newAttributes: Record<string, ManifestAttribute>;
  newLeafAttributes: FlattenedAttributeDescriptor[];
  oldAttributes: Record<string, ManifestAttribute>;
  oldLeafAttributes: FlattenedAttributeDescriptor[];
  removedKeys: string[];
}

export function createRenameCandidates({
	addedKeys,
  canPair = () => true,
	isUnionRenameCompatible,
	newAttributes,
	newLeafAttributes,
	oldAttributes,
	oldLeafAttributes,
	removedKeys,
}: CreateRenameCandidatesOptions): RenameCandidate[] {
  const assessments: RenameCandidate[] = [];

  for (const currentPath of addedKeys) {
    const nextAttribute = newAttributes[currentPath];
    if (!nextAttribute) continue;
    for (const legacyPath of removedKeys) {
      const previous = oldAttributes[legacyPath];
      if (!previous || !canPair(legacyPath, currentPath)) continue;
      const candidate = assessRenameCandidate(
        previous,
        nextAttribute,
        legacyPath,
        currentPath,
        isUnionRenameCompatible,
      );
      if (candidate) {
        assessments.push(candidate);
      }
    }
  }

  const oldLeafMap = new Map(
    oldLeafAttributes.map(
      (descriptor) => [descriptor.currentPath, descriptor] as const,
    ),
  );
  const newLeafMap = new Map(
    newLeafAttributes.map(
      (descriptor) => [descriptor.currentPath, descriptor] as const,
    ),
  );
  const removedLeafDescriptors = oldLeafAttributes.filter(
    (descriptor) => !newLeafMap.has(descriptor.currentPath),
  );
  const addedLeafDescriptors = newLeafAttributes.filter(
    (descriptor) => !oldLeafMap.has(descriptor.currentPath),
  );

  for (const nextDescriptor of addedLeafDescriptors) {
    if (!nextDescriptor.currentPath.includes('.')) {
      continue;
    }
    for (const previousDescriptor of removedLeafDescriptors) {
      if (
        !previousDescriptor.currentPath.includes('.') ||
        !canPair(previousDescriptor.currentPath, nextDescriptor.currentPath)
      ) {
        continue;
      }
      const candidate = assessRenameCandidate(
        previousDescriptor.attribute,
        nextDescriptor.attribute,
        previousDescriptor.currentPath,
        nextDescriptor.currentPath,
        isUnionRenameCompatible,
      );
      if (candidate) {
        assessments.push(candidate);
      }
    }
  }

  const ranked = assessments
		.map((candidate) => {
			const currentMatches = assessments
				.filter((item) => item.currentPath === candidate.currentPath)
				.sort((left, right) => right.score - left.score);
			const legacyMatches = assessments
				.filter((item) => item.legacyPath === candidate.legacyPath)
				.sort((left, right) => right.score - left.score);
			const currentLeader = currentMatches[0]!;
			const legacyLeader = legacyMatches[0]!;
			const currentHasTie =
				currentMatches.length > 1 && Math.abs((currentMatches[1]?.score ?? 0) - currentLeader.score) < 0.05;
			const legacyHasTie =
				legacyMatches.length > 1 && Math.abs((legacyMatches[1]?.score ?? 0) - legacyLeader.score) < 0.05;

			return {
				...candidate,
				autoApply:
					currentLeader.legacyPath === candidate.legacyPath &&
					legacyLeader.currentPath === candidate.currentPath &&
					!currentHasTie &&
					!legacyHasTie &&
					candidate.score >= 0.6 &&
					passesLeafNameSimilarityRule(candidate.legacyPath, candidate.currentPath) &&
					// migrate() resolves renameMap by attribute path and never
					// looks inside array items, so an applied `rows[].title`
					// rename would drop the saved values. Leave it for review.
					!isArrayItemPath(candidate.legacyPath) &&
					!isArrayItemPath(candidate.currentPath),
			};
		})
		.filter((candidate, index, list) => {
			const firstMatch = list.findIndex(
				(item) => item.currentPath === candidate.currentPath && item.legacyPath === candidate.legacyPath,
			);
			return firstMatch === index;
		})
		.sort((left, right) => right.score - left.score);

  const active = ranked.filter((candidate) => candidate.autoApply);
  const sources = new Set(active.map((candidate) => candidate.legacyPath));
  const targets = new Set(active.map((candidate) => candidate.currentPath));
  return ranked.filter((candidate) =>
    candidate.autoApply ||
    (!sources.has(candidate.legacyPath) && !targets.has(candidate.currentPath)),
  );
}

export function passesNameSimilarityRule(
  legacyPath: string,
  currentPath: string,
): boolean {
  return scoreRenameSimilarity(legacyPath, currentPath) >= 0.6;
}

/**
 * Sharing a parent raises a candidate's score so it ranks above unrelated
 * fields, but only similar leaf names are applied without review: two
 * unrelated top-level strings share a parent too.
 */
function passesLeafNameSimilarityRule(
  legacyPath: string,
  currentPath: string,
): boolean {
  return passesNameSimilarityRule(
    getLeafName(legacyPath),
    getLeafName(currentPath),
  );
}

function getLeafName(pathLabel: string): string {
  const segments = String(pathLabel).split('.');
  return segments[segments.length - 1] ?? '';
}

function isRenameCandidateShapeCompatible(
	oldAttribute: ManifestAttribute | undefined,
	newAttribute: ManifestAttribute | undefined,
	isUnionRenameCompatible: (
		oldAttribute: ManifestAttribute,
		newAttribute: ManifestAttribute,
	) => boolean,
): boolean {
  if (
    !oldAttribute ||
    !newAttribute ||
    oldAttribute.ts.kind !== newAttribute.ts.kind
  ) {
    return false;
  }

  if (['string', 'number', 'boolean'].includes(oldAttribute.ts.kind)) {
    return !hasStricterConstraints(oldAttribute, newAttribute);
  }

  if (oldAttribute.ts.kind === 'union') {
    return isUnionRenameCompatible(oldAttribute, newAttribute);
  }

  return false;
}

function assessRenameCandidate(
	oldAttribute: ManifestAttribute | undefined,
	newAttribute: ManifestAttribute | undefined,
	legacyPath: string,
	currentPath: string,
	isUnionRenameCompatible: (
		oldAttribute: ManifestAttribute,
		newAttribute: ManifestAttribute,
	) => boolean,
): RenameCandidate | null {
  if (!isRenameCandidateShapeCompatible(
    oldAttribute,
    newAttribute,
    isUnionRenameCompatible,
  )) {
    return null;
  }

  const legacyLeaf = getLeafName(legacyPath);
  const currentLeaf = getLeafName(currentPath);
  const currentTokens = new Set(tokenizeFieldName(currentLeaf));
  const sharedToken = tokenizeFieldName(legacyLeaf).some((token) =>
    currentTokens.has(token),
  );
  // A shared word (buttonText and buttonLabel) deserves review, but does
  // not by itself make the mapping automatic.
  const baseScore = Math.max(
    scoreRenameSimilarity(legacyPath, currentPath),
    sharedToken ? 0.8 : 0,
  );
  const informational = !sharedToken && !passesLeafNameSimilarityRule(
    legacyPath, currentPath,
  );
  const score =
		getParentPath(legacyPath) === getParentPath(currentPath)
      ? Math.max(baseScore, 0.75)
      : baseScore;
  return {
    autoApply: false,
    currentPath,
    legacyPath,
    ...(informational && { informational: true }),
    reason: informational
      ? 'compatible type only'
      : describeRenameReason(oldAttribute!, legacyPath, currentPath, score),
    score,
  };
}

/** A renamed value must satisfy the same constraints as a retained value. */
export function hasStricterConstraints(
  oldAttribute: ManifestAttribute,
  newAttribute: ManifestAttribute,
): boolean {
  const oldEnum = oldAttribute.wp.enum;
  const nextEnum = newAttribute.wp.enum;
  if (
    nextEnum &&
    (!oldEnum ||
    !oldEnum.every((value) => nextEnum.includes(value)))
  ) {
    return true;
  }
  const old = oldAttribute.typia.constraints;
  const next = newAttribute.typia.constraints;
  for (const key of [
    'minLength',
    'minimum',
    'exclusiveMinimum',
    'minItems',
  ] as const) {
    const after = next[key];
    const before = old[key];
    if (isNumber(after) && (!isNumber(before) || after > before)) {
      return true;
    }
  }
  for (const key of [
    'maxLength',
    'maximum',
    'exclusiveMaximum',
    'maxItems',
  ] as const) {
    const after = next[key];
    const before = old[key];
    if (isNumber(after) && (!isNumber(before) || after < before)) {
      return true;
    }
  }
  return (['pattern', 'format', 'typeTag', 'multipleOf'] as const).some(
    (key) => next[key] !== null && next[key] !== undefined && next[key] !== old[key],
  );
}

function scoreRenameSimilarity(
  legacyPath: string,
  currentPath: string,
): number {
  const legacy = normalizeFieldName(legacyPath);
  const current = normalizeFieldName(currentPath);

  if (legacy === current) return 1;
  if (shareAliasGroup(legacy, current)) return 0.9;

  const legacyTokens = tokenizeFieldName(legacy);
  const currentTokens = tokenizeFieldName(current);
  const overlap = legacyTokens.filter((token) => currentTokens.includes(token));
  const jaccard = overlap.length / new Set([
    ...legacyTokens,
    ...currentTokens,
  ]).size;

  if (legacy.includes(current) || current.includes(legacy)) {
    return Math.max(jaccard, 0.7);
  }
  if (
		legacyTokens.length > 0 &&
		currentTokens.length > 0 &&
		legacyTokens[legacyTokens.length -
      1] === currentTokens[currentTokens.length -
      1]
	) {
    return Math.max(jaccard, 0.6);
  }

  return jaccard;
}

function normalizeFieldName(name: string): string {
  return String(name)
		.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
		.replace(/[^a-zA-Z0-9]+/g, ' ')
		.trim()
		.toLowerCase()
		.replace(/\s+/g, '');
}

function tokenizeFieldName(name: string): string[] {
  return String(name)
		.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
		.toLowerCase()
		.split(/[^a-z0-9]+/)
		.filter(Boolean);
}

function getParentPath(pathLabel: string): string {
  const segments = String(pathLabel).split('.');
  return segments.length <= 1 ? '' : segments.slice(0, -1).join('.');
}

function shareAliasGroup(left: string, right: string): boolean {
  const aliasGroups = [
    ['content', 'headline', 'body', 'text', 'copy', 'message'],
    ['id', 'uniqueid', 'uuid'],
    ['visible', 'isvisible', 'show', 'shown', 'enabled'],
    ['align', 'alignment', 'textalign'],
    ['count', 'clickcount', 'counter'],
    ['url', 'href', 'link'],
    ['label', 'title', 'heading'],
  ];

  return aliasGroups.some(
    (group) => group.includes(left) && group.includes(right),
  );
}

function describeRenameReason(
	attribute: ManifestAttribute,
	legacyPath: string,
	currentPath: string,
	score: number,
): string {
  if (attribute.ts.kind === 'union') {
    return `compatible discriminated union (${legacyPath} → ${currentPath})`;
  }
  if (score >= 0.9) return 'high-confidence compatible field';
  if (score >= 0.6) return 'name-similar compatible field';
  return 'compatible field requiring review';
}
