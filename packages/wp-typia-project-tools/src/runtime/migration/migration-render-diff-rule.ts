import fs from 'node:fs';
import path from 'node:path';

import { MIGRATION_TODO_PREFIX } from './migration-constants.js';
import { migrationReview } from './migration-review.js';
import {
  createMigrationRiskSummary,
  formatMigrationRiskSummary,
} from './migration-risk.js';
import { normalizeImportPath } from './migration-render-support.js';
import {
  getArrayItemRoot,
  isArrayItemPath,
  renderObjectKey,
} from './migration-utils.js';
import {
  quoteTypeScriptString,
  TYPESCRIPT_PRINT_WIDTH,
} from '../shared/ts-string-literals.js';
import type {
  MigrationDiff,
  MigrationRuleFileInput,
  RenameCandidate,
  TransformSuggestion,
} from './migration-types.js';

/** A rename or transform suggestion for a field inside array items. */
interface ArrayItemSuggestion {
  currentPath: string;
  detail: string;
  legacyPath: string | null;
}

/**
 * The attribute whose transform can map an array item field: the array for
 * `rows[].title`, or the attribute itself when only the legacy path sits in
 * an array.
 */
function getArrayItemTransformKey(currentPath: string): string {
  return isArrayItemPath(currentPath)
    ? getArrayItemRoot(currentPath)
    : currentPath;
}

/**
 * Groups the suggestions that renameMap and item-path transforms cannot
 * express, by the attribute whose transform has to map them.
 */
function collectArrayItemSuggestions(
  renameCandidates: RenameCandidate[],
  transformSuggestions: TransformSuggestion[],
): Map<string, ArrayItemSuggestion[]> {
  const groups = new Map<string, ArrayItemSuggestion[]>();
  const add = (entry: ArrayItemSuggestion) => {
    const key = getArrayItemTransformKey(entry.currentPath);
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  };
  for (const candidate of renameCandidates) {
    if (
      isArrayItemPath(candidate.currentPath) ||
      isArrayItemPath(candidate.legacyPath)
    ) {
      add({
        currentPath: candidate.currentPath,
        detail: 'rename candidate',
        legacyPath: candidate.legacyPath,
      });
    }
  }
  for (const suggestion of transformSuggestions) {
    // The rename line already maps the same pair.
    const renamed = renameCandidates.some(
      (candidate) =>
        candidate.currentPath === suggestion.currentPath &&
        candidate.legacyPath === suggestion.legacyPath,
    );
    if (isArrayItemPath(suggestion.currentPath) && !renamed) {
      add({
        currentPath: suggestion.currentPath,
        detail: suggestion.reason,
        legacyPath: suggestion.legacyPath,
      });
    }
  }
  return groups;
}

/** `title` for `rows[].title`, or null when the field is nested deeper. */
function getDirectItemField(attributePath: string): string | null {
  const field = attributePath.slice(attributePath.indexOf('[]') + 3);
  return attributePath.includes('[].') && /^[^.[\]]+$/u.test(field)
    ? field
    : null;
}

function renderPropertyRead(objectName: string, key: string): string {
  return /^[$A-Z_a-z][$\w]*$/u.test(key)
    ? `${objectName}.${key}`
    : `${objectName}[${quoteTypeScriptString(key)}]`;
}

/**
 * Renders a commented transform that maps saved array items to the current
 * item shape. renameMap and transforms keyed by `rows[].title` have no effect
 * at runtime, so the suggestion targets the array attribute.
 */
