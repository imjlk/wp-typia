import { afterAll, describe, expect, test } from 'bun:test';
import * as fs from 'node:fs';
import * as path from 'node:path';

import {
  cleanupScaffoldTempRoot,
  createBlockJavaScriptProjectFixturePath,
  createBlockTypeScriptProjectFixturePath,
  createScaffoldTempRoot,
} from './helpers/scaffold-test-harness.js';
import { scaffoldProject } from '../src/runtime/index.js';

// A project scaffolded from a create-block project or block folder must not
// keep the seed's text domain or block class: `wordpress/i18n-text-domain`
// fails on the old domain, and styles for the old class never apply.
describe('create-block seeds get the new project identity', () => {
  const tempRoot = createScaffoldTempRoot('wp-typia-create-block-identity-');

  afterAll(() => {
    cleanupScaffoldTempRoot(tempRoot);
  });

  async function scaffoldFromTemplate(templateId: string, slug: string) {
    const projectDir = path.join(tempRoot, slug);
    await scaffoldProject({
      answers: {
        author: 'Test Runner',
        description: 'Create Block seed identity',
        namespace: 'acme',
        slug,
        title: 'Create Block Seed Identity',
      },
      noInstall: true,
      packageManager: 'npm',
      projectDir,
      templateId,
    });
    return projectDir;
  }

  function readSource(projectDir: string, file: string): string {
    return fs.readFileSync(path.join(projectDir, 'src', file), 'utf8');
  }

  function expectNoSeedIdentity(source: string): void {
    expect(source).not.toMatch(/'(?:typescript|javascript)-block'/);
    expect(source).not.toMatch(
      /wp-block-create-block-(?:typescript|javascript)-block(?![\w-])/,
    );
  }

  test('a TypeScript project root', async () => {
    const projectDir = await scaffoldFromTemplate(
      createBlockTypeScriptProjectFixturePath,
      'typescript-root-target',
    );
    const edit = readSource(projectDir, 'edit.tsx');

    expect(edit).toContain(
      "__( 'Typescript Block – hello from the editor!', 'typescript-root-target' )",
    );
    for (const file of ['editor.scss', 'style.scss']) {
      const style = readSource(projectDir, file);
      expect(style).toContain('.wp-block-acme-typescript-root-target {');
      expectNoSeedIdentity(style);
    }
    expectNoSeedIdentity(edit);
  });

  test('a JavaScript block folder', async () => {
    // The new slug starts with the seed's slug, so only the whole seed class
    // may be replaced.
    const projectDir = await scaffoldFromTemplate(
      path.join(
        createBlockJavaScriptProjectFixturePath,
        'src',
        'javascript-block',
      ),
      'javascript-block-target',
    );
    const edit = readSource(projectDir, 'edit.jsx');

    expect(edit).toContain(
      "__( 'Javascript Block – hello from the editor!', 'javascript-block-target' )",
    );
    for (const file of ['editor.scss', 'style.scss']) {
      const style = readSource(projectDir, file);
      expect(style).toContain('.wp-block-acme-javascript-block-target {');
      expectNoSeedIdentity(style);
    }
    expectNoSeedIdentity(edit);
  });

  test('BEM suffixes follow the block, other block classes stay', async () => {
    const blockDir = path.join(tempRoot, 'suffix-source');
    fs.cpSync(
      path.join(
        createBlockTypeScriptProjectFixturePath,
        'src',
        'typescript-block',
      ),
      blockDir,
      { recursive: true },
    );
    fs.appendFileSync(
      path.join(blockDir, 'style.scss'),
      [
        '.wp-block-create-block-typescript-block__inner { margin: 0; }',
        '.wp-block-create-block-typescript-block--wide { width: 100%; }',
        '.wp-block-create-block-typescript-block-extra { color: red; }',
        '',
      ].join('\n'),
    );
    const projectDir = await scaffoldFromTemplate(blockDir, 'suffix-target');
    const style = readSource(projectDir, 'style.scss');

    expect(style).toContain('.wp-block-acme-suffix-target {');
    expect(style).toContain('.wp-block-acme-suffix-target__inner {');
    expect(style).toContain('.wp-block-acme-suffix-target--wide {');
    expect(style).toContain('.wp-block-create-block-typescript-block-extra {');
  });

  test('render.php of a dynamic block folder', async () => {
    const blockDir = path.join(tempRoot, 'dynamic-source');
    fs.cpSync(
      path.join(
        createBlockTypeScriptProjectFixturePath,
        'src',
        'typescript-block',
      ),
      blockDir,
      { recursive: true },
    );
    fs.writeFileSync(
      path.join(blockDir, 'render.php'),
      [
        '<?php',
        '?>',
        '<p <?php echo get_block_wrapper_attributes(); ?>>',
        "\t<?php esc_html_e( 'Hello from a dynamic block!', 'typescript-block' ); ?>",
        '</p>',
        '',
      ].join('\n'),
    );
    const projectDir = await scaffoldFromTemplate(
      blockDir,
      'dynamic-block-target',
    );
    const render = fs.readFileSync(path.join(projectDir, 'render.php'), 'utf8');

    expect(render).toContain(
      "esc_html_e( 'Hello from a dynamic block!', 'dynamic-block-target' )",
    );
    expectNoSeedIdentity(render);
  });
});
