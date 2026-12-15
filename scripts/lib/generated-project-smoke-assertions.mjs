import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

import {
  hasPhpBinary,
  normalizeBlockSlug,
  run,
} from './generated-project-smoke-core.mjs';
import {
  assertBasicTemplateScaffold,
  assertCompoundPersistenceArtifacts,
  assertCompoundRestOpenApi,
  assertCompoundTemplateArtifacts,
  assertPersistenceRestOpenApi,
  assertPersistenceTemplateArtifacts,
} from './generated-project-smoke-template-assertions.mjs';
import {
  assertWorkspaceBindingSourceArtifacts,
  assertWorkspaceBlockArtifacts,
  assertWorkspaceEditorPluginArtifacts,
  assertWorkspaceHookedBlockArtifacts,
  assertWorkspacePatternArtifacts,
  assertWorkspaceTemplateScaffold,
  assertWorkspaceVariationArtifacts,
  isWorkspaceTemplateRequest,
} from './generated-project-smoke-workspace-assertions.mjs';

function listSourceBlockSlugs(projectDir) {
  const sourceBlocksDir = path.join(projectDir, 'src', 'blocks');
  if (!fs.existsSync(sourceBlocksDir)) {
    return [];
  }

  return fs
    .readdirSync(sourceBlocksDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

// A Query Loop variation extends core/query. Its editor script and asset
// metadata replace the per-block artifacts expected by other templates.
function assertQueryLoopArtifacts(projectDir) {
  const read = (file) => fs.readFileSync(path.join(projectDir, file), 'utf8');
  const editor = read('build/index.js');
  if (!editor.includes('registerBlockVariation') || !editor.includes('core/query')) {
    throw new Error('Expected build/index.js to register a core/query variation.');
  }
  if (!read('build/index.asset.php').includes('wp-blocks')) {
    throw new Error('Expected Query Loop asset metadata to depend on wp-blocks.');
  }
  if (!read('inc/query-runtime.php').includes('wpTypiaVariation')) {
    throw new Error('Expected the Query Loop runtime to recognize its variation marker.');
  }
}

function assertBuildArtifacts(projectDir, projectName) {
  const blockSlugs = listSourceBlockSlugs(projectDir);
  if (blockSlugs.length > 0) {
    for (const blockSlug of blockSlugs) {
      const buildDir = path.join(projectDir, 'build', 'blocks', blockSlug);
      for (const artifact of [
        'block.json',
        'typia.manifest.json',
        'typia-validator.php',
      ]) {
        if (!fs.existsSync(path.join(buildDir, artifact))) {
          throw new Error(
            `Expected ${buildDir} to include ${artifact} for example-project smoke`,
          );
        }
      }
    }

    return;
  }

  const candidateDirs = [
    path.join(projectDir, 'build', projectName),
    path.join(projectDir, 'build'),
  ];

  for (const artifact of [
    'block.json',
    'typia.manifest.json',
    'typia-validator.php',
  ]) {
    const found = candidateDirs.some((dir) =>
      fs.existsSync(path.join(dir, artifact)),
    );
    if (!found) {
      throw new Error(
        `Expected ${artifact} in one of: ${candidateDirs.join(', ')}`,
      );
    }
  }
}

export function collectProjectFilePaths(projectDir, fileName) {
  const pending = [projectDir];
  const matchedPaths = [];

  while (pending.length > 0) {
    const currentDir = pending.pop();
    if (!currentDir) {
      continue;
    }

    for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
      if (entry.name === 'node_modules') {
        continue;
      }

      const entryPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        pending.push(entryPath);
        continue;
      }
      if (entry.isFile() && entry.name === fileName) {
        matchedPaths.push(entryPath);
      }
    }
  }

  return matchedPaths.sort();
}

const blockMetadataFileFields = [
  'editorScript',
  'script',
  'scriptModule',
  'viewScript',
  'viewScriptModule',
  'style',
  'editorStyle',
  'render',
];

function collectBlockMetadataPaths(buildRoot) {
  if (!fs.existsSync(buildRoot)) {
    return [];
  }

  const pending = [buildRoot];
  const blockMetadataPaths = [];

  while (pending.length > 0) {
    const currentDir = pending.pop();
    for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
      const entryPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        pending.push(entryPath);
        continue;
      }
      if (entry.isFile() && entry.name === 'block.json') {
        blockMetadataPaths.push(entryPath);
      }
    }
  }

  return blockMetadataPaths.sort();
}

