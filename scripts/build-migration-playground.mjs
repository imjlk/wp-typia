#!/usr/bin/env node
/**
 * Package the built v2 E2E plugin and a v1 post in one self-contained
 * Playground Blueprint. Run after build-migration-e2e-fixture.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';

const slug = 'migration-fixture';
const fixture = path.resolve('.e2e', slug);
const demo = new URL('../apps/docs/playground/', import.meta.url);
const readDemo = (name) => fs.readFileSync(new URL(name, demo), 'utf8');
const postId = 7302;
const legacy = readDemo('v1.html').trim();
const comment = legacy.match(
  /^<!-- wp:wp-typia-e2e\/migration-fixture (.+) -->/u,
);
if (!comment)
  throw new Error('Expected a v1 migration block in playground/v1.html.');
const { isVisible, schemaVersion } = JSON.parse(comment[1]);
// Store only the original values so the comparison itself never serializes
// legacy attribute names into the updated draft.
const comparison = JSON.stringify({ before: [isVisible, schemaVersion] });

// Include only the files needed for this static block. Keep source trees,
// dependencies, caches and unrelated build output out of the public artifact.
const build = Object.fromEntries(
  [
    'block.json',
    'index.js',
    'index.asset.php',
    'index.css',
    'index-rtl.css',
    'style-index.css',
    'style-index-rtl.css',
  ].map((name) => [
    name,
    fs.readFileSync(path.join(fixture, 'build', name), 'utf8'),
  ]),
);
const block = JSON.parse(build['block.json']);
if (
  block.name !== 'wp-typia-e2e/migration-fixture' ||
  !block.attributes.show ||
  !block.attributes.schemaRevision
) {
  throw new Error(
    'Build the v2 migration fixture before packaging the Playground.',
  );
}
block.editorScript = [block.editorScript, 'file:./comparison.js'];
block.editorStyle = [block.editorStyle, 'file:./comparison.css'];
build['block.json'] = JSON.stringify(block);
build['comparison.js'] = readDemo('comparison.js');
build['comparison.css'] = readDemo('comparison.css');
build['comparison.asset.php'] = `<?php return array(
  'dependencies' => array( 'wp-blocks', 'wp-block-editor', 'wp-data', 'wp-element' ),
  'version' => '1'
);`;

const seedDraft = `<?php
require_once '/wordpress/wp-load.php';
$admin = get_user_by( 'login', 'admin' );
wp_set_current_user( $admin->ID );
$key = $GLOBALS['wpdb']->get_blog_prefix() . 'persisted_preferences';
$preferences = get_user_meta( $admin->ID, $key, true ) ?: array();
$preferences['core/edit-post']['welcomeGuide'] = false;
update_user_meta( $admin->ID, $key, $preferences );
$content = <<<'HTML'
<!-- wp:paragraph -->
<p>WordPress opened a v1 draft with the v2 block. Two attributes changed names. Both kept their values.</p>
<!-- /wp:paragraph -->

<!-- wp:wp-typia-demo/comparison ${comparison} /-->

${legacy}

<!-- wp:paragraph -->
<p>Select the sentence above. Switch <strong>Visible</strong> on and off in the block settings. Watch <code>show</code> change. Edit the sentence, save the draft and open the code editor to see the v2 block comment.</p>
<!-- /wp:paragraph -->
HTML;
$id = wp_insert_post( wp_slash( array(
  'import_id' => ${postId},
  'post_title' => 'From isVisible to show',
  'post_content' => $content,
  'post_status' => 'draft',
  'post_type' => 'post',
) ), true );
if ( is_wp_error( $id ) || ${postId} !== $id ) {
  throw new RuntimeException( 'Could not create the example draft on this site.' );
}`;

const blueprint = {
  $schema: 'https://playground.wordpress.net/blueprint-schema.json',
  landingPage: `/wp-admin/post.php?post=${postId}&action=edit`,
  login: true,
  steps: [
    {
      step: 'installPlugin',
      pluginData: {
        resource: 'literal:directory',
        name: slug,
        files: {
          [`${slug}.php`]: fs.readFileSync(
            path.join(fixture, `${slug}.php`),
            'utf8',
          ),
          build,
        },
      },
      options: { activate: true },
    },
    { step: 'runPHP', code: seedDraft },
  ],
};

const output = path.resolve('.e2e/playground/migration.json');
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, JSON.stringify(blueprint) + '\n');
console.log(`Wrote ${output}`);
