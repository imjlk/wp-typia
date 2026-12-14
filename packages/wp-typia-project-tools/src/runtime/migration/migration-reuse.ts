import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { isPlainObject } from '../shared/object-utils.js';
import { createMigrationDiff } from './migration-diff.js';
import {
  isSnapshotOptionalForBlockVersion,
  resolveLegacyVersions,
} from './migration-planning.js';
import {
  getRuleFilePath,
  getSnapshotBlockJsonPath,
  getSnapshotManifestPath,
  loadMigrationProject,
} from './migration-project.js';
import {
  checkRuleFile,
  planRuleUpdate,
  writeRuleUpdates,
  type RuleUpdate,
} from './migration-reuse-apply.js';
import {
  readRuleDecisions,
  type RuleDecisions,
  type RuleEntry,
} from './migration-reuse-source.js';
import type {
  ManifestAttribute,
  ManifestDocument,
  MigrationProjectState,
  ParsedMigrationArgs,
  RenderLine,
  ResolvedMigrationBlockTarget,
} from './migration-types.js';
import {
  assertMigrationVersionLabel,
  compareMigrationVersionLabels,
  readJson,
} from './migration-utils.js';

type DecisionKind = 'renameMap' | 'transforms';
export type Decision = {
  kind: DecisionKind;
  line: number;
  source: string;
  target: string;
  status: 'candidate' | 'existing' | 'automatic' | 'review' | 'applied';
  reason: string;
  entry?: string;
};

export interface RulePreview {
  block: string;
  fromVersion: string;
  previousVersion: string;
  previousRule: string;
  targetRule: string;
  decisions: Decision[];
  notes: string[];
}

export interface ReusePreview {
  targetVersion: string;
  previews: RulePreview[];
}

type Contract = {
  manifest: ManifestDocument;
  metadata: Record<string, unknown>;
};

function readContract(
  projectDir: string,
  block: ResolvedMigrationBlockTarget,
  version: string,
): Contract {
  const manifest = readJson<ManifestDocument>(
    getSnapshotManifestPath(projectDir, block, version),
  );
  const metadata = readJson<Record<string, unknown>>(
    getSnapshotBlockJsonPath(projectDir, block, version),
  );
  if (metadata?.name !== block.blockName || !isPlainObject(manifest?.attributes)) {
    throw new Error(`Check the ${version} snapshot for ${block.blockName}.`);
  }
  return { manifest, metadata };
}

// One decision must refer to one real property. Treat a change anywhere
// in the containing attribute conservatively, including its WP projection.
function describePath(contract: Contract, key: string) {
  const [root, ...rest] = key.split('.');
  const attrs = contract.manifest.attributes;
  if (!attrs || !Object.prototype.hasOwnProperty.call(attrs, root)) return;
  let field: ManifestAttribute = attrs[root];
  for (const part of rest) {
    const properties = field?.ts?.properties;
    if (field?.ts?.kind !== 'object' || !properties || !Object.prototype.hasOwnProperty.call(properties, part)) return;
    field = properties[part];
  }
  if (!field?.ts?.kind || !field.typia || !field.wp) return;
  const projected = contract.metadata.attributes;
  return {
    attribute: attrs[root],
    field,
    wp: isPlainObject(projected) ? projected[root] : undefined,
  };
}

interface Comparison {
  legacy: Contract;
  previous: Contract;
  current: Contract;
  earlier: RuleDecisions;
  direct?: RuleDecisions;
  automatic: Map<string, string>;
}

