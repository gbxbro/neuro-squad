import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { tool, type ToolSet } from 'ai';
import { z } from 'zod';
import type { AgentAccess, SkillDefinition } from '../../domain/types';

export const DEFAULT_MAX_OUTPUT_CHARS = 12_000;
export const DEFAULT_COMMAND_TIMEOUT_MS = 60_000;
export const MAX_COMMAND_TIMEOUT_MS = 300_000;

const IGNORED_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'build',
  '.next',
  '.nuxt',
  '.turbo',
  '.cache',
  'coverage',
  '.workspaces',
  '.runs',
  '.data',
]);

// ---------------------------------------------------------------------------
// Path Safety & Output Truncation
// ---------------------------------------------------------------------------

function resolveCanonicalRoot(rootDir: string): string {
  const absRoot = resolve(rootDir);
  return existsSync(absRoot) ? realpathSync(absRoot) : absRoot;
}

function isWithinRoot(canonicalRoot: string, candidatePath: string): boolean {
  if (candidatePath === canonicalRoot) return true;
  const prefix = canonicalRoot.endsWith(sep) ? canonicalRoot : `${canonicalRoot}${sep}`;
  return candidatePath.startsWith(prefix);
}

/**
 * Resolves `targetPath` strictly inside `rootDir`, preventing `..` traversal
 * and symlink escapes (for both existing paths and not-yet-created files).
 */
export function resolveSafePath(rootDir: string, targetPath: string): string {
  if (targetPath.includes('\0')) {
    throw new Error('Path contains invalid null byte');
  }

  const canonicalRoot = resolveCanonicalRoot(rootDir);
  const absCandidate = isAbsolute(targetPath)
    ? resolve(targetPath)
    : resolve(canonicalRoot, targetPath);

  // Fast lexical boundary check
  if (!isWithinRoot(canonicalRoot, absCandidate)) {
    throw new Error(`Access denied: "${targetPath}" escapes workspace root`);
  }

  // Symlink check: walk up to nearest existing ancestor and verify its realpath
  let probe = absCandidate;
  while (!existsSync(probe)) {
    const parent = dirname(probe);
    if (parent === probe) break;
    probe = parent;
  }

  if (existsSync(probe)) {
    const realProbe = realpathSync(probe);
    if (!isWithinRoot(canonicalRoot, realProbe)) {
      throw new Error(`Access denied: "${targetPath}" resolves via symlink outside workspace root`);
    }
    const remainder = relative(probe, absCandidate);
    const finalPath = remainder ? resolve(realProbe, remainder) : realProbe;
    if (!isWithinRoot(canonicalRoot, finalPath)) {
      throw new Error(`Access denied: "${targetPath}" escapes workspace root`);
    }
    return finalPath;
  }

  return absCandidate;
}

export interface TruncateOptions {
  mode?: 'head' | 'tail' | 'head-tail';
}

/**
 * Truncates long output strings cleanly to protect LLM context budgets.
 */
export function truncate(
  text: string,
  maxChars: number = DEFAULT_MAX_OUTPUT_CHARS,
  options: TruncateOptions = {},
): string {
  if (maxChars <= 0) return '';
  if (text.length <= maxChars) return text;

  const mode = options.mode ?? 'head';
  const omitted = text.length - maxChars;

  if (mode === 'tail') {
    return `[... truncated ${omitted} leading chars ...]\n${text.slice(-maxChars)}`;
  }

  if (mode === 'head-tail') {
    const headLen = Math.floor(maxChars * 0.45);
    const tailLen = maxChars - headLen;
    return `${text.slice(0, headLen)}\n\n[... truncated ${omitted} middle chars ...]\n\n${text.slice(-tailLen)}`;
  }

  return `${text.slice(0, maxChars)}\n[... truncated ${omitted} trailing chars ...]`;
}

// ---------------------------------------------------------------------------
// Tool Result Helpers & Core Tool Implementations
// ---------------------------------------------------------------------------

export type ToolResult<T> = ({ ok: true } & T) | { ok: false; error: string };

function toErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function executeListFiles(
  rootDir: string,
  input: { path?: string; maxDepth?: number; maxEntries?: number } = {},
): ToolResult<{ root: string; entries: string[]; truncated: boolean }> {
  try {
    const canonicalRoot = resolveCanonicalRoot(rootDir);
    const targetDir = resolveSafePath(canonicalRoot, input.path ?? '.');
    if (!existsSync(targetDir) || !statSync(targetDir).isDirectory()) {
      return { ok: false, error: `Directory not found: ${input.path ?? '.'}` };
    }

    const maxDepth = Math.min(Math.max(input.maxDepth ?? 4, 1), 10);
    const maxEntries = Math.min(Math.max(input.maxEntries ?? 200, 1), 1000);
    const entries: string[] = [];
    let truncatedFlag = false;

    const walk = (dir: string, depth: number): void => {
      if (depth > maxDepth || truncatedFlag) return;
      const children = readdirSync(dir).sort();
      for (const name of children) {
        if (IGNORED_DIRS.has(name)) continue;
        if (entries.length >= maxEntries) {
          truncatedFlag = true;
          return;
        }
        const fullPath = resolve(dir, name);
        let stat;
        try {
          // Verify symlink stays inside root before inspecting
          resolveSafePath(canonicalRoot, fullPath);
          stat = statSync(fullPath);
        } catch {
          continue;
        }
        const rel = relative(canonicalRoot, fullPath).split(sep).join('/');
        if (stat.isDirectory()) {
          entries.push(`${rel}/`);
          walk(fullPath, depth + 1);
        } else if (stat.isFile()) {
          entries.push(rel);
        }
      }
    };

    walk(targetDir, 1);

    return {
      ok: true,
      root: relative(canonicalRoot, targetDir).split(sep).join('/') || '.',
      entries,
      truncated: truncatedFlag,
    };
  } catch (err) {
    return { ok: false, error: toErrorMessage(err) };
  }
}

export interface SearchMatch {
  file: string;
  line: number;
  text: string;
}

async function runSubprocess(
  cmd: string[],
  options: { cwd: string; timeoutMs?: number; signal?: AbortSignal },
): Promise<{ exitCode: number; stdout: string; stderr: string; timedOut: boolean }> {
  const proc = Bun.spawn(cmd, {
    cwd: options.cwd,
    stdout: 'pipe',
    stderr: 'pipe',
    env: process.env,
  });

  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const onAbort = () => {
    try {
      proc.kill();
    } catch {
      // ignore if already exited
    }
  };

  if (options.signal) {
    if (options.signal.aborted) {
      onAbort();
    } else {
      options.signal.addEventListener('abort', onAbort, { once: true });
    }
  }

  if (options.timeoutMs && options.timeoutMs > 0) {
    timer = setTimeout(() => {
      timedOut = true;
      try {
        proc.kill();
      } catch {
        // ignore
      }
    }, options.timeoutMs);
  }

  try {
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    return { exitCode, stdout, stderr, timedOut };
  } finally {
    if (timer) clearTimeout(timer);
    if (options.signal) {
      options.signal.removeEventListener('abort', onAbort);
    }
  }
}

function parseSearchLines(raw: string, baseRelPrefix: string, maxResults: number): SearchMatch[] {
  const matches: SearchMatch[] = [];
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue;
    const m = /^([^:]+):(\d+):(.*)$/.exec(line);
    if (!m) continue;
    const rawFile = m[1]!;
    const lineNum = Number(m[2]);
    const text = m[3] ?? '';
    const normalizedFile =
      baseRelPrefix && !rawFile.startsWith(`${baseRelPrefix}/`)
        ? `${baseRelPrefix}/${rawFile}`
        : rawFile;
    matches.push({
      file: normalizedFile.replace(/^\.\//, ''),
      line: lineNum,
      text: truncate(text, 300),
    });
    if (matches.length >= maxResults) break;
  }
  return matches;
}

