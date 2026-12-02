import { expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const exampleRequire = createRequire(
  path.resolve(import.meta.dir, '../../examples/my-typia-block/package.json'),
);
const wpScripts = exampleRequire.resolve(
  '@wordpress/scripts/bin/wp-scripts.js',
);

test('WordPress scripts lint Markdown and include untested files in Jest coverage', () => {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-typia-tool-compat-'));
  try {
    fs.writeFileSync(path.join(project, 'package.json'), '{"name":"tool-compat","private":true}');
    fs.writeFileSync(path.join(project, '.markdownlint.yaml'), 'default: true\n');
    fs.writeFileSync(path.join(project, 'README.md'), '# Sample\n\nInline math: $x + y$.\n');
    execFileSync('node', [wpScripts, 'lint-md-docs', 'README.md'], { cwd: project });

    const source = path.join(project, 'src');
    fs.mkdirSync(source);
    fs.writeFileSync(path.join(source, 'sum.js'), 'exports.sum = (a, b) => a + b;\n');
    fs.writeFileSync(path.join(source, 'unused.js'), 'exports.unused = () => 0;\n');
    const sumTest = [
      'const { sum } = require("./src/sum");',
      'test("sum", () => expect(sum(2, 3)).toBe(5));',
    ].join('\n');
    fs.writeFileSync(path.join(project, 'sum.test.js'), sumTest);
    const config = {
      testEnvironment: 'node',
      collectCoverageFrom: ['src/**/*.js'],
      coverageReporters: ['json'],
      transform: {},
    };
    execFileSync(
      'node',
      [wpScripts, 'test-unit-js', '--runInBand', '--coverage', '--config', JSON.stringify(config)],
      { cwd: project },
    );
    const coverageFile = path.join(project, 'coverage/coverage-final.json');
    const coverage = JSON.parse(fs.readFileSync(coverageFile, 'utf8'));
    const coveredFiles = Object.keys(coverage).map((file) => path.basename(file)).sort();
    expect(coveredFiles).toEqual(['sum.js', 'unused.js']);
  } finally {
    fs.rmSync(project, { recursive: true, force: true });
  }
}, 60_000);
