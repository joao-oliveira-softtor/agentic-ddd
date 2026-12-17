import type { VerifyReport } from '@agentic-ddd/compiler';
import type { BenchmarkResult, ProcessResult } from './contracts';
import { changeReportSchema } from './report-schema';

export function parseFinalReport(value: unknown): VerifyReport | null {
  const parsed = changeReportSchema.safeParse(value);
  if (!parsed.success || parsed.data.change !== '0001') return null;
  const ids = parsed.data.gates.map((g) => g.id).sort();
  if (ids.join() !== 'G1,G2,G3,G4,G5,G6,G7') return null;
  if (
    parsed.data.status === 'done' &&
    parsed.data.gates.some((g) => g.status !== 'passed')
  )
    return null;
  if (
    parsed.data.status === 'failed' &&
    parsed.data.gates.every((g) => g.status === 'passed')
  )
    return null;
  return parsed.data;
}

/** B0: the certification compile changed files outside its outputs, an act of the executor. */
export const COMPILE_MUTATED = 'compile-mutated';
/** B0: the certification compile, which loads the executor's modules, started and ended without success. */
export const COMPILE_ABORTED = 'compile-change-aborted';
export const CERTIFICATION_ABORTED = 'verify-change-aborted';

// The command's own time limit or the output limit: the executor's tests can aim at either.
const cutByOwnLimit = (result: ProcessResult, ownLimit: boolean) =>
  (result.transport === 'timeout' && ownLimit) ||
  (result.transport === 'infra_error' && result.diagnostic === 'output_limit');
// Cut at its own limit, or started and finished without the end it owes: the executor's code ended it.
const endedByExecutor = (
  result: ProcessResult,
  ownLimit: boolean,
  unreadable: boolean,
) =>
  cutByOwnLimit(result, ownLimit) ||
  (result.transport === 'finished' && unreadable);

/**
 * The certification reruns the executor's accepted tests as children of the CLI.
 * Cut at its own time or output limit, or finished without a report, by a
 * signal or with an exit code that does not match the report: the executor's
 * code ended it. The run's budget, spawn failure (a sandbox that never reached
 * exec included) and cancellation are not its acts. The name is recorded at
 * run time, so older evidence keeps its class.
 */
export function certificationCommandName(
  result: ProcessResult,
  report: VerifyReport | null,
  ownLimit: boolean,
): 'verify-change' | typeof CERTIFICATION_ABORTED {
  // The CLI exits 1 for a failed change and 0 otherwise; anything else was not its verdict.
  const unreadable =
    !report ||
    result.signal !== null ||
    result.exitCode !== (report.status === 'failed' ? 1 : 0);
  return endedByExecutor(result, ownLimit, unreadable)
    ? CERTIFICATION_ABORTED
    : 'verify-change';
}

/** The B0 certification compile loads the executor's modules and has no report: only exit 0 is its success. */
export const compileCommandName = (
  result: ProcessResult,
  ownLimit: boolean,
): 'compile-change' | typeof COMPILE_ABORTED =>
  endedByExecutor(
    result,
    ownLimit,
    result.signal !== null || result.exitCode !== 0,
  )
    ? COMPILE_ABORTED
    : 'compile-change';

export function finalVerificationState(
  final: BenchmarkResult['finalVerification'],
): 'verified' | 'behavior_failed' | 'infra_error' | 'not_run' {
  if (!final) return 'not_run';
  // Each names an act of the executor's code during the certification.
  if (
    [COMPILE_MUTATED, COMPILE_ABORTED, CERTIFICATION_ABORTED].includes(
      final.command.name,
    )
  )
    return 'behavior_failed';
  const report = parseFinalReport(final.report);
  if (final.command.result.transport !== 'finished' || !report)
    return 'infra_error';
  if (report.status === 'failed' && final.command.result.exitCode === 1)
    return 'behavior_failed';
  if (report.status !== 'failed' && final.command.result.exitCode === 0)
    return 'verified';
  return 'infra_error';
}
