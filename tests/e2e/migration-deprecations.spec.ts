import { test, expect, WordPressPage } from './fixtures/wordpress';

/**
 * Opens blocks saved by an earlier schema version in the block editor and
 * checks that the deprecations `wp-typia migrate scaffold` generated migrate
 * them. The block comes from `scripts/build-migration-e2e-fixture.mjs`: v2
 * renames `isVisible` to `show` and `schemaVersion` to `schemaRevision`.
 */
const BLOCK_NAME = 'wp-typia-e2e/migration-fixture';

interface ParsedBlock {
  attributes: Record<string, unknown>;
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
): Promise<string> {
  return wpPage.page.evaluate(
    ({ blockName, version, attributes, commentAttributes }) => {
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
      const html = blocks.getSaveContent(versionType, attributes);
      return `<!-- wp:${blockName} ${JSON.stringify(commentAttributes)} -->\n${html}\n<!-- /wp:${blockName} -->`;
    },
    { blockName: BLOCK_NAME, version, attributes, commentAttributes },
  );
}

/** Save `content` as a draft and open it in the editor. */
async function openSavedContent(
  wpPage: WordPressPage,
  content: string,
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

  return wpPage.page.evaluate((blockName) => {
    const { blocks, data } = (window as any).wp;
    const block = data
      .select('core/block-editor')
      .getBlocks()
      .find((candidate: any) => candidate.name === blockName);
    return {
      attributes: block.attributes,
      isValid: block.isValid,
      serialized: blocks.serialize([block]),
    };
  }, BLOCK_NAME);
}

test.describe('generated block deprecations', () => {
  test.describe.configure({ mode: 'serial' });

  let wpPage: WordPressPage;

  test.beforeEach(async ({ page }) => {
    wpPage = new WordPressPage(page);
    await wpPage.login();
    await wpPage.createPost('Migration fixture');
    const registered = await page.evaluate(
      (blockName) =>
        Boolean((window as any).wp.blocks.getBlockType(blockName)),
      BLOCK_NAME,
    );
    const hint =
      'Run `node scripts/build-migration-e2e-fixture.mjs` before starting wp-env.';
    // CI builds the fixture, so a missing block there is a failure.
    if (!registered && process.env.WP_TYPIA_REQUIRE_MIGRATION_FIXTURE === '1') {
      throw new Error(`${BLOCK_NAME} is not registered. ${hint}`);
    }
    test.skip(!registered, hint);
  });

  test('a block whose markup changed migrates through its deprecation', async () => {
    // A hidden v1 block saves `is-hidden` markup that v2 renders only for
    // `show: false`, so v2 finds the markup invalid.
    const content = await renderSavedBlock(
      wpPage,
      'legacy',
      { content: 'Hidden text', isVisible: false },
      { content: 'Hidden text', isVisible: false },
    );

    const block = await openSavedContent(wpPage, content);

    expect(block.isValid).toBe(true);
    expect(block.attributes).toMatchObject({
      content: 'Hidden text',
      show: false,
    });
    expect(block.attributes).not.toHaveProperty('isVisible');
    expect(block.serialized).toContain('"show":false');
  });

  test('a block with valid markup migrates through isEligible', async () => {
    // `schemaVersion` is not part of the markup, so the v1 block is valid in
    // v2. Only `isEligible` can migrate it. `lock` comes from block supports
    // and must not stop the version from matching.
    const content = await renderSavedBlock(
      wpPage,
      'legacy',
      { content: 'Valid text', schemaVersion: 5 },
      { content: 'Valid text', lock: { move: true }, schemaVersion: 5 },
    );

    const block = await openSavedContent(wpPage, content);

    expect(block.isValid).toBe(true);
    expect(block.attributes).toMatchObject({
      content: 'Valid text',
      lock: { move: true },
      schemaRevision: 5,
    });
    expect(block.serialized).toContain('"schemaRevision":5');
    expect(block.serialized).not.toContain('schemaVersion');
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
});