function renderArrayItemTransform(
  key: string,
  entries: ArrayItemSuggestion[],
): string[] {
  if (!entries.every((entry) => isArrayItemPath(entry.currentPath))) {
    return [
      `  // ${renderObjectKey(key)}: (legacyValue, legacyInput) => {`,
      ...entries.map(
        (entry) =>
          `  //   // ${entry.currentPath} <- ${entry.legacyPath ?? 'new field'}: ${entry.detail}. Read it from the saved array items.`,
      ),
      '  //   return legacyValue;',
      '  // },',
    ];
  }
  // `item` is a saved element of this array, so only a field from the same
  // array can be copied from it. Anything else comes from `legacyInput`.
  const readsItem = (entry: ArrayItemSuggestion) =>
    entry.legacyPath !== null &&
    isArrayItemPath(entry.legacyPath) &&
    getArrayItemRoot(entry.legacyPath) === key;
  const lines = [
    entries.every(readsItem)
      ? `  // ${renderObjectKey(key)}: (legacyValue) =>`
      : `  // ${renderObjectKey(key)}: (legacyValue, legacyInput) =>`,
    '  //   Array.isArray(legacyValue)',
    '  //     ? legacyValue.map((item: Record<string, unknown>) => ({',
    '  //         ...item,',
  ];
  for (const entry of entries) {
    const currentField = getDirectItemField(entry.currentPath);
    const legacyField = entry.legacyPath
      ? getDirectItemField(entry.legacyPath)
      : null;
    lines.push(
      entry.detail === 'rename candidate' &&
        currentField &&
        legacyField &&
        readsItem(entry)
        ? `  //         ${renderObjectKey(currentField)}: ${renderPropertyRead('item', legacyField)},`
        : `  //         // ${entry.currentPath} <- ${entry.legacyPath ?? 'new field'}: ${entry.detail}`,
    );
  }
  lines.push('  //       }))', '  //     : legacyValue,');
  return lines;
}

/** Whether a diff path belongs to a top-level attribute of the rule. */
function belongsToAttribute(attributePath: string, key: string): boolean {
  return (
    attributePath === key ||
    attributePath.startsWith(`${key}.`) ||
    attributePath.startsWith(`${key}[]`)
  );
}

export function formatDiffReport(
	diff: MigrationDiff,
	{ includeRiskSummary = true }: { includeRiskSummary?: boolean } = {},
): string {
  const lines = [
    `Migration diff: ${diff.fromVersion} -> ${diff.toVersion}`,
    `Current type: ${diff.currentTypeName}`,
    `Safe changes: ${diff.summary.auto}`,
    `Manual changes: ${diff.summary.manual}`,
  ];

  if (diff.summary.autoItems.length > 0) {
    lines.push('', 'Safe changes:');
    for (const item of diff.summary.autoItems) {
      lines.push(
        `  - ${item.path}: ${item.kind}${item.detail ? ` (${item.detail})` : ''}`,
      );
    }
  }

  if (diff.summary.manualItems.length > 0) {
    lines.push('', 'Manual review required:');
    for (const item of diff.summary.manualItems) {
      lines.push(
        `  - ${item.path}: ${item.kind}${item.detail ? ` (${item.detail})` : ''}`,
      );
    }
  }

  const droppedItems = diff.summary.autoItems.filter(
    (item) => item.kind === 'drop',
  );
  if (droppedItems.length > 0) {
    lines.push('', 'Values dropped on migration:');
    for (const item of droppedItems) {
      lines.push(
        `  - ${item.path}: saved values are lost unless renameMap or a transform reads them`,
      );
    }
  }

  if (diff.summary.renameCandidates.length > 0) {
    const autoApplied = diff.summary.renameCandidates.filter(
      (item) => item.autoApply,
    );
    const suggested = diff.summary.renameCandidates.filter(
      (item) => !item.autoApply && !item.informational,
    );

    if (autoApplied.length > 0) {
      lines.push('', 'Auto-applied renames:');
      for (const item of autoApplied) {
        lines.push(
          `  - ${item.currentPath} <- ${item.legacyPath} (${item.reason}, score ${item.score.toFixed(2)})`,
        );
      }
    }
    if (suggested.length > 0) {
      lines.push('', 'Suggested renames:');
      for (const item of suggested) {
        lines.push(
          `  - ${item.currentPath} <- ${item.legacyPath} (${item.reason}, score ${item.score.toFixed(2)})`,
        );
      }
    }
    const hints = diff.summary.renameCandidates.filter(
      (item) => item.informational,
    );
    if (hints.length > 0) {
      lines.push('', 'INFO Compatible types only (no rename proposed):');
      for (const item of hints) {
        lines.push(`  - ${item.currentPath} <- ${item.legacyPath}`);
      }
    }
  }

  if ((diff.summary.conversions?.length ?? 0) > 0) {
    lines.push('', 'Declarative conversions:');
    for (const item of diff.summary.conversions ?? []) {
      const action =
        item.safety === 'safe'
          ? 'applied automatically'
          : item.safety === 'mapping'
            ? 'fill the value map'
            : 'lossy: uncomment it and record approvedLossy, or write a transform';
      lines.push(
        `  - ${item.currentPath}${item.legacyPath === item.currentPath ? '' : ` <- ${item.legacyPath}`}: ${item.kind} (${item.detail}; ${action})`,
      );
    }
  }

  if (diff.summary.transformSuggestions.length > 0) {
    lines.push('', 'Suggested transforms:');
    for (const item of diff.summary.transformSuggestions) {
      lines.push(
        `  - ${item.currentPath}${item.legacyPath ? ` <- ${item.legacyPath}` : ''} (${item.reason})`,
      );
    }
  }

  const { questions } = migrationReview(diff);
  if (questions.length > 0) {
    lines.push('', 'Questions for the block author:');
    for (const question of questions) lines.push('  - ' + question.message);
  }

  if (includeRiskSummary) {
    lines.push(
      '',
      `Risk summary: ${formatMigrationRiskSummary(createMigrationRiskSummary(diff))}`,
    );
  }

  return lines.join('\n');
}