function fallbackJsSearch(
  canonicalRoot: string,
  searchRoot: string,
  query: string,
  maxResults: number,
): SearchMatch[] {
  const matches: SearchMatch[] = [];
  const needle = query.toLowerCase();

  const walk = (dir: string): void => {
    if (matches.length >= maxResults) return;
    for (const name of readdirSync(dir).sort()) {
      if (IGNORED_DIRS.has(name)) continue;
      if (matches.length >= maxResults) return;
      const fullPath = resolve(dir, name);
      let stat;
      try {
        resolveSafePath(canonicalRoot, fullPath);
        stat = statSync(fullPath);
      } catch {
        continue;
      }
      if (stat.isDirectory()) {
        walk(fullPath);
      } else if (stat.isFile() && stat.size <= 512 * 1024) {
        let content: string;
        try {
          content = readFileSync(fullPath, 'utf8');
        } catch {
          continue;
        }
        if (content.includes('\0')) continue;
        const lines = content.split('\n');
        const relFile = relative(canonicalRoot, fullPath).split(sep).join('/');
        for (let i = 0; i < lines.length; i++) {
          const lineText = lines[i] ?? '';
          if (lineText.toLowerCase().includes(needle)) {
            matches.push({
              file: relFile,
              line: i + 1,
              text: truncate(lineText, 300),
            });
            if (matches.length >= maxResults) return;
          }
        }
      }
    }
  };

  if (statSync(searchRoot).isFile()) {
    const content = readFileSync(searchRoot, 'utf8');
    const relFile = relative(canonicalRoot, searchRoot).split(sep).join('/');
    content.split('\n').forEach((lineText, idx) => {
      if (matches.length < maxResults && lineText.toLowerCase().includes(needle)) {
        matches.push({ file: relFile, line: idx + 1, text: truncate(lineText, 300) });
      }
    });
  } else {
    walk(searchRoot);
  }

  return matches;
}

export async function executeSearchCode(
  rootDir: string,
  input: { query: string; path?: string; glob?: string; maxResults?: number },
  signal?: AbortSignal,
): Promise<ToolResult<{ engine: 'rg' | 'git-grep' | 'js'; matches: SearchMatch[] }>> {
  try {
    if (!input.query.trim()) {
      return { ok: false, error: 'Search query must not be empty' };
    }

    const canonicalRoot = resolveCanonicalRoot(rootDir);
    const searchTarget = resolveSafePath(canonicalRoot, input.path ?? '.');
    if (!existsSync(searchTarget)) {
      return { ok: false, error: `Search path not found: ${input.path ?? '.'}` };
    }

    const maxResults = Math.min(Math.max(input.maxResults ?? 50, 1), 200);
    const relTarget = relative(canonicalRoot, searchTarget).split(sep).join('/') || '.';

    // 1. Prefer ripgrep (`rg`) when installed
    if (Bun.which('rg')) {
      const args = [
        'rg',
        '--line-number',
        '--no-heading',
        '--color=never',
        '--fixed-strings',
        '--max-count',
        String(maxResults),
        '--glob',
        '!.git',
        '--glob',
        '!node_modules',
      ];
      if (input.glob) {
        args.push('--glob', input.glob);
      }
      args.push('--', input.query, relTarget);

      const res = await runSubprocess(args, { cwd: canonicalRoot, timeoutMs: 15_000, signal });
      if (res.exitCode === 0 || res.exitCode === 1) {
        const matches = parseSearchLines(res.stdout, '', maxResults);
        return { ok: true, engine: 'rg', matches };
      }
    }

    // 2. Fallback to `git grep` if target is inside a git repo
    if (Bun.which('git') && existsSync(resolve(canonicalRoot, '.git'))) {
      const args = ['git', 'grep', '-n', '-F', '--', input.query];
      if (relTarget !== '.') {
        args.push(relTarget);
      }
      const res = await runSubprocess(args, { cwd: canonicalRoot, timeoutMs: 15_000, signal });
      if (res.exitCode === 0 || res.exitCode === 1) {
        const matches = parseSearchLines(res.stdout, '', maxResults);
        return { ok: true, engine: 'git-grep', matches };
      }
    }

    // 3. Pure JS fallback
    const matches = fallbackJsSearch(canonicalRoot, searchTarget, input.query, maxResults);
    return { ok: true, engine: 'js', matches };
  } catch (err) {
    return { ok: false, error: toErrorMessage(err) };
  }
}

