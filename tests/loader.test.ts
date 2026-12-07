import { afterEach, describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  buildAgentSystemPrompt,
  loadAgent,
  loadAgents,
  loadRepoInstructions,
  loadSkills,
  parseMarkdownFrontmatter,
} from '../core/loader';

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

describe('core/loader', () => {
  test('loads all 5 starter agents from agents/*.md with valid frontmatter', () => {
    const agents = loadAgents();
    expect(agents.size).toBe(5);

    const scout = loadAgent('scout');
    expect(scout.id).toBe('scout');
    expect(scout.access).toBe('read-only');
    expect(scout.defaultModel).toBe('anthropic/claude-haiku-4-5');
    expect(scout.maxSteps).toBeGreaterThan(0);
    expect(scout.prompt.length).toBeGreaterThan(20);

    const coder = loadAgent('coder');
    expect(coder.access).toBe('full');
    expect(coder.pinnedSkills).toContain('clean-typescript');
    expect(coder.pinnedSkills).toContain('unit-testing');

    for (const role of ['scout', 'researcher', 'planner', 'coder', 'reviewer'] as const) {
      expect(agents.has(role)).toBe(true);
    }
  });

  test('loads built-in skills from skills/*.md and ignores subdirectories', () => {
    const skills = loadSkills();
    expect(skills.has('clean-typescript')).toBe(true);
    expect(skills.has('unit-testing')).toBe(true);
    expect(skills.get('clean-typescript')?.source).toBe('builtin');
    expect(skills.get('unit-testing')?.description.length).toBeGreaterThan(10);
  });

  test('merges target repo .agents/skills/*.md on top of built-in skills', () => {
    const repoDir = createTempDir('orch-repo-skills-');
    const localSkillsDir = join(repoDir, '.agents', 'skills');
    mkdirSync(localSkillsDir, { recursive: true });

    // Override existing built-in skill
    writeFileSync(
      join(localSkillsDir, 'clean-typescript.md'),
      `---
id: clean-typescript
description: Local repo override for TypeScript rules.
---

Use project-specific strict TS rules.
`,
    );

    // Add a brand-new repo-specific skill
    writeFileSync(
      join(localSkillsDir, 'react-query.md'),
      `---
id: react-query
description: Conventions for TanStack Query hooks and cache keys.
---

Always define query keys in queryKeys.ts.
`,
    );

    const merged = loadSkills({ repoPath: repoDir });

    expect(merged.get('clean-typescript')?.source).toBe('repo');
    expect(merged.get('clean-typescript')?.content).toContain('project-specific strict TS rules');
    expect(merged.get('unit-testing')?.source).toBe('builtin');
    expect(merged.get('react-query')?.source).toBe('repo');
  });

  test('builds two-tier agent system prompt (pinned injected + on-demand catalog)', () => {
    const planner = loadAgent('planner');
    const skills = loadSkills();

    const built = buildAgentSystemPrompt({
      agent: planner,
      skills,
      repoContext: 'AGENTS.md: Use strict Bun + Hono conventions.',
    });

    // planner pins clean-typescript; unit-testing stays on-demand
    expect(built.pinnedSkills.map((s) => s.id)).toEqual(['clean-typescript']);
    expect(built.onDemandSkills.map((s) => s.id)).toEqual(['unit-testing']);
    expect(built.systemPrompt).toContain('## Pinned Skills');
    expect(built.systemPrompt).toContain('### Skill: clean-typescript');
    expect(built.systemPrompt).toContain('## Available On-Demand Skills');
    expect(built.systemPrompt).toContain('`unit-testing`:');
    expect(built.systemPrompt).toContain('## Repository Context');
  });

  test('discovers AGENTS.md and docs/*.md in target repo', () => {
    const repoDir = createTempDir('orch-repo-docs-');
    mkdirSync(join(repoDir, 'docs', 'guides'), { recursive: true });

    writeFileSync(join(repoDir, 'AGENTS.md'), '# Project Rules\nKeep components pure.\n');
    writeFileSync(join(repoDir, 'docs', 'arch.md'), '# Architecture Overview\nDetails...\n');
    writeFileSync(
      join(repoDir, 'docs', 'guides', 'testing.md'),
      '## Testing Strategy\nRun vitest.\n',
    );

    const instructions = loadRepoInstructions(repoDir);
    expect(instructions.instructionFiles.map((f) => f.path)).toEqual(['AGENTS.md']);
    expect(instructions.docsFiles).toEqual([
      { path: 'docs/arch.md', firstHeading: 'Architecture Overview' },
      { path: 'docs/guides/testing.md', firstHeading: 'Testing Strategy' },
    ]);
  });

  test('throws descriptive error on missing or invalid YAML frontmatter', () => {
    expect(() => parseMarkdownFrontmatter('# No frontmatter here')).toThrow(
      /Missing or malformed YAML frontmatter/,
    );
    expect(() => parseMarkdownFrontmatter('---\n- just-a-list\n---\nbody')).toThrow(
      /must be a key-value mapping/,
    );
  });
});
