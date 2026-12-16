import type { MigrationDiff } from './migration-types.js';

export interface ReviewQuestion {
  kind: 'rename' | 'convert' | 'remove' | 'review';
  source?: string;
  target?: string;
  message: string;
}

const quote = (path: string) => JSON.stringify(path);

/**
 * Describe decisions in the schema diff before any rule is applied. Keep
 * auto-applied matches and weak type-only hints out of the questions.
 */
export function migrationReview(diff: MigrationDiff) {
  const { autoItems, manualItems, renameCandidates, transformSuggestions } =
    diff.summary;
  const questions: ReviewQuestion[] = [];
  const renames = renameCandidates.filter((item) => !item.informational);
  const proposed = new Set<string>();
  const converted = new Set<string>();
  for (const { legacyPath: source, currentPath: target, autoApply } of renames) {
    proposed.add(source);
    if (autoApply) continue;
    questions.push({
      kind: 'rename',
      source,
      target,
      message: `Should saved values of ${quote(source)} move to ${quote(target)}?`,
    });
  }

  for (const item of transformSuggestions) {
    const target = item.currentPath;
    const source = item.legacyPath ?? target;
    const change = manualItems.find((entry) => entry.path === target);
    const detail = change?.detail ? ' (' + change.detail + ')' : '';
    converted.add(target);
    questions.push({
      kind: 'convert',
      source,
      target,
      message: source === target
        ? `How should old values of ${quote(target)} be converted${detail}?`
        : `How should saved values of ${quote(source)} be converted for ${quote(target)}${detail}?`,
    });
  }
  for (const conversion of diff.summary.conversions ?? []) {
    if (conversion.safety !== 'mapping') continue;
    const target = conversion.currentPath;
    converted.add(target);
    questions.push({
      kind: 'convert',
      source: conversion.legacyPath,
      target,
      message: `Which new value should each saved ${quote(conversion.legacyPath)} value become? Fill conversions[${quote(target)}].map (${conversion.detail}).`,
    });
  }
  for (const item of manualItems) {
    if (converted.has(item.path)) continue;
    const detail = item.detail ? ' (' + item.detail + ')' : '';
    questions.push({
      kind: 'review',
      target: item.path,
      message: `What should older blocks use for ${quote(item.path)} after this change${detail}?`,
    });
  }

  const valuesAtRisk = autoItems
    .filter((item) => item.kind === 'drop')
    .map((item) => item.path);
  for (const source of valuesAtRisk) {
    // A proposed rename already asks what to do with this saved value.
    if (proposed.has(source)) continue;
    questions.push({
      kind: 'remove',
      source,
      message: `Can saved values of ${quote(source)} be discarded, or should they be kept elsewhere?`,
    });
  }

  return {
    fromVersion: diff.fromVersion,
    toVersion: diff.toVersion,
    renames: renames.map(({ legacyPath, currentPath, autoApply, score }) => ({
      source: legacyPath,
      target: currentPath,
      automatic: autoApply,
      score,
    })),
    automaticChanges: autoItems.filter((item) => item.kind !== 'drop'),
    manualChanges: manualItems,
    valuesAtRisk,
    questions,
  };
}