export function executeReadFile(
  rootDir: string,
  input: { path: string; startLine?: number; endLine?: number },
  maxChars: number = DEFAULT_MAX_OUTPUT_CHARS,
): ToolResult<{
  path: string;
  totalLines: number;
  startLine: number;
  endLine: number;
  content: string;
}> {
  try {
    const canonicalRoot = resolveCanonicalRoot(rootDir);
    const fullPath = resolveSafePath(canonicalRoot, input.path);

    if (!existsSync(fullPath)) {
      return { ok: false, error: `File not found: ${input.path}` };
    }
    if (!statSync(fullPath).isFile()) {
      return { ok: false, error: `Not a regular file: ${input.path}` };
    }

    const raw = readFileSync(fullPath, 'utf8');
    const lines = raw.split(/\r?\n/);
    const totalLines = lines.length;
    const startLine = Math.max(1, input.startLine ?? 1);
    const endLine = Math.min(totalLines, input.endLine ?? totalLines);

    if (startLine > endLine && totalLines > 0) {
      return {
        ok: false,
        error: `Invalid line range: startLine (${startLine}) > endLine (${endLine})`,
      };
    }

    const numbered = lines
      .slice(startLine - 1, endLine)
      .map((line, idx) => `${startLine + idx}: ${line}`)
      .join('\n');

    return {
      ok: true,
      path: relative(canonicalRoot, fullPath).split(sep).join('/'),
      totalLines,
      startLine,
      endLine,
      content: truncate(numbered, maxChars),
    };
  } catch (err) {
    return { ok: false, error: toErrorMessage(err) };
  }
}

export function executeWriteFile(
  rootDir: string,
  input: { path: string; content: string },
): ToolResult<{ path: string; bytesWritten: number }> {
  try {
    const canonicalRoot = resolveCanonicalRoot(rootDir);
    const fullPath = resolveSafePath(canonicalRoot, input.path);

    mkdirSync(dirname(fullPath), { recursive: true });
    writeFileSync(fullPath, input.content, 'utf8');

    return {
      ok: true,
      path: relative(canonicalRoot, fullPath).split(sep).join('/'),
      bytesWritten: Buffer.byteLength(input.content, 'utf8'),
    };
  } catch (err) {
    return { ok: false, error: toErrorMessage(err) };
  }
}

export async function executeRunCommand(
  rootDir: string,
  input: { command: string; timeoutMs?: number },
  signal?: AbortSignal,
  maxChars: number = DEFAULT_MAX_OUTPUT_CHARS,
): Promise<
  ToolResult<{
    command: string;
    exitCode: number;
    stdout: string;
    stderr: string;
    timedOut: boolean;
  }>
> {
  try {
    if (!input.command.trim()) {
      return { ok: false, error: 'Command must not be empty' };
    }

    const canonicalRoot = resolveCanonicalRoot(rootDir);
    if (!existsSync(canonicalRoot) || !statSync(canonicalRoot).isDirectory()) {
      return { ok: false, error: `Workspace directory does not exist: ${rootDir}` };
    }

    const timeoutMs = Math.min(
      Math.max(input.timeoutMs ?? DEFAULT_COMMAND_TIMEOUT_MS, 500),
      MAX_COMMAND_TIMEOUT_MS,
    );

    const res = await runSubprocess(['sh', '-c', input.command], {
      cwd: canonicalRoot,
      timeoutMs,
      signal,
    });

    if (res.timedOut) {
      return {
        ok: false,
        error: `Command timed out after ${timeoutMs}ms: ${input.command}`,
      };
    }

    return {
      ok: true,
      command: input.command,
      exitCode: res.exitCode,
      stdout: truncate(res.stdout, maxChars, { mode: 'tail' }),
      stderr: truncate(res.stderr, maxChars, { mode: 'tail' }),
      timedOut: false,
    };
  } catch (err) {
    return { ok: false, error: toErrorMessage(err) };
  }
}

