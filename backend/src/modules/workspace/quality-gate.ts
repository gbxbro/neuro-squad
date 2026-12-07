import { getDiff, prepareWorktree, removeWorktree } from './git-worktree';
import { truncate } from './agent-tools';
import type { GateCommands, GateStepResult, QualityGateResult, Workspace } from '../../domain/types';

export const GATE_STEP_ORDER: readonly (keyof GateCommands)[] = [
  'typecheck',
  'lint',
  'test',
  'build',
];

export const DEFAULT_GATE_TIMEOUT_MS = 180_000;
export const DEFAULT_GATE_OUTPUT_CHARS = 8_000;

// ---------------------------------------------------------------------------
// Async FIFO Semaphore (maxConcurrentGates = 1 by default)
// ---------------------------------------------------------------------------

export class Semaphore {
  private readonly maxConcurrent: number;
  private active = 0;
  private readonly queue: Array<() => void> = [];

  constructor(maxConcurrent: number = 1) {
    if (!Number.isInteger(maxConcurrent) || maxConcurrent < 1) {
      throw new Error(`Semaphore maxConcurrent must be a positive integer, got ${maxConcurrent}`);
    }
    this.maxConcurrent = maxConcurrent;
  }

  get activeCount(): number {
    return this.active;
  }

  get pendingCount(): number {
    return this.queue.length;
  }

  async acquire(signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) {
      throw new Error('Aborted while waiting for Quality Gate semaphore');
    }

    if (this.active < this.maxConcurrent) {
      this.active += 1;
      return;
    }

    await new Promise<void>((resolve, reject) => {
      const grant = () => {
        if (signal) {
          signal.removeEventListener('abort', onAbort);
        }
        this.active += 1;
        resolve();
      };

      const onAbort = () => {
        const idx = this.queue.indexOf(grant);
        if (idx !== -1) {
          this.queue.splice(idx, 1);
        }
        reject(new Error('Aborted while waiting for Quality Gate semaphore'));
      };

      if (signal) {
        signal.addEventListener('abort', onAbort, { once: true });
      }

      this.queue.push(grant);
    });
  }

  release(): void {
    if (this.active <= 0) return;
    this.active -= 1;
    const next = this.queue.shift();
    if (next) {
      next();
    }
  }

  async run<T>(fn: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    await this.acquire(signal);
    try {
      return await fn();
    } finally {
      this.release();
    }
  }
}

export const defaultGateSemaphore = new Semaphore(1);

// ---------------------------------------------------------------------------
// Deterministic Quality Gate Execution
// ---------------------------------------------------------------------------

async function readStreamWithCallback(
  stream: ReadableStream<Uint8Array>,
  onChunk?: (chunk: string) => void,
): Promise<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let acc = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      const text = decoder.decode(value, { stream: true });
      acc += text;
      if (text) onChunk?.(text);
    }
    const trailing = decoder.decode();
    if (trailing) {
      acc += trailing;
      onChunk?.(trailing);
    }
  } finally {
    reader.releaseLock();
  }

  return acc;
}

