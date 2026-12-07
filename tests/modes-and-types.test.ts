import { describe, expect, test } from 'bun:test';
import { getModeConfig, isModeId, MODE_IDS, MODE_LIST, MODES } from '../backend/src/domain/modes';
import {
  PlanSchema,
  RepoProfileSchema,
  ReviewSchema,
  RunStreamEventSchema,
  SummaryEventSchema,
} from '../backend/src/domain/types';

describe('core/modes', () => {
  test('declares all 5 required modes with correct worktree and badge settings', () => {
    expect(MODE_IDS).toEqual(['research', 'design', 'quick-fix', 'feature', 'audit']);
    expect(MODE_LIST).toHaveLength(5);

    expect(MODES.research.badge).toBe('read-only');
    expect(MODES.research.requiresWorktree).toBe(false);
    expect(MODES.research.stages).toEqual(['scout', 'researcher']);
    expect(MODES.research.handoff?.nextMode).toBe('design');

    expect(MODES.design.badge).toBe('read-only');
    expect(MODES.design.requiresWorktree).toBe(false);
    expect(MODES.design.stages).toEqual(['scout', 'planner']);
    expect(MODES.design.handoff).toEqual({
      nextMode: 'feature',
      label: 'В разработку',
      startFromStage: 'coder',
    });

    expect(MODES['quick-fix'].badge).toBe('writes-code');
    expect(MODES['quick-fix'].requiresWorktree).toBe(true);
    expect(MODES['quick-fix'].stages).toEqual(['coder', 'gate']);
    expect(MODES['quick-fix'].handoff).toBeUndefined();

    expect(MODES.feature.badge).toBe('writes-code');
    expect(MODES.feature.requiresWorktree).toBe(true);
    expect(MODES.feature.stages).toEqual([
      'scout',
      'planner',
      'hitl',
      'coder',
      'gate',
      'reviewer',
    ]);

    expect(MODES.audit.badge).toBe('read-only');
    expect(MODES.audit.requiresWorktree).toBe(false);
    expect(MODES.audit.stages).toEqual(['scout', 'reviewer']);
    expect(MODES.audit.handoff?.nextMode).toBe('quick-fix');
  });

  test('isModeId and getModeConfig validate mode identifiers', () => {
    expect(isModeId('feature')).toBe(true);
    expect(isModeId('unknown-mode')).toBe(false);
    expect(getModeConfig('quick-fix').name).toBe('Быстрый фикс');
  });
});

describe('core/types Zod schemas', () => {
  test('validates RepoProfileSchema', () => {
    const parsed = RepoProfileSchema.parse({
      packageManager: 'bun',
      stack: ['React', 'TypeScript', 'Vite'],
      gateCommands: { typecheck: 'bunx tsc --noEmit', test: 'bun test' },
      instructionFiles: ['AGENTS.md'],
      docsToc: [{ path: 'docs/architecture.md', topic: 'System overview' }],
      fingerprint: 'sha256:abc123',
      generatedAt: '2026-12-07T08:00:00.000Z',
    });

    expect(parsed.packageManager).toBe('bun');
    expect(parsed.docsToc).toHaveLength(1);
  });

  test('validates PlanSchema discriminated union for ready and needs_clarification', () => {
    const ready = PlanSchema.parse({
      status: 'ready',
      summary: 'Add dark mode toggle',
      steps: [
        {
          id: 'step-1',
          title: 'Create theme store',
          description: 'Add state persistence for theme',
          files: ['src/theme.ts'],
        },
      ],
      docsToRead: ['docs/ui.md'],
      testCases: ['Toggles theme and persists in localStorage'],
    });
    expect(ready.status).toBe('ready');

    const clarification = PlanSchema.parse({
      status: 'needs_clarification',
      summary: 'Need product confirmation',
      questions: [
        {
          id: 'q1',
          question: 'Should system preference override saved theme?',
          options: ['Yes', 'No'],
        },
      ],
    });
    expect(clarification.status).toBe('needs_clarification');

    expect(() =>
      PlanSchema.parse({
        status: 'ready',
        summary: 'Empty steps should fail',
        steps: [],
      }),
    ).toThrow();
  });

  test('validates ReviewSchema and SSE event schemas', () => {
    const review = ReviewSchema.parse({
      approved: false,
      summary: 'Found a blocker in path validation',
      issues: [
        {
          severity: 'blocker',
          file: 'core/tools.ts',
          line: 42,
          message: 'Missing root boundary check',
          suggestion: 'Use resolveSafePath before reading file',
        },
      ],
    });
    expect(review.approved).toBe(false);
    expect(review.issues[0]?.severity).toBe('blocker');

    const summaryEvent = SummaryEventSchema.parse({
      runId: 'run-1',
      status: 'running',
      currentStage: 'coder',
      activeTool: 'readFile',
      elapsedMs: 1200,
      updatedAt: new Date().toISOString(),
    });
    expect(summaryEvent.activeTool).toBe('readFile');

    const streamEvent = RunStreamEventSchema.parse({
      type: 'tool_call',
      runId: 'run-1',
      stage: 'coder',
      toolName: 'readFile',
      args: { path: 'src/index.ts' },
      ts: new Date().toISOString(),
    });
    expect(streamEvent.type).toBe('tool_call');
  });
});