export function executeLoadSkill(
  skills: Map<string, SkillDefinition>,
  input: { id: string },
): ToolResult<{ id: string; description: string; source: 'builtin' | 'repo'; content: string }> {
  try {
    const skill = skills.get(input.id);
    if (!skill) {
      const available = Array.from(skills.keys()).sort().join(', ');
      return {
        ok: false,
        error: `Skill "${input.id}" not found. Available skills: ${available || '(none)'}`,
      };
    }

    return {
      ok: true,
      id: skill.id,
      description: skill.description,
      source: skill.source,
      content: skill.content,
    };
  } catch (err) {
    return { ok: false, error: toErrorMessage(err) };
  }
}

// ---------------------------------------------------------------------------
// Vercel AI SDK ToolSet Factory (access-controlled)
// ---------------------------------------------------------------------------

export interface CreateAgentToolsOptions {
  rootDir: string;
  access: AgentAccess;
  skills: Map<string, SkillDefinition>;
  signal?: AbortSignal;
  maxOutputChars?: number;
}

export function createAgentTools(options: CreateAgentToolsOptions): ToolSet {
  const maxChars = options.maxOutputChars ?? DEFAULT_MAX_OUTPUT_CHARS;

  const baseTools: ToolSet = {
    listFiles: tool({
      description:
        'List files and directories inside the workspace root (ignoring .git and node_modules).',
      inputSchema: z.object({
        path: z.string().optional().describe('Relative subdirectory path (defaults to ".")'),
        maxDepth: z.number().int().min(1).max(10).optional().describe('Max recursion depth'),
        maxEntries: z.number().int().min(1).max(1000).optional().describe('Max entries to return'),
      }),
      execute: async (input) => executeListFiles(options.rootDir, input),
    }),

    searchCode: tool({
      description: 'Search for literal text across workspace files using ripgrep or git grep.',
      inputSchema: z.object({
        query: z.string().min(1).describe('Literal search query'),
        path: z.string().optional().describe('Optional relative subdirectory or file to scope search'),
        glob: z.string().optional().describe('Optional file glob filter (e.g. "*.ts")'),
        maxResults: z.number().int().min(1).max(200).optional().describe('Max matches to return'),
      }),
      execute: async (input) => executeSearchCode(options.rootDir, input, options.signal),
    }),

    readFile: tool({
      description: 'Read a text file inside the workspace with optional 1-indexed line range.',
      inputSchema: z.object({
        path: z.string().min(1).describe('Relative path to the file'),
        startLine: z.number().int().min(1).optional().describe('1-indexed start line'),
        endLine: z.number().int().min(1).optional().describe('1-indexed end line (inclusive)'),
      }),
      execute: async (input) => executeReadFile(options.rootDir, input, maxChars),
    }),

    loadSkill: tool({
      description: 'Load full instructions for an on-demand skill by its id from the skill catalog.',
      inputSchema: z.object({
        id: z.string().min(1).describe('Skill identifier from the available skills catalog'),
      }),
      execute: async (input) => executeLoadSkill(options.skills, input),
    }),
  };

  if (options.access === 'full') {
    baseTools.writeFile = tool({
      description:
        'Create or overwrite a file inside the workspace worktree. Automatically creates parent directories.',
      inputSchema: z.object({
        path: z.string().min(1).describe('Relative file path inside the workspace'),
        content: z.string().describe('Full text content to write'),
      }),
      execute: async (input) => executeWriteFile(options.rootDir, input),
    });

    baseTools.runCommand = tool({
      description:
        'Run a shell command inside the workspace worktree (e.g. tests, typecheck, lint).',
      inputSchema: z.object({
        command: z.string().min(1).describe('Shell command to execute'),
        timeoutMs: z
          .number()
          .int()
          .min(500)
          .max(MAX_COMMAND_TIMEOUT_MS)
          .optional()
          .describe('Optional timeout in milliseconds (default 60000)'),
      }),
      execute: async (input) => executeRunCommand(options.rootDir, input, options.signal, maxChars),
    });
  }

  return baseTools;
}
