import { closeSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ProcessRequest, ProcessResult } from './contracts';

export const OUTPUT_LIMIT_BYTES = 8 * 1024 * 1024;
/** A verifier command's infrastructure failure. Output over the limit is the submitted code's act: a failed verification. */
export const verifierInfraError = (result: ProcessResult) =>
  result.transport === 'infra_error' && result.diagnostic !== 'output_limit';
const GRACE_MS = 2000;
const delay = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));
const statusField = (status: string, key: string): unknown => {
  for (const line of status.split('\n'))
    try {
      const entry = JSON.parse(line);
      if (key in entry) return entry[key];
    } catch {
      // Not a bwrap status object.
    }
};
// bwrap writes an `exit-code` object only after the sandbox reached exec (tested on bwrap 0.6.1 in CI and 0.11.1 locally).
const reportsExit = (status = '') =>
  statusField(status, 'exit-code') !== undefined;
/**
 * One switch: the status pipe opens only with bwrap's option to write on it, so fd 3 never reaches the sandbox open.
 * The sandbox gets its own session, so the code under test cannot signal (stop) bwrap, whose report decides the class.
 */
const withStatusChannel = (request: ProcessRequest) =>
  request.statusChannel
    ? {
        argv: [
          request.argv[0],
          '--new-session',
          '--json-status-fd',
          '3',
          ...request.argv.slice(1),
        ],
        stdio: ['ignore', 'pipe', 'pipe', 'pipe'] as const,
      }
    : { argv: request.argv, stdio: ['ignore', 'pipe', 'pipe'] as const };
/** Keeps what arrived in `seen` while reading; reading stdio[3] hands the fd to us: Bun does not close it. */
async function readStatus(fd: number | null | undefined, seen: string[]) {
  if (fd == null) return undefined;
  const decoder = new TextDecoder();
  try {
    for await (const chunk of Bun.file(fd).stream())
      seen.push(decoder.decode(chunk)); // bwrap's status is ASCII JSON.
    return seen.join('');
  } finally {
    closeSync(fd);
  }
}
/**
 * Kills bwrap's child before bwrap, so bwrap still reports whether that child reached exec.
 * True only when the child was seen still held before exec.
 */
async function stopSandboxChild(
  bwrap: ReturnType<typeof Bun.spawn> | undefined,
  status: string,
) {
  const pid = statusField(status, 'child-pid');
  if (!bwrap || typeof pid !== 'number') return false;
  // The status names the pid; the kernel must still show it as bwrap's own child, so a reaped or reused pid is left alone.
  const stat = await readFile(`/proc/${pid}/stat`, 'utf8').catch(() => '');
  const [state, ppid] = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
  if (Number(ppid) !== bwrap.pid) return false;
  // Under --unshare-pid (always set by sandboxCommand) bwrap's child forks the command only after the mounts,
  // right before exec, and stays its parent; an unreadable list counts as started.
  const children = await readFile(`/proc/${pid}/task/${pid}/children`, 'utf8')
    .then((list) => list.trim())
    .catch(() => 'unknown');
  try {
    process.kill(pid, 'SIGKILL');
  } catch {
    return false; // Already gone.
  }
  await Promise.race([bwrap.exited, delay(GRACE_MS)]);
  // A zombie init is no longer held before exec: its command ran, or its setup failed
  // (bwrap reaps that at once without exit-code; only a bwrap stalled past the grace leaves it to the executor).
  return children === '' && state !== 'Z';
}
type Outcome = Pick<ProcessResult, 'transport' | 'diagnostic'>;
/**
 * Ended by itself or by the deadline without bwrap's `exit-code`, and either bwrap
 * exited unsignalled, or never named its child, or the child was seen held before
 * exec: the sandbox never reached exec. Only bwrap writes these, before the code under test runs.
 */
const startOutcome = (
  outcome: Outcome,
  exitSignal: string | null,
  status: string | undefined,
  held: boolean,
): Outcome =>
  status !== undefined &&
  (outcome.transport === 'finished' || outcome.transport === 'timeout') &&
  !reportsExit(status) &&
  (exitSignal === null ||
    held ||
    statusField(status, 'child-pid') === undefined)
    ? { transport: 'infra_error', diagnostic: 'sandbox_not_started' }
    : outcome;

