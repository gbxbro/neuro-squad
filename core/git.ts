import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const MODULE_DIR = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_WORKSPACES_ROOT = resolve(MODULE_DIR, '..', '.workspaces');

interface GitExecResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

async function execGit(args: string[], cwd: string): Promise<GitExecResult> {
  const proc = Bun.spawn(['git', ...args], {
    cwd,
    stdout: 'pipe',
    stderr: 'pipe',
    env: process.env,
  });

  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);

  return { exitCode, stdout, stderr };
}

export function sanitizePathSegment(value: string): string {
  const cleaned = value
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'task';
}

export function formatBranchName(taskKey: string): string {
  const safeKey = sanitizePathSegment(taskKey).replace(/\.+/g, '-');
  return `ai/${safeKey}`;
}

async function branchExists(repoPath: string, branchName: string): Promise<boolean> {
  const res = await execGit(['show-ref', '--verify', '--quiet', `refs/heads/${branchName}`], repoPath);
  return res.exitCode === 0;
}

export interface PrepareWorktreeParams {
  repoPath: string;
  runId: string;
  taskKey: string;
  baseBranch?: string;
  workspacesRoot?: string;
}

export interface PreparedWorktree {
  worktreePath: string;
  branchName: string;
}

/**
 * Creates an isolated `git worktree` under `.workspaces/<project>/<runId>` on branch `ai/<taskKey>`.
 */
export async function prepareWorktree(params: PrepareWorktreeParams): Promise<PreparedWorktree> {
  const absRepo = resolve(params.repoPath);
  const check = await execGit(['rev-parse', '--show-toplevel'], absRepo);
  if (check.exitCode !== 0) {
    throw new Error(`Not a git repository: ${absRepo} (${check.stderr.trim()})`);
  }
  const gitRoot = check.stdout.trim();

  const projectSlug = sanitizePathSegment(basename(gitRoot));
  const runSlug = sanitizePathSegment(params.runId);
  const workspacesRoot = resolve(params.workspacesRoot ?? DEFAULT_WORKSPACES_ROOT);
  const worktreePath = join(workspacesRoot, projectSlug, runSlug);

  mkdirSync(dirname(worktreePath), { recursive: true });
  if (existsSync(worktreePath)) {
    await removeWorktree({ repoPath: gitRoot, worktreePath });
  }

  let branchName = formatBranchName(params.taskKey);
  if (await branchExists(gitRoot, branchName)) {
    const shortId = runSlug.slice(0, 8);
    branchName = `${branchName}-${shortId}`;
  }

  const baseRef = params.baseBranch?.trim() || 'HEAD';
  const addRes = await execGit(
    ['worktree', 'add', '-b', branchName, worktreePath, baseRef],
    gitRoot,
  );

  if (addRes.exitCode !== 0) {
    throw new Error(
      `Failed to create git worktree at ${worktreePath} (branch ${branchName}): ${addRes.stderr.trim()}`,
    );
  }

  return { worktreePath, branchName };
}

export interface RemoveWorktreeParams {
  repoPath: string;
  worktreePath: string;
}

/**
 * Forcefully removes a `git worktree` and prunes stale worktree metadata.
 */
export async function removeWorktree(params: RemoveWorktreeParams): Promise<void> {
  const absRepo = resolve(params.repoPath);
  const absWorktree = resolve(params.worktreePath);

  if (existsSync(absRepo)) {
    await execGit(['worktree', 'remove', '--force', absWorktree], absRepo);
    await execGit(['worktree', 'prune'], absRepo);
  }

  if (existsSync(absWorktree)) {
    rmSync(absWorktree, { recursive: true, force: true });
  }
}

function formatUntrackedFileDiff(worktreePath: string, relFile: string): string {
  const absPath = join(worktreePath, relFile);
  let content: string;
  try {
    content = readFileSync(absPath, 'utf8');
  } catch {
    return `diff --git a/${relFile} b/${relFile}\nnew file mode 100644\nBinary or unreadable file ${relFile}\n`;
  }

  if (content.includes('\0')) {
    return `diff --git a/${relFile} b/${relFile}\nnew file mode 100644\nBinary file ${relFile}\n`;
  }

  const lines = content.split(/\r?\n/);
  const body = lines.map((line) => `+${line}`).join('\n');
  return [
    `diff --git a/${relFile} b/${relFile}`,
    'new file mode 100644',
    '--- /dev/null',
    `+++ b/${relFile}`,
    `@@ -0,0 +1,${lines.length} @@`,
    body,
    '',
  ].join('\n');
}

/**
 * Returns unified git diff against HEAD including both tracked modifications and untracked new files.
 */
export async function getDiff(worktreePath: string): Promise<string> {
  const absWorktree = resolve(worktreePath);
  const trackedRes = await execGit(['diff', 'HEAD'], absWorktree);
  if (trackedRes.exitCode !== 0) {
    throw new Error(`git diff failed in ${absWorktree}: ${trackedRes.stderr.trim()}`);
  }

  const untrackedRes = await execGit(
    ['ls-files', '--others', '--exclude-standard'],
    absWorktree,
  );

  const chunks: string[] = [];
  if (trackedRes.stdout.trim()) {
    chunks.push(trackedRes.stdout.trimEnd());
  }

  if (untrackedRes.exitCode === 0 && untrackedRes.stdout.trim()) {
    const untrackedFiles = untrackedRes.stdout
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const relFile of untrackedFiles) {
      chunks.push(formatUntrackedFileDiff(absWorktree, relFile).trimEnd());
    }
  }

  return chunks.join('\n\n');
}
