import { promises as fs } from 'node:fs';
import path from 'node:path';
import { getPrimaryDevelopmentScript } from './local-dev-presets.js';
import {
  getCompoundExtensionWorkflowSection,
  getInitialCommitCommands,
  getInitialCommitNote,
  getOptionalOnboardingNote,
  getOptionalOnboardingSteps,
  getQuickStartWorkflowNote,
  getPhpRestExtensionPointsSection,
  getTemplateSourceOfTruthNote,
} from './scaffold-onboarding.js';
import type { PackageManagerId } from '../shared/package-managers.js';
import {
  formatPackageExecCommand,
  formatInstallCommand,
  formatRunScript,
} from '../shared/package-managers.js';
import { getPackageVersions } from '../shared/package-versions.js';
import type { ScaffoldTemplateVariables } from './scaffold.js';
import { getScaffoldTemplateVariableGroups } from './scaffold-template-variable-groups.js';
import {
  OFFICIAL_WORKSPACE_TEMPLATE_ALIAS,
  OFFICIAL_WORKSPACE_TEMPLATE_PACKAGE,
  isBuiltInTemplateId,
  normalizeTemplateLookupId,
} from './template-registry.js';

function migrationChecks(
  packageManager: PackageManagerId,
  scripts?: Record<string, string>,
) {
  const checks = [
    ['migration:doctor', '--strict'],
    ['migration:verify', '--deprecations --strict'],
    ['migration:fuzz', ''],
  ] as const;
  return checks
    .filter(([name]) => !scripts || scripts[name])
    .map(([name, args]) => formatRunScript(packageManager, name, args));
}

/** Inputs for {@link renderProjectAgentGuidance}. */
export interface ProjectAgentGuidanceOptions {
  /** Command that runs wp-typia doctor; defaults to the pinned CLI via the package runner. */
  doctorCommand?: string;
  packageManager: PackageManagerId;
  scripts: Record<string, string>;
  templateId: string;
}

/**
 * Render AGENTS.md and CLAUDE.md for a generated project.
 *
 * Shared by the CLI scaffold and the build of the create-block template so
 * both project shapes give coding agents the same guidance.
 */
export function renderProjectAgentGuidance({
  doctorCommand,
  packageManager,
  scripts,
  templateId,
}: ProjectAgentGuidanceOptions): { agents: string; claude: string } {
  const run = (name: string) => formatRunScript(packageManager, name);
  const doctor = doctorCommand ?? formatPackageExecCommand(
    packageManager,
    `wp-typia@${getPackageVersions().wpTypiaPackageExactVersion}`,
    'doctor',
  );
  const commands = ['sync', 'check:code', 'build']
    .filter((name) => scripts[name])
    .map(run);
  const lines = [
    '# Working on this wp-typia plugin',
    '',
    templateId === 'query-loop'
      ? 'This project registers a core/query variation. Edit the variation and its query extension together.'
      : 'Define block attributes in the matching `types.ts` under `src/` or `src/blocks/<slug>/`. Update edit, save and any PHP renderer together.',
    'Preserve user-authored metadata. Regenerate block.json attributes, manifests and validators through the project scripts.',
    '',
    'Run the applicable checks in order from the plugin root.',
    '',
    '```sh',
    ...commands,
    doctor,
    '```',
    '',
    'Check exit codes. If sync stops after a rename, check `edit.tsx` and `save.tsx` for old attribute names.',
  ];
  if (scripts['migration:release']) {
    lines.push(
      '',
      '## Protect saved blocks',
      '',
      'Before editing, compare the snapshot with the shipped code. Keep any version used by posts or drafts. Refresh the starter v1 only before any block ships or is saved.',
      'Review dropped values and rename only compatible fields. Check a real legacy input against an independent `expected` value in the same fixture case.',
      'Ask the owner before recording an intentional removal in `approvedDrops`. Run the checks below, then edit the body of an old draft in WordPress, save it and reopen it to verify the HTML.',
      '',
      ...migrationChecks(packageManager, scripts).map((command) => `- \`${command}\``),
    );
  }
  if (scripts.preview) {
    lines.push(
      '',
      `Run \`${run('preview')}\` to open a local preview. Check the block after saving and reloading a draft.`,
    );
  }
  if (scripts['plugin-zip']) {
    lines.push(
      '',
      `Run \`${run('plugin-zip')}\` for an installable archive and inspect its contents before sharing it.`,
    );
  }
  if (scripts['preview:share']) {
    lines.push(
      '',
      `Use \`${run('preview:share')}\` to prepare a local Playground bundle. Review its contents with the owner before sharing any file or embedded link.`,
    );
  }
  return { agents: lines.join('\n') + '\n', claude: '@AGENTS.md\n' };
}

