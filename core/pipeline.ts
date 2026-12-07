import { createHash } from 'node:crypto';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import {
  buildAgentSystemPrompt,
  DEFAULT_AGENTS_DIR,
  DEFAULT_SKILLS_DIR,
  loadAgents,
  loadRepoInstructions,
  loadSkills,
} from './loader';
import { DEFAULT_MODEL_PRESETS, resolveEffort } from './llm';
import { getModeConfig } from './modes';
import { createAgentTools, resolveSafePath, truncate } from './tools';
import {
  LimitsConfigSchema,
  PlanSchema,
  RepoProfileSchema,
  ReviewSchema,
  RunStreamEventSchema,
  type AgentDefinition,
  type AgentRole,
  type EventBus,
  type GateCommands,
  type LimitsConfig,
  type LlmRunner,
  type ModeId,
  type ModelCatalogEntry,
  type ModelPreset,
  type Plan,
  type PresetName,
  type QualityGateResult,
  type ReasoningEffort,
  type RepoProfile,
  type Review,
  type RoleEffortMap,
  type RoleModelMap,
  type RunLimitsOverride,
  type RunRecord,
  type RunStatus,
  type RunStore,
  type RunStreamEvent,
  type SkillDefinition,
  type StageName,
  type SummaryEvent,
  type Workspace,
} from './types';

const MODULE_DIR = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_RUNS_ROOT = resolve(MODULE_DIR, '..', '.runs');

// ---------------------------------------------------------------------------
// EventBus + trace.jsonl implementation
// ---------------------------------------------------------------------------

function formatPipelineError(err: unknown): string {
  if (err instanceof z.ZodError) {
    const details = err.issues
      .map((i) => `${i.path.length > 0 ? i.path.join(".") : "root"}: ${i.message}`)
      .join("; ");
    return `Ошибка валидации структуры ответа модели: ${details}`;
  }
  if (err instanceof Error) return err.message;
  return String(err);
}

export class OrchestratorEventBus implements EventBus {
  private readonly runsRoot: string;
  private readonly runListeners = new Map<string, Set<(event: RunStreamEvent) => void>>();
  private readonly summaryListeners = new Set<(event: SummaryEvent) => void>();

  constructor(runsRoot: string = DEFAULT_RUNS_ROOT) {
    this.runsRoot = resolve(runsRoot);
  }

  emitRunEvent(event: RunStreamEvent): void {
    const runDir = join(this.runsRoot, event.runId);
    mkdirSync(runDir, { recursive: true });
    appendFileSync(join(runDir, 'trace.jsonl'), `${JSON.stringify(event)}\n`, 'utf8');

    const listeners = this.runListeners.get(event.runId);
    if (listeners) {
      for (const listener of listeners) {
        listener(event);
      }
    }
  }

  emitSummary(event: SummaryEvent): void {
    for (const listener of this.summaryListeners) {
      listener(event);
    }
  }

  subscribeRun(runId: string, listener: (event: RunStreamEvent) => void): () => void {
    let set = this.runListeners.get(runId);
    if (!set) {
      set = new Set();
      this.runListeners.set(runId, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
      if (set && set.size === 0) {
        this.runListeners.delete(runId);
      }
    };
  }

  subscribeSummary(listener: (event: SummaryEvent) => void): () => void {
    this.summaryListeners.add(listener);
    return () => {
      this.summaryListeners.delete(listener);
    };
  }
}

export function readTrace(
  runId: string,
  runsRoot: string = DEFAULT_RUNS_ROOT,
): RunStreamEvent[] {
  const tracePath = join(resolve(runsRoot), runId, 'trace.jsonl');
  if (!existsSync(tracePath)) return [];

  const raw = readFileSync(tracePath, 'utf8');
  const events: RunStreamEvent[] = [];
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed = RunStreamEventSchema.safeParse(JSON.parse(trimmed));
      if (parsed.success) {
        events.push(parsed.data);
      }
    } catch {
      // skip malformed trailing line if process crashed mid-write
    }
  }
  return events;
}

// ---------------------------------------------------------------------------
// Deterministic Scout Discovery & Caching
// ---------------------------------------------------------------------------

