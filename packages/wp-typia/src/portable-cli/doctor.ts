import {
  CLI_DIAGNOSTIC_CODES,
  createCliCommandError,
} from '@wp-typia/project-tools/cli-diagnostics';
import type { DoctorExitPolicy } from '@wp-typia/project-tools/cli-doctor';
import { executeDoctorCommand } from '../runtime-bridge';
import type { PrintLine } from '../print-line';
import { withStructuredOutputNotices } from '../structured-output-notices';
import type { PortableCliDispatchContext } from './types';

async function renderPortableCliDoctorJson(
  cwd: string,
  exitPolicy: DoctorExitPolicy,
  wordpressVersionCheck: boolean,
  probeLint: boolean,
  printLine: PrintLine,
  structuredNotices: readonly string[] | undefined,
): Promise<void> {
  const {
    createDoctorRunSummary,
    getDoctorChecks,
    getDoctorExitFailureDetailLines,
  } = await import('@wp-typia/project-tools/cli-doctor');
  const checks = await getDoctorChecks(cwd, {
    wordpressVersionCheck,
    probeLint,
  });
  const summary = createDoctorRunSummary(checks, { exitPolicy });
  printLine(
    JSON.stringify(
      withStructuredOutputNotices({ checks, summary }, structuredNotices),
      null,
      2,
    ),
  );
  if (summary.exitCode === 1) {
    throw createCliCommandError({
      code: CLI_DIAGNOSTIC_CODES.DOCTOR_CHECK_FAILED,
      command: 'doctor',
      detailLines: getDoctorExitFailureDetailLines(checks, { exitPolicy }),
      summary: 'One or more doctor checks failed.',
    });
  }
}

export async function dispatchPortableCliDoctor({
  cwd,
  mergedFlags,
  printLine,
  structuredNotices,
}: PortableCliDispatchContext): Promise<void> {
  const exitPolicy = mergedFlags['workspace-only']
    ? 'workspace-only'
    : 'strict';
  const wordpressVersionCheck = Boolean(mergedFlags['wp-version-check']);
  const probeLint = Boolean(mergedFlags['probe-lint']);
  if (mergedFlags.format === 'json') {
    await renderPortableCliDoctorJson(
      cwd,
      exitPolicy,
      wordpressVersionCheck,
      probeLint,
      printLine,
      structuredNotices,
    );
    return;
  }
  await executeDoctorCommand(cwd, {
    exitPolicy,
    wordpressVersionCheck,
    probeLint,
  });
}
