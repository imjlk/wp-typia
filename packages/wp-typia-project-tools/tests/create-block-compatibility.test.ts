import { afterAll, describe, expect, test } from 'bun:test';
import * as fs from 'node:fs';
import * as path from 'node:path';

import {
  cleanupScaffoldTempRoot,
  createBlockJavaScriptProjectFixturePath,
  createBlockTypeScriptExternalFixturePath,
  createBlockTypeScriptProjectFixturePath,
  createScaffoldTempRoot,
} from './helpers/scaffold-test-harness.js';
import { scaffoldProject } from '../src/runtime/index.js';
import { applyInitPlan } from '../src/runtime/cli-init-apply.js';
import { getInitPlan } from '../src/runtime/cli-init-plan.js';
import { CREATE_BLOCK_ADOPTION_TSCONFIG_SOURCE } from '../src/runtime/cli/cli-init-create-block.js';
import { buildCreateBlockBlockJson } from '../src/runtime/template-source-external.js';

// The fixtures are unedited `@wordpress/create-block@5.3.0` output: one
// project made with `--typescript`, one without, and an external template that
// reuses the create-block block templates. The TypeScript project keeps its
// tsconfig.json as `create-block.tsconfig.json`, because the repo's strictness
// policy requires every tsconfig.json under packages/ to extend
// tsconfig.base.json. copyFixture() restores the name.
describe('@wordpress/create-block 5.3 projects and templates', () => {
  const tempRoot = createScaffoldTempRoot('wp-typia-create-block-compat-');

  afterAll(() => {
    cleanupScaffoldTempRoot(tempRoot);
  });

  function copyFixture(fixturePath: string, name: string): string {
    const projectDir = path.join(tempRoot, name);
    fs.cpSync(fixturePath, projectDir, { recursive: true });
    const storedTsconfig = path.join(projectDir, 'create-block.tsconfig.json');
    if (fs.existsSync(storedTsconfig)) {
      fs.renameSync(storedTsconfig, path.join(projectDir, 'tsconfig.json'));
    }
    return projectDir;
  }

  function listFiles(directory: string): string[] {
    return fs
      .readdirSync(directory, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) =>
        path
          .relative(directory, path.join(entry.parentPath, entry.name))
          .replace(/\\/g, '/'),
      )
      .sort();
  }

  async function scaffoldFromTemplate(
    templateId: string,
    slug: string,
    variant?: string,
  ) {
    const projectDir = path.join(tempRoot, slug);
    const result = await scaffoldProject({
      answers: {
        author: 'Test Runner',
        description: 'Create Block compatibility',
        namespace: 'create-block',
        slug,
        title: 'Create Block Compatibility',
      },
      noInstall: true,
      packageManager: 'npm',
      projectDir,
      templateId,
      ...(variant ? { variant } : {}),
    });
    return { projectDir, result };
  }

  describe('external templates', () => {
    test('render TypeScript file names and generate block.json', async () => {
      const { projectDir, result } = await scaffoldFromTemplate(
        createBlockTypeScriptExternalFixturePath,
        'external-static',
      );
      const srcFiles = listFiles(path.join(projectDir, 'src'));
      const edit = fs.readFileSync(
        path.join(projectDir, 'src', 'edit.tsx'),
        'utf8',
      );
      const types = fs.readFileSync(
        path.join(projectDir, 'src', 'types.ts'),
        'utf8',
      );
      const blockJson = JSON.parse(
        fs.readFileSync(path.join(projectDir, 'src', 'block.json'), 'utf8'),
      );

      expect(result.selectedVariant).toBe('static');
      expect(srcFiles).toEqual(
        expect.arrayContaining([
          'edit.tsx',
          'index.ts',
          'save.tsx',
          'view.ts',
        ]),
      );
      // No file keeps an empty extension, and the static variant renders an
      // empty render.php, which create-block does not write.
      expect(srcFiles.filter((file) => file.endsWith('.'))).toEqual([]);
      expect(srcFiles).not.toContain('render.php');
      expect(srcFiles).not.toContain('index.js');
      // `{{^typescript}}` drops the JSDoc type, and `{{textdomain}}` renders.
      expect(edit).toContain('@return Element to render.');
      expect(edit).toContain("'external-static'");
      expect(blockJson.name).toBe('create-block/external-static');
      expect(blockJson.icon).toBe('smiley');
      expect(blockJson.viewScript).toBe('file:./view.js');
      expect(blockJson.render).toBeUndefined();
      expect(types).toContain(
        "message?: string & tags.Default<'Hello'>;",
      );
    });

    test('render the dynamic variant with render.php and without save', async () => {
      const { projectDir } = await scaffoldFromTemplate(
        createBlockTypeScriptExternalFixturePath,
        'external-dynamic',
        'dynamic',
      );
      const blockJson = JSON.parse(
        fs.readFileSync(path.join(projectDir, 'src', 'block.json'), 'utf8'),
      );
      const index = fs.readFileSync(
        path.join(projectDir, 'src', 'index.ts'),
        'utf8',
      );

      expect(blockJson.render).toBe('file:./render.php');
      expect(index).not.toContain("import save from './save';");
      expect(
        fs.readFileSync(path.join(projectDir, 'src', 'render.php'), 'utf8'),
      ).toContain('get_block_wrapper_attributes');
    });

    test('build block.json in the create-block key order', () => {
      expect(
        buildCreateBlockBlockJson({
          customBlockJSON: { parent: ['core/group'] },
          dashicon: 'star-filled',
          namespace: 'demo',
          render: '',
          slug: 'card',
          textdomain: 'demo',
          title: 'Card',
        }),
      ).toEqual({
        $schema: 'https://schemas.wp.org/trunk/block.json',
        apiVersion: 3,
        name: 'demo/card',
        version: '0.1.0',
        title: 'Card',
        category: 'widgets',
        icon: 'star-filled',
        textdomain: 'demo',
        editorScript: 'file:./index.js',
        editorStyle: 'file:./index.css',
        style: 'file:./style-index.css',
        parent: ['core/group'],
      });
    });
  });

  describe('project and block folders as template sources', () => {
    test('a create-block project root scaffolds its only block', async () => {
      const { projectDir } = await scaffoldFromTemplate(
        createBlockTypeScriptProjectFixturePath,
        'project-root-source',
      );

      expect(listFiles(path.join(projectDir, 'src'))).toEqual(
        expect.arrayContaining(['edit.tsx', 'index.ts', 'save.tsx', 'view.ts']),
      );
    });

    test('a JavaScript block folder is not run as a template config', async () => {
      // The block folder has index.js next to block.json. Importing it as a
      // template config would run block code that needs a browser.
      const { projectDir, result } = await scaffoldFromTemplate(
        path.join(createBlockJavaScriptProjectFixturePath, 'src', 'javascript-block'),
        'javascript-block-source',
      );

      expect(result.warnings ?? []).toEqual([]);
      expect(listFiles(path.join(projectDir, 'src'))).toEqual(
        expect.arrayContaining(['edit.jsx', 'index.js', 'save.jsx', 'view.js']),
      );
    });

    test('a project root with several blocks asks for one block folder', async () => {
      const sourceDir = copyFixture(
        createBlockTypeScriptProjectFixturePath,
        'two-block-source',
      );
      fs.cpSync(
        path.join(sourceDir, 'src', 'typescript-block'),
        path.join(sourceDir, 'src', 'second-block'),
        { recursive: true },
      );

      await expect(
        scaffoldFromTemplate(sourceDir, 'two-block-target'),
      ).rejects.toThrow(
        'is a create-block project with 2 blocks. Pass one block folder as the template: src/second-block, src/typescript-block.',
      );
    });
  });

  describe('wp-typia init', () => {
    test('adopts a TypeScript project and keeps its tsconfig.json', async () => {
      const projectDir = copyFixture(
        createBlockTypeScriptProjectFixturePath,
        'init-typescript',
      );
      const tsconfigBefore = fs.readFileSync(
        path.join(projectDir, 'tsconfig.json'),
        'utf8',
      );
      const plan = getInitPlan(projectDir, { packageManager: 'npm' });

      expect(plan.detectedLayout).toEqual({
        blockNames: ['create-block/typescript-block'],
        description:
          'Detected a @wordpress/create-block project (1 block in src/<slug>/).',
        kind: 'single-block',
        scaffoldedBy: 'create-block',
      });
      expect(plan.blockTargets).toEqual([
        {
          attributeTypeName: 'TypescriptBlockAttributes',
          blockJsonFile: 'src/typescript-block/block.json',
          blockName: 'create-block/typescript-block',
          manifestFile: 'src/typescript-block/typia.manifest.json',
          saveFile: 'src/typescript-block/save.tsx',
          slug: 'typescript-block',
          typesFile: 'src/typescript-block/types.ts',
        },
      ]);
      expect(plan.plannedFiles.map((file) => file.path)).toContain(
        'src/typescript-block/types.ts',
      );
      expect(plan.plannedFiles.map((file) => file.path)).not.toContain(
        'tsconfig.json',
      );
      expect(plan.generatedArtifacts).toContain(
        'src/typescript-block/typia.manifest.json',
      );
      // create-block declares `"@wordpress/blocks": "latest"`. Init keeps it,
      // because its TypeScript blocks need the newer registerBlockType types.
      const dependencyNames = plan.packageChanges.addDevDependencies.map(
        (change) => change.name,
      );
      expect(dependencyNames).not.toContain('@wordpress/blocks');
      expect(dependencyNames).toContain('@types/node');

      const applied = await applyInitPlan(projectDir, {
        packageManager: 'npm',
      });

      expect(applied.status).toBe('applied');
      expect(
        fs.readFileSync(
          path.join(projectDir, 'src', 'typescript-block', 'types.ts'),
          'utf8',
        ),
      ).toBe('export interface TypescriptBlockAttributes {\n}\n');
      expect(
        fs.readFileSync(path.join(projectDir, 'tsconfig.json'), 'utf8'),
      ).toBe(tsconfigBefore);
      expect(
        fs.readFileSync(
          path.join(projectDir, 'scripts', 'block-config.ts'),
          'utf8',
        ),
      ).toContain("typesFile: 'src/typescript-block/types.ts',");
      // The create-block tsconfig.json sets `"types": []`, so the scripts
      // name the Node types themselves.
      for (const script of ['sync-project.ts', 'sync-types-to-block-json.ts']) {
        expect(
          fs.readFileSync(path.join(projectDir, 'scripts', script), 'utf8'),
        ).toStartWith('/// <reference types="node" />\n');
      }
    });

    test('updates an older @wordpress/blocks range', () => {
      const projectDir = copyFixture(
        createBlockTypeScriptProjectFixturePath,
        'init-older-blocks',
      );
      const packageJsonPath = path.join(projectDir, 'package.json');
      const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
      packageJson.dependencies['@wordpress/blocks'] = '^14.0.0';
      fs.writeFileSync(packageJsonPath, `${JSON.stringify(packageJson)}\n`);

      expect(
        getInitPlan(projectDir, {
          packageManager: 'npm',
        }).packageChanges.addDevDependencies,
      ).toContainEqual(
        expect.objectContaining({
          action: 'update',
          currentValue: '^14.0.0',
          name: '@wordpress/blocks',
        }),
      );
    });

    test('adopts a JavaScript project with a tsconfig.json that allows JavaScript', async () => {
      const projectDir = copyFixture(
        createBlockJavaScriptProjectFixturePath,
        'init-javascript',
      );
      fs.writeFileSync(
        path.join(projectDir, 'src', 'javascript-block', 'block.json'),
        `${JSON.stringify(
          {
            ...JSON.parse(
              fs.readFileSync(
                path.join(projectDir, 'src', 'javascript-block', 'block.json'),
                'utf8',
              ),
            ),
            attributes: {
              message: { type: 'string', default: 'Hello' },
              size: { enum: ['small', 'large'] },
            },
          },
          null,
          '\t',
        )}\n`,
      );
      const plan = getInitPlan(projectDir, { packageManager: 'npm' });

      expect(plan.blockTargets[0]?.saveFile).toBe(
        'src/javascript-block/save.jsx',
      );
      expect(plan.plannedFiles.slice(0, 2)).toEqual([
        expect.objectContaining({
          action: 'add',
          path: 'src/javascript-block/types.ts',
        }),
        expect.objectContaining({ action: 'add', path: 'tsconfig.json' }),
      ]);
      expect(plan.notes).toContain(
        'These block sources stay JavaScript: src/javascript-block/edit.jsx, src/javascript-block/index.js, src/javascript-block/save.jsx, src/javascript-block/view.js. Rename them to .ts or .tsx when you want TypeScript to check them.',
      );

      await applyInitPlan(projectDir, { packageManager: 'npm' });

      expect(
        fs.readFileSync(
          path.join(projectDir, 'src', 'javascript-block', 'types.ts'),
          'utf8',
        ),
      ).toBe(
        [
          "import { tags } from 'typia';",
          '',
          'export interface JavascriptBlockAttributes {',
          "  message?: string & tags.Default<'Hello'>;",
          "  size?: 'small' | 'large';",
          '}',
          '',
        ].join('\n'),
      );
      expect(
        fs.readFileSync(path.join(projectDir, 'tsconfig.json'), 'utf8'),
      ).toBe(CREATE_BLOCK_ADOPTION_TSCONFIG_SOURCE);
      expect(
        JSON.parse(CREATE_BLOCK_ADOPTION_TSCONFIG_SOURCE).compilerOptions
          .allowJs,
      ).toBe(true);
      // The JavaScript sources stay as they are.
      expect(
        fs.existsSync(
          path.join(projectDir, 'src', 'javascript-block', 'edit.jsx'),
        ),
      ).toBe(true);
    });

    test('keeps an existing types.ts and its attributes type', () => {
      const projectDir = copyFixture(
        createBlockTypeScriptProjectFixturePath,
        'init-existing-types',
      );
      fs.writeFileSync(
        path.join(projectDir, 'src', 'typescript-block', 'types.ts'),
        'export interface CardAttributes {\n  title?: string;\n}\n',
      );
      const plan = getInitPlan(projectDir, { packageManager: 'npm' });

      expect(plan.blockTargets[0]?.attributeTypeName).toBe('CardAttributes');
      expect(plan.plannedFiles.map((file) => file.path)).not.toContain(
        'src/typescript-block/types.ts',
      );
    });
  });
});
