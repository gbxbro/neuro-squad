import { afterEach, describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRunStore } from '../backend/src/modules/storage';
import { calculateCost, resolveModel } from '../backend/src/modules/llm';
import {
  buildAtMentionContext,
  detectDeterministicRepoProfile,
  OrchestratorEventBus,
  PipelineEngine,
  readTrace,
} from '../backend/src/application';
import type {
  LlmRunner,
  Plan,
  QualityGateResult,
  RepoProfile,
  Review,
  RunAgentOptions,
  RunAgentResult,
  Workspace,
} from '../backend/src/domain/types';

const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function createSampleRepo(): string {
  const repoDir = createTempDir('orch-pipeline-repo-');
  mkdirSync(join(repoDir, 'docs'), { recursive: true });
  mkdirSync(join(repoDir, 'src'), { recursive: true });

  writeFileSync(
    join(repoDir, 'package.json'),
    JSON.stringify(
      {
        name: 'sample-frontend',
        scripts: {
          typecheck: 'tsc --noEmit',
          test: 'bun test',
          build: 'vite build',
        },
        dependencies: { react: '^19.0.0' },
        devDependencies: { typescript: '^5.7.0', vite: '^6.0.0' },
      },
      null,
      2,
    ),
  );
  writeFileSync(join(repoDir, 'bun.lock'), '');
  writeFileSync(join(repoDir, 'AGENTS.md'), '# Repo Rules\nAlways write strict TypeScript.\n');
  writeFileSync(join(repoDir, 'docs', 'architecture.md'), '# Architecture\nSPA using Vite.\n');
  writeFileSync(join(repoDir, 'src', 'index.ts'), 'export const greeting = "hello";\n');

  return repoDir;
}

interface RecordedCall {
  role: string;
  modelId: string;
  reasoningEffort?: string;
  maxSteps?: number | null;
  maxOutputTokens?: number | null;
  maxBudgetUsd?: number | null;
  system: string;
  prompt: string;
  toolNames: string[];
}

function createMockLlmRunner(
  handler: (options: RunAgentOptions<unknown>, callIndex: number) => Promise<unknown> | unknown,
): { runner: LlmRunner; calls: RecordedCall[] } {
  const calls: RecordedCall[] = [];

  const runner: LlmRunner = {
    resolveModel: (params) => resolveModel(params),
    calculateCost: (modelId, inputTokens, outputTokens, catalog) =>
      calculateCost(modelId, inputTokens, outputTokens, catalog),
    getProviderStatuses: () => [],
    async runAgent<TOutput = string>(
      options: RunAgentOptions<TOutput>,
    ): Promise<RunAgentResult<TOutput>> {
      const idx = calls.length;
      calls.push({
        role: options.role,
        modelId: options.modelId,
        reasoningEffort: options.reasoningEffort,
        maxSteps: options.maxSteps,
        maxOutputTokens: options.maxOutputTokens,
        maxBudgetUsd: options.maxBudgetUsd,
        system: options.system,
        prompt: options.prompt,
        toolNames: Object.keys(options.tools ?? {}).sort(),
      });

      options.onTextDelta?.(`[${options.role}] working...`);
      const output = await handler(options as RunAgentOptions<unknown>, idx);
      const text = typeof output === 'string' ? output : JSON.stringify(output);

      return {
        text,
        output: output as TOutput,
        modelId: options.modelId,
        inputTokens: 1_000,
        outputTokens: 500,
        costUsd: 0.01,
        durationMs: 25,
        stepsCount: 1,
      };
    },
  };

  return { runner, calls };
}

