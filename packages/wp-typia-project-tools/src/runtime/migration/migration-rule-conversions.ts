import ts from '@typescript/typescript6';
import { getPropertyNameText } from '../shared/ts-property-names.js';
import { isPlainObject } from '../shared/object-utils.js';
import {
  acceptsManifestValue,
  classifyConversion,
  getConversionAttribute,
  isMigrationConversionKind,
} from './migration-diff-conversion.js';
import { hasStricterConstraints } from './migration-diff-rename.js';
import type {
  JsonValue,
  ManifestDocument,
  MigrationConversionKind,
  MigrationConversionPlan,
  MigrationDiff,
  MigrationFixtureDocument,
  ResolvedMigrationBlockTarget,
  RuleMetadata,
} from './migration-types.js';

export interface RuleConversionEntry {
  kind: MigrationConversionKind | string;
  map?: Record<string, JsonValue>;
}

export interface RuleConversions {
  entries: Record<string, RuleConversionEntry>;
  /** Set when the export exists but is not a plain data literal. */
  error?: string;
}

function readLiteral(node: ts.Expression): JsonValue {
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node)) return readLiteral(node.expression);
  if (ts.isStringLiteral(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (ts.isPrefixUnaryExpression(node) &&
    node.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(node.operand)) {
    return -Number(node.operand.text);
  }
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (node.kind === ts.SyntaxKind.NullKeyword) return null;
  if (ts.isArrayLiteralExpression(node)) return node.elements.map(readLiteral);
  if (ts.isObjectLiteralExpression(node)) {
    const fields = new Map<string, JsonValue>();
    for (const field of node.properties) {
      if (!ts.isPropertyAssignment(field)) {
        throw new Error('Use plain property assignments');
      }
      const key = getPropertyNameText(field.name);
      if (key === null || key === '__proto__' || fields.has(key)) {
        throw new Error(
          `Unsupported or duplicate property ${field.name.getText()}`,
        );
      }
      fields.set(key, readLiteral(field.initializer));
    }
    return Object.fromEntries(fields);
  }
  throw new Error(`Use plain data instead of ${node.getText()}`);
}

/** Inspect the entire initializer without importing or executing rule code. */
export function readRuleConversions(source: string): RuleConversions | null {
  if (!source.includes('conversions')) return null;
  const file = ts.createSourceFile(
    'rule.ts',
    source,
    ts.ScriptTarget.Latest,
    true,
  ) as
    ts.SourceFile & { parseDiagnostics?: readonly ts.Diagnostic[] };
  const declarations = file.statements.filter(ts.isVariableStatement)
    .filter((statement) => statement.modifiers?.some(
      (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword,
    ))
    .flatMap((statement) => [...statement.declarationList.declarations])
    .filter(({ name }) => ts.isIdentifier(name) && name.text === 'conversions');
  if (!declarations.length) return null;
  try {
    const declaration = declarations[0]!;
    if (file.parseDiagnostics?.length || declarations.length !== 1 ||
      !(declaration.parent.flags &
        ts.NodeFlags.Const) || !declaration.initializer) {
      throw new Error(
        'Expected one valid export const conversions declaration',
      );
    }
    const value = readLiteral(declaration.initializer);
    if (!isPlainObject(value)) throw new Error('Expected an object literal');
    const entries: Record<string, RuleConversionEntry> = {};
    for (const [path, entry] of Object.entries(value)) {
      if (!isPlainObject(entry) || typeof entry.kind !== 'string') {
        throw new Error(`conversions[${JSON.stringify(path)}] needs a kind`);
      }
      entries[path] = {
        kind: entry.kind,
        ...(isPlainObject(entry.map) ? { map: entry.map } : {}),
      };
    }
    return { entries };
  } catch (error) {
    return {
      entries: {},
      error: `conversions must be plain data: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

export function declaresConversions(source: string): boolean {
  return readRuleConversions(source) !== null;
}

export interface RuleConversionReport {
  /** Missing or unused approvedLossy reasons. Strict checks fail on these. */
  approvals: string[];
  problems: string[];
}

/** Match resolveTracked: a child rename overrides a parent rename. */
export function conversionSourcePath(
  path: string,
  renames: RuleMetadata['renameMap'],
): string {
  let prefix = path;
  while (prefix) {
    const match = renames.find(({ currentPath }) => currentPath === prefix);
    if (match) return match.legacyPath + path.slice(prefix.length);
    const separator = prefix.lastIndexOf('.');
    if (separator < 0) break;
    prefix = prefix.slice(0, separator);
  }
  return path;
}

export function resolveConversionPlan(
  currentPath: string,
  legacyManifest: ManifestDocument,
  currentManifest: ManifestDocument,
  metadata: Pick<RuleMetadata, 'renameMap' | 'transforms'>,
  requestedKind?: string,
): MigrationConversionPlan | null {
  if (metadata.transforms.includes(currentPath)) return null;
  const legacyPath = conversionSourcePath(currentPath, metadata.renameMap);
  const legacy = getConversionAttribute(
    legacyManifest.attributes ?? {},
    legacyPath,
  );
  const current = getConversionAttribute(
    currentManifest.attributes ?? {},
    currentPath,
  );
  if (!legacy || !current) return null;
  if (!requestedKind && legacy.ts.kind === current.ts.kind &&
    !hasStricterConstraints(legacy, current)) return null;
  const plan = classifyConversion(legacy, current, requestedKind);
  return plan ? { ...plan, currentPath, legacyPath } : null;
}

/** The same required decisions drive doctor and the editor lint index. */
export function requiredConversionPlans(
  diff: MigrationDiff,
  legacy: ManifestDocument,
  current: ManifestDocument,
  metadata: Pick<RuleMetadata, 'renameMap' | 'transforms'>,
): MigrationConversionPlan[] {
  const paths = new Set([
    ...(diff.summary.conversions ?? []).map((item) => item.currentPath),
    ...metadata.renameMap.map((item) => item.currentPath),
  ]);
  return [...paths].flatMap((path) => {
    const plan = resolveConversionPlan(path, legacy, current, metadata);
    return plan ? [plan] : [];
  });
}

/**
 * Recompute plans for the literal rule after any user edits. Diff suggestions
 * alone cannot identify which source or operation the rule will use.
 */
export function activeConversionPlans(
  conversions: RuleConversions | null,
  legacy: ManifestDocument,
  current: ManifestDocument,
  metadata: Pick<RuleMetadata, 'renameMap' | 'transforms'>,
): MigrationConversionPlan[] {
  return Object.entries(conversions?.entries ?? {}).flatMap(([path, spec]) => {
    const plan = resolveConversionPlan(
      path,
      legacy,
      current,
      metadata,
      spec.kind,
    );
    return plan && plan.kind === spec.kind ? [plan] : [];
  });
}

/**
 * Checks the `conversions` of one migration edge against both manifests and
 * the edge fixture.
 *
 * Every conversion the diff needs must exist unless a hand-written transform
 * with the same key replaces it. Value maps must cover each legacy value the
 * current type rejects, with no `null` left and only values the current
 * type accepts. Lossy conversions need an `approvedLossy` reason.
 */
export function inspectRuleConversions({
  block,
  conversions,
  diff,
  fixture,
  legacyManifest,
  metadata,
}: {
  block: ResolvedMigrationBlockTarget;
  conversions: RuleConversions | null;
  diff: MigrationDiff;
  fixture: MigrationFixtureDocument;
  legacyManifest: ManifestDocument;
  metadata: Pick<RuleMetadata, 'renameMap' | 'transforms'>;
}): RuleConversionReport {
  const problems: string[] = [];
  const approvals: string[] = [];
  if (conversions?.error) {
    return { approvals, problems: [conversions.error + '.'] };
  }
  const entries = conversions?.entries ?? {};
  const transforms = new Set(metadata.transforms);
  const currentAttributes = block.currentManifest.attributes ?? {};
  const legacyAttributes = legacyManifest.attributes ?? {};

  for (const plan of requiredConversionPlans(
    diff,
    legacyManifest,
    block.currentManifest,
    metadata,
  )) {
    const path = plan.currentPath;
    if (Object.prototype.hasOwnProperty.call(entries, path)) continue;
    // Preserve the non-strict upgrade path for older reviewed rules.
    const diagnostics = plan.safety === 'lossy' ? approvals : problems;
    diagnostics.push(
      `Add conversions[${JSON.stringify(path)}] (${plan.kind}) or a transform for it.`,
    );
  }

  const approved = isPlainObject(fixture.approvedLossy)
    ? fixture.approvedLossy
    : {};
  if (
    fixture.approvedLossy !== undefined &&
    !isPlainObject(fixture.approvedLossy)
  ) {
    problems.push('approvedLossy must map conversion paths to reasons.');
  }
  const lossyPaths = new Set<string>();

  for (const [path, entry] of Object.entries(entries)) {
    const label = `conversions[${JSON.stringify(path)}]`;
    if (!isMigrationConversionKind(entry.kind)) {
      problems.push(
        `${label} has an unknown kind ${JSON.stringify(entry.kind)}.`,
      );
      continue;
    }
    if (transforms.has(path)) continue;
    const current = getConversionAttribute(currentAttributes, path);
    const legacyPath = conversionSourcePath(path, metadata.renameMap);
    if (!current || !getConversionAttribute(legacyAttributes, legacyPath)) {
      problems.push(
        `${label} needs a saved and current object path. For array items or union branches use a transform with an expected-value fixture.`,
      );
      continue;
    }
    const plan = resolveConversionPlan(
      path,
      legacyManifest,
      block.currentManifest,
      metadata,
      entry.kind,
    );
    if (!plan || plan.kind !== entry.kind) {
      const suggestion = plan
        ? `use ${plan.kind} or a transform`
        : 'use a transform';
      problems.push(
        `${label} (${entry.kind}) cannot convert ${JSON.stringify(legacyPath)} to ${JSON.stringify(path)}. Please ${suggestion}.`,
      );
      continue;
    }
    if (plan.safety === 'lossy') {
      lossyPaths.add(path);
      const reason = approved[path];
      if (typeof reason !== 'string' || !reason.trim()) {
        approvals.push(
          `Record why ${entry.kind} may lose saved ${JSON.stringify(legacyPath)} values in approvedLossy[${JSON.stringify(path)}], or write a transform.` +
            (entry.kind === 'numberFromString'
              ? ' Integers outside the safe range require a custom transform with an expected-value fixture.'
              : ''),
        );
      }
    }
    if (entry.kind !== 'valueMap') continue;
    if (!entry.map) {
      problems.push(`${label} needs a map object.`);
      continue;
    }
    const members = plan.legacyMembers ?? [];
    for (const member of members) {
      if (
        !Object.prototype.hasOwnProperty.call(entry.map, String(member)) &&
        !acceptsManifestValue(current, member)
      ) {
        problems.push(
          `${label}.map has no value for saved ${JSON.stringify(member)}, which the current type rejects.`,
        );
      }
    }
    for (const [key, value] of Object.entries(entry.map)) {
      if (
        members.length > 0 &&
        !members.some((member) => String(member) === key)
      ) {
        problems.push(
          `${label}.map[${JSON.stringify(key)}] is not a saved ${legacyPath} value.`,
        );
      } else if (value === null) {
        problems.push(`Fill ${label}.map[${JSON.stringify(key)}].`);
      } else if (!acceptsManifestValue(current, value)) {
        problems.push(
          `${label}.map[${JSON.stringify(key)}] = ${JSON.stringify(value)} does not satisfy the current ${path} type.`,
        );
      }
    }
  }

  for (const key of Object.keys(approved)) {
    if (!lossyPaths.has(key)) {
      approvals.push(
        `Remove the unused approvedLossy entry for ${JSON.stringify(key)}.`,
      );
    }
  }
  return { approvals, problems };
}
