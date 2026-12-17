import { join } from 'node:path';
import type {
  AttemptWorkspace,
  CommandEvidence,
  RunOptions,
} from './contracts';
import { sandboxCommand } from './isolation';
import { runProcess } from './process';

export const COMMAND_TIMEOUT_MS = 120000;
/** The command's own limit, or less when the run's budget has less left. */
export const commandTimeoutMs = (options: RunOptions) =>
  Math.min(
    COMMAND_TIMEOUT_MS,
    options.control?.remainingMs() ?? COMMAND_TIMEOUT_MS,
  );

export async function workspaceCommand(
  workspace: AttemptWorkspace,
  name: string,
  argv: readonly string[],
  options: RunOptions,
  evidenceDir: string,
  extraReadOnly: readonly string[] = [],
  framework = true,
  statusChannel = false,
): Promise<CommandEvidence> {
  const sandbox = await sandboxCommand(workspace, argv, {
    network: false,
    framework,
    extraReadOnly,
  });
  const result = await runProcess(
    {
      argv: sandbox,
      cwd: workspace.root,
      env: {
        PATH: '/tools:/usr/bin:/bin',
        HOME: '/home/eval',
        AGENTIC_DDD_VERIFY: '1',
      },
      timeoutMs: commandTimeoutMs(options),
      evidenceDir,
      statusChannel,
    },
    { signal: options.control?.signal ?? options.signal },
  );
  return { name, argv, result };
}
export function cliArgv(
  workspace: AttemptWorkspace,
  args: readonly string[],
): string[] {
  return [
    process.execPath,
    join(workspace.frameworkRoot, 'src/cli/main.ts'),
    ...args,
    '--config',
    workspace.configPath,
  ];
}
export function requireFinished(command: CommandEvidence): void {
  if (command.result.transport !== 'finished' || command.result.exitCode !== 0)
    throw Error(
      `${command.name}: ${command.result.transport} exit=${command.result.exitCode}: ${command.result.diagnostic ?? command.result.stderr}`,
    );
}
