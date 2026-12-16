import fs from 'node:fs';
import { test, expect, WordPressPage } from './fixtures/wordpress';

/**
 * Opens blocks saved by an earlier schema version in the block editor and
 * checks that the deprecations `wp-typia migrate scaffold` generated migrate
 * them. The blocks come from `scripts/build-migration-e2e-fixture.mjs`:
 *
 * - `migration-fixture`: v2 renames `isVisible` to `show` and `schemaVersion`
 *   to `schemaRevision`.
 * - `migration-dynamic`: v3 reads both `isVisible` (v1) and `show` (v2)
 *   directly into `visible` and maps `justify` using the saved version.
 * - `migration-type`: v2 reads a numeric v1 attribute as a string, with
 *   identical names and save markup.
 * - `migration-compound`: v2 renames `showDividers` to `dividers`, and its rule
 *   migrates the item blocks inside it.
 * - `migration-persistence`: PHP renders parent text and saved inner blocks.
 */
const BLOCK_NAME = 'wp-typia-e2e/migration-fixture';
const DYNAMIC_NAME = 'wp-typia-e2e/migration-dynamic';
const TYPE_NAME = 'wp-typia-e2e/migration-type';
const COMPOUND_NAME = 'wp-typia-e2e/migration-compound';
const COMPOUND_ITEM_NAME = 'wp-typia-e2e/migration-compound-item';
const STEPS_NAME = 'wp-typia-e2e/saved-steps';
const NOTE_NAME = 'wp-typia-e2e/saved-note';

interface ParsedBlock {
  attributes: Record<string, unknown>;
  innerBlocks: Array<{ attributes: Record<string, unknown>; name: string }>;
  isValid: boolean;
  serialized: string;
}

/**
 * Render a block with a version's own save and attribute schema, as that
 * version would have saved it, and wrap it in the block comment that stores
 * `commentAttributes`. The basic template stores every attribute, `content`
 * included, in the comment.
 */
async function renderSavedBlock(
  wpPage: WordPressPage,
  version: 'legacy' | 'current',
  attributes: Record<string, unknown>,
  commentAttributes: Record<string, unknown>,
  {
    blockName = BLOCK_NAME,
    innerBlocks = [],
  }: {
    blockName?: string;
    innerBlocks?: Array<{ attributes: Record<string, unknown>; name: string }>;
  } = {},
): Promise<string> {
  return wpPage.page.evaluate(
    ({ blockName, version, attributes, commentAttributes, innerBlocks }) => {
      const { blocks } = (window as any).wp;
      const blockType = blocks.getBlockType(blockName);
      const deprecation = blockType.deprecated[0];
      const versionType =
        version === 'legacy'
          ? {
              ...blockType,
              attributes: deprecation.attributes,
              save: deprecation.save,
              supports: deprecation.supports ?? {},
            }
          : blockType;
      const html = blocks.getSaveContent(
        versionType,
        attributes,
        innerBlocks.map((inner: { attributes: object; name: string }) =>
          blocks.createBlock(inner.name, inner.attributes),
        ),
      );
      return `<!-- wp:${blockName} ${JSON.stringify(commentAttributes)} -->\n${html}\n<!-- /wp:${blockName} -->`;
    },
    { blockName, version, attributes, commentAttributes, innerBlocks },
  );
}

/** Save `content` as a draft and open it in the editor. */
async function openSavedContent(
  wpPage: WordPressPage,
  content: string,
  blockName = BLOCK_NAME,
): Promise<ParsedBlock> {
  const postId = await wpPage.page.evaluate(async (postContent) => {
    const post = await (window as any).wp.apiFetch({
      data: { content: postContent, status: 'draft', title: 'Migration' },
      method: 'POST',
      path: '/wp/v2/posts',
    });
    return post.id as number;
  }, content);
  await wpPage.openPostEditor(postId);
  return readEditorBlock(wpPage, blockName);
}