function readJsonFile(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function normalizeBlockMetadataFileRefs(value) {
  if (typeof value === 'string') {
    return value.startsWith('file:./') ? [value.slice('file:./'.length)] : [];
  }
  if (Array.isArray(value)) {
    return value.flatMap((item) => normalizeBlockMetadataFileRefs(item));
  }

  return [];
}

function assertBlockMetadataFileReferences(projectDir) {
  const buildRoot = path.join(projectDir, 'build');

  for (const blockMetadataPath of collectBlockMetadataPaths(buildRoot)) {
    const blockMetadata = JSON.parse(
      fs.readFileSync(blockMetadataPath, 'utf8'),
    );
    const blockDir = path.dirname(blockMetadataPath);

    for (const field of blockMetadataFileFields) {
      for (const relativePath of normalizeBlockMetadataFileRefs(
        blockMetadata[field],
      )) {
        const assetPath = path.join(blockDir, relativePath);
        if (!fs.existsSync(assetPath)) {
          throw new Error(
            `Expected ${field} asset ${relativePath} referenced by ${blockMetadataPath} to exist at ${assetPath}`,
          );
        }
      }
    }
  }
}

function assertGeneratedRuntimeImports(projectDir) {
  const pending = [
    path.join(projectDir, 'src'),
    path.join(projectDir, 'scripts'),
    path.join(projectDir, 'webpack.config.js'),
  ];

  while (pending.length > 0) {
    const currentPath = pending.pop();
    if (!currentPath || !fs.existsSync(currentPath)) {
      continue;
    }

    const stat = fs.statSync(currentPath);
    if (stat.isDirectory()) {
      for (const entry of fs.readdirSync(currentPath, {
        withFileTypes: true,
      })) {
        pending.push(path.join(currentPath, entry.name));
      }
      continue;
    }

    if (!/\.(?:[cm]?[jt]sx?|json)$/.test(currentPath)) {
      continue;
    }

    const contents = fs.readFileSync(currentPath, 'utf8');
    if (contents.includes('@wp-typia/project-tools/runtime/')) {
      throw new Error(
        `Found deprecated generated runtime import in ${currentPath}`,
      );
    }
    if (contents.includes('@wp-typia/project-tools/schema-core')) {
      throw new Error(
        `Found deprecated generated schema-core import in ${currentPath}`,
      );
    }
    if (contents.includes('@wp-typia/create/')) {
      throw new Error(
        `Found deprecated legacy create import in ${currentPath}`,
      );
    }
  }
}

function isLocalProjectToolsRewrite(value) {
  return (
    typeof value === 'string' &&
    value.startsWith('file:') &&
    /[\\/]packages[\\/]wp-typia-project-tools(?:$|[\\/])/u.test(value)
  );
}

function isOfficialWorkspaceTemplatePackage(packageJson) {
  return (
    packageJson.wpTypia?.projectType === 'workspace' &&
    packageJson.wpTypia?.templatePackage ===
      '@wp-typia/create-workspace-template'
  );
}

export function assertGeneratedPackageBoundary(projectDir) {
  const packageJsonPath = path.join(projectDir, 'package.json');
  const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
  const allowWorkspaceCliHelperScripts =
    isOfficialWorkspaceTemplatePackage(packageJson);
  const expectedStyleCheckScript = 'wp-scripts lint-style --allow-empty-input';

  if (
    typeof packageJson.scripts?.['check:code'] !== 'string' ||
    !packageJson.scripts['check:code'].includes('ttsc check --noEmit')
  ) {
    throw new Error(
      `Expected generated project check:code to invoke ttsc check --noEmit, found ${JSON.stringify(packageJson.scripts?.['check:code'] ?? null)}`,
    );
  }
  if (packageJson.scripts?.['check:style'] !== expectedStyleCheckScript) {
    throw new Error(
      `Expected generated project check:style to use "${expectedStyleCheckScript}", found ${JSON.stringify(packageJson.scripts?.['check:style'] ?? null)}`,
    );
  }
  if (
    typeof packageJson.scripts?.['check:format'] !== 'string' ||
    !packageJson.scripts['check:format'].includes('prettier --check')
  ) {
    throw new Error(
      `Expected generated project check:format to invoke prettier --check, found ${JSON.stringify(packageJson.scripts?.['check:format'] ?? null)}`,
    );
  }
  const aggregateCheck = packageJson.scripts?.check;
  if (
    typeof aggregateCheck !== 'string' ||
    !['check:code', 'check:style', 'check:format'].every((scriptName) =>
      aggregateCheck.includes(`run ${scriptName}`),
    )
  ) {
    throw new Error(
      `Expected generated project check to aggregate code, style, and format gates, found ${JSON.stringify(packageJson.scripts?.check ?? null)}`,
    );
  }
  for (const removedScript of [
    'lint',
    'lint:ts',
    'lint:js',
    'lint:css',
    'typecheck',
    'format:check',
  ]) {
    if (removedScript in (packageJson.scripts ?? {})) {
      throw new Error(
        `Expected generated project to omit legacy script ${removedScript}`,
      );
    }
  }
  for (const removedDependency of [
    '@typescript/typescript6',
    'eslint-import-resolver-typescript',
    'eslint-plugin-jsx-a11y',
  ]) {
    if (
      removedDependency in (packageJson.dependencies ?? {}) ||
      removedDependency in (packageJson.devDependencies ?? {})
    ) {
      throw new Error(
        `Expected generated project to omit legacy lint dependency ${removedDependency}`,
      );
    }
  }
  for (const [dependencyName, expectedVersion] of [
    ['@types/react', '^18.3.32'],
    ['@types/react-dom', '^18.3.7'],
    ['react', '^18.3.1'],
    ['react-dom', '^18.3.1'],
  ]) {
    if (packageJson.devDependencies?.[dependencyName] !== expectedVersion) {
      throw new Error(
        `Expected generated project to declare ${dependencyName}@${expectedVersion}, found ${JSON.stringify(packageJson.devDependencies?.[dependencyName] ?? null)}`,
      );
    }
  }
  for (const relativePath of [
    '.prettierignore',
    'prettier.config.mjs',
    'scripts/apply-ttsc-lint-compat.mjs',
  ]) {
    if (!fs.existsSync(path.join(projectDir, relativePath))) {
      throw new Error(`Expected generated project to include ${relativePath}`);
    }
  }
  const prettierIgnorePatterns = new Set(
    fs
      .readFileSync(path.join(projectDir, '.prettierignore'), 'utf8')
      .split(/\r?\n/gu)
      .filter(Boolean),
  );
  for (const packageManagerArtifactPattern of [
    '**/.pnpm-store/**',
    '**/.yarn/**',
    '**/bun.lock',
    '**/bun.lockb',
    '**/npm-shrinkwrap.json',
    '**/package-lock.json',
    '**/pnpm-lock.yaml',
    '**/yarn.lock',
  ]) {
    if (!prettierIgnorePatterns.has(packageManagerArtifactPattern)) {
      throw new Error(
        `Expected generated .prettierignore to exclude package-manager artifact pattern ${packageManagerArtifactPattern}`,
      );
    }
  }

  if (
    packageJson.dependencies?.['@wp-typia/project-tools'] &&
    !isLocalProjectToolsRewrite(
      packageJson.dependencies['@wp-typia/project-tools'],
    )
  ) {
    throw new Error(
      'Expected generated project dependencies to omit @wp-typia/project-tools unless smoke rewrites pinned it to the local workspace package',
    );
  }
  if (
    packageJson.devDependencies?.['@wp-typia/project-tools'] &&
    !isLocalProjectToolsRewrite(
      packageJson.devDependencies['@wp-typia/project-tools'],
    )
  ) {
    throw new Error(
      'Expected generated project devDependencies to omit @wp-typia/project-tools unless smoke rewrites pinned it to the local workspace package',
    );
  }
  for (const [scriptName, scriptValue] of Object.entries(
    packageJson.scripts ?? {},
  )) {
    if (typeof scriptValue !== 'string') {
      continue;
    }
    if (!scriptValue.includes('wp-typia')) {
      continue;
    }
    if (scriptName === 'preview:share') {
      const runners = [
        'bun run plugin-zip && bunx',
        'npm run plugin-zip && npx --yes',
        'pnpm run plugin-zip && pnpm dlx',
        'yarn run plugin-zip && yarn dlx',
      ];
      const pinned = /^(.*) wp-typia@\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)? playground$/u.exec(
        scriptValue,
      );
      if (!pinned || !runners.includes(pinned[1])) {
        throw new Error(
          'Expected preview:share to package the plugin and run a pinned wp-typia playground command',
        );
      }
      continue;
    }
    if (scriptName.startsWith('migration:')) {
      if (!/wp-typia@\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?/u.test(scriptValue)) {
        throw new Error(
          `Expected generated migration script "${scriptName}" to pin wp-typia`,
        );
      }
      continue;
    }
    if (allowWorkspaceCliHelperScripts && scriptName.startsWith('wp-typia:')) {
      continue;
    }
    if (scriptValue.includes('wp-typia')) {
      throw new Error(
        `Expected generated project script "${scriptName}" to avoid wp-typia`,
      );
    }
  }
}

