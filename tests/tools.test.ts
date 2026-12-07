import { afterEach, describe, expect, test } from 'bun:test';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadSkills } from '../backend/src/modules/instructions';
import {
  createAgentTools,
  executeListFiles,
  executeLoadSkill,
  executeReadFile,
  executeRunCommand,
  executeSearchCode,
  executeWriteFile,
  resolveSafePath,
  truncate,
} from '../backend/src/modules/workspace';

const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('core/tools safety & truncation', () => {
  test('resolveSafePath blocks parent traversal, absolute escapes, and symlink escapes', () => {
    const workspace = createTempDir('orch-safe-root-');
    const outside = createTempDir('orch-outside-');
    writeFileSync(join(outside, 'secret.txt'), 'top-secret');
    mkdirSync(join(workspace, 'src'), { recursive: true });
    writeFileSync(join(workspace, 'src', 'app.ts'), 'export const x = 1;\n');
    symlinkSync(join(outside, 'secret.txt'), join(workspace, 'leak-link.txt'));
    symlinkSync(outside, join(workspace, 'leak-dir'));

    // Valid relative paths inside workspace
    expect(resolveSafePath(workspace, 'src/app.ts')).toContain('/src/app.ts');
    expect(resolveSafePath(workspace, 'src/new-file.ts')).toContain('/src/new-file.ts');

    // Traversal and absolute escape
    expect(() => resolveSafePath(workspace, '../secret.txt')).toThrow(/Access denied/);
    expect(() => resolveSafePath(workspace, join(outside, 'secret.txt'))).toThrow(/Access denied/);
    expect(() => resolveSafePath(workspace, 'src/../../etc/passwd')).toThrow(/Access denied/);

    // Symlink escape (both reading existing symlink and writing under symlinked dir)
    expect(() => resolveSafePath(workspace, 'leak-link.txt')).toThrow(/symlink|Access denied/);
    expect(() => resolveSafePath(workspace, 'leak-dir/pwned.txt')).toThrow(/symlink|Access denied/);
  });

  test('truncate supports head, tail, and head-tail modes', () => {
    const text = 'A'.repeat(50) + 'B'.repeat(50);
    expect(truncate('short', 100)).toBe('short');

    const head = truncate(text, 20, { mode: 'head' });
    expect(head.startsWith('A'.repeat(20))).toBe(true);
    expect(head).toContain('truncated 80 trailing chars');

    const tail = truncate(text, 20, { mode: 'tail' });
    expect(tail.endsWith('B'.repeat(20))).toBe(true);
    expect(tail).toContain('truncated 80 leading chars');

    const headTail = truncate(text, 20, { mode: 'head-tail' });
    expect(headTail.startsWith('A')).toBe(true);
    expect(headTail.endsWith('B')).toBe(true);
    expect(headTail).toContain('truncated 80 middle chars');
  });
});

describe('core/tools execution & access control', () => {
  test('listFiles, searchCode, readFile, writeFile, runCommand, loadSkill work and return structured errors without throwing', async () => {
    const workspace = createTempDir('orch-tools-ws-');
    mkdirSync(join(workspace, 'src'), { recursive: true });
    mkdirSync(join(workspace, 'node_modules', 'pkg'), { recursive: true });
    writeFileSync(
      join(workspace, 'src', 'math.ts'),
      'export function add(a: number, b: number) {\n  return a + b;\n}\n',
    );
    writeFileSync(join(workspace, 'node_modules', 'pkg', 'index.js'), 'add(1, 2);');

    // listFiles skips node_modules
    const listed = executeListFiles(workspace);
    expect(listed.ok).toBe(true);
    if (listed.ok) {
      expect(listed.entries).toContain('src/math.ts');
      expect(listed.entries.some((e) => e.includes('node_modules'))).toBe(false);
    }

    // searchCode finds match in src/math.ts
    const searched = await executeSearchCode(workspace, { query: 'return a + b' });
    expect(searched.ok).toBe(true);
    if (searched.ok) {
      expect(searched.matches.length).toBeGreaterThanOrEqual(1);
      expect(searched.matches[0]?.file).toBe('src/math.ts');
      expect(searched.matches[0]?.line).toBe(2);
    }

    // readFile with line range + error path on traversal
    const readOk = executeReadFile(workspace, { path: 'src/math.ts', startLine: 2, endLine: 2 });
    expect(readOk.ok).toBe(true);
    if (readOk.ok) {
      expect(readOk.content).toBe('2:   return a + b;');
    }

    const readEscape = executeReadFile(workspace, { path: '../outside.txt' });
    expect(readEscape.ok).toBe(false);

    // writeFile creates nested directories safely
    const writeOk = executeWriteFile(workspace, {
      path: 'src/utils/sub.ts',
      content: 'export const sub = (a: number, b: number) => a - b;\n',
    });
    expect(writeOk.ok).toBe(true);
    expect(readFileSync(join(workspace, 'src', 'utils', 'sub.ts'), 'utf8')).toContain('a - b');

    const writeEscape = executeWriteFile(workspace, { path: '../evil.ts', content: 'nope' });
    expect(writeEscape.ok).toBe(false);

    // runCommand executes inside workspace
    const cmdOk = await executeRunCommand(workspace, { command: 'echo "hello-gate"' });
    expect(cmdOk.ok).toBe(true);
    if (cmdOk.ok) {
      expect(cmdOk.exitCode).toBe(0);
      expect(cmdOk.stdout.trim()).toBe('hello-gate');
    }

    // loadSkill loads built-in skill & returns clean error for unknown id
    const skills = loadSkills();
    const skillOk = executeLoadSkill(skills, { id: 'clean-typescript' });
    expect(skillOk.ok).toBe(true);
    const skillMissing = executeLoadSkill(skills, { id: 'does-not-exist' });
    expect(skillMissing.ok).toBe(false);
  });

  test('createAgentTools enforces read-only vs full access boundaries', () => {
    const workspace = createTempDir('orch-access-');
    const skills = loadSkills();

    const readOnlyTools = createAgentTools({
      rootDir: workspace,
      access: 'read-only',
      skills,
    });
    expect(Object.keys(readOnlyTools).sort()).toEqual([
      'listFiles',
      'loadSkill',
      'readFile',
      'searchCode',
    ]);

    const fullTools = createAgentTools({
      rootDir: workspace,
      access: 'full',
      skills,
    });
    expect(Object.keys(fullTools).sort()).toEqual([
      'listFiles',
      'loadSkill',
      'readFile',
      'runCommand',
      'searchCode',
      'writeFile',
    ]);
  });
});
