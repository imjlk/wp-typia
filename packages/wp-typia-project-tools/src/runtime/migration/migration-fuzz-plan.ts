import { createConversionSamples } from './migration-diff-conversion.js';
import {
  flattenManifestLeafAttributes,
  getAttributeByCurrentPath,
} from './migration-manifest.js';
import type {
  JsonValue,
  ManifestDocument,
  MigrationFuzzConversionSample,
  MigrationDiff,
  MigrationConversionPlan,
  MigrationFuzzMapping,
  MigrationFuzzPlan,
} from './migration-types.js';

function isBlockedPath(
  pathLabel: string,
  blockedPaths: readonly string[],
): boolean {
  return blockedPaths.some(
    (blockedPath) => pathLabel === blockedPath || pathLabel.startsWith(`${blockedPath}.`),
  );
}

function unique(items: string[]): string[] {
  return [...new Set(items)];
}

export function createMigrationFuzzPlan(
	legacyManifest: ManifestDocument,
	currentManifest: ManifestDocument,
	diff: MigrationDiff,
	activeConversions: MigrationConversionPlan[] = [],
): MigrationFuzzPlan {
  const legacyLeafMap = new Map(
		flattenManifestLeafAttributes(legacyManifest.attributes ?? {}).map((
      descriptor,
    ) => [
			descriptor.currentPath,
			descriptor,
		] as const),
	);
  const currentLeafDescriptors = flattenManifestLeafAttributes(
    currentManifest.attributes ?? {},
  );
  const autoRenameMap = new Map(
		diff.summary.renameCandidates
			.filter((candidate) => candidate.autoApply)
			.map((candidate) => [candidate.currentPath, candidate.legacyPath] as const),
	);
  const blockedPaths = unique([
		...diff.summary.manualItems.map((item) => item.path),
		...diff.summary.transformSuggestions.map((item) => item.currentPath),
		...(diff.summary.conversions ?? []).map((item) => item.currentPath),
    ...activeConversions.map((item) => item.currentPath),
		...diff.summary.renameCandidates
			.filter((candidate) => !candidate.autoApply && !candidate.informational)
			.map((candidate) => candidate.currentPath),
	]);
  const compatibleMappings: MigrationFuzzMapping[] = [];

  for (const descriptor of currentLeafDescriptors) {
    const currentPath = descriptor.currentPath;
    if (isBlockedPath(currentPath, blockedPaths)) {
      continue;
    }

    const legacyPath = autoRenameMap.get(currentPath) ?? currentPath;
    const legacyDescriptor = legacyLeafMap.get(legacyPath);
    if (!legacyDescriptor) {
      continue;
    }

    if (legacyDescriptor.attribute.ts.kind !== descriptor.attribute.ts.kind) {
      continue;
    }

    if (!['string', 'number', 'boolean'].includes(
      descriptor.attribute.ts.kind,
    )) {
      continue;
    }

    compatibleMappings.push({
      currentPath,
      legacyPath,
    });
  }

  const conversionSamples: MigrationFuzzConversionSample[] = [];
  for (const conversion of activeConversions) {
    const legacy = getAttributeByCurrentPath(
      legacyManifest.attributes ?? {},
      conversion.legacyPath,
    );
    const current = getAttributeByCurrentPath(
      currentManifest.attributes ?? {},
      conversion.currentPath,
    );
    if (!legacy || !current) continue;
    const values: JsonValue[] = createConversionSamples(
      conversion,
      legacy,
      current,
    );
    if (values.length > 0) {
      conversionSamples.push({ legacyPath: conversion.legacyPath, values });
    }
  }

  return {
    blockedPaths,
    compatibleMappings,
    ...(conversionSamples.length > 0 ? { conversionSamples } : {}),
  };
}