async function runGateCommand(params: {
  name: keyof GateCommands;
  command: string;
  cwd: string;
  signal?: AbortSignal;
  timeoutMs: number;
  maxOutputChars: number;
  onOutput?: (command: string, stream: 'stdout' | 'stderr', chunk: string) => void;
}): Promise<GateStepResult> {
  const startedAt = Date.now();

  const proc = Bun.spawn(['sh', '-c', params.command], {
    cwd: params.cwd,
    stdout: 'pipe',
    stderr: 'pipe',
    env: process.env,
  });

  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    try {
      proc.kill();
    } catch {
      // ignore
    }
  }, params.timeoutMs);

  const onAbort = () => {
    try {
      proc.kill();
    } catch {
      // ignore
    }
  };

  if (params.signal) {
    if (params.signal.aborted) {
      onAbort();
    } else {
      params.signal.addEventListener('abort', onAbort, { once: true });
    }
  }

  try {
    const [rawStdout, rawStderr, exitCode] = await Promise.all([
      readStreamWithCallback(proc.stdout, (chunk) =>
        params.onOutput?.(params.command, 'stdout', chunk),
      ),
      readStreamWithCallback(proc.stderr, (chunk) =>
        params.onOutput?.(params.command, 'stderr', chunk),
      ),
      proc.exited,
    ]);

    const stderrText = timedOut
      ? `${rawStderr}\n[Quality Gate] Command timed out after ${params.timeoutMs}ms`.trim()
      : rawStderr;

    const finalExitCode = timedOut ? 124 : exitCode;

    return {
      name: params.name,
      command: params.command,
      passed: finalExitCode === 0,
      exitCode: finalExitCode,
      stdout: truncate(rawStdout, params.maxOutputChars, { mode: 'tail' }),
      stderr: truncate(stderrText, params.maxOutputChars, { mode: 'tail' }),
      durationMs: Date.now() - startedAt,
    };
  } finally {
    clearTimeout(timer);
    if (params.signal) {
      params.signal.removeEventListener('abort', onAbort);
    }
  }
}

export interface RunQualityGateOptions {
  cwd: string;
  commands: GateCommands;
  signal?: AbortSignal;
  onOutput?: (command: string, stream: 'stdout' | 'stderr', chunk: string) => void;
  semaphore?: Semaphore;
  timeoutMs?: number;
  maxOutputChars?: number;
}

/**
 * Deterministically runs configured `typecheck` -> `lint` -> `test` -> `build` commands
 * guarded by a concurrency semaphore (`maxConcurrentGates = 1` by default).
 */
export async function runQualityGate(options: RunQualityGateOptions): Promise<QualityGateResult> {
  const semaphore = options.semaphore ?? defaultGateSemaphore;
  const timeoutMs = options.timeoutMs ?? DEFAULT_GATE_TIMEOUT_MS;
  const maxOutputChars = options.maxOutputChars ?? DEFAULT_GATE_OUTPUT_CHARS;

  return semaphore.run(async () => {
    const startedAt = Date.now();
    const steps: GateStepResult[] = [];

    for (const stepName of GATE_STEP_ORDER) {
      const command = options.commands[stepName]?.trim();
      if (!command) continue;

      if (options.signal?.aborted) {
        const abortedStep: GateStepResult = {
          name: stepName,
          command,
          passed: false,
          exitCode: 130,
          stdout: '',
          stderr: 'Aborted before running step',
          durationMs: 0,
        };
        steps.push(abortedStep);
        return {
          passed: false,
          steps,
          failedStep: abortedStep,
          totalDurationMs: Date.now() - startedAt,
        };
      }

      const stepResult = await runGateCommand({
        name: stepName,
        command,
        cwd: options.cwd,
        signal: options.signal,
        timeoutMs,
        maxOutputChars,
        onOutput: options.onOutput,
      });

      steps.push(stepResult);

      if (!stepResult.passed) {
        return {
          passed: false,
          steps,
          failedStep: stepResult,
          totalDurationMs: Date.now() - startedAt,
        };
      }
    }

    return {
      passed: true,
      steps,
      totalDurationMs: Date.now() - startedAt,
    };
  }, options.signal);
}

// ---------------------------------------------------------------------------
// Workspace Contract Implementation (core/git.ts + core/gate.ts)
// ---------------------------------------------------------------------------

export interface CreateWorkspaceOptions {
  workspacesRoot?: string;
  maxConcurrentGates?: number;
}

export function createWorkspace(options: CreateWorkspaceOptions = {}): Workspace {
  const semaphore =
    options.maxConcurrentGates !== undefined
      ? new Semaphore(options.maxConcurrentGates)
      : defaultGateSemaphore;

  return {
    prepareWorktree: (params) =>
      prepareWorktree({
        ...params,
        workspacesRoot: options.workspacesRoot,
      }),
    removeWorktree: (params) => removeWorktree(params),
    getDiff: (worktreePath) => getDiff(worktreePath),
    runQualityGate: (params) =>
      runQualityGate({
        ...params,
        semaphore,
      }),
  };
}
