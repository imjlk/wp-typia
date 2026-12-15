import packageJson from '../../package.json';
import { formatAddKindList } from '../add-kind-ids';
import {
  ADD_OPTION_METADATA,
  CREATE_OPTION_METADATA,
  DOCTOR_OPTION_METADATA,
  formatPortableCliOptionHelp,
  GLOBAL_OPTION_METADATA,
  INIT_OPTION_METADATA,
  MCP_OPTION_METADATA,
  MIGRATE_OPTION_METADATA,
  PLAYGROUND_OPTION_METADATA,
  SKILLS_OPTION_METADATA,
  SYNC_OPTION_METADATA,
  TEMPLATES_OPTION_METADATA,
  type CommandOptionMetadataMap,
} from '../command-option-metadata';
import {
  WP_TYPIA_CANONICAL_CREATE_USAGE,
  WP_TYPIA_CANONICAL_MIGRATE_USAGE,
  WP_TYPIA_FUTURE_COMMAND_TREE,
  WP_TYPIA_PORTABLE_CLI_TOP_LEVEL_COMMAND_NAMES,
  WP_TYPIA_POSITIONAL_ALIAS_USAGE,
  suggestTopLevelCommandTypo,
} from '../command-contract';
import type { PrintLine } from '../print-line';
import { printBlock } from '../print-block';
import type { PortableCliExecutableCommandName } from './types';

export const STANDALONE_GUIDANCE_LINE =
  'Standalone wp-typia binaries are available from the GitHub release assets.';

export const PORTABLE_CLI_RUNTIME_SUMMARY_LINES = [
  'Runtime: Node-first wp-typia CLI',
  'Gunshi provides the `complete` integration; the command registry owns shared dispatch and diagnostics.',
  'Supported command surfaces include create/init/add/migrate flows, doctor, sync, templates, playground, MCP, skills, completions, --help, and --version.',
  STANDALONE_GUIDANCE_LINE,
  'Output markers: WP_TYPIA_ASCII=1 forces ASCII markers, WP_TYPIA_ASCII=0 opts back into Unicode markers, and non-empty NO_COLOR requests ASCII markers when WP_TYPIA_ASCII is unset.',
];

export const PORTABLE_CLI_NO_COMMAND_REASON_LINE =
  'No command provided. Run wp-typia --help for usage information.';

export type PortableCliCommandHelpConfig = {
  bodyLines?: string[];
  heading: string;
  optionMetadata: CommandOptionMetadataMap;
};

export function renderGeneralHelp(printLine: PrintLine) {
  printBlock(printLine, [
    `wp-typia ${packageJson.version}`,
    '',
    'Canonical CLI package for wp-typia scaffolding and project workflows.',
    '',
    ...PORTABLE_CLI_RUNTIME_SUMMARY_LINES,
    '',
    'Commands:',
    ...WP_TYPIA_FUTURE_COMMAND_TREE.map(
      (command) => `- ${command.name}: ${command.description}`,
    ),
    '',
    'Canonical usage:',
    `- ${WP_TYPIA_CANONICAL_CREATE_USAGE}`,
    '- wp-typia init [project-dir]',
    `- ${WP_TYPIA_CANONICAL_MIGRATE_USAGE}`,
    `- ${WP_TYPIA_POSITIONAL_ALIAS_USAGE}`,
    '',
    'Global flags:',
    ...formatPortableCliOptionHelp(GLOBAL_OPTION_METADATA),
  ]);
}

export function renderNoCommandHelp(printLine: PrintLine) {
  printBlock(printLine, [PORTABLE_CLI_NO_COMMAND_REASON_LINE, '']);
  renderGeneralHelp(printLine);
}

export function renderUnknownHelpTarget(
  printLine: PrintLine,
  target: string,
) {
  const suggestion = suggestTopLevelCommandTypo(target);

  printBlock(printLine, [
    `Unknown help target "${target}".`,
    ...(suggestion
      ? [`Did you mean "${suggestion}"? Run wp-typia ${suggestion} --help.`]
      : []),
    `Supported commands: ${WP_TYPIA_PORTABLE_CLI_TOP_LEVEL_COMMAND_NAMES.join(
      ', ',
    )}.`,
    'Run wp-typia --help for general usage.',
  ]);
}

export function renderPortableCliCommandHelp(
  printLine: PrintLine,
  config: PortableCliCommandHelpConfig,
) {
  const commandOptionNames = new Set(Object.keys(config.optionMetadata));
  const globalOptionMetadata = Object.fromEntries(
    Object.entries(GLOBAL_OPTION_METADATA).filter(
      ([name]) => !commandOptionNames.has(name),
    ),
  );
  const globalFlagLines = formatPortableCliOptionHelp(globalOptionMetadata);

  printBlock(printLine, [
    config.heading,
    '',
    ...PORTABLE_CLI_RUNTIME_SUMMARY_LINES,
    '',
    ...(config.bodyLines ? [...config.bodyLines, ''] : []),
    'Supported flags:',
    ...formatPortableCliOptionHelp(config.optionMetadata),
    ...(globalFlagLines.length > 0
      ? ['', 'Global flags:', ...globalFlagLines]
      : []),
  ]);
}