function classify(kind: DecisionKind, field: RuleEntry, context: Comparison): Decision {
  const { earlier, direct, automatic, legacy, previous, current } = context;
  const target = field.key;
  const source = earlier.renameMap.get(target)?.value ?? target;
  const base = { kind, line: field.line, source, target };
  const review = (reason: string): Decision => ({
    ...base,
    status: 'review',
    reason,
  });
  const overlaps = (a: string, b: string) => a === b ||
    a.startsWith(b + '.') || b.startsWith(a + '.');
  if ([...source.split('.'), ...target.split('.')].some((name) =>
    !name || ['constructor', 'prototype', '__proto__'].includes(name))) {
    return review('Inspect this field path manually.');
  }
  if (kind === 'transforms' && (earlier.shadowedConverters || direct?.shadowedConverters)) {
    return review('A rule shadows a standard conversion function.');
  }
  for (const rule of [earlier, direct]) {
    if (!rule) continue;
    if ([...rule.transforms.keys(), ...rule.renameMap.keys()].some((key) =>
      key !== target && overlaps(key, target))) {
      return review('A rule maps a containing or nested field.');
    }
    if ([...rule.renameMap.values()].some((entry) =>
      entry.key !== target && overlaps(entry.value, source))) {
      return review('A rule uses this source for another target.');
    }
  }
  const origin = describePath(legacy, source);
  if (!origin) return review('No single source field in the original snapshot.');
  const before = describePath(previous, target);
  const after = describePath(current, target);
  if (!before || !after) return review('Target missing or no longer a single field.');
  if (!isDeepStrictEqual(before, after)) return review('Target type, constraints, default or storage changed.');
  if (source !== target && describePath(current, source)) return review('The legacy field also exists in the new target.');
  // Without a transform, a rename must carry the saved value unchanged.
  if (kind === 'renameMap' && !earlier.transforms.has(target) &&
    (!isDeepStrictEqual(origin.field.ts, after.field.ts) ||
      !isDeepStrictEqual(origin.field.wp.enum, after.field.wp.enum) ||
      !isDeepStrictEqual(origin.field.typia.constraints, after.field.typia.constraints))) {
    return review('A plain rename would change the value contract.');
  }

  if (field.needsReview) return review('Inspect the earlier entry and its dependencies before copying.');
  const mapping = direct?.renameMap.get(target)?.value ?? automatic.get(target);
  if (mapping !== undefined && mapping !== source) return review('The new rule maps a different source.');
  const renames = [...automatic];
  if (renames.some(
    ([key]) => key.startsWith(target + '.') || target.startsWith(key + '.'),
  )) {
    return review('The new rule maps a containing or nested field.');
  }
  if (renames.some(([key, value]) => key !== target && value === source)) {
    return review('The new rule uses this source for another target.');
  }
  const transform = direct?.transforms.get(target);
  if (transform && transform.value !== earlier.transforms.get(target)?.value) {
    return review('The new rule already has a different transform.');
  }
  if (direct?.[kind].has(target)) {
    return { ...base, status: 'existing', reason: 'Already in the new rule.' };
  }
  if (kind === 'renameMap' && automatic.get(target) === source) {
    return {
      ...base,
      status: 'automatic',
      reason: 'The scaffold already proposes this automatic rename.',
    };
  }
  return {
    ...base,
    status: 'candidate',
    reason: 'Same source and unchanged target contract. Review before copying.',
    entry: field.entry,
  };
}