function readEditorBlock(
  wpPage: WordPressPage,
  blockName: string,
): Promise<ParsedBlock> {
  return wpPage.page.evaluate((blockName) => {
    const { blocks, data } = (window as any).wp;
    const block = data
      .select('core/block-editor')
      .getBlocks()
      .find((candidate: any) => candidate.name === blockName);
    return {
      attributes: block.attributes,
      innerBlocks: block.innerBlocks.map((inner: any) => ({
        attributes: inner.attributes,
        name: inner.name,
      })),
      isValid: block.isValid,
      serialized: blocks.serialize([block]),
    };
  }, blockName);
}

/** Check the bytes WordPress persisted as well as what a second parse sees. */
async function saveAndReopen(wpPage: WordPressPage, blockName: string) {
  const postId = await wpPage.getCurrentPostId();
  // Loading a deprecation alone does not mark the post content as edited.
  // Make a real content edit without changing the migrated block's values.
  await wpPage.page.evaluate(() => {
    const { blocks, data } = (window as any).wp;
    data.dispatch('core/block-editor').insertBlocks(
      [
        blocks.createBlock('core/paragraph', {
          content: 'Updated introduction',
        }),
      ],
      0,
    );
  });
  await wpPage.savePost();
  const saved = await wpPage.page.evaluate(async (id) => {
    const post = await (window as any).wp.apiFetch({
      path: `/wp/v2/posts/${id}?context=edit`,
    });
    return post.content.raw as string;
  }, postId);
  await wpPage.openPostEditor(postId);
  const block = await readEditorBlock(wpPage, blockName);
  expect(block.isValid).toBe(true);
  return { block, saved };
}

test('a Playground preview uses the real block defaults and survives saving a draft', async ({ page }) => {
  test.skip(
    process.env.WP_TYPIA_REQUIRE_MIGRATION_FIXTURE !== '1' &&
    !fs.existsSync('.e2e/wp-typia-preview.php'),
    'Build the migration e2e fixture to mount the Playground hook.',
  );
  const wpPage = new WordPressPage(page);
  await wpPage.login();
  await page.goto('/wp-admin/post-new.php?wp-typia-preview=1');
  await wpPage.createPost('Shared preview');
  await expect(wpPage.getBlockLocator(BLOCK_NAME)).toBeVisible();
  const initial = await readEditorBlock(wpPage, BLOCK_NAME);
  expect(initial.isValid).toBe(true);
  const { block, saved } = await saveAndReopen(wpPage, BLOCK_NAME);
  expect(saved).toContain('<!-- wp:' + BLOCK_NAME);
  expect(block.attributes.content).toEqual(initial.attributes.content);
});