function createMockWorkspace(options: {
  worktreeDir: string;
  gateSequence?: QualityGateResult[];
  diff?: string;
}): Workspace {
  let gateCall = 0;
  return {
    async prepareWorktree(params) {
      return {
        worktreePath: options.worktreeDir,
        branchName: `ai/${params.taskKey}`,
      };
    },
    async removeWorktree() {
      // no-op in mock
    },
    async getDiff() {
      return options.diff ?? 'diff --git a/src/index.ts b/src/index.ts\n+export const ok = true;\n';
    },
    async runQualityGate(params) {
      const idx = gateCall++;
      const seq = options.gateSequence ?? [{ passed: true, steps: [], totalDurationMs: 10 }];
      const res = seq[Math.min(idx, seq.length - 1)]!;
      if (res.failedStep) {
        params.onOutput?.(res.failedStep.command, 'stderr', res.failedStep.stderr);
      } else {
        params.onOutput?.('gate', 'stdout', 'all checks passed\n');
      }
      return res;
    },
  };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('core/pipeline Scout caching & read-only modes', () => {
  test('research mode runs scout -> researcher, writes research.md + trace.jsonl, and caches Scout profile', async () => {
    const repoDir = createSampleRepo();
    const runsRoot = createTempDir('orch-runs-');
    const { store, conn } = createRunStore(':memory:', { ensureTables: true });
    const eventBus = new OrchestratorEventBus(runsRoot);

    const { runner, calls } = createMockLlmRunner((opts) => {
      if (opts.role === 'scout') {
        const baseline = detectDeterministicRepoProfile(repoDir);
        const profile: RepoProfile = {
          ...baseline,
          docsToc: [{ path: 'docs/architecture.md', topic: 'Vite SPA architecture overview' }],
        };
        return profile;
      }
      return '# Research Report\nFound React + Vite setup with strict TypeScript.';
    });

    const engine = new PipelineEngine({
      store,
      llm: runner,
      workspace: createMockWorkspace({ worktreeDir: repoDir }),
      eventBus,
      runsRoot,
    });

    try {
      // First run: Scout cache MISS
      const res1 = await engine.execute({
        taskKey: 'RES-1',
        mode: 'research',
        prompt: 'Explain the frontend stack',
        repoPath: repoDir,
      });

      expect(res1.run.status).toBe('ready');
      expect(res1.scoutCacheHit).toBe(false);
      expect(res1.artifacts.researchMd).toContain('Research Report');
      expect(existsSync(join(res1.artifacts.runDir, 'research.md'))).toBe(true);
      expect(calls.map((c) => c.role)).toEqual(['scout', 'researcher']);

      // Verify researcher only got read-only tools and AGENTS.md + docs TOC (not full doc dump)
      expect(calls[1]?.toolNames).not.toContain('writeFile');
      expect(calls[1]?.toolNames).not.toContain('runCommand');
      expect(calls[1]?.system).toContain('AGENTS.md');
      expect(calls[1]?.system).toContain('docs/architecture.md');

      // Verify trace.jsonl recorded stage events
      const trace = readTrace(res1.run.id, runsRoot);
      expect(trace.some((e) => e.type === 'stage_start' && e.stage === 'scout')).toBe(true);
      expect(trace.some((e) => e.type === 'stage_end' && e.stage === 'researcher')).toBe(true);
      expect(trace.some((e) => e.type === 'run_status' && e.status === 'ready')).toBe(true);

      // Second run on unchanged repo: Scout cache HIT (no scout LLM call!)
      const res2 = await engine.execute({
        taskKey: 'RES-2',
        mode: 'research',
        prompt: 'Check build setup',
        repoPath: repoDir,
      });

      expect(res2.run.status).toBe('ready');
      expect(res2.scoutCacheHit).toBe(true);
      expect(calls.map((c) => c.role)).toEqual(['scout', 'researcher', 'researcher']);
    } finally {
      conn.close();
    }
  });

  test('design and audit modes write plan.json + design.md and audit.md respectively', async () => {
    const repoDir = createSampleRepo();
    const runsRoot = createTempDir('orch-runs-da-');
    const { store, conn } = createRunStore(':memory:', { ensureTables: true });
    const eventBus = new OrchestratorEventBus(runsRoot);

    const { runner } = createMockLlmRunner((opts) => {
      if (opts.role === 'scout') return detectDeterministicRepoProfile(repoDir);
      if (opts.role === 'planner') {
        const plan: Plan = {
          status: 'ready',
          summary: 'Add banner component',
          steps: [
            {
              id: 's1',
              title: 'Create Banner.tsx',
              description: 'Implement accessible banner',
              files: ['src/Banner.tsx'],
            },
          ],
          docsToRead: ['docs/architecture.md'],
          testCases: ['Renders banner text'],
          risks: [],
        };
        return plan;
      }
      const review: Review = {
        approved: false,
        summary: 'Audit found one major issue',
        issues: [{ severity: 'major', file: 'src/index.ts', message: 'Unused export' }],
      };
      return review;
    });

    const engine = new PipelineEngine({
      store,
      llm: runner,
      workspace: createMockWorkspace({ worktreeDir: repoDir }),
      eventBus,
      runsRoot,
    });

    try {
      const designRes = await engine.execute({
        taskKey: 'DES-1',
        mode: 'design',
        prompt: 'Design banner component',
        repoPath: repoDir,
      });
      expect(designRes.run.status).toBe('ready');
      expect(designRes.artifacts.plan?.status).toBe('ready');
      expect(existsSync(join(designRes.artifacts.runDir, 'plan.json'))).toBe(true);
      expect(existsSync(join(designRes.artifacts.runDir, 'design.md'))).toBe(true);

      const auditRes = await engine.execute({
        taskKey: 'AUD-1',
        mode: 'audit',
        prompt: 'Audit src/',
        repoPath: repoDir,
      });
      expect(auditRes.run.status).toBe('ready');
      expect(auditRes.artifacts.auditMd).toContain('Audit Report (AUD-1)');
      expect(existsSync(join(auditRes.artifacts.runDir, 'audit.md'))).toBe(true);
    } finally {
      conn.close();
    }
  });
});

describe('core/pipeline retries, HITL, and Reviewer clean context', () => {
  test('quick-fix retries Quality Gate up to 3 times feeding stderr back to Coder, then passes on attempt 3', async () => {
    const repoDir = createSampleRepo();
    const runsRoot = createTempDir('orch-runs-qf-');
    const { store, conn } = createRunStore(':memory:', { ensureTables: true });
    const eventBus = new OrchestratorEventBus(runsRoot);

    const { runner, calls } = createMockLlmRunner((opts) => {
      return `Coder summary for ${opts.role}`;
    });

    const gateFail = (msg: string): QualityGateResult => ({
      passed: false,
      steps: [
        {
          name: 'typecheck',
          command: 'bun run typecheck',
          passed: false,
          exitCode: 1,
          stdout: '',
          stderr: msg,
          durationMs: 15,
        },
      ],
      failedStep: {
        name: 'typecheck',
        command: 'bun run typecheck',
        passed: false,
        exitCode: 1,
        stdout: '',
        stderr: msg,
        durationMs: 15,
      },
      totalDurationMs: 15,
    });

    const engine = new PipelineEngine({
      store,
      llm: runner,
      workspace: createMockWorkspace({
        worktreeDir: repoDir,
        gateSequence: [
          gateFail('TS2322: Type string is not assignable to number'),
          gateFail('TS2304: Cannot find name foo'),
          { passed: true, steps: [], totalDurationMs: 10 },
        ],
      }),
      eventBus,
      runsRoot,
    });

    try {
      const res = await engine.execute({
        taskKey: 'FIX-99',
        mode: 'quick-fix',
        prompt: 'Fix TS error in greeting',
        repoPath: repoDir,
      });

      expect(res.run.status).toBe('ready');
      expect(res.run.branchName).toBe('ai/FIX-99');
      expect(calls).toHaveLength(3);
      expect(calls[0]?.toolNames).toContain('writeFile');
      expect(calls[0]?.toolNames).toContain('runCommand');
      expect(calls[1]?.prompt).toContain('TS2322: Type string is not assignable to number');
      expect(calls[2]?.prompt).toContain('TS2304: Cannot find name foo');

      const stageRuns = store.listStageRuns(res.run.id);
      expect(stageRuns.filter((s) => s.stage === 'coder')).toHaveLength(3);
      expect(stageRuns.filter((s) => s.stage === 'gate')).toHaveLength(3);
    } finally {
      conn.close();
    }
  });

  test('quick-fix escalates (status=failed) when Quality Gate fails all 3 attempts', async () => {
    const repoDir = createSampleRepo();
    const runsRoot = createTempDir('orch-runs-qf-fail-');
    const { store, conn } = createRunStore(':memory:', { ensureTables: true });
    const eventBus = new OrchestratorEventBus(runsRoot);
    const { runner, calls } = createMockLlmRunner(() => 'Attempted fix');

    const alwaysFail: QualityGateResult = {
      passed: false,
      steps: [],
      failedStep: {
        name: 'test',
        command: 'bun run test',
        passed: false,
        exitCode: 1,
        stdout: '',
        stderr: 'Expected 2, received 3',
        durationMs: 10,
      },
      totalDurationMs: 10,
    };

    const engine = new PipelineEngine({
      store,
      llm: runner,
      workspace: createMockWorkspace({ worktreeDir: repoDir, gateSequence: [alwaysFail] }),
      eventBus,
      runsRoot,
    });

    try {
      const res = await engine.execute({
        taskKey: 'FIX-FAIL',
        mode: 'quick-fix',
        prompt: 'Fix broken test',
        repoPath: repoDir,
      });

      expect(res.run.status).toBe('failed');
      expect(calls).toHaveLength(3);
    } finally {
      conn.close();
    }
  });

  test('feature mode pauses at HITL, resumes on approval, runs Reviewer in clean context, and retries blockers up to 2 rounds', async () => {
    const repoDir = createSampleRepo();
    const runsRoot = createTempDir('orch-runs-feat-');
    const { store, conn } = createRunStore(':memory:', { ensureTables: true });
    const eventBus = new OrchestratorEventBus(runsRoot);

    let reviewCalls = 0;
    const coderSecretMarker = 'CODER_INTERNAL_THOUGHT_XYZ';

    const { runner, calls } = createMockLlmRunner((opts) => {
      if (opts.role === 'scout') return detectDeterministicRepoProfile(repoDir);
      if (opts.role === 'planner') {
        const plan: Plan = {
          status: 'ready',
          summary: 'Implement greeting formatter',
          steps: [
            {
              id: 'step-1',
              title: 'Update greeting',
              description: 'Export formatGreeting(name)',
              files: ['src/index.ts'],
            },
          ],
          docsToRead: ['docs/architecture.md'],
          testCases: ['Formats name with greeting'],
          risks: [],
        };
        return plan;
      }
      if (opts.role === 'coder') {
        return `Implemented feature (${coderSecretMarker})`;
      }
      // Reviewer: round 1 rejects with blocker, round 2 approves
      reviewCalls += 1;
      if (reviewCalls === 1) {
        const rev1: Review = {
          approved: false,
          summary: 'Missing null guard',
          issues: [
            {
              severity: 'blocker',
              file: 'src/index.ts',
              line: 1,
              message: 'Empty name should fallback to "world"',
              suggestion: 'Handle empty string explicitly',
            },
          ],
        };
        return rev1;
      }
      const rev2: Review = {
        approved: true,
        summary: 'Looks great!',
        issues: [],
      };
      return rev2;
    });

    const engine = new PipelineEngine({
      store,
      llm: runner,
      workspace: createMockWorkspace({ worktreeDir: repoDir }),
      eventBus,
      runsRoot,
    });

    try {
      // Phase 1: pauses at HITL after Planner
      const phase1 = await engine.execute({
        taskKey: 'FEAT-42',
        mode: 'feature',
        prompt: 'Add formatGreeting helper',
        repoPath: repoDir,
      });

      expect(phase1.awaitingHitl).toBe(true);
      expect(phase1.run.status).toBe('waiting_hitl');
      expect(phase1.run.currentStage).toBe('hitl');
      expect(phase1.artifacts.plan?.status).toBe('ready');

      // Phase 2: human approves plan -> coder -> gate -> reviewer (blocker) -> coder -> gate -> reviewer (approved)
      const phase2 = await engine.execute({
        runId: phase1.run.id,
        taskKey: 'FEAT-42',
        mode: 'feature',
        prompt: 'Add formatGreeting helper',
        repoPath: repoDir,
        approvedPlan: phase1.artifacts.plan,
      });

      expect(phase2.awaitingHitl).toBe(false);
      expect(phase2.run.status).toBe('ready');
      expect(phase2.artifacts.review?.approved).toBe(true);
      expect(existsSync(join(phase2.artifacts.runDir, 'review.json'))).toBe(true);
      expect(existsSync(join(phase2.artifacts.runDir, 'summary.md'))).toBe(true);
      expect(readFileSync(join(phase2.artifacts.runDir, 'diff.patch'), 'utf8')).toContain(
        'diff --git',
      );

      // Verify execution order: scout -> planner -> coder -> reviewer -> coder -> reviewer
      expect(calls.map((c) => c.role)).toEqual([
        'scout',
        'planner',
        'coder',
        'reviewer',
        'coder',
        'reviewer',
      ]);

      // Verify Reviewer ran in a strictly clean context (no Coder output/history leaked)
      const reviewerCalls = calls.filter((c) => c.role === 'reviewer');
      expect(reviewerCalls).toHaveLength(2);
      for (const rc of reviewerCalls) {
        expect(rc.prompt).not.toContain(coderSecretMarker);
        expect(rc.system).not.toContain(coderSecretMarker);
        expect(rc.prompt).toContain('Git Diff to Review');
        expect(rc.prompt).toContain('Approved Plan');
        expect(rc.toolNames).not.toContain('writeFile');
      }

      // Verify second Coder call received Reviewer's blocker feedback
      const coderCalls = calls.filter((c) => c.role === 'coder');
      expect(coderCalls[1]?.prompt).toContain('Empty name should fallback to "world"');
    } finally {
      conn.close();
    }
  });
});

describe("core/pipeline presets & effort resolution on fresh DB", () => {
  test("resolves built-in economy preset models and efforts even when SQLite settings table is empty", async () => {
    const repoDir = createSampleRepo();
    const runsRoot = createTempDir("orch-preset-runs-");
    const { store, conn } = createRunStore(":memory:", { ensureTables: true });
    const eventBus = new OrchestratorEventBus(runsRoot);

    const { runner, calls } = createMockLlmRunner((opts) => {
      if (opts.role === "scout") {
        return detectDeterministicRepoProfile(repoDir);
      }
      return "# Research on Google preset";
    });

    const engine = new PipelineEngine({
      store,
      llm: runner,
      workspace: createMockWorkspace({ worktreeDir: repoDir }),
      eventBus,
      runsRoot,
    });

    try {
      // Fresh DB: no model_presets saved in SQLite
      expect(store.getSetting("model_presets")).toBeNull();

      const res = await engine.execute({
        taskKey: "PRESET-1",
        mode: "research",
        prompt: "Inspect repo with economy preset",
        repoPath: repoDir,
        presetId: "economy",
        effortOverrides: { researcher: "high" },
      });

      expect(res.run.status).toBe("ready");
      expect(calls).toHaveLength(2);
      // Scout uses Google economy model + preset effort "low" (never falls back to Anthropic!)
      expect(calls[0]?.modelId).toBe("google/gemini-3.5-flash-lite");
      expect(calls[0]?.reasoningEffort).toBe("low");
      // Researcher uses Google economy model + per-run effort override "high"
      expect(calls[1]?.modelId).toBe("google/gemini-3.8-flash");
      expect(calls[1]?.reasoningEffort).toBe("high");
    } finally {
      conn.close();
    }
  });
});

describe("core/pipeline per-run limits (unlimited steps, tokens, budget) & @mentions", () => {
  test("passes unlimited maxSteps (null), maxOutputTokens, maxBudgetUsd and injects @mention focus targets", async () => {
    const repoDir = createSampleRepo();
    const runsRoot = createTempDir("orch-limits-runs-");
    const { store, conn } = createRunStore(":memory:", { ensureTables: true });
    const eventBus = new OrchestratorEventBus(runsRoot);

    const { runner, calls } = createMockLlmRunner((opts) => {
      if (opts.role === "scout") {
        return detectDeterministicRepoProfile(repoDir);
      }
      return "# Focused Research Report";
    });

    const engine = new PipelineEngine({
      store,
      llm: runner,
      workspace: createMockWorkspace({ worktreeDir: repoDir }),
      eventBus,
      runsRoot,
    });

    try {
      const mentionBlock = buildAtMentionContext(repoDir, "Check @src/index.ts and @docs/ and ignore @../etc/passwd");
      expect(mentionBlock).toContain("src/index.ts");
      expect(mentionBlock).toContain("docs/");
      expect(mentionBlock).not.toContain("passwd");

      const res = await engine.execute({
        taskKey: "LIM-1",
        mode: "research",
        prompt: "Analyze @src/index.ts and @docs/",
        repoPath: repoDir,
        limitsOverride: {
          maxSteps: null,
          maxOutputTokens: 16384,
          maxBudgetUsd: 3.5,
        },
      });

      expect(res.run.status).toBe("ready");
      expect(calls).toHaveLength(2);
      expect(calls[1]?.maxSteps).toBeNull();
      expect(calls[1]?.maxOutputTokens).toBe(16384);
      expect(calls[1]?.maxBudgetUsd).toBeGreaterThan(0);
      expect(calls[1]?.system).toContain("User-Referenced Focus Targets (@mentions)");
      expect(calls[1]?.system).toContain("src/index.ts");
    } finally {
      conn.close();
    }
  });
});