function previewRule(
  state: MigrationProjectState,
  block: ResolvedMigrationBlockTarget,
  from: string,
  previous: string,
  target: string,
  updates?: RuleUpdate[],
): RulePreview {
  const { projectDir, paths } = state;
  const priorPath = getRuleFilePath(paths, block, from, previous);
  const directPath = getRuleFilePath(paths, block, from, target);
  const relative = (file: string) => path.relative(projectDir, file).split(path.sep).join(
    '/',
  );
  const preview: RulePreview = {
    block: block.blockName,
    fromVersion: from,
    previousVersion: previous,
    previousRule: relative(priorPath),
    targetRule: relative(directPath),
    decisions: [],
    notes: [],
  };

  try {
    if (!fs.existsSync(priorPath)) {
      preview.notes.push('No earlier direct rule for this block and version.');
      return preview;
    }
    if (block.currentBlockJson.name !== block.blockName) {
      throw new Error(
        'Check the configured block name against the current block.json.',
      );
    }
    if (updates) {
      checkRuleFile(projectDir, priorPath);
      if (!fs.existsSync(directPath)) {
        preview.notes.push(
          'No current rule. Run `wp-typia migrate scaffold --all` first.',
        );
        return preview;
      }
      checkRuleFile(projectDir, directPath);
    }
    const earlier = readRuleDecisions(priorPath, from, previous);
    if (earlier.unresolved) {
      preview.notes.push(
        'Review the earlier rule first. It still has TODOs or lacks an empty unresolved list.',
      );
      return preview;
    }
    const direct = fs.existsSync(directPath)
      ? readRuleDecisions(directPath, from, target)
      : undefined;
    const legacy = readContract(projectDir, block, from);
    const priorTarget = readContract(projectDir, block, previous);
    const automatic = new Map<string, string>();
    if (!direct) {
      const diff = createMigrationDiff(
        state,
        block,
        from,
        state.config.currentMigrationVersion,
      );
      for (const candidate of diff.summary.renameCandidates) {
        if (candidate.autoApply) automatic.set(candidate.currentPath, candidate.legacyPath);
      }
    }
    const context: Comparison = {
      legacy,
      previous: priorTarget,
      current: {
        manifest: block.currentManifest,
        metadata: block.currentBlockJson,
      },
      earlier,
      direct,
      automatic,
    };
    for (const kind of ['renameMap', 'transforms'] as const) {
      for (const entry of earlier[kind].values()) {
        preview.decisions.push(classify(kind, entry, context));
      }
    }
    // A rename and its transform describe one decision. Never copy half
    // if the other half needs a review or conflicts with the destination.
    for (const item of preview.decisions) {
      if (item.status !== 'candidate') continue;
      if (preview.decisions.some((peer) =>
        peer.target === item.target && peer.status === 'review')) {
        item.status = 'review';
        item.reason = 'Review the paired rename and transform together.';
        delete item.entry;
      }
    }
    const update = updates && direct
      ? planRuleUpdate(state, block, preview, direct)
      : undefined;
    if (update) updates?.push(update);
    if (!update && direct?.unresolved) {
      preview.notes.push(
        'Review remaining TODOs and unresolved entries in the new rule.',
      );
    }
    if (earlier.innerBlocks) preview.notes.push('Review migrateInnerBlocks() separately.');
    if (!preview.decisions.length) preview.notes.push('No active renameMap or transforms entries.');
  } catch (error) {
    preview.decisions = [];
    preview.notes.push(
      `Manual review needed. ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  return preview;
}

export function previewMigrationReuse(
  projectDir: string,
  flags: ParsedMigrationArgs['flags'],
  renderLine: RenderLine,
): ReusePreview {
  if (flags.force || flags.currentMigrationVersion || flags.migrationVersion ||
    flags.iterations || flags.seed || flags.all === Boolean(flags.fromMigrationVersion)) {
    throw new Error(
      'Select --all or --from-migration-version <label> with migrate preview-reuse. Force and release options are unsupported.',
    );
  }
  const state = loadMigrationProject(projectDir, { allowSyncTypes: false });
  const current = state.config.currentMigrationVersion;
  const target = flags.toMigrationVersion && flags.toMigrationVersion !== 'current'
    ? flags.toMigrationVersion
    : current;
  assertMigrationVersionLabel(target, 'target migration version');
  if (flags.apply && target !== current) {
    throw new Error(
      'Apply only to the current version (' + current + ') after scaffolding.',
    );
  }
  if (compareMigrationVersionLabels(target, current) < 0) {
    throw new Error(
      `Preview the current version (${current}) or a newer label using the synced source files.`,
    );
  }
  const previous = [...state.config.supportedMigrationVersions, current]
    .filter((version) => compareMigrationVersionLabels(version, target) < 0)
    .sort(compareMigrationVersionLabels).pop();
  const previews: RulePreview[] = [];
  const updates: RuleUpdate[] | undefined = flags.apply ? [] : undefined;
  for (const from of resolveLegacyVersions(state, flags)) {
    if (!previous || compareMigrationVersionLabels(from, previous) >= 0) continue;
    for (const block of state.blocks) {
      if (isSnapshotOptionalForBlockVersion(state, block, from)) continue;
      previews.push(previewRule(state, block, from, previous, target, updates));
    }
  }
  if (updates) writeRuleUpdates(state.projectDir, updates);
  renderLine(
    `Direct migration decisions for ${target} using the synced project files`,
  );
  if (!previews.length) renderLine('No earlier direct rules to compare for this selection.');
  for (const preview of previews) {
    renderLine(`${preview.block}  ${preview.fromVersion} -> ${target}`);
    renderLine(`  Earlier: ${preview.previousRule}`);
    renderLine(`  Target:  ${preview.targetRule}`);
    for (const item of preview.decisions) {
      renderLine(
        `  ${item.status.toUpperCase()} ${item.kind}[${JSON.stringify(item.target)}] (line ${item.line}): ${item.reason}`,
      );
      if (item.entry) renderLine(`    ${item.entry},`);
    }
    for (const note of preview.notes) renderLine(`  NOTE ${note}`);
  }
  renderLine(
    updates
      ? `Updated ${updates.length} rule file(s). No rules were executed. Review fixtures and run migrate verify --all.`
      : 'Preview only. No rules were run or files written. Review each direct rule and test saved values with migrate verify --all.',
  );
  return { targetVersion: target, previews };
}
