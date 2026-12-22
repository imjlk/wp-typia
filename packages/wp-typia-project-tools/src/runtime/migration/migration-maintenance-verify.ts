import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

import {
  ROOT_PHP_MIGRATION_REGISTRY,
} from './migration-constants.js';
import {
  inspectDroppedValues,
  reviewSavedValues,
} from './migration-value-review.js';
import { verifyDeprecations } from './migration-verify-deprecations.js';
import { createMigrationDiff } from './migration-diff.js';
import { initialSnapshotAdvice } from './migration-snapshot-guard.js';
import {
  inspectFixtureAssertions,
  readRuleAssertionSources,
} from './migration-fixture-assertions.js';
import {
  createEdgeFixtureDocument,
  readFixtureDecisions,
} from './migration-fixtures.js';
import {
  collectGeneratedMigrationEntries,
  generatedConversionFiles,
} from './migration-generated-artifacts.js';
import {
  inspectRuleConversions,
  readRuleConversions,
} from './migration-rule-conversions.js';
import { readRuleHelpersSupport } from './migration-rule-helpers.js';
import { getAttributeByCurrentPath } from './migration-manifest.js';
import {
  formatScaffoldCommand,
  getSelectedEntriesByBlock,
  hasSnapshotForVersion,
  isLegacySingleBlockProject,
  isSnapshotOptionalForBlockVersion,
  resolveLegacyVersions,
} from './migration-planning.js';
import {
  assertRuleHasNoTodos,
  getFixtureFilePath,
  getGeneratedDirForBlock,
  getRuleFilePath,
  getSnapshotBlockJsonPath,
  getSnapshotManifestPath,
  getSnapshotRoot,
  getSnapshotSavePath,
  loadMigrationProject,
  readRuleMetadata,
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
  createMigrationRiskSummary,
  formatMigrationRiskSummary,
} from './migration-risk.js';
import { generatedArtifactMatches } from './migration-generated-format.js';
import { collectLegacyOnlyAttributeNames } from './migration-render-generated.js';
import { inspectBlockSupports } from './migration-supports.js';
import {
  legacyManifestImports,
  usesUntypedManifest,
} from './migration-upgrade.js';
import {
  captureMigrationScript,
  getArrayItemRoot,
  getLocalTtsxBinary,
  isArrayItemPath,
  readJson,
} from './migration-utils.js';
import { readWorkspaceInventory } from '../workspace/workspace-inventory.js';
import {
  getInvalidWorkspaceProjectReason,
  tryResolveWorkspaceProject,
} from '../workspace/workspace-project.js';
import type { VerifyOptions } from './migration-command-surface.js';
import { readConversionMetadata } from './migration-reuse-source.js';
import type {
  ManifestDocument,
  MigrationFixtureDocument,
  MigrationProjectState,
  RuleMetadata,
} from './migration-types.js';

/**
 * Run deterministic migration verification against generated fixtures.
 *
 * @param projectDir Absolute or relative project directory containing the migration workspace.
 * @param options Verification scope and console rendering options.
 * @returns Verified legacy versions.
 */
