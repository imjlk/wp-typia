import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createMigrationDiff } from './migration-diff.js';
import { renderMigrationRuleFile } from './migration-render-diff-rule.js';
import {
  readRuleDecisions,
  type RuleDecisions,
} from './migration-reuse-source.js';
import type { Decision, RulePreview } from './migration-reuse.js';
import type {
  MigrationProjectState,
  ResolvedMigrationBlockTarget,
} from './migration-types.js';

export interface RuleUpdate {
  file: string;
  before: string;
  after: string;
  entries: Decision[];
}

export function checkRuleFile(root: string, file: string): fs.Stats {
  const relative = path.relative(root, file);
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.nlink !== 1 || path.isAbsolute(relative) ||
    relative.split(path.sep)[0] === '..' ||
    fs.realpathSync(file) !== path.join(fs.realpathSync(root), relative)) {
    throw new Error(
      'Expected an unlinked rule file inside the project: ' + relative,
    );
  }
  return stat;
}

// Re-render only an untouched scaffold. Handwritten comments, review
// markers and unresolved entries in an edited rule belong to its author.
function cleanScaffold(
  state: MigrationProjectState,
  block: ResolvedMigrationBlockTarget,
  file: string,
  from: string,
  direct: RuleDecisions,
  entries: Decision[],
): RuleDecisions {
  if (!direct.unresolved) return direct;
  const target = state.config.currentMigrationVersion;
  const diff = createMigrationDiff(state, block, from, target);
  const render = () => renderMigrationRuleFile({
    block,
    currentAttributes: block.currentManifest.attributes ?? {},
    currentTypeName: block.currentManifest.sourceType,
    diff,
    fromVersion: from,
    projectDir: state.projectDir,
    rulePath: file,
    targetVersion: target,
  });
  if (render() !== direct.text.replace(/\r\n/gu, '\n')) return direct;

  const copied = (kind: Decision['kind'], key: string) =>
    entries.some((entry) => entry.kind === kind && entry.target === key);
  const summary = diff.summary;
  summary.renameCandidates = summary.renameCandidates.filter(
    (item) => item.autoApply || !copied('renameMap', item.currentPath),
  );
  summary.transformSuggestions = summary.transformSuggestions.filter(
    (item) => !copied('transforms', item.currentPath),
  );
  summary.manualItems = summary.manualItems.filter(
    (item) => item.kind !== 'type-change' || !copied('transforms', item.path),
  );
  const text = direct.text.includes('\r\n')
    ? render().replace(/\n/gu, '\r\n')
    : render();
  return readRuleDecisions(file, from, target, text);
}

export function planRuleUpdate(
  state: MigrationProjectState,
  block: ResolvedMigrationBlockTarget,
  preview: RulePreview,
  direct: RuleDecisions,
): RuleUpdate | undefined {
  const entries = preview.decisions.filter(
    (item) => item.status === 'candidate',
  );
  if (!entries.length) return;
  const file = path.resolve(state.projectDir, preview.targetRule);
  const from = preview.fromVersion;
  const base = cleanScaffold(state, block, file, from, direct, entries);
  let text = base.text;
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  // Use AST offsets, in reverse source order. Never parse braces in comments
  // or replace existing object properties, even when the maps are reversed.
  const kinds: Decision['kind'][] = ['renameMap', 'transforms'];
  for (const kind of kinds.sort(
    (a, b) => base.insertion[b] - base.insertion[a],
  )) {
    const additions = entries.filter((item) => item.kind === kind);
    if (!additions.length) continue;
    const index = base.insertion[kind];
    const tail = text.slice(index);
    const lines = additions.map((item) =>
      '  ' + item.entry!.replace(/\r?\n/gu, newline) + ',',
    );
    text = text.slice(0, index) + newline + lines.join(newline) +
      (tail.startsWith(newline) ? '' : newline) + tail;
  }
  const parsed = readRuleDecisions(
    file,
    from,
    state.config.currentMigrationVersion,
    text,
  );
  for (const item of entries) {
    if (!parsed[item.kind].has(item.target)) throw new Error('Cannot insert ' + item.target);
  }
  if (parsed.unresolved) preview.notes.push('Review the remaining TODOs and unresolved entries.');
  return { file, before: direct.text, after: text, entries };
}

export function writeRuleUpdates(root: string, updates: RuleUpdate[]) {
  const seen = new Set<string>();
  for (const { file, before } of updates) {
    checkRuleFile(root, file);
    if (seen.has(file) || fs.readFileSync(file, 'utf8') !== before) {
      throw new Error(
        'Rule changed or selected twice. Preview again: ' + path.relative(root, file),
      );
    }
    seen.add(file);
  }
  for (const { file, before, after, entries } of updates) {
    const temp = file + '.' + randomUUID() + '.tmp';
    const stat = checkRuleFile(root, file);
    const fd = fs.openSync(temp, 'wx', stat.mode & 0o777);
    try {
      try {
        fs.writeFileSync(fd, after);
      } finally {
        fs.closeSync(fd);
      }
      if (fs.readFileSync(file, 'utf8') !== before) {
        throw new Error(
          'Rule changed. Preview again: ' + path.relative(root, file),
        );
      }
      fs.renameSync(temp, file);
    } finally {
      fs.rmSync(temp, { force: true });
    }
    for (const item of entries) {
      item.status = 'applied';
      item.reason = 'Copied into the current direct rule. Verify the saved values.';
    }
  }
}