function readOptionalFile(filePath: string): string | undefined {
  return fs.existsSync(filePath)
    ? fs.readFileSync(filePath, 'utf8')
    : undefined;
}

export function renderMigrationRuleFile({
	block,
	currentAttributes,
	currentTypeName,
	diff,
	fromVersion,
	projectDir,
	rulePath,
	targetVersion,
}: MigrationRuleFileInput): string {
  const resolvedCurrentTypeName =
    typeof currentTypeName === 'string' && currentTypeName.length > 0
      ? currentTypeName
      : 'Record<string, unknown>';
  const hasNamedCurrentType =
    resolvedCurrentTypeName !== 'Record<string, unknown>';
  const activeRenameCandidates = diff.summary.renameCandidates.filter(
    (candidate) => candidate.autoApply,
  );
  const suggestedRenameCandidates = diff.summary.renameCandidates.filter(
    (candidate) => !candidate.autoApply && !candidate.informational,
  );
  // renameMap and transforms ignore paths inside array items, so suggestions
  // for `rows[].title` become a commented transform on `rows`.
  const pathRenameCandidates = suggestedRenameCandidates.filter(
    (candidate) =>
      !isArrayItemPath(candidate.currentPath) &&
      !isArrayItemPath(candidate.legacyPath),
  );
  const pathTransformSuggestions = diff.summary.transformSuggestions.filter(
    (suggestion) => !isArrayItemPath(suggestion.currentPath),
  );
  const arrayItemSuggestions = collectArrayItemSuggestions(
    suggestedRenameCandidates,
    diff.summary.transformSuggestions,
  );
  const conversions = diff.summary.conversions ?? [];
  const convertedPaths = new Set(
    conversions
      .filter((conversion) => conversion.safety !== 'lossy')
      .map((conversion) => conversion.currentPath),
  );
  const transformsName = conversions.length > 0
    ? 'activeTransforms'
    : 'transforms';
  const lines: string[] = [];
  const ruleDir = path.dirname(rulePath);
  const typesImport = normalizeImportPath(
    path.relative(ruleDir, path.join(projectDir, block.typesFile)),
    true,
  );
  const currentManifestImport = normalizeImportPath(
    path.relative(ruleDir, path.join(projectDir, block.manifestFile)),
  );
  const helpersImport = normalizeImportPath(
    path.relative(
      ruleDir,
      path.join(projectDir, 'src', 'migrations', 'helpers.ts'),
    ),
    true,
  );

  if (hasNamedCurrentType) {
    lines.push(
      `import type { ${resolvedCurrentTypeName} } from ${quoteTypeScriptString(typesImport)};`,
    );
  }
  lines.push('import type {');
  lines.push('  ManifestAttribute,');
  lines.push('  ManifestDocument,');
  lines.push("} from '@wp-typia/block-runtime/migration-types';");
  lines.push(
    "import { parseManifestDocument } from '@wp-typia/block-runtime/editor';",
  );
  lines.push(
    `import rawCurrentManifest from ${quoteTypeScriptString(currentManifestImport)} with { type: 'json' };`,
  );
  lines.push('import {');
  lines.push('  type RenameMap,');
  lines.push('  type TransformMap,');
  lines.push('  resolveMigrationAttribute,');
  lines.push(`} from ${quoteTypeScriptString(helpersImport)};`);
  if (conversions.length > 0) {
    const conversionsImport = normalizeImportPath(
      path.relative(
        ruleDir,
        path.join(
          projectDir,
          'src',
          'migrations',
          'generated',
          'conversions.ts',
        ),
      ),
      true,
    );
    lines.push('import {');
    lines.push('  type ConversionMap,');
    lines.push('  createConversionTransforms,');
    lines.push(`} from ${quoteTypeScriptString(conversionsImport)};`);
  }
  lines.push('');
  // A JSON import widens literal kinds to `string`, so parse it into the
  // typed manifest that resolveMigrationAttribute() accepts.
  lines.push('const currentAttributes: Record<string, ManifestAttribute> =');
  lines.push(
    '  parseManifestDocument<ManifestDocument>(rawCurrentManifest).attributes ?? {};',
  );
  lines.push('');
  lines.push(
    `export const fromVersion = ${quoteTypeScriptString(fromVersion)} as const;`,
  );
  lines.push(
    `export const toVersion = ${quoteTypeScriptString(targetVersion)} as const;`,
  );
  lines.push('');
  if (
    activeRenameCandidates.length === 0 &&
    pathRenameCandidates.length === 0
  ) {
    lines.push('export const renameMap: RenameMap = {};');
  } else {
    lines.push('export const renameMap: RenameMap = {');
    for (const candidate of activeRenameCandidates) {
      lines.push(
        `  ${renderObjectKey(candidate.currentPath)}: ${quoteTypeScriptString(candidate.legacyPath)},`,
      );
    }
    for (const candidate of pathRenameCandidates) {
      lines.push(
        `  // ${renderObjectKey(candidate.currentPath)}: ${quoteTypeScriptString(candidate.legacyPath)},`,
      );
    }
    lines.push('};');
  }
  lines.push('');
  // A removed union branch has no current path to rename or convert, so its
  // value can only be moved by a transform on the whole union. The helpers
  // look one up at every nested object and union path, but array items have
  // no path of their own.
  const unionTransformItems = diff.summary.manualItems.filter(
    (item) =>
      item.kind === 'union-branch-removal' &&
      !isArrayItemPath(item.path) &&
      !pathTransformSuggestions.some(
        (suggestion) => suggestion.currentPath === item.path,
      ),
  );
  if (
    pathTransformSuggestions.length === 0 &&
    arrayItemSuggestions.size === 0 &&
    unionTransformItems.length === 0
  ) {
    lines.push('export const transforms: TransformMap = {};');
  } else {
    lines.push('export const transforms: TransformMap = {');
    for (const suggestion of pathTransformSuggestions) {
      lines.push(
        `  // ${renderObjectKey(suggestion.currentPath)}: (legacyValue, legacyInput) => {`,
      );
      for (const bodyLine of suggestion.bodyLines) {
        lines.push(`  ${bodyLine}`);
      }
      lines.push('  // },');
    }
    for (const [key, entries] of arrayItemSuggestions) {
      lines.push(...renderArrayItemTransform(key, entries));
    }
    // Project helpers from earlier versions skip transforms on unions.
    for (const item of unionTransformItems) {
      lines.push(
        `  // ${renderObjectKey(item.path)}: (legacyValue, legacyInput) => {`,
        `  //   // ${item.kind}${item.detail ? ` (${item.detail})` : ''}: return the`,
        '  //   // saved value in a current branch, or undefined for the default.',
        '  //   // Needs src/migrations/helpers.ts from wp-typia 0.34 or later.',
        '  //   return legacyValue;',
        '  // },',
      );
    }
    lines.push('};');
  }
  lines.push('');
  if (conversions.length > 0) {
    lines.push(...renderConversionLines(conversions, currentAttributes));
    lines.push('');
  }
  // A type change that comes with a transform suggestion is one item.
  const manualPaths = new Set(
    diff.summary.manualItems.map((item) => item.path),
  );
  const unresolvedItems = [
    ...diff.summary.manualItems
      .filter((item) => !convertedPaths.has(item.path))
      .map((item) => {
      const suggestion = diff.summary.transformSuggestions.find(
        (candidate) => candidate.currentPath === item.path,
      );
      return `${item.path}: ${item.kind}${item.detail ? ` (${item.detail})` : ''}${
        suggestion ? '; transform suggested' : ''
      }`;
    }),
    ...suggestedRenameCandidates.map((candidate) =>
      pathRenameCandidates.includes(candidate)
        ? `${candidate.currentPath}: rename candidate from ${candidate.legacyPath}`
        : `${candidate.currentPath}: rename candidate from ${candidate.legacyPath} (map it in the ${getArrayItemTransformKey(candidate.currentPath)} transform)`,
    ),
    ...diff.summary.transformSuggestions
      .filter((suggestion) => !manualPaths.has(suggestion.currentPath))
      .map(
        (suggestion) =>
          `${suggestion.currentPath}: transform suggested from ${suggestion.legacyPath ?? suggestion.currentPath}`,
      ),
  ];
  const quotedUnresolvedItems = unresolvedItems.map((item) =>
    quoteTypeScriptString(item),
  );
  // Match the project formatter: one line when it fits in 80 columns.
  const singleLineUnresolved = `export const unresolved = [${quotedUnresolvedItems.join(', ')}] as const;`;
  if (singleLineUnresolved.length <= 80) {
    lines.push(singleLineUnresolved);
  } else {
    lines.push('export const unresolved = [');
    for (const item of quotedUnresolvedItems) {
      lines.push(`  ${item},`);
    }
    lines.push('] as const;');
  }
  lines.push('');
  const migrateSignature =
    `export function migrate(input: Record<string, unknown>): ${resolvedCurrentTypeName} {`;
  if (migrateSignature.length <= TYPESCRIPT_PRINT_WIDTH) {
    lines.push(migrateSignature);
  } else {
    lines.push(
      'export function migrate(',
      '  input: Record<string, unknown>,',
      `): ${resolvedCurrentTypeName} {`,
    );
  }
  lines.push('  return {');

  for (const key of Object.keys(currentAttributes)) {
    for (const manualItem of diff.summary.manualItems.filter(
      (item) =>
        !convertedPaths.has(item.path) && belongsToAttribute(item.path, key),
    )) {
      lines.push(
        `    // ${MIGRATION_TODO_PREFIX} ${manualItem.path}: ${manualItem.kind}${manualItem.detail ? ` (${manualItem.detail})` : ''}`,
      );
    }
    for (const renameCandidate of suggestedRenameCandidates.filter((item) =>
      belongsToAttribute(item.currentPath, key),
    )) {
      lines.push(
        pathRenameCandidates.includes(renameCandidate)
          ? `    // ${MIGRATION_TODO_PREFIX} consider renameMap[${quoteTypeScriptString(renameCandidate.currentPath)}] = ${quoteTypeScriptString(renameCandidate.legacyPath)}`
          : `    // ${MIGRATION_TODO_PREFIX} map ${renameCandidate.legacyPath} to ${renameCandidate.currentPath} in transforms[${quoteTypeScriptString(getArrayItemTransformKey(renameCandidate.currentPath))}]`,
      );
    }
    const reviewedTransforms = new Set<string>();
    for (const suggestion of diff.summary.transformSuggestions.filter((item) =>
      belongsToAttribute(item.currentPath, key),
    )) {
      const transformKey = getArrayItemTransformKey(suggestion.currentPath);
      // Array item suggestions share one transform, and a rename TODO
      // already points at it.
      if (
        reviewedTransforms.has(transformKey) ||
        (transformKey !== suggestion.currentPath &&
          suggestedRenameCandidates.some(
            (candidate) => candidate.currentPath === suggestion.currentPath,
          ))
      ) {
        continue;
      }
      reviewedTransforms.add(transformKey);
      lines.push(
        `    // ${MIGRATION_TODO_PREFIX} review transforms[${quoteTypeScriptString(transformKey)}]`,
      );
    }
    lines.push(`    ${key}: resolveMigrationAttribute(`);
    lines.push(`      currentAttributes.${key},`);
    lines.push(`      ${quoteTypeScriptString(key)},`);
    lines.push(`      ${quoteTypeScriptString(key)},`);
    lines.push('      input,');
    lines.push('      renameMap,');
    lines.push(`      ${transformsName},`);
    lines.push('    ),');
  }

  lines.push(`  } as ${resolvedCurrentTypeName};`);
  lines.push('}');

  // `migrate()` returns attributes only. A block that saves inner blocks can
  // also change them, through a function the generated deprecation calls.
  const saveSource = readOptionalFile(path.join(projectDir, block.saveFile));
  if (saveSource?.includes('InnerBlocks')) {
    lines.push(
      '',
      '// This block saves inner blocks, and `migrate()` returns attributes only.',
      '// To change the inner blocks too, export this function and import',
      "// `BlockInstance` from '@wp-typia/block-types/blocks/registration'. Then",
      '// run `wp-typia migrate scaffold --all` so the deprecation calls it.',
      '//',
      '// export function migrateInnerBlocks(',
      '//   innerBlocks: BlockInstance[],',
      '//   input: Record<string, unknown>,',
      '// ): BlockInstance[] {',
      '//   return innerBlocks;',
      '// }',
    );
  }
  return `${lines.join('\n')}\n`;
}