interface PackageJsonShape {
  packageManager?: string;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

const KNOWN_STACK_DEPS: ReadonlyArray<readonly [string, string]> = [
  ['react', 'React'],
  ['next', 'Next.js'],
  ['vue', 'Vue'],
  ['nuxt', 'Nuxt'],
  ['svelte', 'Svelte'],
  ['astro', 'Astro'],
  ['vite', 'Vite'],
  ['typescript', 'TypeScript'],
  ['tailwindcss', 'Tailwind CSS'],
  ['vitest', 'Vitest'],
  ['jest', 'Jest'],
  ['@playwright/test', 'Playwright'],
  ['eslint', 'ESLint'],
  ['@biomejs/biome', 'Biome'],
  ['hono', 'Hono'],
  ['drizzle-orm', 'Drizzle ORM'],
  ['zod', 'Zod'],
];

function detectPackageManager(
  repoPath: string,
  pkg: PackageJsonShape | null,
): RepoProfile['packageManager'] {
  if (existsSync(join(repoPath, 'bun.lock')) || existsSync(join(repoPath, 'bun.lockb'))) {
    return 'bun';
  }
  if (existsSync(join(repoPath, 'pnpm-lock.yaml'))) return 'pnpm';
  if (existsSync(join(repoPath, 'yarn.lock'))) return 'yarn';
  if (existsSync(join(repoPath, 'package-lock.json'))) return 'npm';

  const pmField = pkg?.packageManager?.toLowerCase();
  if (pmField?.startsWith('bun')) return 'bun';
  if (pmField?.startsWith('pnpm')) return 'pnpm';
  if (pmField?.startsWith('yarn')) return 'yarn';
  if (pmField?.startsWith('npm')) return 'npm';

  return pkg ? 'npm' : 'unknown';
}

function formatRunScript(pm: RepoProfile['packageManager'], scriptName: string): string {
  switch (pm) {
    case 'bun':
      return `bun run ${scriptName}`;
    case 'pnpm':
      return `pnpm run ${scriptName}`;
    case 'yarn':
      return `yarn ${scriptName}`;
    case 'npm':
    case 'unknown':
      return `npm run ${scriptName}`;
  }
}

function pickFirstScript(
  scripts: Record<string, string>,
  candidates: readonly string[],
): string | undefined {
  for (const name of candidates) {
    const val = scripts[name]?.trim();
    if (!val) continue;
    // Ignore default `npm init` placeholder test script
    if (name === 'test' && val.includes('no test specified')) continue;
    return name;
  }
  return undefined;
}

export function detectDeterministicRepoProfile(repoPath: string): RepoProfile {
  const absRepo = resolve(repoPath);
  const pkgPath = join(absRepo, 'package.json');
  const pkgRaw = existsSync(pkgPath) ? readFileSync(pkgPath, 'utf8') : '';
  let pkg: PackageJsonShape | null = null;

  if (pkgRaw) {
    try {
      pkg = JSON.parse(pkgRaw) as PackageJsonShape;
    } catch {
      pkg = null;
    }
  }

  const packageManager = detectPackageManager(absRepo, pkg);
  const allDeps = {
    ...(pkg?.dependencies ?? {}),
    ...(pkg?.devDependencies ?? {}),
  };

  const stack: string[] = [];
  for (const [depKey, label] of KNOWN_STACK_DEPS) {
    if (depKey in allDeps) {
      stack.push(label);
    }
  }
  if (packageManager === 'bun' && !stack.includes('Bun')) {
    stack.push('Bun');
  }

  const scripts = pkg?.scripts ?? {};
  const gateCommands: GateCommands = {};

  const typecheckScript = pickFirstScript(scripts, [
    'typecheck',
    'type-check',
    'check-types',
    'tsc',
  ]);
  if (typecheckScript) {
    gateCommands.typecheck = formatRunScript(packageManager, typecheckScript);
  }

  const lintScript = pickFirstScript(scripts, ['lint', 'eslint', 'biome']);
  if (lintScript) {
    gateCommands.lint = formatRunScript(packageManager, lintScript);
  }

  const testScript = pickFirstScript(scripts, ['test', 'test:unit']);
  if (testScript) {
    gateCommands.test = formatRunScript(packageManager, testScript);
  }

  const buildScript = pickFirstScript(scripts, ['build']);
  if (buildScript) {
    gateCommands.build = formatRunScript(packageManager, buildScript);
  }

  const { instructionFiles, docsFiles } = loadRepoInstructions(absRepo);

  const hash = createHash('sha256');
  hash.update(`package.json\n${pkgRaw}\n`);
  for (const inst of instructionFiles) {
    hash.update(`inst:${inst.path}\n${inst.content}\n`);
  }
  for (const doc of docsFiles) {
    const docRaw = readFileSync(join(absRepo, doc.path), 'utf8');
    hash.update(`doc:${doc.path}\n${docRaw}\n`);
  }
  const fingerprint = hash.digest('hex');

  return {
    packageManager,
    stack,
    gateCommands,
    instructionFiles: instructionFiles.map((f) => f.path),
    docsToc: docsFiles.map((d) => ({ path: d.path, topic: d.firstHeading })),
    fingerprint,
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Extracts explicit `@path/to/file` or `@path/to/dir/` mentions from the user prompt,
 * validates them safely inside `repoPath`, and formats a focus block for agents.
 */
export function buildAtMentionContext(repoPath: string, prompt: string): string {
  const absRepo = resolve(repoPath);
  const pattern = /(?:^|[\s(\[{",;:])@([A-Za-z0-9_./-]+)/g;
  const seen = new Set<string>();
  const lines: string[] = [];

  let match: RegExpExecArray | null;
  while ((match = pattern.exec(prompt)) !== null) {
    const rawCandidate = (match[1] ?? "").replace(/[.,;:!?\)\]}\"]+$/, "").replace(/\/+$/, "");
    if (!rawCandidate || rawCandidate === ".") continue;
    if (seen.has(rawCandidate)) continue;
    seen.add(rawCandidate);

    try {
      const safeFull = resolveSafePath(absRepo, rawCandidate);
      if (!existsSync(safeFull)) continue;
      const st = statSync(safeFull);
      const rel = relative(absRepo, safeFull) || ".";
      if (st.isDirectory()) {
        let preview = "";
        try {
          const children = readdirSync(safeFull, { withFileTypes: true })
            .filter((d) => d.name !== ".git" && d.name !== "node_modules")
            .slice(0, 20)
            .map((d) => (d.isDirectory() ? `${d.name}/` : d.name));
          if (children.length > 0) {
            preview = ` — contains: ${children.join(", ")}`;
          }
        } catch {
          // ignore unreadable dir
        }
        lines.push(`- \`${rel}/\` (directory)${preview}`);
      } else if (st.isFile()) {
        lines.push(`- \`${rel}\` (file, ${st.size} bytes)`);
      }
    } catch {
      // ignore invalid or out-of-repo mentions (e.g. decorators or handles)
    }
  }

  if (lines.length === 0) return "";
  return [
    "### User-Referenced Focus Targets (@mentions)",
    "The user explicitly referenced these files/directories — inspect them first and prioritize them:",
    ...lines,
  ].join("\n");
}

export function buildRepoContext(repoPath: string, profile: RepoProfile, userPrompt?: string): string {
  const sections: string[] = [];

  sections.push(
    [
      `Package manager: ${profile.packageManager}`,
      `Stack: ${profile.stack.join(', ') || 'unknown'}`,
      `Gate commands: ${JSON.stringify(profile.gateCommands)}`,
    ].join('\n'),
  );

  // Inject primary project instruction file (AGENTS.md preferred, else CLAUDE.md / .cursorrules)
  const preferredOrder = ['AGENTS.md', 'CLAUDE.md', '.cursorrules'];
  for (const name of preferredOrder) {
    if (profile.instructionFiles.includes(name)) {
      const fullPath = join(repoPath, name);
      if (existsSync(fullPath)) {
        const content = truncate(readFileSync(fullPath, 'utf8'), 8_000);
        sections.push(`### ${name}\n\n${content}`);
        break;
      }
    }
  }

  if (profile.docsToc.length > 0) {
    const tocLines = profile.docsToc.map((d) => `- \`${d.path}\`: ${d.topic}`).join('\n');
    sections.push(
      `### Documentation Table of Contents (read on demand via \`readFile\`)\n${tocLines}`,
    );
  }

  if (userPrompt) {
    const focusBlock = buildAtMentionContext(repoPath, userPrompt);
    if (focusBlock) {
      sections.push(focusBlock);
    }
  }

  return sections.join('\n\n');
}

// ---------------------------------------------------------------------------
// Formatting Helpers for Markdown Artifacts
// ---------------------------------------------------------------------------

function formatPlanAsMarkdown(plan: Plan): string {
  if (plan.status === 'needs_clarification') {
    const questions = plan.questions
      .map((q, idx) => {
        const opts = q.options?.length ? `\n   - Options: ${q.options.join(' / ')}` : '';
        const ctx = q.context ? `\n   - Context: ${q.context}` : '';
        return `${idx + 1}. **${q.question}**${ctx}${opts}`;
      })
      .join('\n');

    return `# Design Plan (Needs Clarification)\n\n${plan.summary}\n\n## Questions\n\n${questions}\n`;
  }

  const steps = plan.steps
    .map(
      (s, idx) =>
        `### ${idx + 1}. ${s.title} (\`${s.id}\`)\n${s.description}\n- Files: ${s.files.map((f) => `\`${f}\``).join(', ') || '(none)'}`,
    )
    .join('\n\n');

  const docs = plan.docsToRead.length
    ? `\n\n## Docs to Read\n${plan.docsToRead.map((d) => `- \`${d}\``).join('\n')}`
    : '';
  const tests = plan.testCases.length
    ? `\n\n## Test Cases\n${plan.testCases.map((t) => `- ${t}`).join('\n')}`
    : '';
  const risks = plan.risks.length
    ? `\n\n## Risks\n${plan.risks.map((r) => `- ${r}`).join('\n')}`
    : '';

  return `# Design Plan\n\n${plan.summary}\n\n## Implementation Steps\n\n${steps}${docs}${tests}${risks}\n`;
}

function formatReviewAsMarkdown(title: string, review: Review): string {
  const verdict = review.approved ? 'APPROVED' : 'CHANGES REQUESTED';
  const issues =
    review.issues.length === 0
      ? '_No issues found._'
      : review.issues
          .map((issue, idx) => {
            const loc = issue.file
              ? ` (\`${issue.file}${issue.line ? `:${issue.line}` : ''}\`)`
              : '';
            const suggestion = issue.suggestion ? `\n   - **Suggestion:** ${issue.suggestion}` : '';
            return `${idx + 1}. **[${issue.severity.toUpperCase()}]**${loc}: ${issue.message}${suggestion}`;
          })
          .join('\n');

  return `# ${title}\n\n**Verdict:** ${verdict}\n\n${review.summary}\n\n## Findings\n\n${issues}\n`;
}

function formatGateFailureFeedback(gateResult: QualityGateResult): string {
  const failed = gateResult.failedStep;
  if (!failed) return 'Quality Gate failed with unknown error.';

  return [
    `Quality Gate failed at step "${failed.name}" (exit code ${failed.exitCode}).`,
    `Command: \`${failed.command}\``,
    failed.stderr ? `\nstderr:\n\`\`\`\n${failed.stderr}\n\`\`\`` : '',
    failed.stdout ? `\nstdout:\n\`\`\`\n${failed.stdout}\n\`\`\`` : '',
    '\nFix the root cause and verify cleanly.',
  ]
    .filter(Boolean)
    .join('\n');
}

// ---------------------------------------------------------------------------
// Pipeline Dependencies, Options & Results
// ---------------------------------------------------------------------------

export interface PipelineDeps {
  store: RunStore;
  llm: LlmRunner;
  workspace: Workspace;
  eventBus: EventBus;
  agentsDir?: string;
  skillsDir?: string;
  runsRoot?: string;
}

export interface RunPipelineOptions {
  /** Existing runId when resuming or pre-created by RunManager; otherwise a new run is created. */
  runId?: string;
  taskKey: string;
  mode: ModeId;
  prompt: string;
  repoPath: string;
  baseBranch?: string;
  presetId?: PresetName;
  modelOverrides?: RoleModelMap;
  effortOverrides?: RoleEffortMap;
  limitsOverride?: RunLimitsOverride;
  extraPinnedSkills?: string[];
  /** Start from `coder` directly (e.g. handoff from `design` -> `feature`) */
  startFromStage?: StageName;
  /** Pre-approved plan (for HITL resume or handoff from `design`) */
  approvedPlan?: Plan;
  /** User feedback / clarification answers when requesting plan revision at HITL */
  hitlFeedback?: string;
  /** Skip HITL pause in `feature` mode (mainly useful in automated tests) */
  autoApproveHitl?: boolean;
  signal?: AbortSignal;
}

export interface PipelineArtifacts {
  runDir: string;
  repoProfile?: RepoProfile;
  researchMd?: string;
  plan?: Plan;
  designMd?: string;
  review?: Review;
  auditMd?: string;
  summaryMd?: string;
  diff?: string;
}

export interface PipelineResult {
  run: RunRecord;
  artifacts: PipelineArtifacts;
  awaitingHitl: boolean;
  scoutCacheHit?: boolean;
}

// ---------------------------------------------------------------------------
// Pipeline Execution Engine
// ---------------------------------------------------------------------------

export class PipelineEngine {
  private readonly store: RunStore;
  private readonly llm: LlmRunner;
  private readonly workspace: Workspace;
  private readonly eventBus: EventBus;
  private readonly agentsDir: string;
  private readonly skillsDir: string;
  private readonly runsRoot: string;

  constructor(deps: PipelineDeps) {
    this.store = deps.store;
    this.llm = deps.llm;
    this.workspace = deps.workspace;
    this.eventBus = deps.eventBus;
    this.agentsDir = deps.agentsDir ?? DEFAULT_AGENTS_DIR;
    this.skillsDir = deps.skillsDir ?? DEFAULT_SKILLS_DIR;
    this.runsRoot = resolve(deps.runsRoot ?? DEFAULT_RUNS_ROOT);
  }

  private getLimits(): LimitsConfig {
    const stored = this.store.getSetting<Partial<LimitsConfig>>('limits');
    return LimitsConfigSchema.parse(stored ?? {});
  }

  private getCatalog(): ModelCatalogEntry[] | undefined {
    return this.store.getSetting<ModelCatalogEntry[]>('model_catalog') ?? undefined;
  }

  private getPresets(): readonly ModelPreset[] {
    const stored = this.store.getSetting<ModelPreset[]>('model_presets');
    return stored && stored.length > 0 ? stored : DEFAULT_MODEL_PRESETS;
  }

  private getPresetRoles(presetId?: PresetName): RoleModelMap | undefined {
    if (!presetId) return undefined;
    return this.getPresets().find((p) => p.id === presetId)?.roles;
  }

  private getPresetEfforts(presetId?: PresetName): RoleEffortMap | undefined {
    if (!presetId) return undefined;
    return this.getPresets().find((p) => p.id === presetId)?.efforts;
  }

  private getRoleDefaults(): RoleModelMap | undefined {
    return this.store.getSetting<RoleModelMap>('role_defaults') ?? undefined;
  }

  private getRoleEfforts(): RoleEffortMap | undefined {
    return this.store.getSetting<RoleEffortMap>('role_efforts') ?? undefined;
  }

  private writeArtifact(runId: string, filename: string, content: string): string {
    const runDir = join(this.runsRoot, runId);
    mkdirSync(runDir, { recursive: true });
    const fullPath = join(runDir, filename);
    writeFileSync(fullPath, content, 'utf8');
    return fullPath;
  }

  private readJsonArtifact<T>(runId: string, filename: string): T | null {
    const fullPath = join(this.runsRoot, runId, filename);
    if (!existsSync(fullPath)) return null;
    try {
      return JSON.parse(readFileSync(fullPath, 'utf8')) as T;
    } catch {
      return null;
    }
  }

  private emitSummaryState(
    run: RunRecord,
    status: RunStatus,
    currentStage: StageName | null,
    activeTool: string | null,
  ): void {
    this.eventBus.emitSummary({
      runId: run.id,
      status,
      currentStage,
      activeTool,
      elapsedMs: Math.max(0, Date.now() - run.startedAt),
      updatedAt: new Date().toISOString(),
    });
  }

  private checkAborted(signal?: AbortSignal): void {
    if (signal?.aborted) {
      const err = new Error('Run aborted by user');
      err.name = 'AbortError';
      throw err;
    }
  }

  private async runScoutStage(params: {
    run: RunRecord;
    repoPath: string;
    agents: Map<AgentRole, AgentDefinition>;
    skills: Map<string, SkillDefinition>;
    options: RunPipelineOptions;
    limits: LimitsConfig;
    costAcc: { total: number };
  }): Promise<{ profile: RepoProfile; cacheHit: boolean }> {
    this.checkAborted(params.options.signal);
    const deterministic = detectDeterministicRepoProfile(params.repoPath);

    const cacheDir = join(this.runsRoot, '.cache', 'repo-profiles');
    const cachePath = join(cacheDir, `${deterministic.fingerprint}.json`);

    if (existsSync(cachePath)) {
      try {
        const cachedRaw = JSON.parse(readFileSync(cachePath, 'utf8'));
        const parsed = RepoProfileSchema.safeParse(cachedRaw);
        if (parsed.success && parsed.data.fingerprint === deterministic.fingerprint) {
          this.writeArtifact(
            params.run.id,
            'repo-profile.json',
            JSON.stringify(parsed.data, null, 2),
          );
          this.eventBus.emitRunEvent({
            type: 'stage_start',
            runId: params.run.id,
            stage: 'scout',
            attempt: 1,
            modelId: 'cache/repo-profile',
            ts: new Date().toISOString(),
          });
          this.eventBus.emitRunEvent({
            type: 'status',
            runId: params.run.id,
            stage: 'scout',
            message: `Профиль репозитория взят из кэша (${parsed.data.stack.join(', ') || parsed.data.packageManager})`,
            ts: new Date().toISOString(),
          });
          this.eventBus.emitRunEvent({
            type: 'stage_end',
            runId: params.run.id,
            stage: 'scout',
            attempt: 1,
            passed: true,
            durationMs: 0,
            ts: new Date().toISOString(),
          });
          return { profile: parsed.data, cacheHit: true };
        }
      } catch {
        // Cache file corrupted; regenerate cleanly
      }
    }

    const scoutAgent = params.agents.get('scout');
    if (!scoutAgent) {
      throw new Error('Missing scout agent definition (agents/scout.md)');
    }

    const { output } = await this.executeAgentStage<RepoProfile>({
      run: params.run,
      agent: scoutAgent,
      stage: 'scout',
      attempt: 1,
      workspaceDir: params.repoPath,
      skills: params.skills,
      options: params.options,
      limits: params.limits,
      costAcc: params.costAcc,
      outputSchema: RepoProfileSchema,
      prompt: [
        'Inspect this repository quickly (read at most 2-5 key root files like package.json and README.md) and refine the deterministic repo profile below.',
        'Keep exact gateCommands, fingerprint, and packageManager (strictly one of "bun"|"pnpm"|"yarn"|"npm"|"unknown" without @version) intact.',
        'Do NOT read changelog files or open every doc in docs/; keep baseline docsToc headings unless a top-level architecture doc needs a clearer one-line summary.',
        '',
        'Deterministic baseline:',
        '```json',
        JSON.stringify(deterministic, null, 2),
        '```',
      ].join('\n'),
    });

    // Always keep deterministic fingerprint, packageManager, and gateCommands as ground truth
    const mergedProfile: RepoProfile = RepoProfileSchema.parse({
      ...output,
      packageManager: deterministic.packageManager,
      gateCommands: deterministic.gateCommands,
      instructionFiles: deterministic.instructionFiles,
      docsToc: output.docsToc.length > 0 ? output.docsToc : deterministic.docsToc,
      fingerprint: deterministic.fingerprint,
      generatedAt: new Date().toISOString(),
    });

    mkdirSync(cacheDir, { recursive: true });
    writeFileSync(cachePath, JSON.stringify(mergedProfile, null, 2), 'utf8');
    this.writeArtifact(params.run.id, 'repo-profile.json', JSON.stringify(mergedProfile, null, 2));

    return { profile: mergedProfile, cacheHit: false };
  }

  private async executeAgentStage<TOutput = string>(params: {
    run: RunRecord;
    agent: AgentDefinition;
    stage: StageName;
    attempt: number;
    workspaceDir: string;
    skills: Map<string, SkillDefinition>;
    repoContext?: string;
    prompt: string;
    outputSchema?: import('zod').ZodType<TOutput>;
    options: RunPipelineOptions;
    limits: LimitsConfig;
    costAcc: { total: number };
  }): Promise<{ text: string; output: TOutput; costUsd: number; durationMs: number }> {
    this.checkAborted(params.options.signal);

    const catalog = this.getCatalog();
    const resolved = this.llm.resolveModel({
      role: params.agent.id,
      agentDefaultModel: params.agent.defaultModel,
      settingsRoleDefaults: this.getRoleDefaults(),
      presetRoles: this.getPresetRoles(params.options.presetId),
      runOverrides: params.options.modelOverrides,
      catalog,
    });

    const reasoningEffort: ReasoningEffort = resolveEffort({
      role: params.agent.id,
      settingsRoleEfforts: this.getRoleEfforts(),
      presetEfforts: this.getPresetEfforts(params.options.presetId),
      runEffortOverrides: params.options.effortOverrides,
    });

    this.store.updateRun(params.run.id, { currentStage: params.stage, status: 'running' });
    this.emitSummaryState(params.run, 'running', params.stage, null);

    const stageRun = this.store.createStageRun({
      runId: params.run.id,
      stage: params.stage,
      attempt: params.attempt,
      modelId: resolved.modelId,
    });

    this.eventBus.emitRunEvent({
      type: 'stage_start',
      runId: params.run.id,
      stage: params.stage,
      attempt: params.attempt,
      modelId: resolved.modelId,
      effort: reasoningEffort,
      ts: new Date().toISOString(),
    });

    const { systemPrompt } = buildAgentSystemPrompt({
      agent: params.agent,
      skills: params.skills,
      extraPinnedSkillIds: params.options.extraPinnedSkills,
      repoContext: params.repoContext,
    });

    const tools = createAgentTools({
      rootDir: params.workspaceDir,
      access: params.agent.access,
      skills: params.skills,
      signal: params.options.signal,
    });

    // Respect explicit global/per-run maxSteps (including null = unlimited)
    const maxSteps: number | null =
      params.limits.maxSteps === null ? null : (params.limits.maxSteps ?? params.agent.maxSteps);
    const maxOutputTokens: number | null = params.limits.maxOutputTokens ?? null;
    const remainingBudgetUsd: number | null =
      params.limits.maxBudgetUsd !== null
        ? Math.max(0.01, Number((params.limits.maxBudgetUsd - params.costAcc.total).toFixed(6)))
        : null;

    if (params.limits.maxBudgetUsd !== null && params.costAcc.total >= params.limits.maxBudgetUsd) {
      throw new Error(
        `Превышен лимит бюджета задачи (${params.costAcc.total.toFixed(4)} / ${params.limits.maxBudgetUsd.toFixed(2)}).`,
      );
    }

    const stageStartedAt = Date.now();

    try {
      const result = await this.llm.runAgent<TOutput>({
        role: params.agent.id,
        modelId: resolved.modelId,
        reasoningEffort,
        cwd: params.workspaceDir,
        access: params.agent.access,
        system: systemPrompt,
        prompt: params.prompt,
        tools,
        maxSteps,
        maxOutputTokens,
        maxBudgetUsd: remainingBudgetUsd,
        outputSchema: params.outputSchema,
        signal: params.options.signal,
        onTextDelta: (text) => {
          this.eventBus.emitRunEvent({
            type: 'text_delta',
            runId: params.run.id,
            stage: params.stage,
            text,
            ts: new Date().toISOString(),
          });
        },
        onReasoningDelta: (text) => {
          this.eventBus.emitRunEvent({
            type: 'reasoning_delta',
            runId: params.run.id,
            stage: params.stage,
            text,
            ts: new Date().toISOString(),
          });
        },
        onStatus: (message) => {
          this.eventBus.emitRunEvent({
            type: 'status',
            runId: params.run.id,
            stage: params.stage,
            message,
            ts: new Date().toISOString(),
          });
        },
        onToolCall: (toolName, args, callId) => {
          this.emitSummaryState(params.run, 'running', params.stage, toolName);
          this.eventBus.emitRunEvent({
            type: 'tool_call',
            runId: params.run.id,
            stage: params.stage,
            toolName,
            args,
            callId,
            ts: new Date().toISOString(),
          });
        },
        onToolResult: (toolName, toolResult, callId) => {
          this.emitSummaryState(params.run, 'running', params.stage, null);
          const ok =
            typeof toolResult === 'object' && toolResult !== null && 'ok' in toolResult
              ? Boolean((toolResult as { ok?: unknown }).ok)
              : undefined;
          this.eventBus.emitRunEvent({
            type: 'tool_result',
            runId: params.run.id,
            stage: params.stage,
            toolName,
            result: toolResult,
            ok,
            callId,
            ts: new Date().toISOString(),
          });
        },
      });

      params.costAcc.total = Number((params.costAcc.total + result.costUsd).toFixed(6));

      this.store.updateStageRun(stageRun.id, {
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
        costUsd: result.costUsd,
        durationMs: result.durationMs,
        passed: true,
      });

      this.store.updateRun(params.run.id, {
        totalCostUsd: params.costAcc.total,
        totalMs: Date.now() - params.run.startedAt,
      });

      this.eventBus.emitRunEvent({
        type: 'stage_end',
        runId: params.run.id,
        stage: params.stage,
        attempt: params.attempt,
        passed: true,
        durationMs: result.durationMs,
        costUsd: result.costUsd,
        ts: new Date().toISOString(),
      });

      return {
        text: result.text,
        output: result.output,
        costUsd: result.costUsd,
        durationMs: result.durationMs,
      };
    } catch (err) {
      const durationMs = Date.now() - stageStartedAt;
      const isAbort =
        params.options.signal?.aborted || (err instanceof Error && err.name === 'AbortError');
      const formattedMessage = formatPipelineError(err);

      this.store.updateStageRun(stageRun.id, {
        durationMs,
        passed: false,
      });

      if (!isAbort) {
        this.eventBus.emitRunEvent({
          type: 'error',
          runId: params.run.id,
          stage: params.stage,
          message: formattedMessage,
          ts: new Date().toISOString(),
        });
      }

      this.eventBus.emitRunEvent({
        type: 'stage_end',
        runId: params.run.id,
        stage: params.stage,
        attempt: params.attempt,
        passed: false,
        durationMs,
        ts: new Date().toISOString(),
      });

      if (err instanceof Error) {
        (err as Error & { _stageErrorEmitted?: boolean })._stageErrorEmitted = !isAbort;
      }
      throw err;
    }
  }

  private async runCoderAndGateLoop(params: {
    run: RunRecord;
    worktreePath: string;
    gateCommands: GateCommands;
    coderAgent: AgentDefinition;
    skills: Map<string, SkillDefinition>;
    repoContext: string;
    basePrompt: string;
    options: RunPipelineOptions;
    limits: LimitsConfig;
    costAcc: { total: number };
    reviewFeedback?: string;
    attemptOffset?: number;
  }): Promise<{ passed: boolean; summaryMd: string; lastGateResult: QualityGateResult }> {
    const maxAttempts = params.limits.maxGateRetries;
    const offset = params.attemptOffset ?? 0;

    let feedback = params.reviewFeedback ?? '';
    let lastSummary = '';
    let lastGateResult: QualityGateResult = {
      passed: false,
      steps: [],
      totalDurationMs: 0,
    };

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      this.checkAborted(params.options.signal);

      const coderPrompt = feedback
        ? `${params.basePrompt}\n\n## Feedback to Address (Attempt ${attempt}/${maxAttempts})\n${feedback}`
        : params.basePrompt;

      const coderRes = await this.executeAgentStage<string>({
        run: params.run,
        agent: params.coderAgent,
        stage: 'coder',
        attempt: offset + attempt,
        workspaceDir: params.worktreePath,
        skills: params.skills,
        repoContext: params.repoContext,
        prompt: coderPrompt,
        options: params.options,
        limits: params.limits,
        costAcc: params.costAcc,
      });

      lastSummary = coderRes.text;

      // Deterministic Quality Gate (no LLM)
      this.checkAborted(params.options.signal);
      this.store.updateRun(params.run.id, { currentStage: 'gate', status: 'running' });
      this.emitSummaryState(params.run, 'running', 'gate', null);

      const gateStageRun = this.store.createStageRun({
        runId: params.run.id,
        stage: 'gate',
        attempt: offset + attempt,
        modelId: 'deterministic/quality-gate',
      });

      this.eventBus.emitRunEvent({
        type: 'stage_start',
        runId: params.run.id,
        stage: 'gate',
        attempt: offset + attempt,
        ts: new Date().toISOString(),
      });

      const gateLogChunks: string[] = [];
      lastGateResult = await this.workspace.runQualityGate({
        cwd: params.worktreePath,
        commands: params.gateCommands,
        signal: params.options.signal,
        onOutput: (command, stream, chunk) => {
          gateLogChunks.push(`[${command}][${stream}] ${chunk}`);
          this.eventBus.emitRunEvent({
            type: 'gate_output',
            runId: params.run.id,
            command,
            stream,
            chunk,
            ts: new Date().toISOString(),
          });
        },
      });

      if (gateLogChunks.length > 0) {
        this.writeArtifact(params.run.id, `gate-attempt-${offset + attempt}.log`, gateLogChunks.join(''));
      }

      this.store.updateStageRun(gateStageRun.id, {
        durationMs: lastGateResult.totalDurationMs,
        passed: lastGateResult.passed,
      });

      this.eventBus.emitRunEvent({
        type: 'stage_end',
        runId: params.run.id,
        stage: 'gate',
        attempt: offset + attempt,
        passed: lastGateResult.passed,
        durationMs: lastGateResult.totalDurationMs,
        ts: new Date().toISOString(),
      });

      if (lastGateResult.passed) {
        return { passed: true, summaryMd: lastSummary, lastGateResult };
      }

      feedback = formatGateFailureFeedback(lastGateResult);
    }

    return { passed: false, summaryMd: lastSummary, lastGateResult };
  }

  /**
   * Executes a full or resumed pipeline run across any of the 5 declarative modes.
   */
  async execute(options: RunPipelineOptions): Promise<PipelineResult> {
    const modeConfig = getModeConfig(options.mode);
    const limits = LimitsConfigSchema.parse({
      ...this.getLimits(),
      ...(options.limitsOverride ?? {}),
    });
    const agents = loadAgents(this.agentsDir);
    const skills = loadSkills({
      builtinDir: this.skillsDir,
      repoPath: options.repoPath,
    });

    let run: RunRecord;
    if (options.runId) {
      const existing = this.store.getRun(options.runId);
      if (!existing) {
        throw new Error(`Run not found: ${options.runId}`);
      }
      run = existing;
    } else {
      run = this.store.createRun({
        taskKey: options.taskKey,
        mode: options.mode,
        prompt: options.prompt,
        repoPath: options.repoPath,
        status: 'running',
        currentStage: modeConfig.stages[0] ?? null,
      });
    }

    const runDir = join(this.runsRoot, run.id);
    mkdirSync(runDir, { recursive: true });

    const artifacts: PipelineArtifacts = { runDir };
    const costAcc = { total: run.totalCostUsd };

    const finalize = (status: RunStatus, message?: string): RunRecord => {
      const finishedAt = status === 'waiting_hitl' ? null : Date.now();
      const updated = this.store.updateRun(run.id, {
        status,
        currentStage: status === 'waiting_hitl' ? 'hitl' : null,
        totalMs: Date.now() - run.startedAt,
        totalCostUsd: costAcc.total,
        finishedAt,
      })!;
      this.emitSummaryState(updated, status, updated.currentStage, null);
      this.eventBus.emitRunEvent({
        type: 'run_status',
        runId: run.id,
        status,
        message,
        ts: new Date().toISOString(),
      });
      return updated;
    };

    try {
      // -----------------------------------------------------------------------
      // MODE 1: research (scout -> researcher -> research.md)
      // -----------------------------------------------------------------------
      if (options.mode === 'research') {
        let profile = this.readJsonArtifact<RepoProfile>(run.id, 'repo-profile.json');
        let cacheHit: boolean | undefined;
        if (!profile) {
          const scouted = await this.runScoutStage({
            run,
            repoPath: options.repoPath,
            agents,
            skills,
            options,
            limits,
            costAcc,
          });
          profile = scouted.profile;
          cacheHit = scouted.cacheHit;
        }
        artifacts.repoProfile = profile;

        const researcher = agents.get('researcher');
        if (!researcher) throw new Error('Missing researcher agent definition');

        const researcherAttempt =
          this.store.listStageRuns(run.id).filter((s) => s.stage === 'researcher').length + 1;
        const repoContext = buildRepoContext(options.repoPath, profile, options.prompt);
        const res = await this.executeAgentStage<string>({
          run,
          agent: researcher,
          stage: 'researcher',
          attempt: researcherAttempt,
          workspaceDir: options.repoPath,
          skills,
          repoContext,
          prompt: `Task (${options.taskKey}):\n${options.prompt}\n\nProduce a thorough research report in Markdown directly as your final response (do not try to create files or use external doc tools — the orchestrator automatically saves your final Markdown response to research.md).`,
          options,
          limits,
          costAcc,
        });

        this.writeArtifact(run.id, 'research.md', res.text);
        artifacts.researchMd = res.text;

        const finalRun = finalize('ready');
        return { run: finalRun, artifacts, awaitingHitl: false, scoutCacheHit: cacheHit };
      }

      // -----------------------------------------------------------------------
      // MODE 2: design (scout -> planner -> plan.json + design.md)
      // -----------------------------------------------------------------------
      if (options.mode === 'design') {
        let profile = this.readJsonArtifact<RepoProfile>(run.id, 'repo-profile.json');
        let cacheHit: boolean | undefined;
        if (!profile) {
          const scouted = await this.runScoutStage({
            run,
            repoPath: options.repoPath,
            agents,
            skills,
            options,
            limits,
            costAcc,
          });
          profile = scouted.profile;
          cacheHit = scouted.cacheHit;
        }
        artifacts.repoProfile = profile;

        const planner = agents.get('planner');
        if (!planner) throw new Error('Missing planner agent definition');

        const plannerAttempt =
          this.store.listStageRuns(run.id).filter((s) => s.stage === 'planner').length + 1;
        const repoContext = buildRepoContext(options.repoPath, profile, options.prompt);
        const planRes = await this.executeAgentStage<Plan>({
          run,
          agent: planner,
          stage: 'planner',
          attempt: plannerAttempt,
          workspaceDir: options.repoPath,
          skills,
          repoContext,
          prompt: `Task (${options.taskKey}):\n${options.prompt}\n\nReturn a strict plan.json object.`,
          outputSchema: PlanSchema,
          options,
          limits,
          costAcc,
        });

        const plan = PlanSchema.parse(planRes.output);
        const designMd = formatPlanAsMarkdown(plan);
        this.writeArtifact(run.id, 'plan.json', JSON.stringify(plan, null, 2));
        this.writeArtifact(run.id, 'design.md', designMd);
        artifacts.plan = plan;
        artifacts.designMd = designMd;

        const finalRun = finalize('ready');
        return { run: finalRun, artifacts, awaitingHitl: false, scoutCacheHit: cacheHit };
      }

      // -----------------------------------------------------------------------
      // MODE 3: audit (scout -> reviewer [read-only] -> audit.md + review.json)
      // -----------------------------------------------------------------------
      if (options.mode === 'audit') {
        let profile = this.readJsonArtifact<RepoProfile>(run.id, 'repo-profile.json');
        let cacheHit: boolean | undefined;
        if (!profile) {
          const scouted = await this.runScoutStage({
            run,
            repoPath: options.repoPath,
            agents,
            skills,
            options,
            limits,
            costAcc,
          });
          profile = scouted.profile;
          cacheHit = scouted.cacheHit;
        }
        artifacts.repoProfile = profile;

        const reviewer = agents.get('reviewer');
        if (!reviewer) throw new Error('Missing reviewer agent definition');

        const reviewerAttempt =
          this.store.listStageRuns(run.id).filter((s) => s.stage === 'reviewer').length + 1;
        const repoContext = buildRepoContext(options.repoPath, profile, options.prompt);
        const auditRes = await this.executeAgentStage<Review>({
          run,
          agent: reviewer,
          stage: 'reviewer',
          attempt: reviewerAttempt,
          workspaceDir: options.repoPath,
          skills,
          repoContext,
          prompt: `Audit Request (${options.taskKey}):\n${options.prompt}\n\nInspect the codebase in read-only mode and produce structured audit findings.`,
          outputSchema: ReviewSchema,
          options,
          limits,
          costAcc,
        });

        const review = ReviewSchema.parse(auditRes.output);
        const auditMd = formatReviewAsMarkdown(`Audit Report (${options.taskKey})`, review);
        this.writeArtifact(run.id, 'review.json', JSON.stringify(review, null, 2));
        this.writeArtifact(run.id, 'audit.md', auditMd);
        artifacts.review = review;
        artifacts.auditMd = auditMd;

        const finalRun = finalize('ready');
        return { run: finalRun, artifacts, awaitingHitl: false, scoutCacheHit: cacheHit };
      }

      // -----------------------------------------------------------------------
      // MODE 4: quick-fix (worktree -> coder -> gate [up to 3] -> summary.md)
      // -----------------------------------------------------------------------
      if (options.mode === 'quick-fix') {
        const coder = agents.get('coder');
        if (!coder) throw new Error('Missing coder agent definition');

        let worktreePath = run.worktreePath;
        if (!worktreePath || !existsSync(worktreePath)) {
          const wt = await this.workspace.prepareWorktree({
            repoPath: options.repoPath,
            runId: run.id,
            taskKey: options.taskKey,
            baseBranch: options.baseBranch,
          });
          worktreePath = wt.worktreePath;
          run = this.store.updateRun(run.id, {
            branchName: wt.branchName,
            worktreePath: wt.worktreePath,
          })!;
        }

        // Lightweight deterministic detection for gate commands & AGENTS.md (no Scout LLM call)
        const profile = detectDeterministicRepoProfile(worktreePath);
        artifacts.repoProfile = profile;
        this.writeArtifact(run.id, 'repo-profile.json', JSON.stringify(profile, null, 2));

        const repoContext = buildRepoContext(worktreePath, profile, options.prompt);
        const loopRes = await this.runCoderAndGateLoop({
          run,
          worktreePath,
          gateCommands: profile.gateCommands,
          coderAgent: coder,
          skills,
          repoContext,
          basePrompt: `Quick Fix (${options.taskKey}):\n${options.prompt}\n\nImplement the fix inside this workspace and summarize your changes.`,
          options,
          limits,
          costAcc,
        });

        const diff = await this.workspace.getDiff(worktreePath);
        this.writeArtifact(run.id, 'summary.md', loopRes.summaryMd);
        this.writeArtifact(run.id, 'diff.patch', diff);
        artifacts.summaryMd = loopRes.summaryMd;
        artifacts.diff = diff;

        const finalRun = finalize(
          loopRes.passed ? 'ready' : 'failed',
          loopRes.passed
            ? undefined
            : `Quality Gate failed after ${limits.maxGateRetries} attempts; escalated to human.`,
        );
        return { run: finalRun, artifacts, awaitingHitl: false };
      }

      // -----------------------------------------------------------------------
      // MODE 5: feature (scout -> planner -> HITL -> coder -> gate -> reviewer)
      // -----------------------------------------------------------------------
      const planner = agents.get('planner');
      const coder = agents.get('coder');
      const reviewer = agents.get('reviewer');
      if (!planner || !coder || !reviewer) {
        throw new Error('Missing required agents for feature mode (planner, coder, reviewer)');
      }

      let scoutCacheHit: boolean | undefined;
      let profile = this.readJsonArtifact<RepoProfile>(run.id, 'repo-profile.json');
      if (!profile) {
        if (options.startFromStage === 'coder' && options.approvedPlan) {
          profile = detectDeterministicRepoProfile(options.repoPath);
          this.writeArtifact(run.id, 'repo-profile.json', JSON.stringify(profile, null, 2));
        } else {
          const scouted = await this.runScoutStage({
            run,
            repoPath: options.repoPath,
            agents,
            skills,
            options,
            limits,
            costAcc,
          });
          profile = scouted.profile;
          scoutCacheHit = scouted.cacheHit;
        }
      }
      artifacts.repoProfile = profile;

      const repoContext = buildRepoContext(options.repoPath, profile, options.prompt);

      // Phase 1: Planner + HITL pause (unless resuming with an approved ready plan)
      let plan: Plan | undefined = options.approvedPlan;

      if (!plan || options.hitlFeedback) {
        const previousPlan = plan ?? this.readJsonArtifact<Plan>(run.id, 'plan.json');
        const plannerAttempt =
          this.store.listStageRuns(run.id).filter((s) => s.stage === 'planner').length + 1;

        const plannerPromptParts = [
          `Task (${options.taskKey}):\n${options.prompt}`,
          previousPlan
            ? `\nPrevious plan:\n\`\`\`json\n${JSON.stringify(previousPlan, null, 2)}\n\`\`\``
            : '',
          options.hitlFeedback
            ? `\nHuman feedback / clarification answers:\n${options.hitlFeedback}`
            : '',
          '\nReturn a strictly valid plan.json object.',
        ];

        const planRes = await this.executeAgentStage<Plan>({
          run,
          agent: planner,
          stage: 'planner',
          attempt: plannerAttempt,
          workspaceDir: options.repoPath,
          skills,
          repoContext,
          prompt: plannerPromptParts.filter(Boolean).join('\n'),
          outputSchema: PlanSchema,
          options,
          limits,
          costAcc,
        });

        plan = PlanSchema.parse(planRes.output);
        const designMd = formatPlanAsMarkdown(plan);
        this.writeArtifact(run.id, 'plan.json', JSON.stringify(plan, null, 2));
        this.writeArtifact(run.id, 'design.md', designMd);
        artifacts.plan = plan;
        artifacts.designMd = designMd;

        if (!options.autoApproveHitl || plan.status === 'needs_clarification') {
          this.eventBus.emitRunEvent({
            type: 'hitl_waiting',
            runId: run.id,
            plan,
            ts: new Date().toISOString(),
          });
          const pausedRun = finalize('waiting_hitl', 'Awaiting human approval of plan.json');
          return {
            run: pausedRun,
            artifacts,
            awaitingHitl: true,
            scoutCacheHit,
          };
        }
      }

      if (plan.status !== 'ready') {
        this.eventBus.emitRunEvent({
          type: 'hitl_waiting',
          runId: run.id,
          plan,
          ts: new Date().toISOString(),
        });
        const pausedRun = finalize(
          'waiting_hitl',
          'Plan still requires clarification before coding can begin',
        );
        return { run: pausedRun, artifacts, awaitingHitl: true, scoutCacheHit };
      }

      // Persist approved plan (in case user edited it during HITL or handed off from design)
      const designMd = formatPlanAsMarkdown(plan);
      this.writeArtifact(run.id, 'plan.json', JSON.stringify(plan, null, 2));
      this.writeArtifact(run.id, 'design.md', designMd);
      artifacts.plan = plan;
      artifacts.designMd = designMd;

      // Phase 2: Worktree -> Coder -> Quality Gate (<= 3) -> Reviewer (clean context, <= 2 rounds)
      let worktreePath = run.worktreePath;
      if (!worktreePath || !existsSync(worktreePath)) {
        const wt = await this.workspace.prepareWorktree({
          repoPath: options.repoPath,
          runId: run.id,
          taskKey: options.taskKey,
          baseBranch: options.baseBranch,
        });
        worktreePath = wt.worktreePath;
        run = this.store.updateRun(run.id, {
          branchName: wt.branchName,
          worktreePath: wt.worktreePath,
        })!;
      }

      const worktreeRepoContext = buildRepoContext(worktreePath, profile, options.prompt);
      const coderBasePrompt = [
        `Task (${options.taskKey}):\n${options.prompt}`,
        '',
        'Approved Implementation Plan (`plan.json`):',
        '```json',
        JSON.stringify(plan, null, 2),
        '```',
        '',
        'Implement all steps cleanly, add tests for the listed testCases, and summarize your changes.',
      ].join('\n');

      let reviewFeedback = '';
      let finalSummary = '';
      let finalDiff = '';
      let finalReview: Review | undefined;
      let approved = false;

      for (let round = 1; round <= limits.maxReviewRounds; round++) {
        this.checkAborted(options.signal);

        const loopRes = await this.runCoderAndGateLoop({
          run,
          worktreePath,
          gateCommands: profile.gateCommands,
          coderAgent: coder,
          skills,
          repoContext: worktreeRepoContext,
          basePrompt: coderBasePrompt,
          options,
          limits,
          costAcc,
          reviewFeedback: reviewFeedback || undefined,
          attemptOffset: (round - 1) * limits.maxGateRetries,
        });

        finalSummary = loopRes.summaryMd;
        finalDiff = await this.workspace.getDiff(worktreePath);

        if (!loopRes.passed) {
          this.writeArtifact(run.id, 'summary.md', finalSummary);
          this.writeArtifact(run.id, 'diff.patch', finalDiff);
          artifacts.summaryMd = finalSummary;
          artifacts.diff = finalDiff;

          const failedRun = finalize(
            'failed',
            `Quality Gate failed after ${limits.maxGateRetries} attempts on review round ${round}; escalated to human.`,
          );
          return { run: failedRun, artifacts, awaitingHitl: false, scoutCacheHit };
        }

        // Reviewer ALWAYS runs in a fresh, clean context (no Coder conversation history)
        const reviewerPrompt = [
          `Original Task (${options.taskKey}):\n${options.prompt}`,
          '',
          'Approved Plan (`plan.json`):',
          '```json',
          JSON.stringify(plan, null, 2),
          '```',
          '',
          'Git Diff to Review:',
          '```diff',
          truncate(finalDiff || '(empty diff)', 24_000),
          '```',
          '',
          'Review the diff objectively against the task, plan, and AGENTS.md. Return a strict review.json object.',
        ].join('\n');

        const reviewRes = await this.executeAgentStage<Review>({
          run,
          agent: reviewer,
          stage: 'reviewer',
          attempt: round,
          workspaceDir: worktreePath,
          skills,
          repoContext: worktreeRepoContext,
          prompt: reviewerPrompt,
          outputSchema: ReviewSchema,
          options,
          limits,
          costAcc,
        });

        finalReview = ReviewSchema.parse(reviewRes.output);
        this.writeArtifact(run.id, 'review.json', JSON.stringify(finalReview, null, 2));
        artifacts.review = finalReview;

        const hasBlockers =
          !finalReview.approved || finalReview.issues.some((i) => i.severity === 'blocker');

        if (!hasBlockers) {
          approved = true;
          break;
        }

        reviewFeedback = [
          `Reviewer requested changes (round ${round}/${limits.maxReviewRounds}):`,
          formatReviewAsMarkdown('Reviewer Feedback', finalReview),
          'Fix all blocker and major findings, then verify tests pass.',
        ].join('\n\n');
      }

      this.writeArtifact(run.id, 'summary.md', finalSummary);
      this.writeArtifact(run.id, 'diff.patch', finalDiff);
      artifacts.summaryMd = finalSummary;
      artifacts.diff = finalDiff;

      const finalRun = finalize(
        approved ? 'ready' : 'failed',
        approved
          ? undefined
          : `Reviewer still found blockers after ${limits.maxReviewRounds} rounds; escalated to human.`,
      );
      return { run: finalRun, artifacts, awaitingHitl: false, scoutCacheHit };
    } catch (err) {
      const isAbort =
        options.signal?.aborted || (err instanceof Error && err.name === 'AbortError');
      const message = formatPipelineError(err);
      const alreadyEmitted =
        err instanceof Error && Boolean((err as Error & { _stageErrorEmitted?: boolean })._stageErrorEmitted);

      if (!isAbort && !alreadyEmitted) {
        this.eventBus.emitRunEvent({
          type: 'error',
          runId: run.id,
          message,
          ts: new Date().toISOString(),
        });
      }

      const finalRun = finalize(isAbort ? 'stopped' : 'failed', message);
      return { run: finalRun, artifacts, awaitingHitl: false };
    }
  }
}