/** Every invocation has a separate process group; evidence never records env values. */
export async function runProcess(
  request: ProcessRequest,
  { signal }: { signal: AbortSignal },
): Promise<ProcessResult> {
  const started = performance.now();
  const { argv, stdio } = withStatusChannel(request);
  const { outputLimitBytes = OUTPUT_LIMIT_BYTES } = request;
  let transport: ProcessResult['transport'] = 'finished';
  let diagnostic: string | null = null;
  let exitCode: number | null = null;
  let exitSignal: string | null = null;
  const chunks: Buffer[][] = [[], []];
  let bytes = 0;
  let child: ReturnType<typeof Bun.spawn> | undefined;
  let stopping: Promise<void> | undefined;
  const secrets = [...(request.secrets ?? [])];
  let streamsWithheld = false;
  let status: string | undefined;
  const seen: string[] = [];
  let held = false;
  const redact = (value: string) =>
    secrets
      .filter(Boolean)
      .reduce((text, secret) => text.replaceAll(secret, '[REDACTED]'), value);
  const killGroup = (sig: NodeJS.Signals | 0) => {
    if (!child) return false;
    try {
      process.kill(-child.pid, sig);
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
      return false;
    }
  };
  const cleanup = () =>
    (stopping ??= (async () => {
      held = await stopSandboxChild(child, seen.join(''));
      if (!killGroup('SIGTERM')) return;
      const end = performance.now() + GRACE_MS;
      while (performance.now() < end) {
        await delay(20);
        if (!killGroup(0)) return;
      }
      killGroup('SIGKILL');
    })());
  const stop = (status: ProcessResult['transport'], reason: string) => {
    if (transport === 'finished') {
      transport = status;
      diagnostic = reason;
    }
    void cleanup();
  };
  const abort = () => stop('cancelled', 'cancelled');
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    if (signal.aborted) {
      transport = 'cancelled';
      diagnostic = 'cancelled';
    } else {
      if (process.platform !== 'linux')
        throw new Error('Linux process groups are required');
      const executable =
        argv[0] &&
        Bun.which(argv[0], {
          cwd: request.cwd,
          PATH: request.env.PATH ?? '',
        });
      const setsid = Bun.which('setsid', { PATH: '/usr/bin:/bin' });
      if (!executable || !setsid)
        throw new Error('executable or setsid unavailable');
      child = Bun.spawn([setsid, executable, ...argv.slice(1)], {
        cwd: request.cwd,
        env: request.env,
        stdio: [...stdio],
      });
      signal.addEventListener('abort', abort, { once: true });
      if (signal.aborted) abort();
      timer = setTimeout(
        () => stop('timeout', 'deadline_exceeded'),
        request.timeoutMs,
      );
      const drain = async (
        stream: ReadableStream<Uint8Array>,
        index: number,
      ) => {
        const reader = stream.getReader();
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            const remaining = outputLimitBytes - bytes;
            if (remaining > 0) {
              const chunk = Buffer.from(value.subarray(0, remaining));
              chunks[index]!.push(chunk);
              bytes += chunk.byteLength;
            }
            if (value.byteLength >= remaining)
              stop('infra_error', 'output_limit');
          }
        } finally {
          reader.releaseLock();
        }
      };
      await Promise.all([
        drain(child.stdout as ReadableStream<Uint8Array>, 0),
        drain(child.stderr as ReadableStream<Uint8Array>, 1),
        (async () => {
          exitCode = await child!.exited;
          exitSignal = child!.signalCode ?? null;
          await cleanup();
        })(),
        (async () => {
          status = await readStatus(child!.stdio[3], seen);
        })(),
      ]);
    }
  } catch (error) {
    transport = 'infra_error';
    diagnostic = redact(`spawn_or_collection: ${String(error)}`);
    await cleanup();
    if (child) {
      exitCode = await child.exited;
      exitSignal = child.signalCode ?? null;
    }
  } finally {
    if (timer) clearTimeout(timer);
    signal.removeEventListener('abort', abort);
    await cleanup();
  }
  ({ transport, diagnostic } = startOutcome(
    { transport, diagnostic },
    exitSignal,
    status,
    held,
  ));
  try {
    secrets.push(...((await request.collectSecrets?.()) ?? []));
  } catch {
    transport = 'infra_error';
    diagnostic = 'credential_collection_failed; streams withheld';
    streamsWithheld = true;
  }
  const stdout = streamsWithheld
    ? ''
    : redact(Buffer.concat(chunks[0]!).toString('utf8'));
  const stderr = streamsWithheld
    ? ''
    : redact(Buffer.concat(chunks[1]!).toString('utf8'));
  const durationMs = performance.now() - started;
  await mkdir(request.evidenceDir, { recursive: true });
  const evidence = ['stdout.log', 'stderr.log', 'process.json'].map((name) =>
    join(request.evidenceDir, name),
  );
  await writeFile(evidence[0]!, stdout);
  await writeFile(evidence[1]!, stderr);
  await writeFile(
    evidence[2]!,
    JSON.stringify(
      {
        argv: streamsWithheld
          ? ['[WITHHELD: credential collection failed]']
          : argv.map(redact),
        cwd: request.cwd,
        transport,
        exitCode,
        signal: exitSignal,
        durationMs,
        diagnostic,
        outputBytes: bytes,
        streamsWithheld,
        status,
        redacted:
          stdout !== Buffer.concat(chunks[0]!).toString('utf8') ||
          stderr !== Buffer.concat(chunks[1]!).toString('utf8'),
      },
      null,
      2,
    ) + '\n',
  );
  return {
    transport,
    exitCode,
    signal: exitSignal,
    stdout,
    stderr,
    durationMs,
    evidence,
    diagnostic,
  };
}