function lintPhpArtifact(filePath) {
  if (!hasPhpBinary()) {
    return;
  }

  try {
    execFileSync('php', ['-l', filePath], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (error) {
    const detail =
      typeof error?.stderr === 'string' && error.stderr.trim().length > 0
        ? error.stderr.trim()
        : typeof error?.stdout === 'string' && error.stdout.trim().length > 0
          ? error.stdout.trim()
          : error instanceof Error
            ? error.message
            : String(error);
    throw new Error(`PHP lint failed for ${filePath}:\n${detail}`, { cause: error });
  }
}

function assertPluginBootstrapHardening(filePath) {
  const source = fs.readFileSync(filePath, 'utf8');

  for (const expectedSnippet of [
    'Tested up to:',
    'Domain Path:',
    'load_plugin_textdomain(',
  ]) {
    if (!source.includes(expectedSnippet)) {
      throw new Error(`Expected ${filePath} to include "${expectedSnippet}"`);
    }
  }
}

function assertPluginBootstrapExists(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(
      `Expected generated project to include plugin bootstrap: ${filePath}`,
    );
  }
}

function assertNoRawRenderedContentEcho(filePath) {
  const source = fs.readFileSync(filePath, 'utf8');
  if (/echo\s*\(?\s*\$content\b/.test(source)) {
    throw new Error(`Expected ${filePath} to avoid raw $content echoes`);
  }
}

export function assertExampleProjectScaffold(projectDir, exampleProject) {
  const packageJson = readJsonFile(path.join(projectDir, 'package.json'));
  const blockJsonPath = path.join(projectDir, 'block.json');
  const pluginBootstrapPath = path.join(projectDir, `${exampleProject}.php`);
  const blockSlugs = listSourceBlockSlugs(projectDir);

  if (blockSlugs.length === 0 && !fs.existsSync(blockJsonPath)) {
    throw new Error(`Expected example project block.json at ${blockJsonPath}`);
  }
  if (!fs.existsSync(pluginBootstrapPath)) {
    throw new Error(
      `Expected example project bootstrap at ${pluginBootstrapPath}`,
    );
  }
  if (
    exampleProject === 'my-typia-block' &&
    typeof packageJson.scripts?.['migration:doctor'] !== 'string'
  ) {
    throw new Error('Expected example project to expose migration:doctor');
  }

  assertPluginBootstrapExists(pluginBootstrapPath);
  assertPluginBootstrapHardening(pluginBootstrapPath);
  for (const renderPath of collectProjectFilePaths(projectDir, 'render.php')) {
    assertNoRawRenderedContentEcho(renderPath);
  }
  assertBuildArtifacts(projectDir, exampleProject);
  assertBlockMetadataFileReferences(projectDir);
  assertGeneratedRuntimeImports(projectDir);
}

export function shouldRunMigrationSmoke(projectDir, packageJson) {
  return (
    typeof packageJson.scripts?.['migration:doctor'] === 'string' ||
    fs.existsSync(path.join(projectDir, 'src', 'migrations', 'config.ts'))
  );
}

export function assertGeneratedProjectScaffold({
  addBindingSourceName,
  addBlockName,
  addEditorPluginName,
  addEditorPluginSlot,
  addHookedBlockAnchor,
  addHookedBlockPosition,
  addHookedBlockSlug,
  addPatternName,
  addTemplate,
  addVariationBlock,
  addVariationName,
  dataStorage,
  namespace,
  packageJson,
  persistencePolicy,
  projectDir,
  projectName,
  template,
}) {
  if (
    ['basic', 'interactivity', 'persistence', 'compound', 'query-loop'].includes(
      template,
    ) ||
    isOfficialWorkspaceTemplatePackage(packageJson)
  ) {
    const requireFromProject = createRequire(
      path.join(projectDir, 'package.json'),
    );
    const declared = packageJson.devDependencies?.['@wordpress/scripts'];
    const installed = requireFromProject('@wordpress/scripts/package.json').version;
    if (declared !== '^35.0.0' || !installed.startsWith('35.')) {
      throw new Error(
        `Expected the generated build to use @wordpress/scripts 35.x. Manifest requested ${declared}, build used ${installed}.`,
      );
    }
  }
  if (isWorkspaceTemplateRequest(template, packageJson)) {
    assertWorkspaceTemplateScaffold(projectDir);
    assertWorkspaceBlockArtifacts(
      projectDir,
      addTemplate === 'compound'
        ? [
            normalizeBlockSlug(addBlockName ?? ''),
            `${normalizeBlockSlug(addBlockName ?? '')}-item`,
          ].filter(Boolean)
        : addBlockName
          ? [normalizeBlockSlug(addBlockName)]
          : [],
    );
    if (addVariationName && addVariationBlock) {
      assertWorkspaceVariationArtifacts(
        projectDir,
        normalizeBlockSlug(addVariationBlock),
        normalizeBlockSlug(addVariationName),
      );
    }
    if (addPatternName) {
      assertWorkspacePatternArtifacts(
        projectDir,
        normalizeBlockSlug(addPatternName),
      );
    }
    if (addBindingSourceName) {
      assertWorkspaceBindingSourceArtifacts(
        projectDir,
        normalizeBlockSlug(addBindingSourceName),
      );
    }
    if (addEditorPluginName) {
      assertWorkspaceEditorPluginArtifacts(
        projectDir,
        normalizeBlockSlug(addEditorPluginName),
        addEditorPluginSlot ?? 'sidebar',
      );
    }
    if (addHookedBlockSlug && addHookedBlockAnchor && addHookedBlockPosition) {
      assertWorkspaceHookedBlockArtifacts(
        projectDir,
        normalizeBlockSlug(addHookedBlockSlug),
        addHookedBlockAnchor,
        addHookedBlockPosition,
      );
    }
  } else if (template === 'query-loop') {
    assertQueryLoopArtifacts(projectDir);
  } else if (template === 'compound') {
    assertCompoundTemplateArtifacts(projectDir, projectName);
  } else {
    assertBuildArtifacts(projectDir, projectName);
  }

  assertBlockMetadataFileReferences(projectDir);
  assertGeneratedRuntimeImports(projectDir);
  assertGeneratedPackageBoundary(projectDir);
  if (template === 'basic') {
    assertBasicTemplateScaffold(projectDir);
  }
  if (template === 'persistence') {
    assertPersistenceTemplateArtifacts(projectDir, projectName);
    assertPersistenceRestOpenApi(
      projectDir,
      projectName,
      namespace ?? normalizeBlockSlug(projectName),
      persistencePolicy ?? 'authenticated',
    );
  }
  if (template === 'compound' && (dataStorage || persistencePolicy)) {
    assertCompoundPersistenceArtifacts(projectDir, projectName);
    assertCompoundRestOpenApi(
      projectDir,
      projectName,
      namespace ?? normalizeBlockSlug(projectName),
      persistencePolicy ?? 'authenticated',
    );
  }

  const pluginBootstrapPath = path.join(projectDir, `${projectName}.php`);
  assertPluginBootstrapExists(pluginBootstrapPath);
  for (const artifact of [
    pluginBootstrapPath,
    path.join(projectDir, 'inc', 'query-runtime.php'),
    path.join(projectDir, 'build', 'index.asset.php'),
    path.join(projectDir, 'inc', 'rest-shared.php'),
    path.join(projectDir, 'inc', 'rest-auth.php'),
    path.join(projectDir, 'inc', 'rest-public.php'),
    path.join(projectDir, 'src', 'render.php'),
    path.join(projectDir, 'src', 'blocks', projectName, 'render.php'),
    path.join(projectDir, 'build', projectName, 'typia-validator.php'),
    path.join(projectDir, 'build', projectName, 'render.php'),
    path.join(projectDir, 'build', 'typia-validator.php'),
    path.join(projectDir, 'build', 'render.php'),
    path.join(
      projectDir,
      'build',
      'blocks',
      projectName,
      'typia-validator.php',
    ),
    path.join(projectDir, 'build', 'blocks', projectName, 'render.php'),
    path.join(
      projectDir,
      'build',
      'blocks',
      `${projectName}-item`,
      'typia-validator.php',
    ),
    path.join(
      projectDir,
      'build',
      'blocks',
      `${projectName}-item`,
      'render.php',
    ),
  ]) {
    if (fs.existsSync(artifact)) {
      lintPhpArtifact(artifact);
      if (artifact === path.join(projectDir, `${projectName}.php`)) {
        assertPluginBootstrapHardening(artifact);
      }
      if (artifact.endsWith('render.php')) {
        assertNoRawRenderedContentEcho(artifact);
      }
    }
  }
}
