import fs from 'node:fs';
import path from 'node:path';

import { MIGRATION_TODO_PREFIX } from './migration-constants.js';
import { migrationReview } from './migration-review.js';
import {
  createMigrationRiskSummary,
  formatMigrationRiskSummary,
} from './migration-risk.js';
import { normalizeImportPath } from './migration-render-support.js';
import { renderObjectKey } from './migration-utils.js';
import { quoteTypeScriptString } from '../shared/ts-string-literals.js';
import type {
  MigrationDiff,
  MigrationRuleFileInput,
} from './migration-types.js';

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
    suggestedRenameCandidates.length === 0
  ) {
    lines.push('export const renameMap: RenameMap = {};');
  } else {
    lines.push('export const renameMap: RenameMap = {');
    for (const candidate of activeRenameCandidates) {
      lines.push(
        `  ${renderObjectKey(candidate.currentPath)}: ${quoteTypeScriptString(candidate.legacyPath)},`,
      );
    }
    for (const candidate of suggestedRenameCandidates) {
      lines.push(
        `  // ${renderObjectKey(candidate.currentPath)}: ${quoteTypeScriptString(candidate.legacyPath)},`,
      );
    }
    lines.push('};');
  }
  lines.push('');
  if (diff.summary.transformSuggestions.length === 0) {
    lines.push('export const transforms: TransformMap = {};');
  } else {
    lines.push('export const transforms: TransformMap = {');
    for (const suggestion of diff.summary.transformSuggestions) {
      lines.push(
        `  // ${renderObjectKey(suggestion.currentPath)}: (legacyValue, legacyInput) => {`,
      );
      for (const bodyLine of suggestion.bodyLines) {
        lines.push(`  ${bodyLine}`);
      }
      lines.push('  // },');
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
    ...suggestedRenameCandidates.map(
      (candidate) =>
        `${candidate.currentPath}: rename candidate from ${candidate.legacyPath}`,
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
  lines.push(
    `export function migrate(input: Record<string, unknown>): ${resolvedCurrentTypeName} {`,
  );
  lines.push('  return {');

  for (const key of Object.keys(currentAttributes)) {
    for (const manualItem of diff.summary.manualItems.filter(
      (item) =>
        !convertedPaths.has(item.path) &&
        (item.path === key || item.path.startsWith(`${key}.`)),
    )) {
      lines.push(
        `    // ${MIGRATION_TODO_PREFIX} ${manualItem.path}: ${manualItem.kind}${manualItem.detail ? ` (${manualItem.detail})` : ''}`,
      );
    }
    for (const renameCandidate of suggestedRenameCandidates.filter(
      (item) => item.currentPath === key || item.currentPath.startsWith(`${key}.`),
    )) {
      lines.push(
        `    // ${MIGRATION_TODO_PREFIX} consider renameMap[${quoteTypeScriptString(renameCandidate.currentPath)}] = ${quoteTypeScriptString(renameCandidate.legacyPath)}`,
      );
    }
    for (const suggestion of diff.summary.transformSuggestions.filter(
      (item) => item.currentPath === key || item.currentPath.startsWith(`${key}.`),
    )) {
      lines.push(
        `    // ${MIGRATION_TODO_PREFIX} review transforms[${quoteTypeScriptString(suggestion.currentPath)}]`,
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
    const valueType = CONVERSION_VALUE_TYPES[kind ?? ''] ?? 'string | number | boolean | null';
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
