import { expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const command = path.resolve(
  import.meta.dir,
  '../../scripts/build-migration-playground.mjs',
);

function files(directory: string, names: string[]) {
  fs.mkdirSync(directory, { recursive: true });
  for (const file of names) {
    fs.writeFileSync(path.join(directory, file), file);
  }
}

test('each Playground contains only its plugin and the required runtime files', () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-typia-playgrounds-'));
  const fixture = (slug: string) => path.join(cwd, '.e2e', 'migration-' + slug);
  try {
    const scripts = ['index.js', 'index.asset.php', 'unrelated.php'];
    const styles = ['style-index.css', 'style-index-rtl.css'];
    for (const slug of ['fixture', 'type', 'dynamic', 'compound']) {
      files(fixture(slug), [`migration-${slug}.php`]);
      const build = path.join(fixture(slug), 'build');
      files(path.join(build, 'migrations'), ['private.json']);
      if (slug === 'compound') {
        const parent = path.join(build, 'blocks/migration-compound');
        files(parent, [...scripts, ...styles]);
        files(parent + '-item', [...scripts, 'block.json']);
        fs.writeFileSync(
          path.join(parent, 'block.json'),
          JSON.stringify({ attributes: { dividers: { type: 'boolean' } } }),
        );
        continue;
      }
      files(build, [
        ...scripts,
        ...styles,
        'index.css',
        'index-rtl.css',
        'render.php',
      ]);
      fs.writeFileSync(
        path.join(build, 'block.json'),
        JSON.stringify({
          name: 'wp-typia-e2e/migration-' + slug,
          attributes: {
            show: {},
            schemaRevision: {},
            visible: {},
            schemaVersion: { type: 'string' },
          },
          editorScript: 'file:./index.js',
          editorStyle: 'file:./index.css',
        }),
      );
    }
    const plugin = path.join(cwd, 'examples/persistence-examples');
    files(plugin, ['persistence-examples.php']);
    files(path.join(plugin, 'inc'), ['wordpress-ai.php']);
    const blocks = path.join(plugin, 'build/blocks');
    for (const name of ['counter', 'like-button']) {
      files(path.join(blocks, name), [
        ...scripts,
        ...styles,
        'block.json',
        'render.php',
        'typia-validator.php',
        'interactivity.js',
        'interactivity.asset.php',
      ]);
    }
    files(path.join(blocks, 'counter/wordpress-ai'), [
      'counter.abilities.json',
      'counter-response.ai.schema.json',
    ]);
    files(path.join(blocks, 'counter/api-schemas'), [
      'counter-query.schema.json',
      'counter-bootstrap-query.schema.json',
      'increment-request.schema.json',
      'irrelevant.schema.json',
    ]);
    const likeSchemas = path.join(blocks, 'like-button/api-schemas');
    files(likeSchemas, [
      'like-status-query.schema.json',
      'like-bootstrap-query.schema.json',
      'toggle-like-request.schema.json',
    ]);
    const run = () =>
      execFileSync('node', [command, '--all'], {
        cwd,
        stdio: 'pipe',
      });
    run();
    const output = path.join(cwd, '.e2e/playground');
    expect(fs.readdirSync(output).sort()).toEqual([
      'compound.json',
      'dynamic.json',
      'migration.json',
      'persistence.json',
      'type.json',
    ]);
    const read = (file: string) => {
      const bytes = fs.readFileSync(path.join(output, file + '.json'), 'utf8');
      expect(bytes).not.toMatch(
        /private\.json|unrelated\.php|irrelevant\.schema/u,
      );
      const doc = JSON.parse(bytes);
      expect(doc.steps[0].pluginData.resource).toBe('literal:directory');
      expect(doc.steps[0].options.activate).toBe(true);
      return doc;
    };
    expect(read('migration').steps[1].code).toContain('"before":[false,5]');
    expect(read('type').steps[1].code).toContain('"before":[7]');
    const dynamic = read('dynamic');
    expect(dynamic.steps[1].code).toContain('"before":[false,false]');
    expect(dynamic.steps[0].pluginData.files.build['render.php']).toBe(
      'render.php',
    );
    const compound = read('compound');
    expect(
      Object.keys(compound.steps[0].pluginData.files.build.blocks),
    ).toEqual(['migration-compound', 'migration-compound-item']);
    const persistence = read('persistence');
    expect(persistence.landingPage).toBe('/?p=7306');
    expect(persistence.steps[1].code).toContain("'post_status' => 'publish'");
    const runtime = persistence.steps[0].pluginData.files.build.blocks;
    expect(Object.keys(runtime.counter['api-schemas'])).toHaveLength(3);
    expect(Object.keys(runtime['like-button']['api-schemas'])).toHaveLength(3);
    fs.unlinkSync(path.join(likeSchemas, 'like-bootstrap-query.schema.json'));
    expect(run).toThrow('like-bootstrap-query.schema.json');
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});
