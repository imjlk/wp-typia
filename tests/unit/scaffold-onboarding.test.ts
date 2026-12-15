import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';

import {
  buildReadme,
  writeProjectAgentGuidance,
} from '../../packages/wp-typia-project-tools/src/runtime/scaffold-documents';
import {
  getOptionalOnboardingShortNote,
  getPhpRestExtensionPointsSection,
} from '../../packages/wp-typia-project-tools/src/runtime/scaffold-onboarding';
import { createTempFixture } from '../helpers/file-fixtures';
import { createTestScaffoldTemplateVariables } from '../helpers/scaffold-template-variables';

describe('scaffold-onboarding', () => {
  test('shows matching migration commands for the chosen runner and skips missing scripts', async () => {
    const variables = createTestScaffoldTemplateVariables();
    const scripts = { 'migration:release': 'release', 'migration:verify': 'verify' };
    for (const manager of ['npm', 'bun', 'pnpm', 'yarn'] as const) {
      const dir = createTempFixture({ 'package.json': JSON.stringify({ scripts }) });
      try {
        const separator = manager === 'npm' ? ' --' : '';
        const verify = `${manager} run migration:verify${separator} --deprecations --strict`;
        const readme = buildReadme('basic', variables, manager, { withMigrationUi: true });
        expect(readme).toContain(verify);
        expect(readme).toContain(`${manager} run migration:doctor${separator} --strict`);
        expect(buildReadme('basic', variables, manager)).not.toContain('migration:verify');

        await writeProjectAgentGuidance(dir, manager, 'basic');
        const guide = fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8');
        expect(guide).toContain(verify);
        expect(guide).not.toContain('migration:doctor');
        expect(guide).not.toContain('migration:fuzz');
      } finally {
        fs.rmSync(dir, { force: true, recursive: true });
      }
    }
  });

	test('persistence and compound persistence sections share the common rest guidance', () => {
		const persistenceSection = getPhpRestExtensionPointsSection('persistence', {
			slug: 'demo-block',
		});
		const compoundSection = getPhpRestExtensionPointsSection('compound', {
			compoundPersistenceEnabled: true,
			slug: 'demo-block',
		});

		expect(persistenceSection).toContain('## PHP REST Extension Points');
		expect(compoundSection).toContain('## PHP REST Extension Points');
		expect(persistenceSection).toContain('Edit `inc/rest-auth.php` or `inc/rest-public.php`');
		expect(compoundSection).toContain('Edit `inc/rest-auth.php` or `inc/rest-public.php`');
		expect(persistenceSection).toContain('per-contract `src/api-schemas/*.openapi.json`');
		expect(compoundSection).toContain(
			'per-contract `src/blocks/demo-block/api-schemas/*.openapi.json`',
		);
		expect(compoundSection).toContain(
			'The hidden child block does not own REST routes or storage.',
		);
		expect(persistenceSection).not.toContain(
			'The hidden child block does not own REST routes or storage.',
		);
	});

	test('non-persistence scaffolds do not render PHP REST extension guidance', () => {
		expect(
			getPhpRestExtensionPointsSection('compound', {
				compoundPersistenceEnabled: false,
				slug: 'demo-block',
			}),
		).toBeNull();
	});

	test('workspace alias reuses official workspace short onboarding guidance', () => {
		expect(getOptionalOnboardingShortNote('npm', 'workspace')).toContain(
			'Skip npm run sync during normal npm run dev work.',
		);
		expect(getOptionalOnboardingShortNote('npm', 'workspace')).not.toContain(
			"Follow the template's own artifact-refresh guidance",
		);
		expect(getOptionalOnboardingShortNote('npm', 'workspace')).toContain(
			'npm run check:code',
		);
		expect(getOptionalOnboardingShortNote('npm', 'workspace')).not.toContain(
			'typecheck',
		);
	});
});
