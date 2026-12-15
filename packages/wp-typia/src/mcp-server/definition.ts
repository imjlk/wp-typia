import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { invalidInput } from './workspace';

export type ToolContext = { root: string; signal: AbortSignal };
type Action = 'read' | 'write' | 'run';

// Produce discovery schemas and validate execution with the same Zod object.
// The SDK's low-level server lets us return the CLI failure fields for invalid
// arguments as well as for commands that reach the project.
export function tool<T extends z.ZodObject>(
  name: string,
  description: string,
  action: Action,
  schema: T,
  run: (input: z.output<T>, context: ToolContext) => unknown,
) {
  const inputSchema = z.toJSONSchema(schema, {
    target: 'draft-7',
    io: 'input',
  });
  const definition: Tool = {
    name,
    description,
    inputSchema: { ...inputSchema, type: 'object' } as Tool['inputSchema'],
    annotations: {
      readOnlyHint: action === 'read',
      destructiveHint: action !== 'read',
      openWorldHint: action === 'run',
    },
  };
  return {
    definition,
    call(args: unknown, context: ToolContext) {
      const parsed = schema.safeParse(args);
      if (!parsed.success) {
        invalidInput(parsed.error.issues.slice(0, 8).map((issue) =>
          (issue.path.join('.') || name) + ': ' + issue.message,
        ).join('\n'));
      }
      return run(parsed.data, context);
    },
  };
}

export const project = z.string().min(1).max(400).default('.')
  .describe('Existing plugin folder relative to --root. Defaults to the root itself.');
