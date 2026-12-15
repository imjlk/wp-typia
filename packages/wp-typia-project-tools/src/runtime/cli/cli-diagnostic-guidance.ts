import type { CliDiagnosticCode } from './cli-diagnostics.js';

type Guidance = { userMessage: string; nextAction: string };

const messages = {
  'command-execution': {
    userMessage: 'The requested step could not finish.',
    nextAction: 'Check the first error in the details and fix it before trying again.',
  },
  'configuration-missing': {
    userMessage: 'Some project settings are missing.',
    nextAction: 'Open the project settings and add the items listed in the details.',
  },
  'dependencies-not-installed': {
    userMessage: 'This project needs a few tools before it can run.',
    nextAction: 'Install the project dependencies in its folder using the command in the project README.',
  },
  'doctor-check-failed': {
    userMessage: 'At least one project check failed.',
    nextAction: 'Fix the first item marked FAIL, then run wp-typia doctor again.',
  },
  'generated-artifact-drift': {
    userMessage: 'The files WordPress reads are missing or out of date.',
    nextAction: 'Run the suggested sync command in the project folder, then run wp-typia sync --check.',
  },
  'invalid-argument': {
    userMessage: 'One of the supplied settings cannot be used here.',
    nextAction: 'Check the value named in the details and choose a supported value.',
  },
  'invalid-command': {
    userMessage: 'This version of wp-typia does not recognize that command.',
    nextAction: 'Run wp-typia --help and choose a command from the list.',
  },
  'missing-argument': {
    userMessage: 'A required value is missing.',
    nextAction: 'Supply the name or option shown in the details and try again.',
  },
  'missing-build-artifact': {
    userMessage: 'Some files needed to run wp-typia are missing.',
    nextAction: 'Reinstall wp-typia or rebuild it if you are working from source.',
  },
  'outside-project-root': {
    userMessage: 'wp-typia could not find a block project in this folder.',
    nextAction: 'Open the folder that contains the project package.json and run the command there.',
  },
  'template-source-timeout': {
    userMessage: 'The template took too long to download.',
    nextAction: 'Check your connection or use a local copy of the template.',
  },
  'template-source-too-large': {
    userMessage: 'The template is too large to open safely.',
    nextAction: 'Choose a smaller template or remove unused files from your own template.',
  },
  'unknown-template': {
    userMessage: 'The requested template could not be found.',
    nextAction: 'Run wp-typia templates list and choose one of the names shown.',
  },
  'unsupported-command': {
    userMessage: 'This installation cannot run the requested command.',
    nextAction: 'Check the requirements in the details and use a supported version of wp-typia.',
  },
} satisfies Record<CliDiagnosticCode, Guidance>;

// Keep presentation separate from code inference. Never echo raw tool output or
// construct shell commands from user-supplied values in a suggested action.
export function diagnosticGuidance(
  code: CliDiagnosticCode,
  command?: string,
  data?: Record<string, unknown>,
): Guidance {
  if (command === 'migrate' && data?.report) {
    if (data.subcommand === 'release') {
      return {
        userMessage: 'The new version was saved, but some checks for older posts failed.',
        nextAction: 'Review the listed rules and saved examples before publishing. Run wp-typia migrate doctor --all to check again.',
      };
    }
    if (data.subcommand === 'doctor' || data.subcommand === 'verify') {
      return {
        userMessage: 'Some checks for blocks in older posts failed.',
        nextAction: 'Review the failed checks with the block owner. Keep any version already used in posts.',
      };
    }
  }
  if (command === 'migrate' && code === 'command-execution') {
    return {
      userMessage: 'The block update could not finish.',
      nextAction: 'Keep the files for earlier versions and run wp-typia migrate doctor --all before trying again.',
    };
  }
  if (command === 'sync' && code === 'command-execution') {
    return {
      userMessage: 'wp-typia could not update the files WordPress reads.',
      nextAction: 'Check the first error. If a field changed, update edit.tsx and save.tsx to match types.ts, then run sync again.',
    };
  }
  if (command === 'mcp' && code === 'configuration-missing') {
    return {
      userMessage: 'wp-typia could not find any custom tools in this project.',
      nextAction: 'Check the list of tool files in the mcp.schemaSources project setting.',
    };
  }
  return messages[code];
}
