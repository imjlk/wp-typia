import fs from 'node:fs';
import path from 'node:path';

import { ROOT_PHP_MIGRATION_REGISTRY } from './migration-constants.js';
import { createMigrationDiff } from './migration-diff.js';
import { createMigrationFuzzPlan } from './migration-fuzz-plan.js';
import {
  discoverMigrationEntries,
  getGeneratedDirForBlock,
  getSnapshotManifestPath,
  loadMigrationProject,
} from './migration-project.js';
import {
  renderFuzzFile,
  renderGeneratedDeprecatedFile,
  renderGeneratedMigrationIndexFile,
  renderMigrationRegistryFile,
  renderPhpMigrationRegistryFile,
  renderVerifyFile,
} from './migration-render.js';
import {
  decisionMetadata,
  readRuleDecisions,
} from './migration-reuse-source.js';
import { createMigrationRiskSummary } from './migration-risk.js';
import {
  activeConversionPlans,
  declaresConversions,
  readRuleConversions,
} from './migration-rule-conversions.js';
import { getMigrationUiTemplateRoot } from '../templates/template-package-root.js';
import { readJson } from './migration-utils.js';
import type {
  GeneratedMigrationEntry,
  ManifestDocument,
  MigrationProjectState,
} from './migration-types.js';

export function collectGeneratedMigrationEntries(
	state: MigrationProjectState,
): GeneratedMigrationEntry[] {
  return discoverMigrationEntries(state).map((entry) => {
    const block = state.blocks.find((target) => target.key === entry.block.key);
    if (!block) {
      throw new Error(`Unknown migration block target: ${entry.block.key}`);
    }
    const diff = createMigrationDiff(
      state,
      entry.block,
      entry.fromVersion,
      entry.toVersion,
    );
    const legacyManifest = readJson<ManifestDocument>(
      getSnapshotManifestPath(state.projectDir, entry.block, entry.fromVersion),
    );

    const activeConversions = readActiveConversions(
      entry,
      legacyManifest,
      block.currentManifest,
    );
    return {
      activeConversions,
      diff,
      entry,
      fuzzPlan: createMigrationFuzzPlan(
        legacyManifest,
        block.currentManifest,
        diff,
        activeConversions,
      ),
      riskSummary: createMigrationRiskSummary(diff),
    };
  });
}

function readActiveConversions(
  entry: GeneratedMigrationEntry['entry'],
  legacy: ManifestDocument,
  current: ManifestDocument,
) {
  if (!fs.existsSync(entry.rulePath)) return [];
  const text = fs.readFileSync(entry.rulePath, 'utf8');
  const conversions = readRuleConversions(text);
  if (!conversions || conversions.error) return [];
  try {
    const rule = readRuleDecisions(
      entry.rulePath,
      entry.fromVersion,
      entry.toVersion,
      text,
    );
    return activeConversionPlans(
      conversions,
      legacy,
      current,
      decisionMetadata(rule),
    );
  } catch {
    // Doctor reports dynamic maps. Never sample a guessed source for them.
    return [];
  }
}

/**
 * Whether the project needs the generated conversion runtime: an edge
 * proposes declarative conversions or a rule already declares them.
 *
 * @param generatedEntries Generated migration entries of the project.
 */
export function usesConversionRuntime(
  generatedEntries: GeneratedMigrationEntry[],
): boolean {
  return generatedEntries.some(
    ({ diff, entry }) =>
      (diff.summary.conversions?.length ?? 0) > 0 ||
      (fs.existsSync(entry.rulePath) &&
        declaresConversions(fs.readFileSync(entry.rulePath, 'utf8'))),
  );
}

/** Path of the generated conversion runtime module. */
export function getConversionRuntimePath(state: MigrationProjectState): string {
  return path.join(state.paths.generatedDir, 'conversions.ts');
}

/** Data for the optional wordpress/migration-conversions project rule. */
function getConversionChecksPath(state: MigrationProjectState): string {
  return path.join(state.paths.generatedDir, 'conversion-checks.json');
}