test.describe('generated block deprecations', () => {
  test.describe.configure({ mode: 'serial' });

  let wpPage: WordPressPage;

  test.beforeEach(async ({ page }) => {
    wpPage = new WordPressPage(page);
    await wpPage.login();
    await wpPage.createPost('Migration fixture');
    const registered = await page.evaluate(
      (blockNames) =>
        blockNames.every((blockName) =>
          Boolean((window as any).wp.blocks.getBlockType(blockName)),
        ),
      [BLOCK_NAME, DYNAMIC_NAME, TYPE_NAME, COMPOUND_NAME, COMPOUND_ITEM_NAME, STEPS_NAME, STEPS_NAME + '-item', NOTE_NAME],
    );
    const hint =
      'Run `node scripts/build-migration-e2e-fixture.mjs` before starting wp-env.';
    // CI builds the fixtures, so a missing block there is a failure.
    if (!registered && process.env.WP_TYPIA_REQUIRE_MIGRATION_FIXTURE === '1') {
      throw new Error(
        `The migration fixture blocks are not registered. ${hint}`,
      );
    }
    test.skip(!registered, hint);
  });

  test('a block whose markup changed migrates through its deprecation', async () => {
    // A hidden v1 block saves `is-hidden` markup that v2 renders only for
    // `show: false`, so v2 finds the markup invalid.
    const content = await renderSavedBlock(
      wpPage,
      'legacy',
      { align: 'wide', content: 'Hidden text', isVisible: false },
      { align: 'wide', content: 'Hidden text', isVisible: false },
    );
    expect(content).toContain('alignwide');

    const block = await openSavedContent(wpPage, content);

    expect(block.isValid).toBe(true);
    expect(block.attributes).toMatchObject({
      align: 'wide',
      content: 'Hidden text',
      show: false,
    });
    expect(block.attributes).not.toHaveProperty('isVisible');
    expect(block.serialized).toContain('"show":false');
    const { saved, block: reopened } = await saveAndReopen(wpPage, BLOCK_NAME);
    expect(saved).toContain('"align":"wide"');
    expect(saved).toContain('alignwide');
    expect(saved).toContain('"show":false');
    expect(saved).not.toContain('isVisible');
    expect(reopened.attributes).toMatchObject({ align: 'wide', show: false });
  });

  // Each draft goes straight into the v3 editor. All three versions have
  // a null save, so the stored key is the only evidence for isEligible.
  // A valid fallback of "left" or the other edge's valid result must fail.
  for (const [version, key, savedAlignment, alignment] of [
    ['v1', 'isVisible', 'justify', 'center'],
    ['v2', 'show', 'justify', 'right'],
    ['v3', 'visible', 'center', 'center'],
  ] as const) {
    test(`a ${version} dynamic draft opens directly in v3 and stays hidden after saving`, async () => {
      const text = `Server text from ${version}`;
      const common = { content: text, lock: { move: true }, schemaVersion: 5 };
      const attributes = JSON.stringify({ ...common, [key]: false, alignment: savedAlignment });
      const content = `<!-- wp:${DYNAMIC_NAME} ${attributes} /-->`;
      const block = await openSavedContent(wpPage, content, DYNAMIC_NAME);
      const expected = { ...common, visible: false, alignment };
      expect(block.isValid).toBe(true);
      expect(block.attributes).toMatchObject(expected);
      expect(block.attributes).not.toHaveProperty('isVisible');
      expect(block.attributes).not.toHaveProperty('show');

      const { saved, block: reopened } = await saveAndReopen(wpPage, DYNAMIC_NAME);
      expect(saved).toContain('"visible":false');
      expect(saved).toContain(`"alignment":"${alignment}"`);
      expect(saved).not.toContain('"justify"');
      expect(saved).not.toContain('"isVisible"');
      expect(saved).not.toContain('"show"');
      expect(saved.trim()).toMatch(/\/-->$/);
      expect(reopened.attributes).toMatchObject(expected);
      const preview = await wpPage.previewPost();
      await expect(
        preview.locator('.wp-block-wp-typia-e2e-migration-dynamic'),
      ).toHaveText(`Hidden: ${text}`);
    });
  }

  for (const [version, value] of [
    ['legacy', 7],
    ['current', 'already-current'],
  ] as const) {
    test(`the ${version} scalar survives unchanged markup and a second parse`, async () => {
      const common = {
        content: 'Versioned field',
        align: 'wide',
        lock: { move: true },
      };
      const attributes = { ...common, schemaVersion: value };
      const content = await renderSavedBlock(
        wpPage, version, attributes, attributes, { blockName: TYPE_NAME },
      );
      const block = await openSavedContent(wpPage, content, TYPE_NAME);
      const expected = { ...common, schemaVersion: String(value) };
      expect(block.isValid).toBe(true);
      expect(block.attributes).toMatchObject(expected);
      const { saved, block: reopened } = await saveAndReopen(wpPage, TYPE_NAME);
      expect(saved).toContain(`"schemaVersion":"${String(value)}"`);
      expect(saved).toContain('"align":"wide"');
      expect(reopened.attributes).toMatchObject(expected);
      expect(reopened.isValid).toBe(true);
    });
  }

  test('a block with valid markup migrates through isEligible', async () => {
    // `schemaVersion` is not part of the markup, so the v1 block is valid in
    // v2. Only `isEligible` can migrate it. Support attributes such as
    // `align` and `lock` must not stop the version from matching.
    const content = await renderSavedBlock(
      wpPage,
      'legacy',
      { align: 'full', content: 'Valid text', schemaVersion: 5 },
      {
        align: 'full',
        content: 'Valid text',
        lock: { move: true },
        schemaVersion: 5,
      },
    );

    const block = await openSavedContent(wpPage, content);

    expect(block.isValid).toBe(true);
    expect(block.attributes).toMatchObject({
      align: 'full',
      content: 'Valid text',
      lock: { move: true },
      schemaRevision: 5,
    });
    expect(block.serialized).toContain('"align":"full"');
    expect(block.serialized).toContain('"schemaRevision":5');
    expect(block.serialized).not.toContain('schemaVersion');
  });

  test('the published Playground example opens with both v1 values intact', async () => {
    const source = fs.readFileSync('apps/docs/playground/v1.html', 'utf8');
    const block = await openSavedContent(wpPage, source);
    expect(block.isValid).toBe(true);
    expect(block.attributes).toMatchObject({
      content: 'This sentence was written in version 1.',
      schemaRevision: 5,
      show: false,
    });
    expect(block.serialized).not.toContain('isVisible');
    expect(block.serialized).not.toContain('schemaVersion');
  });

  test('the type Playground preserves the string and the original width', async () => {
    const source = fs.readFileSync('apps/docs/playground/type.html', 'utf8');
    const block = await openSavedContent(wpPage, source, TYPE_NAME);
    expect(block.isValid).toBe(true);
    expect(block.attributes).toMatchObject({
      align: 'wide',
      lock: { move: true },
      schemaVersion: '7',
    });
    const { saved, block: reopened } = await saveAndReopen(wpPage, TYPE_NAME);
    expect(saved).toContain('"schemaVersion":"7"');
    expect(reopened.attributes).toMatchObject({
      align: 'wide',
      schemaVersion: '7',
    });
  });

  test('both Playground comments migrate to v3 on the same page', async () => {
    const source = fs.readFileSync('apps/docs/playground/dynamic.html', 'utf8');
    const first = await openSavedContent(wpPage, source, DYNAMIC_NAME);
    expect(first.isValid).toBe(true);
    const { saved } = await saveAndReopen(wpPage, DYNAMIC_NAME);
    expect(saved.match(/"visible":false/gu)).toHaveLength(2);
    expect(saved).not.toContain('"isVisible":');
    expect(saved).not.toContain('"show":');
    const preview = await wpPage.previewPost();
    await expect(
      preview.locator('.wp-block-wp-typia-e2e-migration-dynamic'),
    ).toHaveText([
      'Hidden: First notice, saved in v1',
      'Hidden: Second notice, saved in v2',
    ]);
    await preview.close();
  });

  test('compound insertion seeds an empty parent once and keeps supplied children', async ({ page }) => {
    const warnings: string[] = [];
    page.on('console', (message) => {
      if (/template prop of InnerBlocks/.test(message.text())) {
        warnings.push(message.text());
      }
    });

    const template = await page.evaluate(([parent, item]) => {
      const { blocks, data } = (window as any).wp;
      const supplied = blocks.createBlock(item, { title: 'Already here' });
      data.dispatch('core/block-editor').insertBlocks([
        blocks.createBlock(parent),
        blocks.createBlock(parent, {}, [supplied]),
      ]);
      return blocks.getBlockType(parent).template;
    }, [COMPOUND_NAME, COMPOUND_ITEM_NAME]);
    expect(template).toHaveLength(2);

    const titles = () => page.evaluate((name) => {
      const store = (window as any).wp.data.select('core/block-editor');
      const parents: ParsedBlock[] = store.getBlocks().filter(
        (block: { name: string }) => block.name === name,
      );
      return parents.map((block) =>
        block.innerBlocks.map((item) => item.attributes.title),
      );
    }, COMPOUND_NAME);
    const expected = [['First Item', 'Second Item'], ['Already here']];
    await expect.poll(titles).toEqual(expected);
    await saveAndReopen(wpPage, COMPOUND_NAME);
    await expect.poll(titles).toEqual(expected);
    expect(warnings).toEqual([]);
  });

  test('PHP-rendered blocks keep authored text and the supplied item on save', async ({ page }) => {
    await page.evaluate(([steps, note]) => {
      const { blocks, data } = (window as any).wp;
      const item = blocks.createBlock(steps + '-item', {
        title: 'Edited step',
        body: 'Only one step belongs here.',
      });
      data.dispatch('core/block-editor').insertBlocks([
        blocks.createBlock(steps, { heading: 'My steps', intro: 'Read this first' }, [item]),
        blocks.createBlock(note, { content: 'My saved note' }),
      ]);
    }, [STEPS_NAME, NOTE_NAME]);

    // A self-closing parent would silently bring back the starter items.
    const { block, saved } = await saveAndReopen(wpPage, STEPS_NAME);
    expect(saved).toContain('"heading":"My steps"');
    expect(saved).toContain('"intro":"Read this first"');
    expect(saved).toContain('"content":"My saved note"');
    expect(saved).toContain('<!-- wp:' + STEPS_NAME + '-item');
    expect(block.attributes).toMatchObject({ heading: 'My steps', intro: 'Read this first' });
    expect(block.innerBlocks).toEqual([
      {
        name: STEPS_NAME + '-item',
        attributes: expect.objectContaining({ title: 'Edited step', body: 'Only one step belongs here.' }),
      },
    ]);
    const note = await readEditorBlock(wpPage, NOTE_NAME);
    expect(note.isValid).toBe(true);
    expect(note.attributes.content).toBe('My saved note');

    const preview = await wpPage.previewPost();
    try {
      await expect(preview.getByText('My steps', { exact: true })).toBeVisible();
      await expect(preview.getByText('Read this first', { exact: true })).toBeVisible();
      await expect(preview.getByText('Edited step', { exact: true })).toBeVisible();
      await expect(preview.getByText('My saved note', { exact: true })).toBeVisible();
    } finally {
      await preview.close();
    }
  });

  test('the Playground parent updates its children exactly once', async () => {
    const source = fs.readFileSync('apps/docs/playground/compound.html', 'utf8');
    const first = await openSavedContent(wpPage, source, COMPOUND_NAME);
    const { block } = await saveAndReopen(wpPage, COMPOUND_NAME);
    for (const parent of [first, block]) {
      expect(parent.isValid).toBe(true);
      expect(parent.attributes.dividers).toBe(false);
      expect(parent.innerBlocks.map((item) => item.attributes.title)).toEqual([
        'Plain: First',
        'Plain: Second',
      ]);
    }
  });

  test('a block saved by the current version stays as it is', async () => {
    const content = await renderSavedBlock(
      wpPage,
      'current',
      { content: 'Current text', schemaRevision: 3, show: false },
      { content: 'Current text', schemaRevision: 3, show: false },
    );

    const block = await openSavedContent(wpPage, content);

    expect(block.isValid).toBe(true);
    expect(block.attributes).toMatchObject({
      content: 'Current text',
      schemaRevision: 3,
      show: false,
    });
  });
  test('a rule migrates the inner blocks of a compound block', async () => {
    // v1 saved `data-show-dividers="false"`; v2 renders it from `dividers`,
    // so the v1 parent is invalid and its deprecation runs. The rule's
    // `migrateInnerBlocks()` prefixes each item title.
    const content = await renderSavedBlock(
      wpPage,
      'legacy',
      { heading: 'Steps', intro: 'Intro', showDividers: false },
      { showDividers: false },
      {
        blockName: COMPOUND_NAME,
        innerBlocks: [
          {
            attributes: { body: 'One', title: 'First' },
            name: COMPOUND_ITEM_NAME,
          },
          {
            attributes: { body: 'Two', title: 'Second' },
            name: COMPOUND_ITEM_NAME,
          },
        ],
      },
    );

    const block = await openSavedContent(wpPage, content, COMPOUND_NAME);

    expect(block.isValid).toBe(true);
    expect(block.attributes).toMatchObject({
      dividers: false,
      heading: 'Steps',
    });
    expect(block.attributes).not.toHaveProperty('showDividers');
    expect(block.innerBlocks.map((inner) => inner.attributes.title)).toEqual([
      'Plain: First',
      'Plain: Second',
    ]);
    expect(block.serialized).toContain('Plain: First');
    const { saved, block: reopened } = await saveAndReopen(wpPage, COMPOUND_NAME);
    expect(saved).toContain('"dividers":false');
    expect(saved).not.toContain('showDividers');
    expect(reopened.innerBlocks.map((inner) => inner.attributes.title)).toEqual([
      'Plain: First',
      'Plain: Second',
    ]);
  });
});
