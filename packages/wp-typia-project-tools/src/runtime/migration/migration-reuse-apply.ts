import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getOptionalNodeErrorCode } from '../shared/fs-async.js';
import { renderTypeScriptValue } from '../shared/ts-string-literals.js';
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
  // Resolve offsets only after cleaning a pristine scaffold. Apply all edits
  // from right to left so an inserted rename cannot move a map slot.
  const edits: Array<{ start: number; end: number; value: string }> = [];
  for (const item of entries) {
    if (item.kind !== 'conversions') continue;
    const holes = base.holes.get(item.target);
    for (const [key, value] of Object.entries(item.values ?? {})) {
      const start = holes?.get(key);
      if (start === undefined || text.slice(start, start + 4) !== 'null') {
        throw new Error('Review the edited value map for ' + item.target);
      }
      edits.push({
        start,
        end: start + 4,
        value: renderTypeScriptValue(value),
      });
    }
  }
  for (const kind of ['renameMap', 'transforms'] as const) {
    const additions = entries.filter((item) => item.kind === kind);
    if (!additions.length) continue;
    const start = base.insertion[kind];
    const lines = additions.map((item) =>
      '  ' + item.entry!.replace(/\r?\n/gu, newline) + ',',
    );
    edits.push({
      start,
      end: start,
      value: newline + lines.join(newline) + (text.startsWith(newline, start) ? '' : newline),
    });
  }
  for (const { start, end, value } of edits.sort((a, b) => b.start - a.start)) {
    text = text.slice(0, start) + value + text.slice(end);
  }
  const parsed = readRuleDecisions(
    file,
    from,
    state.config.currentMigrationVersion,
    text,
  );
  for (const item of entries) {
    if (!parsed[item.kind].has(item.target))
      throw new Error('Cannot insert ' + item.target);
    if (item.kind === 'conversions' && parsed.holes.get(item.target)?.size) {
      throw new Error('Unfilled conversion left for ' + item.target);
    }
  }
  if (entries.some((item) => item.kind === 'conversions')) {
    preview.notes.push(
      'Review the new edge fixture with migrate upgrade-rules --all. Approvals are not copied.',
    );
  }
  if (parsed.unresolved)
    preview.notes.push('Review the remaining TODOs and unresolved entries.');
  return { file, before: direct.text, after: text, entries };
}

// Reserve every target before publishing the first change. Linking the staged
// file also tests support for an exclusive install before moving any rule.
function reserveRule(root: string, { file, after }: RuleUpdate): string {
  const stat = checkRuleFile(root, file);
  const lock = file + '.wp-typia-reuse.lock';
  const temp = file + '.' + randomUUID() + '.tmp';
  const fd = fs.openSync(temp, 'wx', stat.mode & 0o777);
  try {
    try {
      fs.writeFileSync(fd, after);
    } finally {
      fs.closeSync(fd);
    }
    fs.linkSync(temp, lock);
  } catch (error) {
    const code = getOptionalNodeErrorCode(error);
    if (code === 'EEXIST') {
      throw new Error(
        'Rule already in use. Check ' + path.relative(root, lock),
        { cause: error },
      );
    }
    if (code === 'ENOTSUP' || code === 'EPERM' || code === 'EOPNOTSUPP') {
      throw new Error(
        'Cannot reserve ' + path.relative(root, file) + '. Check write access and hard link support, or copy the preview by hand.',
        { cause: error },
      );
    }
    throw error;
  } finally {
    fs.unlinkSync(temp);
  }
  return lock;
}

// Editors do not share the CLI lock. Validate the file we actually moved,
// then install the new rule only if no other writer has reclaimed its name.
function publishRule(
  root: string,
  { file, before, after }: RuleUpdate,
  lock: string,
) {
  const original = file + '.' + randomUUID() + '.original';
  const changed = 'Rule changed. Preview again: ' + path.relative(root, file);
  const retained = changed +
    '. Review the original at ' +
    path.relative(root, original);
  checkRuleFile(root, file);
  fs.renameSync(file, original);
  try {
    checkRuleFile(root, original);
    if (fs.readFileSync(original, 'utf8') !== before) throw new Error(changed);
    fs.linkSync(lock, file);
  } catch (error) {
    try {
      // Restoration must also leave a competing save alone.
      fs.linkSync(original, file);
    } catch {
      throw new Error(retained, { cause: error });
    }
    fs.unlinkSync(original);
    throw error;
  }
  if (
    fs.readFileSync(original, 'utf8') !== before ||
    fs.readFileSync(file, 'utf8') !== after
  ) {
    throw new Error(retained);
  }
  fs.unlinkSync(original);
}

export function writeRuleUpdates(root: string, updates: RuleUpdate[]) {
  const locks = new Map<string, string>();
  try {
    for (const update of updates) {
      const { file, before } = update;
      if (locks.has(file))
        throw new Error('Rule selected twice: ' + path.relative(root, file));
      locks.set(file, reserveRule(root, update));
      if (fs.readFileSync(file, 'utf8') !== before) {
        throw new Error(
          'Rule changed. Preview again: ' + path.relative(root, file),
        );
      }
    }
    for (const update of updates) {
      publishRule(root, update, locks.get(update.file)!);
      for (const item of update.entries) {
        item.status = 'applied';
        item.reason =
          'Copied into the current direct rule. Verify the saved values.';
      }
    }
  } finally {
    for (const lock of locks.values()) fs.unlinkSync(lock);
  }
}
