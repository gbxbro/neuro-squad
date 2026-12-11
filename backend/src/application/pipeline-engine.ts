import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { z } from "zod";
import { DEFAULT_AGENTS_DIR, DEFAULT_RUNS_ROOT, DEFAULT_SKILLS_DIR } from "../config/paths";
import { getModeConfig } from "../domain/modes";
import {
  LimitsConfigSchema,
  PlanLlmOutputSchema,
  PlanSchema,
  RepoProfileSchema,
  ReviewSchema,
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
  type PlanLlmOutput,
  type PresetName,
  type QualityGateResult,
  type ReasoningEffort,
  type RepoProfile,
  type Review,
  type RoleEffortMap,
  type RoleModelMap,
  type RoleTemperatureMap,
  type RunLimitsOverride,
  type RunRecord,
  type RunStatus,
  type RunStore,
  type SkillDefinition,
  type StageApprovalMode,
  type StageName,
  type Workspace,
} from "../domain/types";
import { buildAgentSystemPrompt, loadAgents, loadSkills } from "../modules/instructions";
import { DEFAULT_MODEL_PRESETS, resolveEffort } from "../modules/llm";
import { createAgentTools, truncate } from "../modules/workspace";
import { buildRepoContext, detectDeterministicRepoProfile } from "./repo-context";

function formatPipelineError(err: unknown): string {
  if (err instanceof z.ZodError) {
    const details = err.issues.map((i) => `${i.path.length > 0 ? i.path.join(".") : "root"}: ${i.message}`).join("; ");
    return `Ошибка валидации структуры ответа модели: ${details}`;
  }
  if (err instanceof Error) return err.message;
  return String(err);
}

// ---------------------------------------------------------------------------
// Manual Stage-by-Stage Approval Helpers
// ---------------------------------------------------------------------------

export interface PersistedStageState {
  stageApprovalMode?: StageApprovalMode;
  approvedStages: StageName[];
  pausedStage?: StageName | null;
}

export function getModeReviewableStages(mode: ModeId): StageName[] {
  switch (mode) {
    case "research":
      return ["scout", "researcher"];
    case "design":
      return ["scout", "planner"];
    case "audit":
      return ["scout", "reviewer"];
    case "quick-fix":
      return ["coder"];
    case "feature":
      return ["scout", "planner", "coder", "reviewer"];
  }
}

export function getNextExecutableStage(mode: ModeId, stage: StageName): StageName | null {
  const list = getModeReviewableStages(mode);
  const normalized: StageName = stage === "hitl" ? "planner" : stage === "gate" ? "coder" : stage;
  const idx = list.indexOf(normalized);
  if (idx === -1 || idx >= list.length - 1) return null;
  return list[idx + 1] ?? null;
}

// ---------------------------------------------------------------------------
// Formatting Helpers for Markdown Artifacts
// ---------------------------------------------------------------------------

export function formatPlanAsMarkdown(plan: Plan): string {
  if (plan.status === "needs_clarification") {
    const questions = plan.questions
      .map((q, idx) => {
        const opts = q.options?.length ? `\n   - Options: ${q.options.join(" / ")}` : "";
        const ctx = q.context ? `\n   - Context: ${q.context}` : "";
        return `${idx + 1}. **${q.question}**${ctx}${opts}`;
      })
      .join("\n");

    return `# Design Plan (Needs Clarification)\n\n${plan.summary}\n\n## Questions\n\n${questions}\n`;
  }

  const steps = plan.steps
    .map(
      (s, idx) =>
        `### ${idx + 1}. ${s.title} (\`${s.id}\`)\n${s.description}\n- Files: ${s.files.map((f) => `\`${f}\``).join(", ") || "(none)"}`,
    )
    .join("\n\n");

  const docs = plan.docsToRead.length
    ? `\n\n## Docs to Read\n${plan.docsToRead.map((d) => `- \`${d}\``).join("\n")}`
    : "";
  const tests = plan.testCases.length ? `\n\n## Test Cases\n${plan.testCases.map((t) => `- ${t}`).join("\n")}` : "";
  const risks = plan.risks.length ? `\n\n## Risks\n${plan.risks.map((r) => `- ${r}`).join("\n")}` : "";

  return `# Design Plan\n\n${plan.summary}\n\n## Implementation Steps\n\n${steps}${docs}${tests}${risks}\n`;
}

function formatReviewAsMarkdown(title: string, review: Review): string {
  const verdict = review.approved ? "APPROVED" : "CHANGES REQUESTED";
  const issues =
    review.issues.length === 0
      ? "_No issues found._"
      : review.issues
          .map((issue, idx) => {
            const loc = issue.file ? ` (\`${issue.file}${issue.line ? `:${issue.line}` : ""}\`)` : "";
            const suggestion = issue.suggestion ? `\n   - **Suggestion:** ${issue.suggestion}` : "";
            return `${idx + 1}. **[${issue.severity.toUpperCase()}]**${loc}: ${issue.message}${suggestion}`;
          })
          .join("\n");

  return `# ${title}\n\n**Verdict:** ${verdict}\n\n${review.summary}\n\n## Findings\n\n${issues}\n`;
}

