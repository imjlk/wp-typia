import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  blockSpecSchema,
  parseBlockSpec,
} from '@wp-typia/project-tools/block-spec';
import { z } from 'zod';

import { tool } from './definition';
import { runCli } from './process';
import { invalidInput } from './workspace';

const slug = blockSpecSchema.shape.slug.unwrap();

const multiline = (value: string) => /[\r\n]/.test(value);

export const propose = tool(
  'propose_attributes',
  'Propose editable fields from example values. Review labels, links and defaults with the owner before creating the block.',
  'read',
  z.strictObject({
    slug,
    examples: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()]))
      .describe('Named example values such as title, description, buttonText, buttonUrl and backgroundColor.'),
  }),
  ({ slug, examples }) => {
    let hasBackground = false;
    const attributes = Object.entries(examples).map(([name, value]) => {
      const base = { name, type: typeof value, default: value };
      if (typeof value !== 'string') return base;
      if (
        !hasBackground && /color$/i.test(name) && /^#[a-f0-9]{6}$/i.test(value)
      ) {
        hasBackground = true;
        return { ...base, control: 'color' };
      }
      if (/url$/i.test(name) && (!value || /^https?:\/\//i.test(value))) {
        const key = name.slice(0, -3) + 'Text';
        const label = examples[key];
        const linkText = typeof label === 'string' && !multiline(label) ? key : undefined;
        return { ...base, control: 'url', linkText };
      }
      if (name === 'title' || name === 'headline')
        return { ...base, heading: true };
      if (name === 'description' || multiline(value))
        return { ...base, control: 'textarea' };
      return base;
    });
    return {
      spec: parseBlockSpec({ slug, attributes }),
      nextAction: 'Confirm the fields and example values. Pass the reviewed spec to create_block.',
    };
  },
);

export const create = tool(
  'create_block',
  'Create a new basic plugin in <root>/<spec.slug>. Uses the create --from-spec generator. Set install to run the package manager.',
  'run',
  z.strictObject({
    spec: z.strictObject({ ...blockSpecSchema.shape, slug }),
    withMigrationUi: z.boolean().default(true),
    packageManager: z.enum(['npm', 'bun', 'pnpm', 'yarn']).default('npm'),
    install: z.boolean().default(false),
    dryRun: z.boolean().default(false),
  }),
  async (
    { spec, withMigrationUi, packageManager, install, dryRun },
    { root, signal },
  ) => {
    const input = parseBlockSpec(spec);
    const destination = path.join(root, spec.slug);
    if (fs.lstatSync(destination, { throwIfNoEntry: false })) {
      invalidInput('This project already exists. Choose another slug or use read_types.');
    }
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-typia-spec-'));
    try {
      const file = path.join(scratch, 'block.json');
      fs.writeFileSync(file, JSON.stringify(input), { mode: 0o600 });
      const result = await runCli(root, signal, [
        'create', spec.slug, '--template', 'basic', '--from-spec', file,
        '--yes', '--package-manager', packageManager,
        ...(withMigrationUi ? ['--with-migration-ui'] : []),
        ...(install && !dryRun ? [] : ['--no-install']),
        ...(dryRun ? ['--dry-run'] : []),
      ]);
      return {
        project: spec.slug, dryRun, installed: !dryRun && install,
        completion: result,
        nextAction: dryRun
          ? 'Review the plan before creating the plugin.'
          : (install ? '' : 'Install project dependencies. ') + 'Run sync, check_code and build.',
      };
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  },
);
