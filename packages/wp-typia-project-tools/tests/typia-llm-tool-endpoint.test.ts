import { describe, expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import path from 'node:path';

import {
  createTempFixture,
  hasPhpBinary,
} from '../../../tests/helpers/file-fixtures.js';
import { buildTypiaLlmToolEndpointPhpSource } from '../src/runtime/add/cli-add-workspace-ai-templates.js';

const testWithPhp = test.skipIf(!hasPhpBinary());

describe('buildTypiaLlmToolEndpointPhpSource', () => {
  test('generates PHP that loads the llm application artifact', () => {
    const source = buildTypiaLlmToolEndpointPhpSource(
      'counter',
      'persistence-examples/v1',
      'persistence_examples',
      'persistence-examples',
    );

    expect(source).toContain('<?php');
    expect(source).toContain(
      'persistence_examples_counter_load_llm_application',
    );
    expect(source).toContain('counter.llm.application.json');
    expect(source).toContain('typia-llm/counter.llm.application.json');
  });

  test('registers a read-only tools endpoint and a dispatch endpoint', () => {
    const source = buildTypiaLlmToolEndpointPhpSource(
      'counter',
      'persistence-examples/v1',
      'persistence_examples',
      'persistence-examples',
    );

    expect(source).toContain("'/llm-tools/counter'");
    expect(source).toContain("'/llm-tools/counter/dispatch'");
    expect(source).toContain('WP_REST_Server::READABLE');
    expect(source).toContain('WP_REST_Server::CREATABLE');
    expect(source).toContain('rest_api_init');
  });

  test('dispatch handler routes tool calls through WP_Ability::execute', () => {
    const source = buildTypiaLlmToolEndpointPhpSource(
      'counter',
      'persistence-examples/v1',
      'persistence_examples',
      'persistence-examples',
    );

    expect(source).toContain('wp_get_ability');
    expect(source).toContain('$ability->execute');
    expect(source).toContain('persistence_examples_counter_dispatch_llm_tool');
  });

  test('returns 404 when the artifact is not found', () => {
    const source = buildTypiaLlmToolEndpointPhpSource(
      'counter',
      'persistence-examples/v1',
      'persistence_examples',
      'persistence-examples',
    );

    expect(source).toContain('typia_llm_artifact_not_found');
    expect(source).toContain('404');
  });

  testWithPhp('dispatches only an unambiguous registered ability', () => {
    const source = buildTypiaLlmToolEndpointPhpSource(
      'review',
      'my-plugin/v1',
      'my_plugin',
      'my-plugin',
    );
    const workspace = createTempFixture({ 'endpoint.php': source });
    try {
      const result = execFileSync(
        'php',
        [
          path.join(import.meta.dir, 'fixtures/llm-tool-lookup.php'),
          path.join(workspace, 'endpoint.php'),
        ],
        { encoding: 'utf8' },
      );
      expect(JSON.parse(result)).toEqual({
        short: [200, 17],
        missing: [404, 'ability_not_found'],
        denied: [403, 'ability_invalid_permissions'],
        custom: [404, 'ability_invalid_permissions'],
        anonymous: [401, 'ability_invalid_permissions'],
        ambiguous: [409, 'ambiguous_tool_name'],
        qualified: [200, 17],
        wrongNamespace: [404, 'ability_not_found'],
        executions: ['my-plugin/review-post', 'my-plugin/review-post'],
      });
    } finally {
      rmSync(workspace, { recursive: true, force: true });
    }
  });
});
