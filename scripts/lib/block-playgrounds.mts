import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const demo = new URL('../../apps/docs/playground/', import.meta.url);
const readDemo = (name: string) => fs.readFileSync(new URL(name, demo), 'utf8');

interface PluginFiles {
  [name: string]: string | PluginFiles;
}

// Only include reviewed runtime assets. The build can contain unrelated
// manifests, migration snapshots, source maps and development files.
function assets(directory: string, names: string[]): Record<string, string> {
  return Object.fromEntries(
    names.map((name) => [
      name,
      fs.readFileSync(path.join(directory, name), 'utf8'),
    ]),
  );
}

// These fixtures inherit a local Git name, or "Your Name" on a clean CI
// runner. Use the repository author in the public copy of each plugin.
function migrationPlugin(root: string, slug: string) {
  const file = slug + '.php';
  const { author } = JSON.parse(
    fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
  );
  const source = fs.readFileSync(path.join(root, file), 'utf8');
  return {
    [file]: source.replace(
      /^([ \t]*\*[ \t]+Author:[ \t]*).*$/mu,
      (_, prefix: string) => prefix + author,
    ),
  };
}

const scriptFiles = ['block.json', 'index.js', 'index.asset.php'];
const styles = ['style-index.css', 'style-index-rtl.css'];

interface Example {
  slug: string;
  files: PluginFiles;
  title: string;
  content: string;
  postId: number;
  output: string;
  published?: boolean;
}

function writeExample({
  slug,
  files,
  title,
  content,
  postId,
  output,
  published = false,
}: Example) {
  const seedDraft = `<?php
require_once '/wordpress/wp-load.php';
$admin = get_user_by( 'login', 'admin' );
wp_set_current_user( $admin->ID );
$key = $GLOBALS['wpdb']->get_blog_prefix() . 'persisted_preferences';
$preferences = get_user_meta( $admin->ID, $key, true ) ?: array();
$preferences['core/edit-post']['welcomeGuide'] = false;
update_user_meta( $admin->ID, $key, $preferences );
$content = <<<'HTML'
${content}
HTML;
$id = wp_insert_post( wp_slash( array(
  'import_id' => ${postId},
  'post_title' => '${title}',
  'post_content' => $content,
  'post_status' => '${published ? 'publish' : 'draft'}',
  'post_type' => 'post',
) ), true );
if ( is_wp_error( $id ) || ${postId} !== $id ) {
  throw new RuntimeException( 'Could not create the example post on this site.' );
}`;

  const blueprint = {
    $schema: 'https://playground.wordpress.net/blueprint-schema.json',
    landingPage: published
      ? `/?p=${postId}`
      : `/wp-admin/post.php?post=${postId}&action=edit`,
    login: true,
    steps: [
      {
        step: 'installPlugin',
        pluginData: { resource: 'literal:directory', name: slug, files },
        options: { activate: true },
      },
      { step: 'runPHP', code: seedDraft },
    ],
  };

  const file = path.resolve('.e2e/playground', output);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(blueprint) + '\n');
  console.log(`Wrote ${file}`);
}

function withComparison(
  slug: string,
  source: string,
  attribute: string,
  kind: 'rename' | 'type' | 'dynamic',
) {
  const root = path.resolve('.e2e', slug);
  const build = assets(path.join(root, 'build'), [
    ...scriptFiles,
    ...styles,
    'index.css',
    'index-rtl.css',
    ...(kind === 'dynamic' ? ['render.php'] : []),
  ]);
  const block = JSON.parse(build['block.json']);
  assert.equal(block.name, 'wp-typia-e2e/' + slug);
  assert.ok(
    block.attributes[attribute],
    'Build the current migration block first.',
  );
  const before = Array.from(
    source.matchAll(/<!-- wp:wp-typia-e2e\/[\w-]+ (\{.+?\}) (?:\/)?-->/gu),
    (match) => JSON.parse(match[1]),
  );
  assert.equal(before.length, kind === 'dynamic' ? 2 : 1);
  // Keep original values outside the migrated block without retaining old
  // field names in the serialized post.
  let comparison: object;
  if (kind === 'rename') {
    assert.ok(block.attributes.show);
    assert.equal(before[0].isVisible, false);
    assert.equal(typeof before[0].schemaVersion, 'number');
    comparison = { before: [before[0].isVisible, before[0].schemaVersion] };
  } else if (kind === 'type') {
    assert.equal(block.attributes.schemaVersion.type, 'string');
    assert.equal(typeof before[0].schemaVersion, 'number');
    comparison = { kind, before: [before[0].schemaVersion] };
  } else {
    assert.equal(before[0].isVisible, false);
    assert.equal(before[1].show, false);
    comparison = { kind, before: [before[0].isVisible, before[1].show] };
  }

  block.editorScript = [block.editorScript, 'file:./comparison.js'];
  block.editorStyle = [block.editorStyle, 'file:./comparison.css'];
  build['block.json'] = JSON.stringify(block);
  build['comparison.js'] = readDemo('comparison.js');
  build['comparison.css'] = readDemo('comparison.css');
  build['comparison.asset.php'] = `<?php return array(
  'dependencies' => array( 'wp-blocks', 'wp-block-editor', 'wp-data', 'wp-element' ),
  'version' => '2'
);`;
  const annotation = JSON.stringify(comparison);
  return {
    slug,
    files: { ...migrationPlugin(root, slug), build },
    content: `<!-- wp:wp-typia-demo/comparison ${annotation} /-->\n\n${source}`,
  };
}