export function verifyProjectMigrations(
  projectDir: string,
  {
    all = false,
    captureScriptOutput = false,
    deprecations = false,
    strict = false,
    fromMigrationVersion,
    renderLine = console.log,
  }: VerifyOptions & { captureScriptOutput?: boolean } = {},
) {
  if (strict) {
    doctorProjectMigrations(projectDir, {
      all,
      fromMigrationVersion,
      renderLine,
      strict,
    });
  }
  const state = loadMigrationProject(projectDir, {
    quiet: captureScriptOutput,
  });
  const targetVersions = resolveLegacyVersions(state, {
    all,
    fromMigrationVersion,
  });
  const blockEntries = getSelectedEntriesByBlock(
    state,
    targetVersions,
    'verify',
  );
  const legacySingleBlock = isLegacySingleBlockProject(state);

  if (targetVersions.length === 0) {
    renderLine('No legacy migration versions configured for verification.');
    return { verifiedVersions: [] };
  }

  const ttsxBinary = getLocalTtsxBinary(projectDir);
  for (const [blockKey, entries] of Object.entries(blockEntries)) {
    const block = state.blocks.find((entry) => entry.key === blockKey);
    if (!block || entries.length === 0) {
      continue;
    }
    for (const entry of entries) {
      assertRuleHasNoTodos(
        projectDir,
        block,
        entry.fromVersion,
        state.config.currentMigrationVersion,
      );
    }
    const verifyScriptPath = path.join(
      getGeneratedDirForBlock(state.paths, block),
      'verify.ts',
    );
    if (!fs.existsSync(verifyScriptPath)) {
      const selectedVersionsForBlock = entries.map(
        (entry) => entry.fromVersion,
      );
      throw new Error(
        `Generated verify script is missing for ${block.blockName} (${selectedVersionsForBlock.join(', ')}). ` +
          `Run \`${formatScaffoldCommand(selectedVersionsForBlock)}\` first, then \`wp-typia migrate doctor --all\` if the workspace should already be scaffolded.`,
      );
    }

    const selectedVersionsForBlock = entries.map((entry) => entry.fromVersion);
    const filteredArgs = all
      ? ['--all']
      : ['--from-migration-version', selectedVersionsForBlock[0]];
    const args = [verifyScriptPath, ...filteredArgs];
    if (captureScriptOutput) {
      const output = captureMigrationScript(
        projectDir,
        ttsxBinary,
        args,
        `verify ${block.blockName}`,
        renderLine,
      );
      if (output) renderLine(output);
    } else {
      execFileSync(ttsxBinary, args, {
        cwd: projectDir,
        shell: process.platform === 'win32',
        stdio: 'inherit',
      });
    }
    if (deprecations) {
      verifyDeprecations(
        state,
        block,
        entries,
        ttsxBinary,
        renderLine,
        captureScriptOutput,
      );
    }
    renderLine(
      legacySingleBlock
        ? `Verified migrations for ${selectedVersionsForBlock.join(', ')}`
        : `Verified ${block.blockName} migrations for ${selectedVersionsForBlock.join(', ')}`,
    );
  }

  return { verifiedVersions: targetVersions };
}

function recordWorkspaceMigrationTargetAlignment(
  projectDir: string,
  state: MigrationProjectState,
  recordCheck: (status: 'fail' | 'pass', label: string, detail: string) => void,
): void {
  // `migrate doctor` is still a synchronous maintenance command: it shares
  // sync migration project loading, generated artifact comparisons, and
  // execFileSync verification with the rest of migration maintenance.
  let invalidWorkspaceReason: string | null = null;
  let workspace;
  try {
    invalidWorkspaceReason = getInvalidWorkspaceProjectReason(projectDir);
    workspace = tryResolveWorkspaceProject(projectDir);
  } catch (error) {
    recordCheck(
      'fail',
      'Workspace migration targets',
      error instanceof Error ? error.message : String(error),
    );
    return;
  }
  if (!workspace) {
    if (invalidWorkspaceReason) {
      recordCheck(
        'fail',
        'Workspace migration targets',
        invalidWorkspaceReason,
      );
    }
    return;
  }

  try {
    // Maintenance verification is intentionally synchronous so it can compare
    // migration state against a single inventory snapshot.
    const inventory = readWorkspaceInventory(workspace.projectDir);
    const expectedTargets = inventory.blocks.map(
      (block) => `${workspace.workspace.namespace}/${block.slug}`,
    );
    const configuredTargets = state.blocks.map((block) => block.blockName);
    const expectedTargetSet = new Set(expectedTargets);
    const configuredTargetSet = new Set(configuredTargets);
    const missingTargets = expectedTargets.filter(
      (target) => !configuredTargetSet.has(target),
    );
    const staleTargets = configuredTargets.filter(
      (target) => !expectedTargetSet.has(target),
    );

    recordCheck(
      missingTargets.length === 0 && staleTargets.length === 0 ? 'pass' : 'fail',
      'Workspace migration targets',
      missingTargets.length === 0 && staleTargets.length === 0
        ? `${expectedTargets.length} workspace block target(s) align with migration config`
        : [
            missingTargets.length > 0
              ? `Missing from migration config: ${missingTargets.join(', ')}`
              : null,
            staleTargets.length > 0
              ? `Not present in scripts/block-config.ts: ${staleTargets.join(', ')}`
              : null,
          ]
            .filter((detail): detail is string => typeof detail === 'string')
            .join('; '),
    );
  } catch (error) {
    recordCheck(
      'fail',
      'Workspace migration targets',
      error instanceof Error ? error.message : String(error),
    );
  }
}

