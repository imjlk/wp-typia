export type CommandOptionMetadata = {
  argumentKind?: 'flag';
  choices?: readonly string[];
  defaultValue?: string;
  description: string;
  hidden?: boolean;
  repeatable?: boolean;
  requireBareFlag?: boolean;
  short?: string;
  type: 'boolean' | 'string';
};

export type CommandOptionMetadataMap = Record<string, CommandOptionMetadata>;

export type ParsedCommandArgv = {
  flags: Record<string, unknown>;
  positionals: string[];
};

export type ShortOptionDescriptor = {
  name: string;
  type: CommandOptionMetadata['type'];
};

export type CommandOptionParser = {
  bareFlagNames?: Set<string>;
  booleanOptionNames: Set<string>;
  repeatableOptionNames: Set<string>;
  shortFlagMap: Map<string, ShortOptionDescriptor>;
  stringOptionNames: Set<string>;
};

export type CommandOptionGroupName =
  | 'global'
  | 'create'
  | 'add'
  | 'init'
  | 'migrate'
  | 'mcp'
  | 'playground'
  | 'skills'
  | 'sync'
  | 'doctor'
  | 'templates';