/**
 * Share the CLI's classification without executing the rule in the linter
 * or baking in answers from the fixture. Retain empty edges so the linter
 * can distinguish a new edit from an inactive historical rule.
 */
function renderConversionChecks(
  state: MigrationProjectState,
  entries: GeneratedMigrationEntry[],
): string {
  const rules = Object.fromEntries(
    entries.map(({ activeConversions, diff, entry }) => {
      const name = path.relative(state.paths.rulesDir, entry.rulePath)
        .split(path.sep).join('/');
      const plans = [...(diff.summary.conversions ?? []), ...(activeConversions ?? [])];
      return [
        name,
        Object.fromEntries(
          plans.map(({ currentPath, kind, requiredMembers, safety }) => [
            currentPath,
            { kind, requiredMembers: requiredMembers?.map(String), safety },
          ]),
        ),
      ];
    }),
  );
  return `${JSON.stringify({ format: 1, rules }, null, 2)}\n`;
}

/** Source of the generated conversion runtime module. */
export function renderConversionRuntimeFile(): string {
  return fs.readFileSync(
    path.join(
      getMigrationUiTemplateRoot(),
      '..',
      'migration-runtime',
      'conversions.ts',
    ),
    'utf8',
  );
}

/** Keep the linter limited to current edges after conversions are retired. */
export function generatedConversionFiles(
  state: MigrationProjectState,
  entries: GeneratedMigrationEntry[],
): Map<string, string> {
  const files = new Map<string, string>();
  const enabled = usesConversionRuntime(entries);
  if (enabled) {
    files.set(getConversionRuntimePath(state), renderConversionRuntimeFile());
  }
  const checks = getConversionChecksPath(state);
  if (enabled || fs.existsSync(checks)) {
    files.set(checks, renderConversionChecks(state, entries));
  }
  return files;
}

export function regenerateGeneratedArtifacts(projectDir: string): void {
  const state = loadMigrationProject(projectDir);
  const generatedEntries = collectGeneratedMigrationEntries(state);
  for (const block of state.blocks) {
    const blockGeneratedEntries = generatedEntries.filter(
      ({ entry }) => entry.block.key === block.key,
    );
    const entries = blockGeneratedEntries.map(({ entry }) => entry);
    const generatedDir = getGeneratedDirForBlock(state.paths, block);
    fs.mkdirSync(generatedDir, { recursive: true });
    fs.writeFileSync(
      path.join(generatedDir, 'registry.ts'),
      renderMigrationRegistryFile(state, block.key, blockGeneratedEntries),
      'utf8',
    );
    fs.writeFileSync(
      path.join(generatedDir, 'deprecated.ts'),
      renderGeneratedDeprecatedFile(state, block.key, entries),
      'utf8',
    );
    fs.writeFileSync(
      path.join(generatedDir, 'verify.ts'),
      renderVerifyFile(state, block.key, entries),
      'utf8',
    );
    fs.writeFileSync(
      path.join(generatedDir, 'fuzz.ts'),
      renderFuzzFile(state, block.key, blockGeneratedEntries),
      'utf8',
    );
  }
  for (const [file, source] of generatedConversionFiles(
    state,
    generatedEntries,
  )) {
    fs.mkdirSync(state.paths.generatedDir, { recursive: true });
    fs.writeFileSync(file, source, 'utf8');
  }
  fs.writeFileSync(
    path.join(state.paths.generatedDir, 'index.ts'),
    renderGeneratedMigrationIndexFile(
      state,
      generatedEntries.map(({ entry }) => entry),
    ),
    'utf8',
  );
  fs.writeFileSync(
    path.join(projectDir, ROOT_PHP_MIGRATION_REGISTRY),
    renderPhpMigrationRegistryFile(
      state,
      generatedEntries.map(({ entry }) => entry),
    ),
    'utf8',
  );
}