/**
 * Validate the migration workspace without mutating files.
 *
 * @param projectDir Absolute or relative project directory containing the migration workspace.
 * @param options Doctor scope and console rendering options.
 * @returns Structured doctor check results for the selected legacy versions.
 */
export function doctorProjectMigrations(
  projectDir: string,
  {
    all = false,
    strict = false,
    fromMigrationVersion,
    renderLine = console.log,
  }: VerifyOptions = {},
) {
  const checks: Array<{ detail: string; label: string; status: 'fail' | 'pass' }> = [];
  const recordCheck = (
    status: 'fail' | 'pass',
    label: string,
    detail: string,
  ) => {
    checks.push({ detail, label, status });
    renderLine(`${status === 'pass' ? 'PASS' : 'FAIL'} ${label}: ${detail}`);
  };

  let state;
  try {
    state = loadMigrationProject(projectDir, { allowSyncTypes: false });
    const legacySingleBlock = isLegacySingleBlockProject(state);
    recordCheck(
      'pass',
      'Migration config',
      legacySingleBlock
        ? `Loaded ${state.blocks[0]?.blockName} @ ${state.config.currentMigrationVersion}`
        : `Loaded ${state.blocks.length} block target(s) @ ${state.config.currentMigrationVersion}`,
    );
  } catch (error) {
    recordCheck(
      'fail',
      'Migration config',
      error instanceof Error ? error.message : String(error),
    );
    throw new Error('Migration doctor failed.');
  }

  const targetVersions = resolveLegacyVersions(state, {
    all,
    fromMigrationVersion,
  });
  const legacySingleBlock = isLegacySingleBlockProject(state);
  // Every rule imports the same helpers. They are read once, for the first
  // rule with a transform they may not apply; null means not read yet.
  let ruleHelpers: ReturnType<typeof readRuleHelpersSupport> | null = null;
  const snapshotVersions = new Set(
    targetVersions.length > 0
      ? [state.config.currentMigrationVersion, ...targetVersions]
      : state.config.supportedMigrationVersions,
  );

  recordWorkspaceMigrationTargetAlignment(projectDir, state, recordCheck);

  for (const { file } of legacyManifestImports(state)) {
    recordCheck(
      'fail',
      `JSON import ${path.relative(projectDir, file)}`,
      "Node needs with { type: 'json' } to load the manifest. Preview the fix with `wp-typia migrate upgrade-rules --all`.",
    );
  }

  const compareSupports = new Map(
    state.blocks.map((block) => [
      block.key,
      inspectBlockSupports(projectDir, block, renderLine),
    ]),
  );
  for (const version of snapshotVersions) {
    for (const block of state.blocks) {
      const snapshotRoot = getSnapshotRoot(projectDir, block, version);
      const blockJsonPath = getSnapshotBlockJsonPath(
        projectDir,
        block,
        version,
      );
      const manifestPath = getSnapshotManifestPath(projectDir, block, version);
      const savePath = getSnapshotSavePath(projectDir, block, version);
      const hasSnapshot = fs.existsSync(snapshotRoot);
      const snapshotIsOptional =
        !hasSnapshot && isSnapshotOptionalForBlockVersion(
          state,
          block,
          version,
        );

      recordCheck(
        hasSnapshot || snapshotIsOptional ? 'pass' : 'fail',
        legacySingleBlock
          ? `Snapshot ${version}`
          : `Snapshot ${block.blockName} @ ${version}`,
        hasSnapshot
          ? path.relative(projectDir, snapshotRoot)
          : 'Not present for this version',
      );

      if (!hasSnapshot) {
        continue;
      }

      for (const targetPath of [blockJsonPath, manifestPath, savePath]) {
        recordCheck(
          fs.existsSync(targetPath) ? 'pass' : 'fail',
          legacySingleBlock
            ? `Snapshot file ${version}`
            : `Snapshot file ${block.blockName} @ ${version}`,
          fs.existsSync(targetPath)
            ? path.relative(projectDir, targetPath)
            : `Missing ${path.relative(projectDir, targetPath)}`,
        );
      }
      if (fs.existsSync(blockJsonPath)) {
        try {
          const metadata = readJson<Record<string, unknown>>(blockJsonPath);
          compareSupports.get(block.key)?.(
            version,
            blockJsonPath,
            metadata.supports,
          );
        } catch (error) {
          recordCheck(
            'fail',
            `Snapshot metadata ${block.blockName} @ ${version}`,
            error instanceof Error ? error.message : String(error),
          );
        }
      }
    }
  }

  let initialAdvice: string | undefined;
  let refresh = 'Run `wp-typia migrate scaffold --all` to regenerate artifacts';
  try {
    initialAdvice = initialSnapshotAdvice(state);
    if (initialAdvice) {
      // Editing save.tsx or supports can be intentional while the generated
      // registry is still valid. Keep the normal artifact checks authoritative.
      renderLine(`WARN Initial snapshot: ${initialAdvice}`);
      refresh =
        'Follow the initial snapshot guidance above, then run migration doctor again.';
    } else if (targetVersions.length === 0) {
      refresh =
        'Restore the generated files from the matching release or regenerate them from the original source.';
    }
  } catch (error) {
    initialAdvice = error instanceof Error ? error.message : String(error);
    recordCheck('fail', 'Initial snapshot', initialAdvice);
    refresh =
      'Repair the snapshot inputs first, then run migration doctor again.';
  }

  try {
    const generatedEntries = collectGeneratedMigrationEntries(state);
    const expectedGeneratedFiles = new Map<string, string>();
    for (const block of state.blocks) {
      const blockGeneratedEntries = generatedEntries.filter(
        ({ entry }) => entry.block.key === block.key,
      );
      const entries = blockGeneratedEntries.map(({ entry }) => entry);
      const generatedDir = getGeneratedDirForBlock(state.paths, block);
      expectedGeneratedFiles.set(
        path.join(generatedDir, 'registry.ts'),
        renderMigrationRegistryFile(state, block.key, blockGeneratedEntries),
      );
      expectedGeneratedFiles.set(
        path.join(generatedDir, 'deprecated.ts'),
        renderGeneratedDeprecatedFile(state, block.key, entries),
      );
      expectedGeneratedFiles.set(
        path.join(generatedDir, 'verify.ts'),
        renderVerifyFile(state, block.key, entries),
      );
      expectedGeneratedFiles.set(
        path.join(generatedDir, 'fuzz.ts'),
        renderFuzzFile(state, block.key, blockGeneratedEntries),
      );
    }
    for (const [file, source] of generatedConversionFiles(
      state,
      generatedEntries,
    )) {
      expectedGeneratedFiles.set(file, source);
    }
    expectedGeneratedFiles.set(
      path.join(state.paths.generatedDir, 'index.ts'),
      renderGeneratedMigrationIndexFile(
        state,
        generatedEntries.map(({ entry }) => entry),
      ),
    );
    expectedGeneratedFiles.set(
      path.join(projectDir, ROOT_PHP_MIGRATION_REGISTRY),
      renderPhpMigrationRegistryFile(
        state,
        generatedEntries.map(({ entry }) => entry),
      ),
    );

    for (const [filePath, expectedSource] of expectedGeneratedFiles) {
      const inSync =
        fs.existsSync(filePath) &&
        generatedArtifactMatches(
          filePath,
          fs.readFileSync(filePath, 'utf8'),
          expectedSource,
        );
      recordCheck(
        inSync ? 'pass' : 'fail',
        `Generated ${path.relative(projectDir, filePath)}`,
        inSync ? 'In sync' : refresh,
      );
    }
  } catch (error) {
    recordCheck(
      'fail',
      'Generated artifacts',
      error instanceof Error ? error.message : String(error),
    );
  }

  for (const version of targetVersions) {
    for (const block of state.blocks) {
      if (!hasSnapshotForVersion(state, block, version)) {
        recordCheck(
          'pass',
          `Snapshot coverage ${block.blockName} @ ${version}`,
          'Target not present for this version',
        );
        continue;
      }
      const rulePath = getRuleFilePath(
        state.paths,
        block,
        version,
        state.config.currentMigrationVersion,
      );
      const fixturePath = getFixtureFilePath(
        state.paths,
        block,
        version,
        state.config.currentMigrationVersion,
      );

      recordCheck(
        fs.existsSync(rulePath) ? 'pass' : 'fail',
        legacySingleBlock
          ? `Rule ${version}`
          : `Rule ${block.blockName} @ ${version}`,
        fs.existsSync(rulePath)
          ? path.relative(projectDir, rulePath)
          : `Missing ${path.relative(projectDir, rulePath)}`,
      );
      recordCheck(
        fs.existsSync(fixturePath) ? 'pass' : 'fail',
        legacySingleBlock
          ? `Fixture ${version}`
          : `Fixture ${block.blockName} @ ${version}`,
        fs.existsSync(fixturePath)
          ? path.relative(projectDir, fixturePath)
          : `Missing ${path.relative(projectDir, fixturePath)}`,
      );

      if (!fs.existsSync(rulePath) || !fs.existsSync(fixturePath)) {
        continue;
      }

      try {
        assertRuleHasNoTodos(
          projectDir,
          block,
          version,
          state.config.currentMigrationVersion,
        );
        recordCheck(
          'pass',
          legacySingleBlock
            ? `Rule TODOs ${version}`
            : `Rule TODOs ${block.blockName} @ ${version}`,
          'No TODO MIGRATION markers remain',
        );
      } catch (error) {
        recordCheck(
          'fail',
          legacySingleBlock
            ? `Rule TODOs ${version}`
            : `Rule TODOs ${block.blockName} @ ${version}`,
          error instanceof Error ? error.message : String(error),
        );
      }

      try {
        const ruleMetadata = readRuleMetadata(rulePath);
        recordCheck(
          ruleMetadata.unresolved.length === 0 ? 'pass' : 'fail',
          legacySingleBlock
            ? `Rule unresolved ${version}`
            : `Rule unresolved ${block.blockName} @ ${version}`,
          ruleMetadata.unresolved.length === 0
            ? 'No unresolved entries remain'
            : ruleMetadata.unresolved.join(', '),
        );
        // migrate() resolves renameMap and transforms by attribute path and
        // never looks inside array items, so these entries do nothing and the
        // saved item values fall back to the default. Earlier versions also
        // applied such renames without review. The syntax tree finds every
        // declared key, such as `'rows[].title': value => value`; a rule it
        // cannot read keeps the keys the text scan found.
        let declared: Pick<RuleMetadata, 'renameMap' | 'transforms'> =
          ruleMetadata;
        try {
          declared = readConversionMetadata(
            rulePath,
            version,
            state.config.currentMigrationVersion,
            fs.readFileSync(rulePath, 'utf8'),
          );
        } catch {
          // Doctor reports invalid and dynamic rules in its other checks.
        }
        const arrayItemEntries = [
          ...declared.renameMap
            .filter(
              (entry) =>
                isArrayItemPath(entry.currentPath) ||
                isArrayItemPath(entry.legacyPath),
            )
            .map((entry) => ({
              key: getArrayItemRoot(entry.currentPath),
              label: `renameMap[${JSON.stringify(entry.currentPath)}]`,
            })),
          ...declared.transforms.filter(isArrayItemPath).map((key) => ({
            key: getArrayItemRoot(key),
            label: `transforms[${JSON.stringify(key)}]`,
          })),
        ];
        if (arrayItemEntries.length > 0) {
          const targets = [
            ...new Set(arrayItemEntries.map((entry) => entry.key)),
          ];
          recordCheck(
            'fail',
            legacySingleBlock
              ? `Rule array items ${version}`
              : `Rule array items ${block.blockName} @ ${version}`,
            `${arrayItemEntries.map((entry) => entry.label).join(', ')} ` +
              `${arrayItemEntries.length === 1 ? 'has' : 'have'} no effect: ` +
              'migrate() does not look inside array items, so the saved ' +
              'values fall back to the default. Map the items in ' +
              `${targets.map((key) => `transforms[${JSON.stringify(key)}]`).join(', ')} instead.`,
          );
        }
        // `migrate scaffold` keeps an existing helpers file, and helpers
        // copied before wp-typia 0.34 never call a transform on an object or
        // union attribute, so the value it should keep is lost.
        const wholeValueTransforms = declared.transforms.filter((key) => {
          if (isArrayItemPath(key)) {
            return false;
          }
          const kind = getAttributeByCurrentPath(
            block.currentManifest.attributes ?? {},
            key,
          )?.ts.kind;
          return kind === 'object' || kind === 'union';
        });
        if (wholeValueTransforms.length > 0) {
          if (ruleHelpers === null) {
            ruleHelpers = readRuleHelpersSupport(projectDir);
          }
          if (ruleHelpers && !ruleHelpers.wholeValueTransforms) {
            const helpersFile = path.relative(projectDir, ruleHelpers.file);
            recordCheck(
              'fail',
              legacySingleBlock
                ? `Rule helpers ${version}`
                : `Rule helpers ${block.blockName} @ ${version}`,
              `${helpersFile} does not apply transforms on object and union ` +
                `attributes, so ${wholeValueTransforms.map((key) => `transforms[${JSON.stringify(key)}]`).join(', ')} ` +
                `in ${path.relative(projectDir, rulePath)} ` +
                `${wholeValueTransforms.length === 1 ? 'has' : 'have'} no effect: ` +
                'migrate() rebuilds the saved value from its fields. ' +
                'Helpers from wp-typia 0.34 or later pass the whole value to ' +
                `the transform. Delete ${helpersFile} and run ` +
                `\`wp-typia migrate scaffold --from-migration-version ${version}\` ` +
                `to copy them; your rules are kept. If you changed ${helpersFile}, ` +
                'copy the object and union branch of resolveTracked() from a ' +
                'new scaffold instead.',
            );
          }
        }
      } catch (error) {
        recordCheck(
          'fail',
          legacySingleBlock
            ? `Rule unresolved ${version}`
            : `Rule unresolved ${block.blockName} @ ${version}`,
          error instanceof Error ? error.message : String(error),
        );
      }

      // Rules scaffolded before @wp-typia/project-tools typed the manifest
      // import pass the widened JSON to resolveMigrationAttribute(), which
      // fails `check:code`. `migrate scaffold` does not rewrite them.
      const ruleSource = fs.readFileSync(rulePath, 'utf8');
      const untyped = usesUntypedManifest(ruleSource);
      const preview = `wp-typia migrate upgrade-rules --from-migration-version ${version}`;
      recordCheck(
        untyped ? 'fail' : 'pass',
        legacySingleBlock
          ? `Rule manifest ${version}`
          : `Rule manifest ${block.blockName} @ ${version}`,
        untyped
          ? `${path.relative(projectDir, rulePath)} passes the untyped JSON manifest to resolveMigrationAttribute(), which fails type checking. Preview the parseManifestDocument() change with \`${preview}\`. Keep your custom transforms.`
          : 'Uses a typed manifest',
      );

      try {
        const fixtureDocument = readJson<MigrationFixtureDocument>(fixturePath);
        recordCheck(
          Array.isArray(fixtureDocument.cases) && fixtureDocument.cases.length > 0
            ? 'pass'
            : 'fail',
          legacySingleBlock
            ? `Fixture parse ${version}`
            : `Fixture parse ${block.blockName} @ ${version}`,
          Array.isArray(fixtureDocument.cases) && fixtureDocument.cases.length > 0
            ? `${fixtureDocument.cases.length} case(s)`
            : 'Fixture document has no cases',
        );

        const diff = createMigrationDiff(
          state,
          block,
          version,
          state.config.currentMigrationVersion,
        );
        const expectedFixture = createEdgeFixtureDocument(
          projectDir,
          block,
          version,
          state.config.currentMigrationVersion,
          diff,
        );
        const actualCaseNames = new Set(
          (fixtureDocument.cases ?? []).map((fixtureCase) => fixtureCase.name),
        );
        const missingCases = expectedFixture.cases
          .map((fixtureCase) => fixtureCase.name)
          .filter((name) => !actualCaseNames.has(name));
        const { reviewed, metadata, conversions } = readFixtureDecisions(
          projectDir,
          block,
          expectedFixture,
          diff,
          strict,
        );
        const scalarInputs = readRuleAssertionSources(
          projectDir,
          block,
          version,
          metadata,
        );
        const { additions, review } = inspectFixtureAssertions(
          fixtureDocument.cases ?? [],
          expectedFixture.cases,
          diff,
          scalarInputs,
          reviewed,
          conversions,
        );
        const fixtureLabel = path.relative(projectDir, fixturePath);
        const gaps = [...review];
        if (additions.length > 0) {
          const targets = [...new Set(additions.flatMap(({ expected }) =>
            Object.keys(expected ?? {}),
          ))];
          gaps.push(
            `Preview ${additions.length} additional expected-value case(s) for ${targets.join(', ')} with \`${preview}\``,
          );
        }
        for (const gap of gaps) {
          if (strict) {
            recordCheck(
              'fail',
              `Fixture assertions ${fixtureLabel}`,
              gap + '.',
            );
          } else {
            renderLine(`NOTE Fixture assertions ${fixtureLabel}: ${gap}.`);
          }
        }
        recordCheck(
          missingCases.length === 0 ? 'pass' : 'fail',
          legacySingleBlock
            ? `Fixture coverage ${version}`
            : `Fixture coverage ${block.blockName} @ ${version}`,
          missingCases.length === 0
            ? 'All expected fixture cases are present'
            : `Missing ${missingCases.join(', ')}`,
        );

        recordCheck(
          'pass',
          legacySingleBlock
            ? `Risk summary ${version}`
            : `Risk summary ${block.blockName} @ ${version}`,
          formatMigrationRiskSummary(createMigrationRiskSummary(diff)),
        );

        const { droppedPaths, problems } = inspectDroppedValues(
          diff,
          readJson<ManifestDocument>(
            getSnapshotManifestPath(projectDir, block, version),
          ),
          block,
          metadata,
          fixtureDocument,
        );
        if (strict) {
          problems.push(...reviewSavedValues(
            fixtureDocument,
            diff,
            block,
            metadata,
            droppedPaths,
            scalarInputs,
          ));
          recordCheck(
            problems.length ? 'fail' : 'pass',
            `Saved values ${fixtureLabel}`,
            problems.length
              ? problems.join(' ')
              : `Reviewed ${droppedPaths.length} intentional removal(s)`,
          );
        } else {
          for (const problem of problems) {
            renderLine(`NOTE Transform sources ${fixtureLabel}: ${problem}`);
          }
        }
        const ruleConversions = readRuleConversions(
          fs.readFileSync(rulePath, 'utf8'),
        );
        if (ruleConversions || (diff.summary.conversions?.length ?? 0) > 0) {
          const report = inspectRuleConversions({
            block,
            conversions: ruleConversions,
            diff,
            fixture: fixtureDocument,
            legacyManifest: readJson<ManifestDocument>(
              getSnapshotManifestPath(projectDir, block, version),
            ),
            metadata,
          });
          const failures = [
            ...report.problems,
            ...(strict ? report.approvals : []),
          ];
          recordCheck(
            failures.length > 0 ? 'fail' : 'pass',
            legacySingleBlock
              ? `Conversions ${version}`
              : `Conversions ${block.blockName} @ ${version}`,
            failures.length > 0
              ? failures.join(' ')
              : `${Object.keys(ruleConversions?.entries ?? {}).length} declarative conversion(s) checked`,
          );
          if (!strict) {
            for (const approval of report.approvals) {
              renderLine(`NOTE Lossy conversion ${fixtureLabel}: ${approval}`);
            }
          }
        }
        if (droppedPaths.length > 0) {
          renderLine(
            `WARN Value loss ${legacySingleBlock ? version : `${block.blockName} @ ${version}`}: ${droppedPaths.join(', ')} ${droppedPaths.length === 1 ? 'is' : 'are'} not in the current schema, so saved values are dropped on migration. Map ${droppedPaths.length === 1 ? 'it' : 'them'} in renameMap or a transform to keep ${droppedPaths.length === 1 ? 'it' : 'them'}.`,
          );
        }

        // Even a scalar type change leaves no evidence if an older block
        // omitted the attribute. Ask authors to test real saved content.
        const keepsNamesOnly =
          collectLegacyOnlyAttributeNames(block.currentBlockJson, [
            readJson<Record<string, unknown>>(
              getSnapshotBlockJsonPath(projectDir, block, version),
            ),
          ]).length === 0;
        const changesSameName =
          diff.summary.manualItems.some(
            (item) => item.kind !== 'required-addition',
          ) ||
          diff.summary.transformSuggestions.some(
            (suggestion) =>
              (suggestion.legacyPath ?? suggestion.currentPath) ===
              suggestion.currentPath,
          );
        if (keepsNamesOnly && changesSameName) {
          renderLine(
            `NOTE Valid markup ${legacySingleBlock ? version : `${block.blockName} @ ${version}`}: no attribute name is unique to ${version}. The editor needs a stored scalar type that distinguishes a single older version. Test saved posts, including omitted defaults, before resaving.`,
          );
        }
      } catch (error) {
        recordCheck(
          'fail',
          legacySingleBlock
            ? `Fixture parse ${version}`
            : `Fixture parse ${block.blockName} @ ${version}`,
          error instanceof Error ? error.message : String(error),
        );
      }
    }
  }

  const failedChecks = checks.filter((check) => check.status === 'fail');
  renderLine(
    `${failedChecks.length === 0 ? 'PASS' : 'FAIL'} Migration doctor summary: ${checks.length - failedChecks.length}/${checks.length} checks passed`,
  );

  if (failedChecks.length > 0) {
    // A JSON consumer may only see the thrown diagnostic on stderr.
    throw new Error(
      initialAdvice
        ? 'Migration doctor failed. ' + initialAdvice
        : 'Migration doctor failed.',
    );
  }

  return {
    checkedVersions: targetVersions,
    checks,
  };
}