/** Write after presets so the instructions list only scripts the project has. */
export async function writeProjectAgentGuidance(
  projectDir: string,
  packageManager: PackageManagerId,
  templateId: string,
) {
  const pkg = JSON.parse(
    await fs.readFile(path.join(projectDir, 'package.json'), 'utf8'),
  ) as { scripts?: Record<string, string> };
  const { agents, claude } = renderProjectAgentGuidance({
    packageManager,
    scripts: pkg.scripts ?? {},
    templateId,
  });
  for (const [file, text] of [
    ['AGENTS.md', agents],
    ['CLAUDE.md', claude],
  ] as const) {
    try {
      await fs.writeFile(path.join(projectDir, file), text, { flag: 'wx' });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  }
}

function formatReadmeTemplateIdentity(templateId: string): string {
  const normalizedTemplateId = normalizeTemplateLookupId(templateId);

  if (normalizedTemplateId === OFFICIAL_WORKSPACE_TEMPLATE_PACKAGE) {
    return [
			`- Alias: ${OFFICIAL_WORKSPACE_TEMPLATE_ALIAS}`,
			`- Package: ${OFFICIAL_WORKSPACE_TEMPLATE_PACKAGE}`,
			'- Type: official workspace scaffold',
		].join('\n');
  }

  if (normalizedTemplateId === 'query-loop') {
    return ['- Family: query-loop', '- Type: create-time core/query variation scaffold'].join(
      '\n',
    );
  }

  if (isBuiltInTemplateId(normalizedTemplateId)) {
    return [`- Family: ${normalizedTemplateId}`, '- Type: built-in block scaffold'].join(
      '\n',
    );
  }

  return [`- Template id: ${templateId}`, '- Type: custom or external scaffold'].join(
    '\n',
  );
}

function getPackageManagerInstallGuidance(
  packageManager: PackageManagerId,
): string {
  if (packageManager !== 'npm') {
    return '';
  }

  const installCommand = formatInstallCommand(packageManager);

  return [
		'',
		`> npm note: the scaffold uses \`${installCommand}\` for the first install so npm does not spend the initial create flow in the audit resolver. Run \`npm audit\` separately when you want npm vulnerability output.`,
		'> If npm prints React peer dependency noise from WordPress block-editor packages, validate with `npm run check:code` and `npm run build` before changing WordPress package ranges.',
	].join('\n');
}

/**
 * Builds the generated README markdown for one scaffolded project.
 *
 * @param templateId Scaffold template family or template identifier.
 * @param variables Interpolated scaffold variables used in generated content.
 * @param packageManager Package manager used to format install and script commands.
 * @param options Optional README sections enabled by scaffold presets.
 * @returns Markdown README content for the generated project root.
 */
export function buildReadme(
  templateId: string,
  variables: ScaffoldTemplateVariables,
  packageManager: PackageManagerId,
  {
    withMigrationUi = false,
    withTestPreset = false,
    withWpEnv = false,
  }: {
    withMigrationUi?: boolean;
    withTestPreset?: boolean;
    withWpEnv?: boolean;
  } = {},
): string {
  const variableGroups = getScaffoldTemplateVariableGroups(variables);
  const compoundPersistenceEnabled =
    variableGroups.compound.enabled &&
    variableGroups.compound.persistenceEnabled;
  const optionalOnboardingSteps = getOptionalOnboardingSteps(
    packageManager,
    templateId,
    {
      compoundPersistenceEnabled,
    },
  );
  const initialCommitCommands = getInitialCommitCommands();
  const sourceOfTruthNote = getTemplateSourceOfTruthNote(templateId, {
    compoundPersistenceEnabled,
  });
  const publicPersistencePolicyNote =
    variableGroups.persistence.enabled && variableGroups.persistence.auth.isPublic
      ? 'Public persistence writes use signed short-lived tokens, per-request ids, and coarse rate limiting by default. Add application-specific abuse controls before using the same pattern for high-value metrics or experiments.'
      : null;
  const alternateRenderTargetSection =
    variableGroups.alternateRenderTargets.enabled
      ? `## Alternate Render Targets\n\nThis scaffold keeps \`${templateId === 'compound' ? `src/blocks/${variables.slugKebabCase}/render.php` : 'src/render.php'}\` as the default web render boundary and also generates ${[
          variableGroups.alternateRenderTargets.hasEmail
            ? `\`${templateId === 'compound' ? `src/blocks/${variables.slugKebabCase}/render-email.php` : 'src/render-email.php'}\``
            : null,
          variableGroups.alternateRenderTargets.hasMjml
            ? `\`${templateId === 'compound' ? `src/blocks/${variables.slugKebabCase}/render-mjml.php` : 'src/render-mjml.php'}\``
            : null,
          variableGroups.alternateRenderTargets.hasPlainText
            ? `\`${templateId === 'compound' ? `src/blocks/${variables.slugKebabCase}/render-text.php` : 'src/render-text.php'}\``
            : null,
        ]
          .filter((value): value is string => Boolean(value))
          .join(', ')}. All of those entries delegate through \`${templateId === 'compound' ? `src/blocks/${variables.slugKebabCase}/render-targets.php` : 'src/render-targets.php'}\`, so attribute normalization, validation, and render-target adapter hooks stay aligned across web, email, MJML, and plain-text integrations.`
      : '';
  const compoundExtensionWorkflowSection = getCompoundExtensionWorkflowSection(
    packageManager,
    templateId,
  );
  const compoundInnerBlocksSection =
    templateId === 'compound'
      ? `## Compound InnerBlocks Presets\n\nThis scaffold starts with the \`${variables.compoundInnerBlocksPreset}\` preset for compound container authoring. Static nested relationships still belong in each generated \`block.json\` via \`allowedBlocks\`, \`parent\`, and \`ancestor\`, while \`src/blocks/${variables.slugKebabCase}/children.ts\` owns editor-only \`InnerBlocks\` behavior such as \`orientation\`, \`templateLock\`, \`defaultBlock\`, and \`directInsert\`.\n\n- \`freeform\`: unlocked inserter flow with the starter child template.\n- \`ordered\`: vertical ordered flow with \`templateLock="insert"\` and direct inserts.\n- \`horizontal\`: row-like nested authoring with direct inserts.\n- \`locked-structure\`: fully locked starter structure.\n\nWhen you need to change that authoring behavior later, update the preset helpers in \`src/blocks/${variables.slugKebabCase}/children.ts\` and keep fixed child constraints metadata-owned instead of duplicating them in editor props. If you need tighter wrapper ownership or sibling markup control, switch the generated edit components to \`useInnerBlocksProps\` and reuse \`getRootInnerBlocksPropsOptions()\` / \`getChildInnerBlocksPropsOptions( metadata.name )\` so the same preset behavior carries forward without rebuilding the option set by hand.`
      : '';
  const phpRestExtensionPointsSection = getPhpRestExtensionPointsSection(
    templateId,
    {
      compoundPersistenceEnabled,
      slug: variables.slug,
    },
  );
  const developmentScript = getPrimaryDevelopmentScript(templateId);
  const noStepsHeading =
    templateId === 'query-loop' ? 'Variation Workflow' : 'Artifact Refresh';
  const wpEnvSection = withWpEnv
    ? `## Local WordPress\n\n\`\`\`bash\n${formatRunScript(packageManager, 'wp-env:start')}\n${formatRunScript(packageManager, 'wp-env:stop')}\n${formatRunScript(packageManager, 'wp-env:reset')}\n\`\`\``
    : '';
  const testPresetSection = withTestPreset
    ? `## Local Test Preset\n\n\`\`\`bash\n${formatRunScript(packageManager, 'wp-env:start:test')}\n${formatRunScript(packageManager, 'wp-env:wait:test')}\n${formatRunScript(packageManager, 'test:e2e')}\n\`\`\`\n\nThe generated smoke test uses \`.wp-env.test.json\` and verifies that the scaffolded block registers in the WordPress editor.`
    : '';
  const migrationSection = withMigrationUi
    ? `## Migration UI

This scaffold includes an initialized migration workspace at \`v1\` and an editor dashboard. Migration versions track saved blocks separately from plugin versions.

After reviewing a new migration rule, run these checks.

\`\`\`bash
${migrationChecks(packageManager).join('\n')}
\`\`\`

\`--strict\` stops on unapproved removals and missing fixture expectations. \`--deprecations\` tests the generated callbacks in Node.js. To check saved HTML, edit the body of an old draft in WordPress, save it and reopen it.

Run \`migration:init\` only when adding migration support to an existing project.`
    : '';
  const advancedSyncSection =
    optionalOnboardingSteps.length > 0
      ? `## Advanced Sync\n\n\`\`\`bash\n${optionalOnboardingSteps.join('\n')}\n\`\`\`\n\n${getOptionalOnboardingNote(packageManager, templateId, {
          compoundPersistenceEnabled,
        })}`
      : `## ${noStepsHeading}\n\n${getOptionalOnboardingNote(packageManager, templateId, {
          compoundPersistenceEnabled,
        })}`;

  const preview = isBuiltInTemplateId(normalizeTemplateLookupId(templateId))
    ? [
        '## Preview and install',
        '',
        `1. Run \`${formatRunScript(packageManager, 'preview')}\` to build and start a temporary WordPress Playground without Docker. Open the local URL and create a post. Press Ctrl+C to stop.`,
        `2. Run \`${formatRunScript(packageManager, 'plugin-zip')}\` to rebuild and create \`${variables.slug}.zip\` in this directory.`,
        '3. On a test site, go to Plugins → Add New Plugin → Upload Plugin. Choose the ZIP, install it and activate it.',
        '',
        `To share a preview, run \`${formatRunScript(packageManager, 'preview:share')}\`. Review the plugin contents before sending the generated Blueprint ZIP. This command does not upload any files.`,
        '',
      ].join('\n')
    : '';

  const readme = `# ${variables.title}

${variables.description}

## Template

${formatReadmeTemplateIdentity(templateId)}

## Quick Start

\`\`\`bash
${formatInstallCommand(packageManager)}
${formatRunScript(packageManager, developmentScript)}
\`\`\`
${getPackageManagerInstallGuidance(packageManager)}

${getQuickStartWorkflowNote(packageManager, templateId, {
    compoundPersistenceEnabled,
  })}

## Build and Verify

\`\`\`bash
${formatRunScript(packageManager, 'build')}
${formatRunScript(packageManager, 'check')}
${formatPackageExecCommand(
    packageManager,
    `wp-typia@${getPackageVersions().wpTypiaPackageExactVersion}`,
    'doctor',
  )}
\`\`\`

${preview}
${advancedSyncSection}

## Before First Commit

\`\`\`bash
${initialCommitCommands.join('\n')}
\`\`\`

${getInitialCommitNote()}

${sourceOfTruthNote}${publicPersistencePolicyNote ? `\n\n${publicPersistencePolicyNote}` : ''}${alternateRenderTargetSection ? `\n\n${alternateRenderTargetSection}` : ''}${compoundInnerBlocksSection ? `\n\n${compoundInnerBlocksSection}` : ''}${migrationSection ? `\n\n${migrationSection}` : ''}${compoundExtensionWorkflowSection ? `\n\n${compoundExtensionWorkflowSection}` : ''}${wpEnvSection ? `\n\n${wpEnvSection}` : ''}${testPresetSection ? `\n\n${testPresetSection}` : ''}${phpRestExtensionPointsSection ? `\n\n${phpRestExtensionPointsSection}` : ''}
`;

  return readme.replace(/\n{3,}/g, '\n\n');
}

