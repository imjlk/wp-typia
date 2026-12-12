import { afterAll, describe, expect, test } from 'bun:test';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';

import {
  cleanupScaffoldTempRoot,
  createBlockJavaScriptProjectFixturePath,
  createBlockTypeScriptExternalFixturePath,
  createBlockTypeScriptProjectFixturePath,
  createScaffoldTempRoot,
  linkWorkspaceNodeModules,
} from './helpers/scaffold-test-harness.js';
import { scaffoldProject } from '../src/runtime/index.js';
import { applyInitPlan } from '../src/runtime/cli-init-apply.js';
import { getInitPlan } from '../src/runtime/cli-init-plan.js';
import { getWorkspaceDoctorChecks } from '../src/runtime/doctor/cli-doctor-workspace.js';
import { STANDALONE_DOCTOR_CODES } from '../src/runtime/doctor/cli-doctor-standalone.js';
import { syncBlockMetadata } from '@wp-typia/block-runtime/metadata-core';

import {
  CREATE_BLOCK_ADOPTION_TSCONFIG_SOURCE,
  CREATE_BLOCK_TYPESCRIPT_ADOPTION_TSCONFIG_SOURCE,
} from '../src/runtime/cli/cli-init-create-block.js';
import { DEFAULT_WORDPRESS_BLOCKS_VERSION } from '../src/runtime/shared/package-versions.js';
import {
  parseTemplateLocator,
  resolveTemplateSeed,
} from '../src/runtime/template-source.js';
import { buildCreateBlockBlockJson } from '../src/runtime/template-source-external.js';
import {
  buildBlockAttributesTypesSource,
  findUnsyncableBlockAttributes,
} from '../src/runtime/template-source-remote.js';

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
    test('an installed local project seeds only the block, without walking dependency links', async () => {
      const source = copyFixture(createBlockTypeScriptProjectFixturePath, 'installed-source');
      const bin = path.join(source, 'node_modules', '.bin');
      fs.mkdirSync(bin, { recursive: true });
      fs.writeFileSync(path.join(bin, 'tool.js'), 'throw new Error("never run");');
      fs.symlinkSync('tool.js', path.join(bin, 'tool'));
      const { projectDir } = await scaffoldFromTemplate(source, 'installed-copy');
      expect(listFiles(path.join(projectDir, 'src'))).toContain('edit.tsx');
      expect(fs.existsSync(path.join(projectDir, 'node_modules'))).toBe(false);

      // The generic seed resolver is also used for layers and stays strict.
      await expect(resolveTemplateSeed(parseTemplateLocator(source), tempRoot))
        .rejects.toThrow('Template sources may not include symbolic links');
      const block = path.join(source, 'src', 'typescript-block');
      fs.symlinkSync('edit.tsx', path.join(block, 'linked.tsx'));
      await expect(scaffoldFromTemplate(source, 'linked-source'))
        .rejects.toThrow('linked.tsx');
    });

    test('dependency links are still rejected in external template configs', async () => {
      const source = copyFixture(createBlockTypeScriptExternalFixturePath, 'linked-config');
      fs.mkdirSync(path.join(source, 'node_modules'), { recursive: true });
      fs.symlinkSync('../index.js', path.join(source, 'node_modules', 'link'));
      await expect(scaffoldFromTemplate(source, 'linked-external'))
        .rejects.toThrow('Template sources may not include symbolic links');
    });

    test('rejects a linked install directory and nested links inside the block', async () => {
      const source = copyFixture(createBlockJavaScriptProjectFixturePath, 'linked-install');
      const nested = path.join(source, 'src', 'javascript-block', 'node_modules');
      fs.mkdirSync(nested);
      fs.symlinkSync(nested, path.join(source, 'node_modules'), 'dir');
      await expect(scaffoldFromTemplate(source, 'linked-install-copy'))
        .rejects.toThrow('Template sources may not include symbolic links');
      fs.renameSync(path.join(source, 'node_modules'), path.join(tempRoot, 'moved-link'));
      fs.symlinkSync('../edit.jsx', path.join(nested, 'linked.jsx'));
      await expect(scaffoldFromTemplate(source, 'nested-link-copy'))
        .rejects.toThrow('linked.jsx');
    });

    test('a create-block project root scaffolds its only block', async () => {
      const { projectDir } = await scaffoldFromTemplate(
        createBlockTypeScriptProjectFixturePath,
        'project-root-source',
      );

      expect(listFiles(path.join(projectDir, 'src'))).toEqual(
        expect.arrayContaining(['edit.tsx', 'index.ts', 'save.tsx', 'view.ts']),
      );
      // index.ts calls registerBlockType( metadata.name, { edit, save } ),
      // which the types of @wordpress/blocks accept from 17.3.0.
      expect(
        JSON.parse(fs.readFileSync(path.join(projectDir, 'package.json'), 'utf8'))
          .dependencies['@wordpress/blocks'],
      ).toBe('^17.3.0');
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
      expect(
        JSON.parse(fs.readFileSync(path.join(projectDir, 'package.json'), 'utf8'))
          .dependencies['@wordpress/blocks'],
      ).toBe(DEFAULT_WORDPRESS_BLOCKS_VERSION);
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
    test('adopts a TypeScript project and extends its tsconfig.json', async () => {
      const projectDir = copyFixture(
        createBlockTypeScriptProjectFixturePath,
        'init-typescript',
      );
      const tsconfigBefore = JSON.parse(
        fs.readFileSync(path.join(projectDir, 'tsconfig.json'), 'utf8'),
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
      expect(plan.plannedFiles).toContainEqual(
        expect.objectContaining({ action: 'update', path: 'tsconfig.json' }),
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
      for (const result of [plan, applied, getInitPlan(projectDir)]) {
        expect(result.nextSteps.join('\n')).toContain('npm run sync');
        expect(result.nextSteps.join('\n')).toContain('doctor');
        expect(result.nextSteps.join('\n')).not.toContain('migrate init');
      }
      expect(
        fs.readFileSync(
          path.join(projectDir, 'src', 'typescript-block', 'types.ts'),
          'utf8',
        ),
      ).toBe('export interface TypescriptBlockAttributes {\n}\n');
      // The create-block options stay. JavaScript is allowed and the code
      // gate covers the generated scripts.
      const tsconfigAfter = JSON.parse(
        fs.readFileSync(path.join(projectDir, 'tsconfig.json'), 'utf8'),
      );
      expect(tsconfigAfter).toEqual({
        compilerOptions: { ...tsconfigBefore.compilerOptions, allowJs: true },
        include: expect.arrayContaining(['src/**/*', 'scripts/**/*', '*.mjs']),
      });
      expect(
        fs.readFileSync(path.join(projectDir, 'tsconfig.json'), 'utf8'),
      ).toBe(CREATE_BLOCK_TYPESCRIPT_ADOPTION_TSCONFIG_SOURCE);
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
          "import type { tags } from '@wp-typia/block-runtime/typia-tags';",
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

    test('keeps an edited tsconfig.json', () => {
      const projectDir = copyFixture(
        createBlockTypeScriptProjectFixturePath,
        'init-edited-tsconfig',
      );
      fs.writeFileSync(
        path.join(projectDir, 'tsconfig.json'),
        `${JSON.stringify({ compilerOptions: { strict: true } })}\n`,
      );

      expect(
        getInitPlan(projectDir, { packageManager: 'npm' }).plannedFiles.map(
          (file) => file.path,
        ),
      ).not.toContain('tsconfig.json');
    });

    for (const [fixturePath, name] of [
      [createBlockTypeScriptProjectFixturePath, 'typescript'],
      [createBlockJavaScriptProjectFixturePath, 'javascript'],
    ] as const) {
      test(`reports a ${name} project as initialized after apply`, async () => {
        const projectDir = copyFixture(fixturePath, `init-again-${name}`);
        await applyInitPlan(projectDir, { packageManager: 'npm' });

        const plan = getInitPlan(projectDir, { packageManager: 'npm' });

        expect(plan.status).toBe('already-initialized');
        expect(plan.plannedFiles).toEqual([]);
      });
    }

    test('adopts a block whose slug is blocks', async () => {
      const projectDir = copyFixture(
        createBlockJavaScriptProjectFixturePath,
        'init-blocks-slug',
      );
      const blockDir = path.join(projectDir, 'src', 'blocks');
      fs.renameSync(path.join(projectDir, 'src', 'javascript-block'), blockDir);
      const blockJsonPath = path.join(blockDir, 'block.json');
      fs.writeFileSync(
        blockJsonPath,
        `${JSON.stringify({
          ...JSON.parse(fs.readFileSync(blockJsonPath, 'utf8')),
          name: 'create-block/blocks',
        })}\n`,
      );

      const plan = getInitPlan(projectDir, { packageManager: 'npm' });

      expect(plan.detectedLayout.kind).toBe('single-block');
      expect(plan.blockTargets[0]?.typesFile).toBe('src/blocks/types.ts');
      await applyInitPlan(projectDir, { packageManager: 'npm' });
      const checks = await getWorkspaceDoctorChecks(blockDir);
      expect(checks[0]?.detail).toContain('create-block');
      expect(checks).toContainEqual(
        expect.objectContaining({
          code: STANDALONE_DOCTOR_CODES.DEPENDENCIES,
          status: 'fail',
        }),
      );
      fs.renameSync(blockJsonPath, `${blockJsonPath}.bak`);
      const missing = await getWorkspaceDoctorChecks(blockDir);
      expect(missing[0]?.detail).toContain('create-block');
      expect(missing).toContainEqual(
        expect.objectContaining({
          code: STANDALONE_DOCTOR_CODES.SOURCE_LAYOUT,
          detail: expect.stringContaining('src/blocks/block.json'),
          status: 'fail',
        }),
      );
    });

    test('stops before writing files when sync cannot keep an attribute', async () => {
      const projectDir = copyFixture(
        createBlockJavaScriptProjectFixturePath,
        'init-unsyncable',
      );
      const blockJsonPath = path.join(
        projectDir,
        'src',
        'javascript-block',
        'block.json',
      );
      fs.writeFileSync(
        blockJsonPath,
        `${JSON.stringify({
          ...JSON.parse(fs.readFileSync(blockJsonPath, 'utf8')),
          attributes: {
            url: {
              type: 'string',
              source: 'attribute',
              selector: 'img',
              attribute: 'src',
            },
            settings: { type: 'object', default: { enabled: true } },
          },
        })}\n`,
      );

      const plan = getInitPlan(projectDir, { packageManager: 'npm' });

      expect(plan.detectedLayout.kind).toBe('unsupported');
      expect(plan.plannedFiles).toEqual([]);
      expect(plan.notes.join('\n')).toContain(
        'src/javascript-block/block.json: `url` uses `attribute`; uses `source: "attribute"`',
      );
      expect(plan.notes.join('\n')).toContain(
        'src/javascript-block/block.json: `settings` has an object default',
      );
      await expect(
        applyInitPlan(projectDir, { packageManager: 'npm' }),
      ).rejects.toThrow();
      expect(
        fs.existsSync(path.join(projectDir, 'src', 'javascript-block', 'types.ts')),
      ).toBe(false);
    });
  });

  describe('doctor after adoption', () => {
    test('checks each adopted JS and TS block without running project scripts', async () => {
      const projectDir = copyFixture(createBlockTypeScriptProjectFixturePath, 'doctor-mixed');
      fs.cpSync(
        path.join(createBlockJavaScriptProjectFixturePath, 'src', 'javascript-block'),
        path.join(projectDir, 'src', 'javascript-block'),
        { recursive: true },
      );
      const blockDir = path.join(projectDir, 'src', 'typescript-block');
      const jsBlock = path.join(projectDir, 'src', 'javascript-block', 'block.json');
      const jsMetadata = JSON.parse(fs.readFileSync(jsBlock, 'utf8'));
      jsMetadata.textdomain = 'typescript-block';
      fs.writeFileSync(jsBlock, JSON.stringify(jsMetadata));
      const typesFile = path.join(blockDir, 'types.ts');
      fs.writeFileSync(typesFile, 'export interface CardAttributes { title: string }\n');
      const before = await getWorkspaceDoctorChecks(blockDir);
      expect(before[0]?.detail).toContain('environment-only');
      const plan = await applyInitPlan(projectDir, { packageManager: 'npm' });
      linkWorkspaceNodeModules(projectDir);
      for (const target of plan.blockTargets) {
        const dir = path.dirname(target.manifestFile);
        await syncBlockMetadata({
          blockJsonFile: target.blockJsonFile,
          jsonSchemaFile: path.join(dir, 'typia.schema.json'),
          manifestFile: target.manifestFile,
          openApiFile: path.join(dir, 'typia.openapi.json'),
          projectRoot: projectDir,
          sourceTypeName: target.attributeTypeName,
          typesFile: target.typesFile,
        });
      }
      const config = path.join(projectDir, 'scripts', 'block-config.ts');
      fs.appendFileSync(config, '\nthrow new Error("Do not execute block-config");\n');
      // Shared source files do not make a nested block a standalone scaffold.
      fs.writeFileSync(path.join(projectDir, 'src/types.ts'), 'export type Shared = string;\n');
      fs.writeFileSync(path.join(projectDir, 'src/save.tsx'), 'export const shared = true;\n');
      const checks = await getWorkspaceDoctorChecks(blockDir);
      expect(checks[0]?.detail).toContain('create-block');
      expect(checks.filter((row) => row.status !== 'pass')).toEqual([]);
      expect(checks.filter((row) => row.code === STANDALONE_DOCTOR_CODES.ARTIFACTS)).toHaveLength(2);
      expect(checks.some((row) => row.code === STANDALONE_DOCTOR_CODES.BOOTSTRAP)).toBe(false);

      const metadata = path.join(blockDir, 'block.json');
      const original = fs.readFileSync(metadata, 'utf8');
      fs.writeFileSync(typesFile, 'export interface CardAttributes { subtitle: string }\n');
      const drift = (await getWorkspaceDoctorChecks(projectDir)).filter(
        (row) => row.status === 'fail',
      );
      expect(drift).toHaveLength(1);
      expect(drift[0]?.label).toContain('typescript-block');
      expect(drift[0]?.detail).toContain('npm run sync');
      expect(fs.readFileSync(metadata, 'utf8')).toBe(original);
    }, 60_000);

    test('keeps an adopted block in scope after its entry file disappears', async () => {
      const projectDir = copyFixture(createBlockJavaScriptProjectFixturePath, 'doctor-lost-index');
      const entry = path.join(projectDir, 'src/javascript-block/index.js');
      await applyInitPlan(projectDir, { packageManager: 'npm' });
      fs.renameSync(entry, `${entry}.bak`);
      const checks = await getWorkspaceDoctorChecks(projectDir);
      expect(checks[0]?.detail).toContain('create-block');
      const layout = checks.find((row) => row.code === STANDALONE_DOCTOR_CODES.SOURCE_LAYOUT);
      expect(layout?.status).toBe('fail');
      expect(layout?.detail).toContain('src/javascript-block');
      expect(layout?.detail).toContain('index');
      expect(checks.some((row) => row.code === STANDALONE_DOCTOR_CODES.BOOTSTRAP)).toBe(false);
    });

    test('rejects an inventory that points outside the adopted block', async () => {
      const projectDir = copyFixture(createBlockJavaScriptProjectFixturePath, 'doctor-layout');
      await applyInitPlan(projectDir, { packageManager: 'npm' });
      const config = path.join(projectDir, 'scripts', 'block-config.ts');
      fs.writeFileSync(
        config,
        fs.readFileSync(config, 'utf8').replace('src/javascript-block/block.json', '../other/block.json'),
      );
      const checks = await getWorkspaceDoctorChecks(projectDir);
      expect(checks).toContainEqual(
        expect.objectContaining({
          code: STANDALONE_DOCTOR_CODES.SOURCE_LAYOUT,
          detail: expect.stringContaining('scripts/block-config.ts'),
          status: 'fail',
        }),
      );
      expect(checks.some((row) => row.code === STANDALONE_DOCTOR_CODES.ARTIFACTS)).toBe(false);
      fs.renameSync(config, `${config}.bak`);
      const missing = await getWorkspaceDoctorChecks(projectDir);
      expect(missing[0]?.detail).toContain('create-block');
      const failure = missing.find((row) => row.code === STANDALONE_DOCTOR_CODES.SOURCE_LAYOUT);
      expect(failure?.status).toBe('fail');
      expect(failure?.detail).toContain('scripts/block-config.ts');
      expect(failure?.detail).not.toContain(projectDir);
    });
  });

  describe('types.ts for existing block.json attributes', () => {
    // Every attribute here fits types.ts, so sync must write it back as it is.
    const attributes = {
      content: { type: 'string', source: 'html', selector: 'p' },
      excerpt: { type: 'string', source: 'text', selector: '.excerpt' },
      ratio: { type: 'number', default: 1.5 },
      labels: { type: 'array', default: ['a', "it's"] },
      empty: { type: 'array', default: [] },
      slides: { type: 'array' },
      settings: { type: 'object' },
      align: { type: 'string', enum: ['left', 'right'], default: 'left' },
      flag: { type: 'boolean', default: false },
    };

    test('sync writes the same attributes back to block.json', async () => {
      const blockDir = path.join(tempRoot, 'attribute-round-trip');
      // types.ts imports the wp-typia tags, which the temporary folder cannot
      // resolve on its own.
      const require = createRequire(import.meta.url);
      for (const packageName of ['typia', '@wp-typia/block-runtime']) {
        const linkPath = path.join(blockDir, 'node_modules', packageName);
        fs.mkdirSync(path.dirname(linkPath), { recursive: true });
        fs.symlinkSync(
          path.dirname(require.resolve(`${packageName}/package.json`)),
          linkPath,
          'dir',
        );
      }
      const blockJson = {
        apiVersion: 3,
        attributes,
        name: 'create-block/round-trip',
        title: 'Round trip',
      };
      expect(findUnsyncableBlockAttributes(blockJson)).toEqual([]);
      fs.writeFileSync(
        path.join(blockDir, 'block.json'),
        `${JSON.stringify(blockJson, null, '\t')}\n`,
      );
      fs.writeFileSync(
        path.join(blockDir, 'types.ts'),
        buildBlockAttributesTypesSource(blockJson, 'RoundTripAttributes'),
      );

      await syncBlockMetadata({
        blockJsonFile: path.join(blockDir, 'block.json'),
        manifestFile: path.join(blockDir, 'typia.manifest.json'),
        projectRoot: blockDir,
        sourceTypeName: 'RoundTripAttributes',
        typesFile: path.join(blockDir, 'types.ts'),
      });

      expect(
        JSON.parse(fs.readFileSync(path.join(blockDir, 'block.json'), 'utf8'))
          .attributes,
      ).toEqual(attributes);
    });

    test('declares integers, extraction tags and array defaults', () => {
      expect(
        buildBlockAttributesTypesSource(
          {
            attributes: {
              count: { type: 'integer', default: 3 },
              content: { type: 'string', source: 'html', selector: 'p' },
              labels: { type: 'array', default: ['a'] },
            },
          },
          'DemoAttributes',
        ),
      ).toBe(
        [
          "import type { tags } from '@wp-typia/block-runtime/typia-tags';",
          '',
          'export interface DemoAttributes {',
          "  count?: number & tags.Type<'int32'> & tags.Default<3>;",
          "  content?: string & tags.Source<'html'> & tags.Selector<'p'>;",
          "  labels?: string[] & tags.Default<['a']>;",
          '}',
          '',
        ].join('\n'),
      );
    });

    test('keeps an integer out of int32 when its own values do not fit', () => {
      // Remote templates are not checked by findUnsyncableBlockAttributes.
      expect(
        buildBlockAttributesTypesSource(
          {
            attributes: {
              big: { type: 'integer', default: 4294967296 },
              sizes: { type: 'integer', enum: [1, 4294967296] },
            },
          },
          'WideAttributes',
        ),
      ).toBe(
        [
          "import type { tags } from '@wp-typia/block-runtime/typia-tags';",
          '',
          'export interface WideAttributes {',
          '  big?: number & tags.Default<4294967296>;',
          '  sizes?: 1 | 4294967296;',
          '}',
          '',
        ].join('\n'),
      );
    });

    test('lists attributes that types.ts cannot declare', () => {
      expect(
        findUnsyncableBlockAttributes({
          attributes: {
            fine: { type: 'string', role: 'content' },
            items: { type: 'array', default: [{ id: 1 }] },
            meta: { type: 'string', source: 'meta', meta: 'subtitle' },
            noType: { default: 'x' },
            size: { enum: ['small', 'large'] },
            columns: { type: 'integer', enum: [1, 2, 3], default: 2 },
            mixedEnum: { type: 'string', enum: ['x', 7] },
            wrongEnum: { type: 'string', enum: [1, 2] },
            mixedEnumOnly: { enum: ['x', true] },
            bigEnum: { type: 'integer', enum: [1, 4294967296] },
            bigDefault: { type: 'integer', default: 4294967296 },
            fractionDefault: { type: 'integer', default: 1.5 },
          },
        }),
      ).toEqual([
        '`fine` uses `role`',
        '`items` has an array default whose items are not all strings, all numbers or all booleans',
        '`meta` uses `meta`; uses `source: "meta"`',
        '`noType` has no `type`',
        '`mixedEnum` has an `enum` whose values are not all string values',
        '`wrongEnum` has an `enum` whose values are not all string values',
        '`mixedEnumOnly` has an `enum` whose values are not all strings, all numbers or all booleans; has no `type`',
        '`bigEnum` has an `enum` with values that are not 32-bit integers',
        '`bigDefault` has a default that is not a 32-bit integer',
        '`fractionDefault` has a default that is not a 32-bit integer',
      ]);
    });
  });
});
