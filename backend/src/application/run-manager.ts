import { existsSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { DEFAULT_RUNS_ROOT } from "../config/paths";
import { getModeConfig } from "../domain/modes";
import { readTrace } from "./event-bus";
import {
  PipelineEngine,
  type PipelineDeps,
  type PipelineResult,
  type RunPipelineOptions,
} from "./pipeline-engine";
import {
  LimitsConfigSchema,
  PlanSchema,
  RepoProfileSchema,
  ReviewSchema,
  type EventBus,
  type OutcomeRating,
  type Plan,
  type PresetName,
  type RepoProfile,
  type Review,
  type RoleEffortMap,
  type RoleModelMap,
  type RunLimitsOverride,
  type RunRecord,
  type RunStore,
  type RunStreamEvent,
  type SummaryEvent,
  type Workspace,
} from "../domain/types";

export class RunManagerError extends Error {
  readonly statusCode: 400 | 404 | 409;

  constructor(statusCode: 400 | 404 | 409, message: string) {
    super(message);
    this.name = "RunManagerError";
    this.statusCode = statusCode;
  }
}

export interface ActiveRunHandle {
  runId: string;
  abortController: AbortController;
  promise: Promise<PipelineResult>;
  options: RunPipelineOptions;
}

export interface ApproveRunInput {
  action?: "approve" | "revise";
  plan?: Plan;
  feedback?: string;
  answers?: Record<string, string>;
}

export interface HandoffRunInput {
  taskKey?: string;
  prompt?: string;
  presetId?: PresetName;
  modelOverrides?: RoleModelMap;
  effortOverrides?: RoleEffortMap;
  limitsOverride?: RunLimitsOverride;
  extraPinnedSkills?: string[];
}

export interface RetryRunInput {
  presetId?: PresetName;
  modelOverrides?: RoleModelMap;
  effortOverrides?: RoleEffortMap;
  limitsOverride?: RunLimitsOverride;
}

export interface CompleteRunInput {
  outcomeRating?: OutcomeRating;
}

export interface RunArtifactsPayload {
  repoProfile: RepoProfile | null;
  researchMd: string | null;
  plan: Plan | null;
  designMd: string | null;
  review: Review | null;
  auditMd: string | null;
  summaryMd: string | null;
  diff: string | null;
}

interface StoredLaunchPrefs {
  baseBranch?: string;
  presetId?: PresetName;
  modelOverrides?: RoleModelMap;
  effortOverrides?: RoleEffortMap;
  limitsOverride?: RunLimitsOverride;
  extraPinnedSkills?: string[];
}

export class RunManager {
  private readonly store: RunStore;
  private readonly workspace: Workspace;
  private readonly eventBus: EventBus;
  private readonly engine: PipelineEngine;
  private readonly runsRoot: string;

  private readonly activeRuns = new Map<string, ActiveRunHandle>();
  private readonly latestSummaries = new Map<string, SummaryEvent>();
  private readonly launchPrefs = new Map<string, StoredLaunchPrefs>();
  private readonly unsubscribeSummary: () => void;

  constructor(deps: PipelineDeps) {
    this.store = deps.store;
    this.workspace = deps.workspace;
    this.eventBus = deps.eventBus;
    this.runsRoot = resolve(deps.runsRoot ?? DEFAULT_RUNS_ROOT);
    this.engine = new PipelineEngine({
      ...deps,
      runsRoot: this.runsRoot,
    });

    this.unsubscribeSummary = this.eventBus.subscribeSummary((event) => {
      if (event.status === "running" || event.status === "waiting_hitl") {
        this.latestSummaries.set(event.runId, event);
      } else {
        this.latestSummaries.delete(event.runId);
      }
    });
  }

  private readTextArtifact(runId: string, filename: string): string | null {
    const filePath = join(this.runsRoot, runId, filename);
    if (!existsSync(filePath)) return null;
    try {
      return readFileSync(filePath, "utf8");
    } catch {
      return null;
    }
  }

  private readJsonArtifact<T>(
    runId: string,
    filename: string,
    parse: (raw: unknown) => { success: true; data: T } | { success: false },
  ): T | null {
    const raw = this.readTextArtifact(runId, filename);
    if (!raw) return null;
    try {
      const parsed = parse(JSON.parse(raw));
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  }

  private launchBackground(run: RunRecord, options: RunPipelineOptions): RunRecord {
    const abortController = new AbortController();

    this.eventBus.emitSummary({
      runId: run.id,
      status: "running",
      currentStage: run.currentStage,
      activeTool: null,
      elapsedMs: Math.max(0, Date.now() - run.startedAt),
      updatedAt: new Date().toISOString(),
    });

    const promise = this.engine
      .execute({
        ...options,
        runId: run.id,
        signal: abortController.signal,
      })
      .finally(() => {
        const current = this.activeRuns.get(run.id);
        if (current?.abortController === abortController) {
          this.activeRuns.delete(run.id);
        }
      });

    // Prevent unhandled rejection crashes; errors are finalized inside PipelineEngine
    promise.catch(() => {});

    this.activeRuns.set(run.id, {
      runId: run.id,
      abortController,
      promise,
      options,
    });

    return run;
  }

  /**
   * Creates a run record and starts execution asynchronously in the background.
   * Supports 2+ concurrent tasks independently tracked in `activeRuns`.
   */
  startRun(options: RunPipelineOptions): RunRecord {
    const modeConfig = getModeConfig(options.mode);
    const run = this.store.createRun({
      id: options.runId,
      taskKey: options.taskKey,
      mode: options.mode,
      prompt: options.prompt,
      repoPath: options.repoPath,
      status: "running",
      currentStage: options.startFromStage ?? modeConfig.stages[0] ?? null,
    });

    this.launchPrefs.set(run.id, {
      baseBranch: options.baseBranch,
      presetId: options.presetId,
      modelOverrides: options.modelOverrides,
      effortOverrides: options.effortOverrides,
      limitsOverride: options.limitsOverride,
      extraPinnedSkills: options.extraPinnedSkills,
    });

    return this.launchBackground(run, options);
  }

  isActive(runId: string): boolean {
    return this.activeRuns.has(runId);
  }

  getActiveRunIds(): string[] {
    return Array.from(this.activeRuns.keys());
  }

  /**
   * Returns current summary snapshots for all running or HITL-paused runs
   * so new SSE clients immediately receive accurate sidebar badge state.
   */
  getActiveSummaries(): SummaryEvent[] {
    const summaries = new Map<string, SummaryEvent>();

    for (const [runId, summary] of this.latestSummaries) {
      summaries.set(runId, summary);
    }

    const dbActive = [
      ...this.store.listRuns({ status: "running" }),
      ...this.store.listRuns({ status: "waiting_hitl" }),
    ];

    for (const run of dbActive) {
      if (!summaries.has(run.id)) {
        summaries.set(run.id, {
          runId: run.id,
          status: run.status,
          currentStage: run.currentStage,
          activeTool: null,
          elapsedMs: Math.max(0, Date.now() - run.startedAt),
          updatedAt: new Date().toISOString(),
        });
      }
    }

    return Array.from(summaries.values());
  }

  async waitForRun(runId: string): Promise<PipelineResult | null> {
    const active = this.activeRuns.get(runId);
    if (!active) return null;
    return active.promise;
  }

  /**
   * Stops a running or HITL-paused task cleanly via AbortController.
   */
  stopRun(runId: string): RunRecord | null {
    const run = this.store.getRun(runId);
    if (!run) return null;

    const active = this.activeRuns.get(runId);
    if (active) {
      active.abortController.abort();
    }

    if (run.status === "running" || run.status === "waiting_hitl") {
      const updated = this.store.updateRun(runId, {
        status: "stopped",
        currentStage: null,
        totalMs: Math.max(run.totalMs, Date.now() - run.startedAt),
        finishedAt: Date.now(),
      })!;

      this.eventBus.emitRunEvent({
        type: "run_status",
        runId,
        status: "stopped",
        message: "Stopped by user",
        ts: new Date().toISOString(),
      });
      this.eventBus.emitSummary({
        runId,
        status: "stopped",
        currentStage: null,
        activeTool: null,
        elapsedMs: updated.totalMs,
        updatedAt: new Date().toISOString(),
      });
      return updated;
    }

    return run;
  }

  /**
   * Resumes a run paused at HITL: either approves the (optionally edited) plan.json
   * to proceed to coding, or sends feedback/clarification answers back to Planner.
   */
  approveRun(runId: string, input: ApproveRunInput = {}): RunRecord {
    const run = this.store.getRun(runId);
    if (!run) {
      throw new RunManagerError(404, `Run not found: ${runId}`);
    }
    if (this.activeRuns.has(runId)) {
      throw new RunManagerError(409, `Run ${runId} is already executing`);
    }
    if (run.status !== "waiting_hitl") {
      throw new RunManagerError(409, `Run ${runId} is in status "${run.status}", expected "waiting_hitl"`);
    }

    const existingPlan = this.readJsonArtifact(runId, "plan.json", (raw) => PlanSchema.safeParse(raw));
    const candidatePlan = input.plan ? PlanSchema.parse(input.plan) : existingPlan;

    const feedbackParts: string[] = [];
    if (input.feedback?.trim()) {
      feedbackParts.push(input.feedback.trim());
    }
    if (input.answers && Object.keys(input.answers).length > 0) {
      const formattedAnswers = Object.entries(input.answers)
        .map(([qId, answer]) => `- ${qId}: ${answer}`)
        .join("\n");
      feedbackParts.push(`Clarification answers:\n${formattedAnswers}`);
    }

    const combinedFeedback = feedbackParts.join("\n\n");
    const isRevision = input.action === "revise" || combinedFeedback.length > 0;

    if (!isRevision) {
      if (!candidatePlan) {
        throw new RunManagerError(400, "No plan.json available to approve");
      }
      if (candidatePlan.status !== "ready") {
        throw new RunManagerError(
          400,
          'Cannot approve a plan with status "needs_clarification". Provide answers/feedback or a ready plan.',
        );
      }
    }

    const prefs = this.launchPrefs.get(runId) ?? {};
    const updated = this.store.updateRun(runId, {
      status: "running",
      currentStage: isRevision ? "planner" : "coder",
    })!;

    return this.launchBackground(updated, {
      runId,
      taskKey: run.taskKey,
      mode: run.mode,
      prompt: run.prompt,
      repoPath: run.repoPath,
      ...prefs,
      approvedPlan: candidatePlan ?? undefined,
      hitlFeedback: isRevision ? combinedFeedback || "Please revise the plan." : undefined,
    });
  }

  /**
   * Retries a failed or stopped run in-place, reusing already completed artifacts
   * (such as cached repo-profile.json or approved plan.json) and optionally
   * overriding models/effort/limits for the retry attempt.
   */
  retryRun(runId: string, input: RetryRunInput = {}): RunRecord {
    const run = this.store.getRun(runId);
    if (!run) {
      throw new RunManagerError(404, `Run not found: ${runId}`);
    }
    if (this.activeRuns.has(runId)) {
      throw new RunManagerError(409, `Run ${runId} is already executing`);
    }
    if (run.status !== "failed" && run.status !== "stopped") {
      throw new RunManagerError(409, `Run ${runId} is in status "${run.status}", only failed or stopped runs can be retried`);
    }

    const prevPrefs = this.launchPrefs.get(runId) ?? {};
    const mergedModelOverrides: RoleModelMap | undefined =
      prevPrefs.modelOverrides || input.modelOverrides
        ? { ...(prevPrefs.modelOverrides ?? {}), ...(input.modelOverrides ?? {}) }
        : undefined;
    const mergedEffortOverrides: RoleEffortMap | undefined =
      prevPrefs.effortOverrides || input.effortOverrides
        ? { ...(prevPrefs.effortOverrides ?? {}), ...(input.effortOverrides ?? {}) }
        : undefined;
    const mergedLimitsOverride: RunLimitsOverride | undefined =
      prevPrefs.limitsOverride || input.limitsOverride
        ? { ...(prevPrefs.limitsOverride ?? {}), ...(input.limitsOverride ?? {}) }
        : undefined;

    const mergedPrefs: StoredLaunchPrefs = {
      ...prevPrefs,
      presetId: input.presetId ?? prevPrefs.presetId,
      modelOverrides: mergedModelOverrides,
      effortOverrides: mergedEffortOverrides,
      limitsOverride: mergedLimitsOverride,
    };
    this.launchPrefs.set(runId, mergedPrefs);

    const modeConfig = getModeConfig(run.mode);
    const stageRuns = this.store.listStageRuns(runId);
    const lastStage = stageRuns.at(-1)?.stage ?? modeConfig.stages[0] ?? null;

    // If feature mode already passed HITL and had a ready plan, resume from coder instead of re-planning
    let approvedPlan: Plan | undefined;
    if (run.mode === "feature") {
      const existingPlan = this.readJsonArtifact(runId, "plan.json", (raw) => PlanSchema.safeParse(raw));
      const reachedCoding =
        Boolean(run.worktreePath) ||
        stageRuns.some((s) => s.stage === "coder" || s.stage === "gate" || s.stage === "reviewer");
      if (existingPlan?.status === "ready" && reachedCoding) {
        approvedPlan = existingPlan;
      }
    }

    const updated = this.store.updateRun(runId, {
      status: "running",
      currentStage: lastStage,
      finishedAt: null,
    })!;

    return this.launchBackground(updated, {
      runId,
      taskKey: run.taskKey,
      mode: run.mode,
      prompt: run.prompt,
      repoPath: run.repoPath,
      ...mergedPrefs,
      approvedPlan,
    });
  }

  /**
   * Hands off a finished read-only run (`research` -> `design`, `design` -> `feature` from `coder`,
   * `audit` -> `quick-fix`) to the next mode declared in `core/modes.ts`.
   */
  handoffRun(runId: string, input: HandoffRunInput = {}): RunRecord {
    const source = this.store.getRun(runId);
    if (!source) {
      throw new RunManagerError(404, `Run not found: ${runId}`);
    }

    const modeConfig = getModeConfig(source.mode);
    if (!modeConfig.handoff) {
      throw new RunManagerError(400, `Mode "${source.mode}" does not support handoff`);
    }

    const nextMode = modeConfig.handoff.nextMode;
    const prefs = this.launchPrefs.get(runId) ?? {};
    const taskKey = input.taskKey?.trim() || source.taskKey;

    if (source.mode === "research") {
      const researchMd = this.readTextArtifact(runId, "research.md");
      const prompt = [
        input.prompt?.trim() || source.prompt,
        researchMd ? `\n## Research Context (from run ${runId})\n${researchMd}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      return this.startRun({
        taskKey,
        mode: nextMode,
        prompt,
        repoPath: source.repoPath,
        baseBranch: prefs.baseBranch,
        presetId: input.presetId ?? prefs.presetId,
        modelOverrides: input.modelOverrides ?? prefs.modelOverrides,
        effortOverrides: input.effortOverrides ?? prefs.effortOverrides,
        limitsOverride: input.limitsOverride ?? prefs.limitsOverride,
        extraPinnedSkills: input.extraPinnedSkills ?? prefs.extraPinnedSkills,
      });
    }

    if (source.mode === "design") {
      const plan = this.readJsonArtifact(runId, "plan.json", (raw) => PlanSchema.safeParse(raw));
      if (!plan) {
        throw new RunManagerError(400, `Cannot hand off design run ${runId}: missing plan.json`);
      }
      if (plan.status !== "ready") {
        throw new RunManagerError(400, `Cannot hand off design run ${runId}: plan status is "needs_clarification"`);
      }

      return this.startRun({
        taskKey,
        mode: nextMode,
        prompt: input.prompt?.trim() || source.prompt,
        repoPath: source.repoPath,
        baseBranch: prefs.baseBranch,
        presetId: input.presetId ?? prefs.presetId,
        modelOverrides: input.modelOverrides ?? prefs.modelOverrides,
        effortOverrides: input.effortOverrides ?? prefs.effortOverrides,
        limitsOverride: input.limitsOverride ?? prefs.limitsOverride,
        extraPinnedSkills: input.extraPinnedSkills ?? prefs.extraPinnedSkills,
        startFromStage: modeConfig.handoff.startFromStage ?? "coder",
        approvedPlan: plan,
      });
    }

    // audit -> quick-fix
    const auditMd = this.readTextArtifact(runId, "audit.md");
    const prompt = [
      input.prompt?.trim() || `Fix the issues identified during audit (${source.taskKey}).`,
      auditMd ? `\n## Audit Findings (from run ${runId})\n${auditMd}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    return this.startRun({
      taskKey,
      mode: nextMode,
      prompt,
      repoPath: source.repoPath,
      baseBranch: prefs.baseBranch,
      presetId: input.presetId ?? prefs.presetId,
      modelOverrides: input.modelOverrides ?? prefs.modelOverrides,
      effortOverrides: input.effortOverrides ?? prefs.effortOverrides,
      limitsOverride: input.limitsOverride ?? prefs.limitsOverride,
      extraPinnedSkills: input.extraPinnedSkills ?? prefs.extraPinnedSkills,
    });
  }

  /**
   * "Готово" button handler:
   * 1. Marks status='done', records outcomeRating, cleanedAt, worktreePath=null in SQLite.
   * 2. Removes git worktree (`git worktree remove --force`) and `.runs/<runId>/`.
   * 3. Preserves `runs` and `stage_runs` rows in SQLite forever for analytics.
   */
  async completeRun(runId: string, input: CompleteRunInput = {}): Promise<RunRecord | null> {
    const run = this.store.getRun(runId);
    if (!run) return null;

    const active = this.activeRuns.get(runId);
    if (active) {
      active.abortController.abort();
      await Promise.race([active.promise.catch(() => null), Bun.sleep(1_500)]);
    }

    if (run.worktreePath) {
      try {
        await this.workspace.removeWorktree({
          repoPath: run.repoPath,
          worktreePath: run.worktreePath,
        });
      } catch {
        // Ensure cleanup completes even if worktree was manually removed
      }
    }

    const runDir = join(this.runsRoot, runId);
    if (existsSync(runDir)) {
      rmSync(runDir, { recursive: true, force: true });
    }

    const now = Date.now();
    const updated = this.store.updateRun(runId, {
      status: "done",
      currentStage: null,
      worktreePath: null,
      outcomeRating: input.outcomeRating ?? run.outcomeRating ?? null,
      finishedAt: run.finishedAt ?? now,
      cleanedAt: now,
    })!;

    this.launchPrefs.delete(runId);
    this.latestSummaries.delete(runId);

    this.eventBus.emitSummary({
      runId,
      status: "done",
      currentStage: null,
      activeTool: null,
      elapsedMs: updated.totalMs || Math.max(0, now - updated.startedAt),
      updatedAt: new Date(now).toISOString(),
    });

    return updated;
  }

  getRunArtifacts(runId: string): RunArtifactsPayload {
    return {
      repoProfile: this.readJsonArtifact(runId, "repo-profile.json", (raw) => RepoProfileSchema.safeParse(raw)),
      researchMd: this.readTextArtifact(runId, "research.md"),
      plan: this.readJsonArtifact(runId, "plan.json", (raw) => PlanSchema.safeParse(raw)),
      designMd: this.readTextArtifact(runId, "design.md"),
      review: this.readJsonArtifact(runId, "review.json", (raw) => ReviewSchema.safeParse(raw)),
      auditMd: this.readTextArtifact(runId, "audit.md"),
      summaryMd: this.readTextArtifact(runId, "summary.md"),
      diff: this.readTextArtifact(runId, "diff.patch"),
    };
  }

  getTrace(runId: string): RunStreamEvent[] {
    return readTrace(runId, this.runsRoot);
  }

  /**
   * Background TTL cleanup of stale `.runs/<runId>/` folders older than `traceTtlDays` (default 14).
   */
  cleanupExpiredRuns(ttlDays?: number): { removedRunIds: string[]; scannedCount: number } {
    const resolvedTtlDays = ttlDays ?? LimitsConfigSchema.parse(this.store.getSetting("limits") ?? {}).traceTtlDays;

    if (!existsSync(this.runsRoot)) {
      return { removedRunIds: [], scannedCount: 0 };
    }

    const cutoffMs = Date.now() - resolvedTtlDays * 86_400_000;
    const removedRunIds: string[] = [];
    let scannedCount = 0;

    for (const entry of readdirSync(this.runsRoot)) {
      if (entry.startsWith(".")) continue; // keep .cache
      if (this.activeRuns.has(entry)) continue;

      const dirPath = join(this.runsRoot, entry);
      let dirStat;
      try {
        dirStat = statSync(dirPath);
      } catch {
        continue;
      }
      if (!dirStat.isDirectory()) continue;

      scannedCount += 1;
      const tracePath = join(dirPath, "trace.jsonl");
      const mtimeMs = existsSync(tracePath) ? statSync(tracePath).mtimeMs : dirStat.mtimeMs;

      if (mtimeMs < cutoffMs) {
        rmSync(dirPath, { recursive: true, force: true });
        removedRunIds.push(entry);
      }
    }

    return { removedRunIds, scannedCount };
  }

  dispose(): void {
    this.unsubscribeSummary();
    for (const active of this.activeRuns.values()) {
      active.abortController.abort();
    }
    this.activeRuns.clear();
  }
}
