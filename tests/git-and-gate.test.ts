import { afterEach, describe, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createWorkspace, runQualityGate, Semaphore } from '../backend/src/modules/workspace';
import { getDiff, prepareWorktree, removeWorktree } from '../backend/src/modules/workspace';

const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

async function runGit(cwd: string, args: string[]): Promise<void> {
  const proc = Bun.spawn(['git', ...args], { cwd, stdout: 'pipe', stderr: 'pipe' });
  const exitCode = await proc.exited;
  if (exitCode !== 0) {
    const stderr = await new Response(proc.stderr).text();
    throw new Error(`git ${args.join(' ')} failed: ${stderr}`);
  }
}

async function createSampleGitRepo(): Promise<string> {
  const repoDir = createTempDir('orch-git-repo-');
  await runGit(repoDir, ['init', '-b', 'main']);
  await runGit(repoDir, ['config', 'user.email', 'test@example.com']);
  await runGit(repoDir, ['config', 'user.name', 'Test User']);
  writeFileSync(join(repoDir, 'index.ts'), 'export const value = 1;\n');
  await runGit(repoDir, ['add', '.']);
  await runGit(repoDir, ['commit', '-m', 'initial commit']);
  return repoDir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('core/git', () => {
  test('creates isolated git worktree on ai/<taskKey>, computes diff (tracked + untracked), and removes worktree', async () => {
    const repoDir = await createSampleGitRepo();
    const workspacesRoot = createTempDir('orch-workspaces-');

    const { worktreePath, branchName } = await prepareWorktree({
      repoPath: repoDir,
      runId: 'run-001',
      taskKey: 'FRONT-412',
      workspacesRoot,
    });

    expect(branchName).toBe('ai/FRONT-412');
    expect(existsSync(worktreePath)).toBe(true);

    // Modify a tracked file and add a new untracked file inside the worktree
    writeFileSync(join(worktreePath, 'index.ts'), 'export const value = 42;\n');
    writeFileSync(join(worktreePath, 'helper.ts'), 'export const double = (n: number) => n * 2;\n');

    const diff = await getDiff(worktreePath);
    expect(diff).toContain('-export const value = 1;');
    expect(diff).toContain('+export const value = 42;');
    expect(diff).toContain('+++ b/helper.ts');
    expect(diff).toContain('+export const double = (n: number) => n * 2;');

    // Creating a second worktree with the same taskKey gets a unique branch suffix
    const wt2 = await prepareWorktree({
      repoPath: repoDir,
      runId: 'run-002',
      taskKey: 'FRONT-412',
      workspacesRoot,
    });
    expect(wt2.branchName).toBe('ai/FRONT-412-run-002');
    expect(existsSync(wt2.worktreePath)).toBe(true);

    await removeWorktree({ repoPath: repoDir, worktreePath });
    await removeWorktree({ repoPath: repoDir, worktreePath: wt2.worktreePath });
    expect(existsSync(worktreePath)).toBe(false);
    expect(existsSync(wt2.worktreePath)).toBe(false);
  });
});

describe('core/gate', () => {
  test('Semaphore enforces maxConcurrent=1 strictly', async () => {
    const sem = new Semaphore(1);
    let current = 0;
    let peak = 0;
    const order: number[] = [];

    const task = (id: number, delayMs: number) =>
      sem.run(async () => {
        current += 1;
        peak = Math.max(peak, current);
        order.push(id);
        await Bun.sleep(delayMs);
        current -= 1;
        return id;
      });

    const results = await Promise.all([task(1, 30), task(2, 20), task(3, 10)]);
    expect(results).toEqual([1, 2, 3]);
    expect(peak).toBe(1);
    expect(order).toEqual([1, 2, 3]);
    expect(sem.activeCount).toBe(0);
    expect(sem.pendingCount).toBe(0);
  });

  test('runQualityGate executes steps in order, streams output, and stops on first failure', async () => {
    const dir = createTempDir('orch-gate-cwd-');
    const chunks: Array<{ command: string; stream: string; chunk: string }> = [];

    const passRes = await runQualityGate({
      cwd: dir,
      commands: {
        typecheck: 'echo "tsc ok"',
        test: 'echo "tests ok"',
      },
      semaphore: new Semaphore(1),
      onOutput: (command, stream, chunk) => chunks.push({ command, stream, chunk }),
    });

    expect(passRes.passed).toBe(true);
    expect(passRes.steps.map((s) => s.name)).toEqual(['typecheck', 'test']);
    expect(chunks.some((c) => c.chunk.includes('tsc ok'))).toBe(true);

    const failRes = await runQualityGate({
      cwd: dir,
      commands: {
        typecheck: 'echo "tsc ok"',
        lint: 'echo "lint broken" 1>&2 && exit 1',
        test: 'echo "should not run"',
      },
      semaphore: new Semaphore(1),
    });

    expect(failRes.passed).toBe(false);
    expect(failRes.steps.map((s) => s.name)).toEqual(['typecheck', 'lint']);
    expect(failRes.failedStep?.name).toBe('lint');
    expect(failRes.failedStep?.stderr).toContain('lint broken');
  });

  test('createWorkspace wires git and quality gate into Workspace contract', async () => {
    const repoDir = await createSampleGitRepo();
    const workspacesRoot = createTempDir('orch-ws-contract-');
    const ws = createWorkspace({ workspacesRoot, maxConcurrentGates: 1 });

    const { worktreePath } = await ws.prepareWorktree({
      repoPath: repoDir,
      runId: 'ws-run',
      taskKey: 'WS-1',
    });

    const gate = await ws.runQualityGate({
      cwd: worktreePath,
      commands: { test: 'echo "workspace gate pass"' },
    });
    expect(gate.passed).toBe(true);

    await ws.removeWorktree({ repoPath: repoDir, worktreePath });
    expect(existsSync(worktreePath)).toBe(false);
  });
});