const CONVERSION_VALUE_TYPES: Record<string, string> = {
  boolean: 'boolean | null',
  number: 'number | null',
  string: 'string | null',
};

function renderConversionLines(
  conversions: NonNullable<MigrationDiff['summary']['conversions']>,
  currentAttributes: MigrationRuleFileInput['currentAttributes'],
): string[] {
  const lines = [
    '// Generated from both manifests. Fill each null in a value map, and record',
    '// lossy conversions in the fixture approvedLossy. A transform with the same',
    '// key replaces its conversion.',
    'export const conversions: ConversionMap = {',
  ];
  for (const conversion of conversions) {
    const key = renderObjectKey(conversion.currentPath);
    if (conversion.safety === 'lossy') {
      lines.push(
        `  // Lossy: ${conversion.detail}. To use it, uncomment it, record`,
        `  // approvedLossy[${quoteTypeScriptString(conversion.currentPath)}] in the fixture and resolve its TODO.`,
        `  // ${key}: { kind: ${quoteTypeScriptString(conversion.kind)} },`,
      );
      continue;
    }
    if (conversion.kind !== 'valueMap') {
      lines.push(
        `  ${key}: { kind: ${quoteTypeScriptString(conversion.kind)} },`,
      );
      continue;
    }
    const members = conversion.requiredMembers ?? [];
    const kind = getAttributeKind(currentAttributes, conversion.currentPath);
    const valueType = CONVERSION_VALUE_TYPES[kind ??
      ''] ??
      'string | number | boolean | null';
    lines.push(`  ${key}: {`);
    lines.push("    kind: 'valueMap',");
    lines.push('    map: {');
    for (const member of members) {
      lines.push(`      ${renderObjectKey(String(member))}: null,`);
    }
    const memberType = members
      .map((member) =>
        typeof member === 'number' ? String(member) : quoteTypeScriptString(member),
      )
      .join(' | ');
    const closing = `    } satisfies Record<${memberType}, ${valueType}>,`;
    if (closing.length <= 80) {
      lines.push(closing);
    } else {
      // Keep the compile-time key check when the clause is too long.
      lines.push('    } satisfies Record<');
      for (const member of members) {
        const literal =
          typeof member === 'number'
            ? String(member)
            : quoteTypeScriptString(member);
        lines.push(`      | ${literal}`);
      }
      lines[lines.length - 1] += ',';
      lines.push(`      ${valueType}`);
      lines.push('    >,');
    }
    lines.push('  },');
  }
  lines.push('};');
  lines.push('');
  lines.push('const activeTransforms: TransformMap = {');
  lines.push(
    '  ...createConversionTransforms(conversions, currentAttributes),',
  );
  lines.push('  ...transforms,');
  lines.push('};');
  return lines;
}

function getAttributeKind(
  attributes: MigrationRuleFileInput['currentAttributes'],
  attributePath: string,
): string | null {
  const [root, ...rest] = attributePath.split('.');
  let attribute = root ? attributes[root] : undefined;
  for (const segment of rest) {
    attribute = attribute?.ts.properties?.[segment];
  }
  return attribute?.ts.kind ?? null;
}