/**
 * Build the default `.gitignore` contents for a scaffolded project.
 *
 * @returns A newline-terminated `.gitignore` string covering dependency, build, editor, OS, and WordPress artifacts.
 */
export function buildGitignore(): string {
  return `# Dependencies
node_modules/
.yarn/
.pnp.*

# Build
build/
dist/
/*.zip
**/.ttsc/records/

# Editor
.vscode/
.idea/

# OS
.DS_Store
Thumbs.db

# WordPress
*.log
.wp-env/
`;
}

/**
 * Merge generated and existing text files while keeping line order stable.
 *
 * Existing unique lines are appended after the primary content, duplicate
 * non-empty lines are removed, and runs of more than two blank lines collapse
 * to a single empty separator.
 *
 * @param primaryContent Newly generated text that should appear first.
 * @param existingContent Existing file contents preserved after unique generated lines.
 * @returns The merged text block with a trailing newline.
 */
export function mergeTextLines(
  primaryContent: string,
  existingContent: string,
): string {
  const normalizedPrimary = primaryContent.replace(/\r\n/g, '\n').trimEnd();
  const normalizedExisting = existingContent.replace(/\r\n/g, '\n').trimEnd();
  const mergedLines: string[] = [];
  const seen = new Set<string>();

  for (const line of [
    ...normalizedPrimary.split('\n'),
    ...normalizedExisting.split('\n'),
  ]) {
    if (line.length === 0 && mergedLines[mergedLines.length - 1] === '') {
      continue;
    }
    if (line.length > 0 && seen.has(line)) {
      continue;
    }
    if (line.length > 0) {
      seen.add(line);
    }
    mergedLines.push(line);
  }

  return `${mergedLines.join('\n').replace(/\n{3,}/g, '\n\n')}\n`;
}