function packageCompound() {
  const slug = 'migration-compound';
  const child = slug + '-item';
  const root = path.resolve('.e2e', slug);
  const directory = path.join(root, 'build/blocks');
  const parent = assets(path.join(directory, slug), [
    ...scriptFiles,
    ...styles,
  ]);
  assert.ok(JSON.parse(parent['block.json']).attributes.dividers);
  writeExample({
    slug,
    files: {
      ...migrationPlugin(root, slug),
      build: {
        blocks: {
          [slug]: parent,
          [child]: assets(path.join(directory, child), scriptFiles),
        },
      },
    },
    postId: 7305,
    title: 'Migrate two items inside their parent block',
    content: readDemo('compound.html').trim(),
    output: 'compound.json',
  });
}

function packagePersistence() {
  const slug = 'persistence-examples';
  const root = path.resolve('examples', slug);
  const directory = path.join(root, 'build/blocks');
  const files = [
    ...scriptFiles,
    ...styles,
    'render.php',
    'typia-validator.php',
    'interactivity.js',
    'interactivity.asset.php',
  ];
  writeExample({
    slug,
    files: {
      ...assets(root, [slug + '.php']),
      inc: assets(path.join(root, 'inc'), ['wordpress-ai.php']),
      build: {
        blocks: {
          counter: {
            ...assets(path.join(directory, 'counter'), files),
            'api-schemas': assets(path.join(directory, 'counter/api-schemas'), [
              'counter-query.schema.json',
              'counter-bootstrap-query.schema.json',
              'increment-request.schema.json',
            ]),
            'wordpress-ai': assets(
              path.join(directory, 'counter/wordpress-ai'),
              ['counter.abilities.json', 'counter-response.ai.schema.json'],
            ),
          },
          'like-button': {
            ...assets(path.join(directory, 'like-button'), files),
            'api-schemas': assets(
              path.join(directory, 'like-button/api-schemas'),
              [
                'like-status-query.schema.json',
                'like-bootstrap-query.schema.json',
                'toggle-like-request.schema.json',
              ],
            ),
          },
        },
      },
    },
    postId: 7306,
    title: 'What survives a page reload?',
    content: readDemo('persistence.html').trim(),
    published: true,
    output: 'persistence.json',
  });
}

/** Build one self-contained Blueprint per exercise after the editor tests. */
export function buildPlaygrounds(all: boolean) {
  const rename = withComparison(
    'migration-fixture',
    readDemo('v1.html').trim(),
    'schemaRevision',
    'rename',
  );
  writeExample({
    ...rename,
    title: 'From isVisible to show',
    postId: 7302,
    output: 'migration.json',
    content: readDemo('rename.html')
      .replace('<!-- blocks -->', () => rename.content)
      .trim(),
  });
  if (!all) {
    return;
  }
  writeExample({
    ...withComparison(
      'migration-type',
      readDemo('type.html').trim(),
      'schemaVersion',
      'type',
    ),
    title: 'A number becomes a string',
    postId: 7303,
    output: 'type.json',
  });
  writeExample({
    ...withComparison(
      'migration-dynamic',
      readDemo('dynamic.html').trim(),
      'visible',
      'dynamic',
    ),
    title: 'Two old blocks open directly in v3',
    postId: 7304,
    output: 'dynamic.json',
  });
  packageCompound();
  packagePersistence();
}