const PORTABLE_CLI_COMMAND_HELP_CONFIG = {
  add: {
    bodyLines: [`Supported kinds: ${formatAddKindList()}`],
    heading: 'Usage: wp-typia add <kind> <name>',
    optionMetadata: ADD_OPTION_METADATA,
  },
  create: {
    bodyLines: [
      'Use wp-typia create --from-spec block.spec.json --yes when the spec supplies a slug. You can also pass a project directory.',
    ],
    heading: `Usage: ${WP_TYPIA_CANONICAL_CREATE_USAGE}`,
    optionMetadata: CREATE_OPTION_METADATA,
  },
  doctor: {
    bodyLines: [
      'Runs read-only environment readiness checks. Official wp-typia workspace roots also get inventory, source-tree drift, iframe/API v3 compatibility, and shared convention checks. Use --workspace-only for CI gates that should fail only on workspace-scoped checks while keeping environment failures advisory. Use --wp-version-check to compare generated feature floors with plugin bootstrap headers.',
      'Use --probe-lint in a trusted project to write a temporary TSX example and run the local ttsc with its plugins. The example is removed after the check.',
      'In adopted @wordpress/create-block projects, doctor checks the block list, dependencies and generated metadata.',
    ],
    heading:
      'Usage: wp-typia doctor [--format json] [--workspace-only] [--wp-version-check] [--probe-lint]',
    optionMetadata: DOCTOR_OPTION_METADATA,
  },
  mcp: {
    bodyLines: [
      'Use wp-typia mcp serve --root <trusted-folder> for an MCP client. Keep stdin and stdout open for JSON-RPC.',
      'Inspect or sync schema-driven MCP metadata from configured mcp.schemaSources. The default sync output is .wp-typia/mcp; pass --output-dir for a custom path.',
      'Use mcp call --tool migration-plan --from-migration-version v1 --format json to preview a migration. Of the three mcp call tools, only migration-scaffold writes files.',
    ],
    heading: 'Usage: wp-typia mcp <serve|list|sync|call>',
    optionMetadata: MCP_OPTION_METADATA,
  },
  init: {
    bodyLines: [
      'Preview-by-default retrofit planner for existing WordPress block or plugin projects. Re-run with --apply to write package.json updates and helper scripts.',
      'For @wordpress/create-block projects, preview typed sync for blocks in `src/<slug>/` without moving the source files.',
    ],
    heading: 'Usage: wp-typia init [project-dir]',
    optionMetadata: INIT_OPTION_METADATA,
  },
  migrate: {
    bodyLines: [
      'Run `wp-typia migrate` for subcommands and examples of version labels.',
      'Use --strict with doctor, verify or release to require approved removals and expected values in fixtures.',
      'Run `wp-typia migrate verify --all --deprecations` to check generated eligibility and migration callbacks in Node. Check saved markup in WordPress.',
      'Use `wp-typia migrate preview-reuse --all` to compare earlier rules without running them or writing files.',
      'After scaffolding, add --apply to copy reviewed entries into current direct rules.',
      'For @wordpress/create-block projects, `wp-typia init` previews typed sync. `migrate init` does not discover `src/<slug>/` blocks.',
    ],
    heading: `Usage: ${WP_TYPIA_CANONICAL_MIGRATE_USAGE}`,
    optionMetadata: MIGRATE_OPTION_METADATA,
  },
  playground: {
    bodyLines: [
      'Run the plugin-zip script first. The default writes a local Blueprint bundle without uploading files.',
      'Use --blueprint-url for a hosted bundle or --plugin-url for a hosted plugin ZIP.',
      'Only use --embed if everyone with the link may read the packaged plugin.',
    ],
    heading: 'Usage: wp-typia playground [options]',
    optionMetadata: PLAYGROUND_OPTION_METADATA,
  },
  skills: {
    bodyLines: [
      'List detected coding agents or generate a compact wp-typia SKILL.md from command metadata.',
      'Use --local to install project-local skills; generated universal skills under .agents/skills/wp-typia/ are added to .gitignore.',
    ],
    heading: 'Usage: wp-typia skills <list|sync>',
    optionMetadata: SKILLS_OPTION_METADATA,
  },
  sync: {
    heading: 'Usage: wp-typia sync [ai]',
    optionMetadata: SYNC_OPTION_METADATA,
  },
  templates: {
    heading: 'wp-typia templates <list|inspect>',
    optionMetadata: TEMPLATES_OPTION_METADATA,
  },
  complete: {
    bodyLines: ['Generate shell completion scripts for bash, zsh, fish, or powershell.'],
    heading: 'Usage: wp-typia complete <shell>',
    optionMetadata: {},
  },
  completions: {
    bodyLines: ['Legacy alias for `wp-typia complete <shell>`.'],
    heading: 'Usage: wp-typia completions <shell>',
    optionMetadata: {},
  },
} satisfies Record<PortableCliExecutableCommandName, PortableCliCommandHelpConfig>;

export const PORTABLE_CLI_HELP_RENDERERS = Object.fromEntries(
  Object.entries(PORTABLE_CLI_COMMAND_HELP_CONFIG).map(([command, config]) => [
    command,
    (printLine: PrintLine) => renderPortableCliCommandHelp(printLine, config),
  ]),
) as Record<PortableCliExecutableCommandName, (printLine: PrintLine) => void>;