function formatGateFailureFeedback(gateResult: QualityGateResult): string {
  const failed = gateResult.failedStep;
  if (!failed) return "Quality Gate failed with unknown error.";

  return [
    `Quality Gate failed at step "${failed.name}" (exit code ${failed.exitCode}).`,
    `Command: \`${failed.command}\``,
    failed.stderr ? `\nstderr:\n\`\`\`\n${failed.stderr}\n\`\`\`` : "",
    failed.stdout ? `\nstdout:\n\`\`\`\n${failed.stdout}\n\`\`\`` : "",
    "\nFix the root cause and verify cleanly.",
  ]
    .filter(Boolean)
    .join("\n");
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
  /** 'auto' = pass all stages automatically; 'manual' = pause for review & chat after each stage. */
  stageApprovalMode?: StageApprovalMode;
  presetId?: PresetName;
  modelOverrides?: RoleModelMap;
  effortOverrides?: RoleEffortMap;
  temperatureOverrides?: RoleTemperatureMap;
  limitsOverride?: RunLimitsOverride;
  extraPinnedSkills?: string[];
  /** Start from `coder` directly (e.g. handoff from `design` -> `feature`) */
  startFromStage?: StageName;
  /** Pre-approved plan (for HITL resume or handoff from `design`) */
  approvedPlan?: Plan;
  /** User feedback / clarification answers when requesting plan revision at HITL */
  hitlFeedback?: string;
  /** Target stage being revised via manual chat feedback */
  reviseStage?: StageName;
  /** User chat feedback for revising `reviseStage` */
  stageFeedback?: string;
  /** Stages already approved by user in manual mode */
  approvedStages?: StageName[];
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
    const stored = this.store.getSetting<Partial<LimitsConfig>>("limits");
    return LimitsConfigSchema.parse(stored ?? {});
  }

  private getCatalog(): ModelCatalogEntry[] | undefined {
    return this.store.getSetting<ModelCatalogEntry[]>("model_catalog") ?? undefined;
  }

  private getPresets(): readonly ModelPreset[] {
    const stored = this.store.getSetting<ModelPreset[]>("model_presets");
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
    return this.store.getSetting<RoleModelMap>("role_defaults") ?? undefined;
  }

  private getRoleEfforts(): RoleEffortMap | undefined {
    return this.store.getSetting<RoleEffortMap>("role_efforts") ?? undefined;
  }

  private getRoleTemperatures(): RoleTemperatureMap | undefined {
    return this.store.getSetting<RoleTemperatureMap>("role_temperatures") ?? undefined;
  }

  private writeArtifact(runId: string, filename: string, content: string): string {
    const runDir = join(this.runsRoot, runId);
    mkdirSync(runDir, { recursive: true });
    const fullPath = join(runDir, filename);
    writeFileSync(fullPath, content, "utf8");
    return fullPath;
  }

  private readTextArtifact(runId: string, filename: string): string | null {
    const fullPath = join(this.runsRoot, runId, filename);
    if (!existsSync(fullPath)) return null;
    try {
      return readFileSync(fullPath, "utf8");
    } catch {
      return null;
    }
  }

  private readJsonArtifact<T>(runId: string, filename: string): T | null {
    const raw = this.readTextArtifact(runId, filename);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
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
      const err = new Error("Run aborted by user");
      err.name = "AbortError";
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
    feedback?: string;
    previousProfile?: RepoProfile | null;
  }): Promise<{ profile: RepoProfile; cacheHit: boolean }> {
    this.checkAborted(params.options.signal);
    const deterministic = detectDeterministicRepoProfile(params.repoPath);

    const cacheDir = join(this.runsRoot, ".cache", "repo-profiles");
    const cachePath = join(cacheDir, `${deterministic.fingerprint}.json`);

    if (!params.feedback && existsSync(cachePath)) {
      try {
        const cachedRaw = JSON.parse(readFileSync(cachePath, "utf8"));
        const parsed = RepoProfileSchema.safeParse(cachedRaw);
        if (parsed.success && parsed.data.fingerprint === deterministic.fingerprint) {
          this.writeArtifact(params.run.id, "repo-profile.json", JSON.stringify(parsed.data, null, 2));
          this.eventBus.emitRunEvent({
            type: "stage_start",
            runId: params.run.id,
            stage: "scout",
            attempt: 1,
            modelId: "cache/repo-profile",
            ts: new Date().toISOString(),
          });
          this.eventBus.emitRunEvent({
            type: "status",
            runId: params.run.id,
            stage: "scout",
            message: `Профиль репозитория взят из кэша (${parsed.data.stack.join(", ") || parsed.data.packageManager})`,
            ts: new Date().toISOString(),
          });
          this.eventBus.emitRunEvent({
            type: "stage_end",
            runId: params.run.id,
            stage: "scout",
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

    const scoutAgent = params.agents.get("scout");
    if (!scoutAgent) {
      throw new Error("Missing scout agent definition (agents/scout.md)");
    }

    const scoutAttempt = this.store.listStageRuns(params.run.id).filter((s) => s.stage === "scout").length + 1;

    const promptParts = [
      "Inspect this repository quickly (read at most 2-5 key root files like package.json and README.md) and refine the deterministic repo profile below.",
      'Keep exact gateCommands, fingerprint, and packageManager (strictly one of "bun"|"pnpm"|"yarn"|"npm"|"unknown" without @version) intact.',
      "Do NOT read changelog files or open every doc in docs/; keep baseline docsToc headings unless a top-level architecture doc needs a clearer one-line summary.",
      "",
      "Deterministic baseline:",
      "```json",
      JSON.stringify(deterministic, null, 2),
      "```",
    ];

    if (params.previousProfile) {
      promptParts.push(
        "",
        "Previous repo-profile.json:",
        "```json",
        JSON.stringify(params.previousProfile, null, 2),
        "```",
      );
    }

    if (params.feedback) {
      promptParts.push("", "Human feedback / requested adjustments for Scout:", params.feedback);
    }

    const { output } = await this.executeAgentStage<RepoProfile>({
      run: params.run,
      agent: scoutAgent,
      stage: "scout",
      attempt: scoutAttempt,
      workspaceDir: params.repoPath,
      skills: params.skills,
      options: params.options,
      limits: params.limits,
      costAcc: params.costAcc,
      outputSchema: RepoProfileSchema,
      prompt: promptParts.join("\n"),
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

    if (!params.feedback) {
      mkdirSync(cacheDir, { recursive: true });
      writeFileSync(cachePath, JSON.stringify(mergedProfile, null, 2), "utf8");
    }
    this.writeArtifact(params.run.id, "repo-profile.json", JSON.stringify(mergedProfile, null, 2));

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
    outputSchema?: import("zod").ZodType<TOutput>;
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

    const temperature: number | undefined =
      params.options.temperatureOverrides?.[params.agent.id] ?? this.getRoleTemperatures()?.[params.agent.id];

    this.store.updateRun(params.run.id, { currentStage: params.stage, status: "running" });
    this.emitSummaryState(params.run, "running", params.stage, null);

    const stageRun = this.store.createStageRun({
      runId: params.run.id,
      stage: params.stage,
      attempt: params.attempt,
      modelId: resolved.modelId,
    });

    this.eventBus.emitRunEvent({
      type: "stage_start",
      runId: params.run.id,
      stage: params.stage,
      attempt: params.attempt,
      modelId: resolved.modelId,
      effort: reasoningEffort,
      ...(temperature !== undefined ? { temperature } : {}),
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
        temperature,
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
            type: "text_delta",
            runId: params.run.id,
            stage: params.stage,
            text,
            ts: new Date().toISOString(),
          });
        },
        onReasoningDelta: (text) => {
          this.eventBus.emitRunEvent({
            type: "reasoning_delta",
            runId: params.run.id,
            stage: params.stage,
            text,
            ts: new Date().toISOString(),
          });
        },
        onStatus: (message) => {
          this.eventBus.emitRunEvent({
            type: "status",
            runId: params.run.id,
            stage: params.stage,
            message,
            ts: new Date().toISOString(),
          });
        },
        onToolCall: (toolName, args, callId) => {
          this.emitSummaryState(params.run, "running", params.stage, toolName);
          this.eventBus.emitRunEvent({
            type: "tool_call",
            runId: params.run.id,
            stage: params.stage,
            toolName,
            args,
            callId,
            ts: new Date().toISOString(),
          });
        },
        onToolResult: (toolName, toolResult, callId) => {
          this.emitSummaryState(params.run, "running", params.stage, null);
          const ok =
            typeof toolResult === "object" && toolResult !== null && "ok" in toolResult
              ? Boolean((toolResult as { ok?: unknown }).ok)
              : undefined;
          this.eventBus.emitRunEvent({
            type: "tool_result",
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
        type: "stage_end",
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
      const isAbort = params.options.signal?.aborted || (err instanceof Error && err.name === "AbortError");
      const formattedMessage = formatPipelineError(err);

      this.store.updateStageRun(stageRun.id, {
        durationMs,
        passed: false,
      });

      if (!isAbort) {
        this.eventBus.emitRunEvent({
          type: "error",
          runId: params.run.id,
          stage: params.stage,
          message: formattedMessage,
          ts: new Date().toISOString(),
        });
      }

      this.eventBus.emitRunEvent({
        type: "stage_end",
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

    let feedback = params.reviewFeedback ?? "";
    let lastSummary = "";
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
        stage: "coder",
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
      this.store.updateRun(params.run.id, { currentStage: "gate", status: "running" });
      this.emitSummaryState(params.run, "running", "gate", null);

      const gateStageRun = this.store.createStageRun({
        runId: params.run.id,
        stage: "gate",
        attempt: offset + attempt,
        modelId: "deterministic/quality-gate",
      });

      this.eventBus.emitRunEvent({
        type: "stage_start",
        runId: params.run.id,
        stage: "gate",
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
            type: "gate_output",
            runId: params.run.id,
            command,
            stream,
            chunk,
            ts: new Date().toISOString(),
          });
        },
      });

      if (gateLogChunks.length > 0) {
        this.writeArtifact(params.run.id, `gate-attempt-${offset + attempt}.log`, gateLogChunks.join(""));
      }

      this.store.updateStageRun(gateStageRun.id, {
        durationMs: lastGateResult.totalDurationMs,
        passed: lastGateResult.passed,
      });

      this.eventBus.emitRunEvent({
        type: "stage_end",
        runId: params.run.id,
        stage: "gate",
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
        status: "running",
        currentStage: modeConfig.stages[0] ?? null,
        stageApprovalMode: options.stageApprovalMode ?? null,
      });
    }

    const runDir = join(this.runsRoot, run.id);
    mkdirSync(runDir, { recursive: true });

    const persistedState = this.readJsonArtifact<PersistedStageState>(run.id, "stage-state.json");
    const effectiveApprovalMode: StageApprovalMode | undefined =
      options.stageApprovalMode ?? run.stageApprovalMode ?? persistedState?.stageApprovalMode;
    const isManual = effectiveApprovalMode === "manual";
    const isAuto = effectiveApprovalMode === "auto";

    const approvedStages = new Set<StageName>([
      ...(persistedState?.approvedStages ?? []),
      ...(options.approvedStages ?? []),
    ]);
    if (options.startFromStage === "coder" && options.approvedPlan) {
      approvedStages.add("scout");
      approvedStages.add("planner");
    }
    if (options.reviseStage) {
      approvedStages.delete(options.reviseStage);
    }

    const persistStageState = (pausedStage: StageName | null) => {
      const state: PersistedStageState = {
        ...(effectiveApprovalMode ? { stageApprovalMode: effectiveApprovalMode } : {}),
        approvedStages: Array.from(approvedStages),
        pausedStage,
      };
      this.writeArtifact(run.id, "stage-state.json", JSON.stringify(state, null, 2));
    };

    const artifacts: PipelineArtifacts = { runDir };
    const costAcc = { total: run.totalCostUsd };

    const finalize = (status: RunStatus, message?: string, waitingStage: StageName = "hitl"): RunRecord => {
      const finishedAt = status === "waiting_hitl" ? null : Date.now();
      const updated = this.store.updateRun(run.id, {
        status,
        currentStage: status === "waiting_hitl" ? waitingStage : null,
        totalMs: Date.now() - run.startedAt,
        totalCostUsd: costAcc.total,
        finishedAt,
      })!;
      if (status !== "waiting_hitl") {
        persistStageState(null);
      }
      this.emitSummaryState(updated, status, updated.currentStage, null);
      this.eventBus.emitRunEvent({
        type: "run_status",
        runId: run.id,
        status,
        message,
        ts: new Date().toISOString(),
      });
      return updated;
    };

    const pauseStage = (
      stage: StageName,
      params?: { plan?: Plan; message?: string; legacyHitlStage?: boolean; scoutCacheHit?: boolean },
    ): PipelineResult => {
      persistStageState(stage);
      const nextStage = getNextExecutableStage(options.mode, stage);
      this.eventBus.emitRunEvent({
        type: "hitl_waiting",
        runId: run.id,
        stage,
        nextStage,
        ...(params?.plan ? { plan: params.plan } : {}),
        ...(params?.message ? { message: params.message } : {}),
        ts: new Date().toISOString(),
      });
      const pausedRun = finalize(
        "waiting_hitl",
        params?.message ?? `Ожидает проверки этапа «${stage}»`,
        params?.legacyHitlStage ? "hitl" : stage,
      );
      return {
        run: pausedRun,
        artifacts,
        awaitingHitl: true,
        scoutCacheHit: params?.scoutCacheHit,
      };
    };

    const ensureScout = async (): Promise<{
      profile: RepoProfile;
      cacheHit?: boolean;
      pausedResult?: PipelineResult;
    }> => {
      let profile = this.readJsonArtifact<RepoProfile>(run.id, "repo-profile.json");
      let cacheHit: boolean | undefined;
      const shouldRunScout = !profile || options.reviseStage === "scout";
      if (shouldRunScout) {
        const scouted = await this.runScoutStage({
          run,
          repoPath: options.repoPath,
          agents,
          skills,
          options,
          limits,
          costAcc,
          feedback: options.reviseStage === "scout" ? options.stageFeedback : undefined,
          previousProfile: options.reviseStage === "scout" ? profile : null,
        });
        profile = scouted.profile;
        cacheHit = scouted.cacheHit;
      }
      artifacts.repoProfile = profile!;

      if (isManual && !approvedStages.has("scout")) {
        return {
          profile: profile!,
          cacheHit,
          pausedResult: pauseStage("scout", {
            message: "Этап «Разведка» завершён — проверьте профиль репозитория или напишите правки в чате.",
            scoutCacheHit: cacheHit,
          }),
        };
      }

      return { profile: profile!, cacheHit };
    };

    try {
      // -----------------------------------------------------------------------
      // MODE 1: research (scout -> researcher -> research.md)
      // -----------------------------------------------------------------------
      if (options.mode === "research") {
        const scoutOut = await ensureScout();
        if (scoutOut.pausedResult) return scoutOut.pausedResult;
        const { profile, cacheHit } = scoutOut;

        const existingResearch = this.readTextArtifact(run.id, "research.md");
        const shouldRunResearcher =
          !existingResearch || !isManual || !approvedStages.has("researcher") || options.reviseStage === "researcher";

        if (shouldRunResearcher) {
          const researcher = agents.get("researcher");
          if (!researcher) throw new Error("Missing researcher agent definition");

          const researcherAttempt = this.store.listStageRuns(run.id).filter((s) => s.stage === "researcher").length + 1;
          const repoContext = buildRepoContext(options.repoPath, profile, options.prompt);

          const researcherPromptParts = [
            `Task (${options.taskKey}):\n${options.prompt}`,
            options.reviseStage === "researcher" && existingResearch
              ? `\nPrevious research report (research.md):\n\`\`\`markdown\n${truncate(existingResearch, 16_000)}\n\`\`\``
              : "",
            options.reviseStage === "researcher" && options.stageFeedback
              ? `\nHuman feedback / requested changes:\n${options.stageFeedback}`
              : "",
            "\nProduce a thorough research report in Markdown directly as your final response (do not try to create files or use external doc tools — the orchestrator automatically saves your final Markdown response to research.md).",
          ];

          const res = await this.executeAgentStage<string>({
            run,
            agent: researcher,
            stage: "researcher",
            attempt: researcherAttempt,
            workspaceDir: options.repoPath,
            skills,
            repoContext,
            prompt: researcherPromptParts.filter(Boolean).join("\n"),
            options,
            limits,
            costAcc,
          });

          this.writeArtifact(run.id, "research.md", res.text);
          artifacts.researchMd = res.text;

          if (isManual && !approvedStages.has("researcher")) {
            return pauseStage("researcher", {
              message: "Этап «Исследование» завершён — проверьте отчёт или уточните детали в чате.",
              scoutCacheHit: cacheHit,
            });
          }
        } else {
          artifacts.researchMd = existingResearch ?? undefined;
        }

        const finalRun = finalize("ready");
        return { run: finalRun, artifacts, awaitingHitl: false, scoutCacheHit: cacheHit };
      }

      // -----------------------------------------------------------------------
      // MODE 2: design (scout -> planner -> plan.json + design.md)
      // -----------------------------------------------------------------------
      if (options.mode === "design") {
        const scoutOut = await ensureScout();
        if (scoutOut.pausedResult) return scoutOut.pausedResult;
        const { profile, cacheHit } = scoutOut;

        const existingPlan = options.approvedPlan ?? this.readJsonArtifact<Plan>(run.id, "plan.json");
        const shouldRunPlanner =
          !existingPlan || !isManual || !approvedStages.has("planner") || options.reviseStage === "planner";

        if (shouldRunPlanner) {
          const planner = agents.get("planner");
          if (!planner) throw new Error("Missing planner agent definition");

          const plannerAttempt = this.store.listStageRuns(run.id).filter((s) => s.stage === "planner").length + 1;
          const repoContext = buildRepoContext(options.repoPath, profile, options.prompt);
          const feedbackText =
            options.reviseStage === "planner" ? options.stageFeedback || options.hitlFeedback : undefined;

          const plannerPromptParts = [
            `Task (${options.taskKey}):\n${options.prompt}`,
            feedbackText && existingPlan
              ? `\nPrevious plan:\n\`\`\`json\n${JSON.stringify(existingPlan, null, 2)}\n\`\`\``
              : "",
            feedbackText ? `\nHuman feedback / clarification answers:\n${feedbackText}` : "",
            "\nReturn a strict plan.json object.",
          ];

          const planRes = await this.executeAgentStage<PlanLlmOutput>({
            run,
            agent: planner,
            stage: "planner",
            attempt: plannerAttempt,
            workspaceDir: options.repoPath,
            skills,
            repoContext,
            prompt: plannerPromptParts.filter(Boolean).join("\n"),
            outputSchema: PlanLlmOutputSchema,
            options,
            limits,
            costAcc,
          });

          const plan = PlanSchema.parse(planRes.output);
          const designMd = formatPlanAsMarkdown(plan);
          this.writeArtifact(run.id, "plan.json", JSON.stringify(plan, null, 2));
          this.writeArtifact(run.id, "design.md", designMd);
          artifacts.plan = plan;
          artifacts.designMd = designMd;

          if (isManual && !approvedStages.has("planner")) {
            return pauseStage("planner", {
              plan,
              message:
                plan.status === "needs_clarification"
                  ? "Планировщику нужны уточнения перед утверждением."
                  : "Этап «Планирование» завершён — проверьте план или скорректируйте его в чате.",
              scoutCacheHit: cacheHit,
            });
          }
        } else if (existingPlan) {
          const designMd = formatPlanAsMarkdown(existingPlan);
          this.writeArtifact(run.id, "plan.json", JSON.stringify(existingPlan, null, 2));
          this.writeArtifact(run.id, "design.md", designMd);
          artifacts.plan = existingPlan;
          artifacts.designMd = designMd;
        }

        const finalRun = finalize("ready");
        return { run: finalRun, artifacts, awaitingHitl: false, scoutCacheHit: cacheHit };
      }

      // -----------------------------------------------------------------------
      // MODE 3: audit (scout -> reviewer [read-only] -> audit.md + review.json)
      // -----------------------------------------------------------------------
      if (options.mode === "audit") {
        const scoutOut = await ensureScout();
        if (scoutOut.pausedResult) return scoutOut.pausedResult;
        const { profile, cacheHit } = scoutOut;

        const existingReview = this.readJsonArtifact<Review>(run.id, "review.json");
        const shouldRunReviewer =
          !existingReview || !isManual || !approvedStages.has("reviewer") || options.reviseStage === "reviewer";

        if (shouldRunReviewer) {
          const reviewer = agents.get("reviewer");
          if (!reviewer) throw new Error("Missing reviewer agent definition");

          const reviewerAttempt = this.store.listStageRuns(run.id).filter((s) => s.stage === "reviewer").length + 1;
          const repoContext = buildRepoContext(options.repoPath, profile, options.prompt);

          const auditPromptParts = [
            `Audit Request (${options.taskKey}):\n${options.prompt}`,
            options.reviseStage === "reviewer" && existingReview
              ? `\nPrevious audit findings (review.json):\n\`\`\`json\n${JSON.stringify(existingReview, null, 2)}\n\`\`\``
              : "",
            options.reviseStage === "reviewer" && options.stageFeedback
              ? `\nHuman feedback / focus areas:\n${options.stageFeedback}`
              : "",
            "\nInspect the codebase in read-only mode and produce structured audit findings.",
          ];

          const auditRes = await this.executeAgentStage<Review>({
            run,
            agent: reviewer,
            stage: "reviewer",
            attempt: reviewerAttempt,
            workspaceDir: options.repoPath,
            skills,
            repoContext,
            prompt: auditPromptParts.filter(Boolean).join("\n"),
            outputSchema: ReviewSchema,
            options,
            limits,
            costAcc,
          });

          const review = ReviewSchema.parse(auditRes.output);
          const auditMd = formatReviewAsMarkdown(`Audit Report (${options.taskKey})`, review);
          this.writeArtifact(run.id, "review.json", JSON.stringify(review, null, 2));
          this.writeArtifact(run.id, "audit.md", auditMd);
          artifacts.review = review;
          artifacts.auditMd = auditMd;

          if (isManual && !approvedStages.has("reviewer")) {
            return pauseStage("reviewer", {
              message: "Этап «Ревью» завершён — проверьте отчёт аудита или уточните проверку в чате.",
              scoutCacheHit: cacheHit,
            });
          }
        } else if (existingReview) {
          artifacts.review = existingReview;
          artifacts.auditMd = this.readTextArtifact(run.id, "audit.md") ?? undefined;
        }

        const finalRun = finalize("ready");
        return { run: finalRun, artifacts, awaitingHitl: false, scoutCacheHit: cacheHit };
      }

      // -----------------------------------------------------------------------
      // MODE 4: quick-fix (worktree -> coder -> gate [up to 3] -> summary.md)
      // -----------------------------------------------------------------------
      if (options.mode === "quick-fix") {
        const coder = agents.get("coder");
        if (!coder) throw new Error("Missing coder agent definition");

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
        this.writeArtifact(run.id, "repo-profile.json", JSON.stringify(profile, null, 2));

        const shouldRunCoder = !isManual || !approvedStages.has("coder") || options.reviseStage === "coder";

        if (shouldRunCoder) {
          const repoContext = buildRepoContext(worktreePath, profile, options.prompt);
          const attemptOffset = this.store.listStageRuns(run.id).filter((s) => s.stage === "coder").length;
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
            reviewFeedback: options.reviseStage === "coder" ? options.stageFeedback : undefined,
            attemptOffset,
          });

          const diff = await this.workspace.getDiff(worktreePath);
          this.writeArtifact(run.id, "summary.md", loopRes.summaryMd);
          this.writeArtifact(run.id, "diff.patch", diff);
          artifacts.summaryMd = loopRes.summaryMd;
          artifacts.diff = diff;

          if (isManual && !approvedStages.has("coder")) {
            return pauseStage("coder", {
              message: loopRes.passed
                ? "Этап «Разработка» завершён — проверьте diff и итог или напишите правки в чате."
                : `Quality Gate не прошёл после ${limits.maxGateRetries} попыток — напишите правку для разработчика в чате.`,
            });
          }

          const finalRun = finalize(
            loopRes.passed ? "ready" : "failed",
            loopRes.passed
              ? undefined
              : `Quality Gate failed after ${limits.maxGateRetries} attempts; escalated to human.`,
          );
          return { run: finalRun, artifacts, awaitingHitl: false };
        }

        artifacts.summaryMd = this.readTextArtifact(run.id, "summary.md") ?? undefined;
        artifacts.diff = this.readTextArtifact(run.id, "diff.patch") ?? undefined;
        const finalRun = finalize("ready");
        return { run: finalRun, artifacts, awaitingHitl: false };
      }

      // -----------------------------------------------------------------------
      // MODE 5: feature (scout -> planner -> HITL -> coder -> gate -> reviewer)
      // -----------------------------------------------------------------------
      const planner = agents.get("planner");
      const coder = agents.get("coder");
      const reviewer = agents.get("reviewer");
      if (!planner || !coder || !reviewer) {
        throw new Error("Missing required agents for feature mode (planner, coder, reviewer)");
      }

      let scoutCacheHit: boolean | undefined;
      let profile: RepoProfile;
      if (options.startFromStage === "coder" && options.approvedPlan) {
        profile =
          this.readJsonArtifact<RepoProfile>(run.id, "repo-profile.json") ??
          detectDeterministicRepoProfile(options.repoPath);
        this.writeArtifact(run.id, "repo-profile.json", JSON.stringify(profile, null, 2));
        artifacts.repoProfile = profile;
      } else {
        const scoutOut = await ensureScout();
        if (scoutOut.pausedResult) return scoutOut.pausedResult;
        profile = scoutOut.profile;
        scoutCacheHit = scoutOut.cacheHit;
      }

      const repoContext = buildRepoContext(options.repoPath, profile, options.prompt);

      // Phase 1: Planner + HITL pause
      let plan: Plan | undefined =
        options.approvedPlan ??
        (isManual && approvedStages.has("planner")
          ? (this.readJsonArtifact<Plan>(run.id, "plan.json") ?? undefined)
          : undefined);

      const plannerFeedback =
        options.reviseStage === "planner" ? options.stageFeedback || options.hitlFeedback : options.hitlFeedback;

      const shouldRunPlanner = !plan || Boolean(plannerFeedback) || (isManual && !approvedStages.has("planner"));

      if (shouldRunPlanner) {
        const previousPlan = plan ?? this.readJsonArtifact<Plan>(run.id, "plan.json");
        const plannerAttempt = this.store.listStageRuns(run.id).filter((s) => s.stage === "planner").length + 1;

        const plannerPromptParts = [
          `Task (${options.taskKey}):\n${options.prompt}`,
          previousPlan ? `\nPrevious plan:\n\`\`\`json\n${JSON.stringify(previousPlan, null, 2)}\n\`\`\`` : "",
          plannerFeedback ? `\nHuman feedback / clarification answers:\n${plannerFeedback}` : "",
          "\nReturn a strictly valid plan.json object.",
        ];

        const planRes = await this.executeAgentStage<PlanLlmOutput>({
          run,
          agent: planner,
          stage: "planner",
          attempt: plannerAttempt,
          workspaceDir: options.repoPath,
          skills,
          repoContext,
          prompt: plannerPromptParts.filter(Boolean).join("\n"),
          outputSchema: PlanLlmOutputSchema,
          options,
          limits,
          costAcc,
        });

        plan = PlanSchema.parse(planRes.output);
        const designMd = formatPlanAsMarkdown(plan);
        this.writeArtifact(run.id, "plan.json", JSON.stringify(plan, null, 2));
        this.writeArtifact(run.id, "design.md", designMd);
        artifacts.plan = plan;
        artifacts.designMd = designMd;

        const skipPlannerPause = isAuto || Boolean(options.autoApproveHitl);
        if (isManual || !skipPlannerPause || plan.status === "needs_clarification") {
          return pauseStage("planner", {
            plan,
            message:
              plan.status === "needs_clarification"
                ? "Планировщику нужны уточнения перед началом разработки."
                : "Этап «Планирование» завершён — проверьте план или скорректируйте его в чате.",
            legacyHitlStage: !isManual,
            scoutCacheHit,
          });
        }
      }

      if (!plan || plan.status !== "ready") {
        return pauseStage("planner", {
          plan: plan ?? undefined,
          message: "Plan still requires clarification before coding can begin",
          legacyHitlStage: !isManual,
          scoutCacheHit,
        });
      }

      // Persist approved plan (in case user edited it during HITL or handed off from design)
      const designMd = formatPlanAsMarkdown(plan);
      this.writeArtifact(run.id, "plan.json", JSON.stringify(plan, null, 2));
      this.writeArtifact(run.id, "design.md", designMd);
      artifacts.plan = plan;
      artifacts.designMd = designMd;

      // Phase 2: Worktree -> Coder -> Quality Gate -> Reviewer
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
        "",
        "Approved Implementation Plan (`plan.json`):",
        "```json",
        JSON.stringify(plan, null, 2),
        "```",
        "",
        "Implement all steps cleanly, add tests for the listed testCases, and summarize your changes.",
      ].join("\n");

      // Manual stage-by-stage mode: Coder (+Gate) -> pause -> Reviewer -> pause -> ready
      if (isManual) {
        if (!approvedStages.has("coder") || options.reviseStage === "coder") {
          const attemptOffset = this.store.listStageRuns(run.id).filter((s) => s.stage === "coder").length;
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
            reviewFeedback: options.reviseStage === "coder" ? options.stageFeedback : undefined,
            attemptOffset,
          });

          const finalSummary = loopRes.summaryMd;
          const finalDiff = await this.workspace.getDiff(worktreePath);
          this.writeArtifact(run.id, "summary.md", finalSummary);
          this.writeArtifact(run.id, "diff.patch", finalDiff);
          artifacts.summaryMd = finalSummary;
          artifacts.diff = finalDiff;

          return pauseStage("coder", {
            message: loopRes.passed
              ? "Этап «Разработка» завершён — проверьте diff и итог или внесите правки в чате перед передачей на ревью."
              : `Quality Gate не прошёл после ${limits.maxGateRetries} попыток — скорректируйте разработчика в чате.`,
            scoutCacheHit,
          });
        }

        const currentSummary = this.readTextArtifact(run.id, "summary.md") ?? "";
        const currentDiff =
          (await this.workspace.getDiff(worktreePath)) || this.readTextArtifact(run.id, "diff.patch") || "";
        artifacts.summaryMd = currentSummary;
        artifacts.diff = currentDiff;

        if (!approvedStages.has("reviewer") || options.reviseStage === "reviewer") {
          const existingReview = this.readJsonArtifact<Review>(run.id, "review.json");
          const reviewAttempt = this.store.listStageRuns(run.id).filter((s) => s.stage === "reviewer").length + 1;

          const reviewerPromptParts = [
            `Original Task (${options.taskKey}):\n${options.prompt}`,
            "",
            "Approved Plan (`plan.json`):",
            "```json",
            JSON.stringify(plan, null, 2),
            "```",
            "",
            "Git Diff to Review:",
            "```diff",
            truncate(currentDiff || "(empty diff)", 24_000),
            "```",
            options.reviseStage === "reviewer" && existingReview
              ? `\nPrevious review (review.json):\n\`\`\`json\n${JSON.stringify(existingReview, null, 2)}\n\`\`\``
              : "",
            options.reviseStage === "reviewer" && options.stageFeedback
              ? `\nHuman feedback / focus areas for review:\n${options.stageFeedback}`
              : "",
            "",
            "Review the diff objectively against the task, plan, and AGENTS.md. Return a strict review.json object.",
          ];

          const reviewRes = await this.executeAgentStage<Review>({
            run,
            agent: reviewer,
            stage: "reviewer",
            attempt: reviewAttempt,
            workspaceDir: worktreePath,
            skills,
            repoContext: worktreeRepoContext,
            prompt: reviewerPromptParts.filter(Boolean).join("\n"),
            outputSchema: ReviewSchema,
            options,
            limits,
            costAcc,
          });

          const finalReview = ReviewSchema.parse(reviewRes.output);
          this.writeArtifact(run.id, "review.json", JSON.stringify(finalReview, null, 2));
          artifacts.review = finalReview;

          return pauseStage("reviewer", {
            message: "Этап «Ревью» завершён — проверьте замечания или уточните проверку в чате перед утверждением.",
            scoutCacheHit,
          });
        }

        artifacts.review = this.readJsonArtifact<Review>(run.id, "review.json") ?? undefined;
        const finalRun = finalize("ready");
        return { run: finalRun, artifacts, awaitingHitl: false, scoutCacheHit };
      }

      // Automatic / Legacy mode: Coder -> Gate (<= 3) -> Reviewer (clean context, <= 2 rounds)
      let reviewFeedback = "";
      let finalSummary = "";
      let finalDiff = "";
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
          this.writeArtifact(run.id, "summary.md", finalSummary);
          this.writeArtifact(run.id, "diff.patch", finalDiff);
          artifacts.summaryMd = finalSummary;
          artifacts.diff = finalDiff;

          const failedRun = finalize(
            "failed",
            `Quality Gate failed after ${limits.maxGateRetries} attempts on review round ${round}; escalated to human.`,
          );
          return { run: failedRun, artifacts, awaitingHitl: false, scoutCacheHit };
        }

        // Reviewer ALWAYS runs in a fresh, clean context (no Coder conversation history)
        const reviewerPrompt = [
          `Original Task (${options.taskKey}):\n${options.prompt}`,
          "",
          "Approved Plan (`plan.json`):",
          "```json",
          JSON.stringify(plan, null, 2),
          "```",
          "",
          "Git Diff to Review:",
          "```diff",
          truncate(finalDiff || "(empty diff)", 24_000),
          "```",
          "",
          "Review the diff objectively against the task, plan, and AGENTS.md. Return a strict review.json object.",
        ].join("\n");

        const reviewRes = await this.executeAgentStage<Review>({
          run,
          agent: reviewer,
          stage: "reviewer",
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
        this.writeArtifact(run.id, "review.json", JSON.stringify(finalReview, null, 2));
        artifacts.review = finalReview;

        const hasBlockers = !finalReview.approved || finalReview.issues.some((i) => i.severity === "blocker");

        if (!hasBlockers) {
          approved = true;
          break;
        }

        reviewFeedback = [
          `Reviewer requested changes (round ${round}/${limits.maxReviewRounds}):`,
          formatReviewAsMarkdown("Reviewer Feedback", finalReview),
          "Fix all blocker and major findings, then verify tests pass.",
        ].join("\n\n");
      }

      this.writeArtifact(run.id, "summary.md", finalSummary);
      this.writeArtifact(run.id, "diff.patch", finalDiff);
      artifacts.summaryMd = finalSummary;
      artifacts.diff = finalDiff;

      const finalRun = finalize(
        approved ? "ready" : "failed",
        approved
          ? undefined
          : `Reviewer still found blockers after ${limits.maxReviewRounds} rounds; escalated to human.`,
      );
      return { run: finalRun, artifacts, awaitingHitl: false, scoutCacheHit };
    } catch (err) {
      const isAbort = options.signal?.aborted || (err instanceof Error && err.name === "AbortError");
      const message = formatPipelineError(err);
      const alreadyEmitted =
        err instanceof Error && Boolean((err as Error & { _stageErrorEmitted?: boolean })._stageErrorEmitted);

      if (!isAbort && !alreadyEmitted) {
        this.eventBus.emitRunEvent({
          type: "error",
          runId: run.id,
          message,
          ts: new Date().toISOString(),
        });
      }

      const finalRun = finalize(isAbort ? "stopped" : "failed", message);
      return { run: finalRun, artifacts, awaitingHitl: false };
    }
  }
}
