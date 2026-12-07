import { z } from "zod";
import {
  AGENT_ROLES,
  MODE_IDS,
  STAGE_NAMES,
  type AccessBadge,
  type AgentRole,
  type ModeConfig,
  type ModeHandoff,
  type ModeId,
  type StageName,
} from "./modes";

export type { AccessBadge, AgentRole, ModeConfig, ModeHandoff, ModeId, StageName };

// ---------------------------------------------------------------------------
// Core Enum Schemas
// ---------------------------------------------------------------------------

export const ModeIdSchema = z.enum(MODE_IDS);
export const AgentRoleSchema = z.enum(AGENT_ROLES);
export const StageNameSchema = z.enum(STAGE_NAMES);

export const RUN_STATUSES = ["running", "waiting_hitl", "ready", "done", "failed", "stopped"] as const;
export const RunStatusSchema = z.enum(RUN_STATUSES);
export type RunStatus = z.infer<typeof RunStatusSchema>;

export const OUTCOME_RATINGS = ["accepted_as_is", "edited", "rejected"] as const;
export const OutcomeRatingSchema = z.enum(OUTCOME_RATINGS);
export type OutcomeRating = z.infer<typeof OutcomeRatingSchema>;

export const PROVIDER_IDS = ["anthropic", "openai", "google", "openai-compatible"] as const;
export const ProviderIdSchema = z.enum(PROVIDER_IDS);
export type ProviderId = z.infer<typeof ProviderIdSchema>;

export const PRESET_NAMES = ["economy", "balanced", "maximum"] as const;
export const PresetNameSchema = z.enum(PRESET_NAMES);
export type PresetName = z.infer<typeof PresetNameSchema>;

export const SETTING_KEYS = ["model_catalog", "model_presets", "role_defaults", "repos", "limits"] as const;
export const SettingKeySchema = z.enum(SETTING_KEYS);
export type SettingKey = z.infer<typeof SettingKeySchema>;

export const AGENT_ACCESS_LEVELS = ["read-only", "full"] as const;
export const AgentAccessSchema = z.enum(AGENT_ACCESS_LEVELS);
export type AgentAccess = z.infer<typeof AgentAccessSchema>;

// ---------------------------------------------------------------------------
// Artifact Zod Schemas (RepoProfile, Plan, Review)
// ---------------------------------------------------------------------------

export const DocTocEntrySchema = z.object({
  path: z.string().min(1),
  topic: z.string().min(1),
});
export type DocTocEntry = z.infer<typeof DocTocEntrySchema>;

export const GateCommandsSchema = z.object({
  typecheck: z.string().min(1).optional(),
  lint: z.string().min(1).optional(),
  test: z.string().min(1).optional(),
  build: z.string().min(1).optional(),
});
export type GateCommands = z.infer<typeof GateCommandsSchema>;

export const RepoProfileSchema = z.object({
  packageManager: z.enum(["bun", "pnpm", "yarn", "npm", "unknown"]),
  stack: z.array(z.string()),
  gateCommands: GateCommandsSchema,
  instructionFiles: z.array(z.string()),
  docsToc: z.array(DocTocEntrySchema),
  fingerprint: z.string().min(1),
  generatedAt: z.string().min(1),
});
export type RepoProfile = z.infer<typeof RepoProfileSchema>;

export const PlanStepSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
  files: z.array(z.string()),
});
export type PlanStep = z.infer<typeof PlanStepSchema>;

export const ClarificationQuestionSchema = z.object({
  id: z.string().min(1),
  question: z.string().min(1),
  context: z.string().optional(),
  options: z.array(z.string()).optional(),
});
export type ClarificationQuestion = z.infer<typeof ClarificationQuestionSchema>;

export const PlanReadySchema = z.object({
  status: z.literal("ready"),
  summary: z.string().min(1),
  steps: z.array(PlanStepSchema).min(1),
  docsToRead: z.array(z.string()).default([]),
  testCases: z.array(z.string()).default([]),
  risks: z.array(z.string()).default([]),
});

export const PlanNeedsClarificationSchema = z.object({
  status: z.literal("needs_clarification"),
  summary: z.string().min(1),
  questions: z.array(ClarificationQuestionSchema).min(1),
});

export const PlanSchema = z.discriminatedUnion("status", [PlanReadySchema, PlanNeedsClarificationSchema]);
export type Plan = z.infer<typeof PlanSchema>;

export const ReviewIssueSchema = z.object({
  severity: z.enum(["blocker", "major", "minor", "nit"]),
  file: z.string().optional(),
  line: z.number().int().positive().optional(),
  message: z.string().min(1),
  suggestion: z.string().optional(),
});
export type ReviewIssue = z.infer<typeof ReviewIssueSchema>;

export const ReviewSchema = z.object({
  approved: z.boolean(),
  summary: z.string().min(1),
  issues: z.array(ReviewIssueSchema).default([]),
});
export type Review = z.infer<typeof ReviewSchema>;

// ---------------------------------------------------------------------------
// Agent & Skill Frontmatter Schemas
// ---------------------------------------------------------------------------

export const AgentFrontmatterSchema = z.object({
  id: AgentRoleSchema,
  defaultModel: z.string().min(1),
  access: AgentAccessSchema,
  maxSteps: z.number().int().positive(),
  pinnedSkills: z.array(z.string()).default([]),
});
export type AgentFrontmatter = z.infer<typeof AgentFrontmatterSchema>;

export interface AgentDefinition extends AgentFrontmatter {
  prompt: string;
  filePath: string;
}

export const SkillFrontmatterSchema = z.object({
  id: z.string().min(1),
  description: z.string().min(1),
});
export type SkillFrontmatter = z.infer<typeof SkillFrontmatterSchema>;

export interface SkillDefinition extends SkillFrontmatter {
  content: string;
  filePath: string;
  source: "builtin" | "repo";
}

// ---------------------------------------------------------------------------
// Settings & Model Routing Schemas
// ---------------------------------------------------------------------------

export const ModelCatalogEntrySchema = z.object({
  id: z.string().min(1),
  provider: ProviderIdSchema,
  model: z.string().min(1),
  label: z.string().min(1),
  inputCostPer1M: z.number().nonnegative(),
  outputCostPer1M: z.number().nonnegative(),
  contextWindow: z.number().int().positive().optional(),
});
export type ModelCatalogEntry = z.infer<typeof ModelCatalogEntrySchema>;

export const RoleModelMapSchema = z.partialRecord(AgentRoleSchema, z.string().min(1));
export type RoleModelMap = Partial<Record<AgentRole, string>>;

export const ModelPresetSchema = z.object({
  id: PresetNameSchema,
  label: z.string().min(1),
  description: z.string().optional(),
  roles: RoleModelMapSchema,
});
export type ModelPreset = z.infer<typeof ModelPresetSchema>;

export const RepoEntrySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  path: z.string().min(1),
  defaultBranch: z.string().min(1).optional(),
});
export type RepoEntry = z.infer<typeof RepoEntrySchema>;

export const LimitsConfigSchema = z.object({
  maxSteps: z.number().int().positive().default(25),
  maxGateRetries: z.number().int().positive().default(3),
  maxReviewRounds: z.number().int().positive().default(2),
  maxConcurrentGates: z.number().int().positive().default(1),
  traceTtlDays: z.number().int().positive().default(14),
});
export type LimitsConfig = z.infer<typeof LimitsConfigSchema>;

export interface ProviderStatus {
  provider: ProviderId;
  configured: boolean;
  maskedKey: string | null;
  baseUrl?: string | null;
}

// ---------------------------------------------------------------------------
// SSE Event Schemas
// ---------------------------------------------------------------------------

export const SummaryEventSchema = z.object({
  runId: z.string().min(1),
  status: RunStatusSchema,
  currentStage: StageNameSchema.nullable(),
  activeTool: z.string().nullable(),
  elapsedMs: z.number().nonnegative(),
  updatedAt: z.string().min(1),
});
export type SummaryEvent = z.infer<typeof SummaryEventSchema>;

export const RunStreamEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("stage_start"),
    runId: z.string().min(1),
    stage: StageNameSchema,
    attempt: z.number().int().positive(),
    modelId: z.string().optional(),
    ts: z.string().min(1),
  }),
  z.object({
    type: z.literal("stage_end"),
    runId: z.string().min(1),
    stage: StageNameSchema,
    attempt: z.number().int().positive(),
    passed: z.boolean(),
    durationMs: z.number().nonnegative(),
    costUsd: z.number().nonnegative().optional(),
    ts: z.string().min(1),
  }),
  z.object({
    type: z.literal("text_delta"),
    runId: z.string().min(1),
    stage: StageNameSchema,
    text: z.string(),
    ts: z.string().min(1),
  }),
  z.object({
    type: z.literal("reasoning_delta"),
    runId: z.string().min(1),
    stage: StageNameSchema,
    text: z.string(),
    ts: z.string().min(1),
  }),
  z.object({
    type: z.literal("tool_call"),
    runId: z.string().min(1),
    stage: StageNameSchema,
    toolName: z.string().min(1),
    args: z.unknown(),
    callId: z.string().optional(),
    ts: z.string().min(1),
  }),
  z.object({
    type: z.literal("tool_result"),
    runId: z.string().min(1),
    stage: StageNameSchema,
    toolName: z.string().min(1),
    result: z.unknown(),
    ok: z.boolean().optional(),
    callId: z.string().optional(),
    ts: z.string().min(1),
  }),
  z.object({
    type: z.literal("gate_output"),
    runId: z.string().min(1),
    command: z.string().min(1),
    stream: z.enum(["stdout", "stderr"]),
    chunk: z.string(),
    ts: z.string().min(1),
  }),
  z.object({
    type: z.literal("hitl_waiting"),
    runId: z.string().min(1),
    plan: PlanSchema,
    ts: z.string().min(1),
  }),
  z.object({
    type: z.literal("run_status"),
    runId: z.string().min(1),
    status: RunStatusSchema,
    message: z.string().optional(),
    ts: z.string().min(1),
  }),
  z.object({
    type: z.literal("error"),
    runId: z.string().min(1),
    stage: StageNameSchema.optional(),
    message: z.string().min(1),
    ts: z.string().min(1),
  }),
]);
export type RunStreamEvent = z.infer<typeof RunStreamEventSchema>;

// ---------------------------------------------------------------------------
// Database Record & Analytics Types
// ---------------------------------------------------------------------------

export interface RunRecord {
  id: string;
  taskKey: string;
  mode: ModeId;
  prompt: string;
  repoPath: string;
  branchName: string | null;
  worktreePath: string | null;
  status: RunStatus;
  currentStage: StageName | null;
  outcomeRating: OutcomeRating | null;
  totalMs: number;
  totalCostUsd: number;
  startedAt: number;
  finishedAt: number | null;
  cleanedAt: number | null;
}

export interface StageRunRecord {
  id: string;
  runId: string;
  stage: StageName;
  attempt: number;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  durationMs: number;
  passed: boolean | null;
  startedAt: number;
}

export interface CreateRunInput {
  id?: string;
  taskKey: string;
  mode: ModeId;
  prompt: string;
  repoPath: string;
  branchName?: string | null;
  worktreePath?: string | null;
  status?: RunStatus;
  currentStage?: StageName | null;
  startedAt?: number;
}

export interface UpdateRunInput {
  branchName?: string | null;
  worktreePath?: string | null;
  status?: RunStatus;
  currentStage?: StageName | null;
  outcomeRating?: OutcomeRating | null;
  totalMs?: number;
  totalCostUsd?: number;
  finishedAt?: number | null;
  cleanedAt?: number | null;
}

export interface CreateStageRunInput {
  id?: string;
  runId: string;
  stage: StageName;
  attempt?: number;
  modelId: string;
  inputTokens?: number;
  outputTokens?: number;
  costUsd?: number;
  durationMs?: number;
  passed?: boolean | null;
  startedAt?: number;
}

export interface UpdateStageRunInput {
  inputTokens?: number;
  outputTokens?: number;
  costUsd?: number;
  durationMs?: number;
  passed?: boolean | null;
}

export interface RunFilter {
  mode?: ModeId;
  repoPath?: string;
  status?: RunStatus;
  limit?: number;
}

export interface ModelAnalyticsEntry {
  modelId: string;
  totalStageRuns: number;
  firstPassCount: number;
  firstPassEligible: number;
  firstPassRate: number;
  totalCostUsd: number;
  avgCostUsd: number;
  avgDurationMs: number;
  ratedRuns: number;
  acceptedAsIsRate: number;
}

export interface StageDurationStat {
  stage: StageName;
  count: number;
  avgDurationMs: number;
}

export interface DailyClosedStat {
  date: string;
  closed: number;
  totalCostUsd: number;
}

export interface OutcomeCostStat {
  outcome: OutcomeRating;
  count: number;
  avgCostUsd: number;
  totalCostUsd: number;
}

export interface AnalyticsSummary {
  totalRuns: number;
  completedRuns: number;
  totalCostUsd: number;
  outcomeCounts: Record<OutcomeRating, number>;
  acceptedAsIsRate: number;
  models: ModelAnalyticsEntry[];
  stageDurations: StageDurationStat[];
  dailyClosed: DailyClosedStat[];
  costByOutcome: OutcomeCostStat[];
}

// ---------------------------------------------------------------------------
// 4 Core Interface Contracts (RunStore, LlmRunner, Workspace, EventBus)
// ---------------------------------------------------------------------------

/** Contract 1: Persistence layer (implemented by core/db.ts) */
export interface RunStore {
  createRun(input: CreateRunInput): RunRecord;
  getRun(id: string): RunRecord | null;
  listRuns(filter?: RunFilter): RunRecord[];
  updateRun(id: string, patch: UpdateRunInput): RunRecord | null;
  deleteRun(id: string): boolean;

  createStageRun(input: CreateStageRunInput): StageRunRecord;
  updateStageRun(id: string, patch: UpdateStageRunInput): StageRunRecord | null;
  listStageRuns(runId: string): StageRunRecord[];

  getSetting<T = unknown>(key: SettingKey): T | null;
  setSetting<T = unknown>(key: SettingKey, value: T): void;
  getAllSettings(): Partial<Record<SettingKey, unknown>>;

  getAnalytics(filter?: { mode?: ModeId; repoPath?: string }): AnalyticsSummary;
}

/** Model resolution input & output */
export type ModelResolutionSource = "run_override" | "user_settings" | "agent_default";

export interface ResolveModelParams {
  role: AgentRole;
  agentDefaultModel: string;
  settingsRoleDefaults?: RoleModelMap | null;
  presetRoles?: RoleModelMap | null;
  runOverrides?: RoleModelMap | null;
  catalog?: ModelCatalogEntry[];
}

export interface ResolvedModel {
  modelId: string;
  provider: ProviderId;
  model: string;
  source: ModelResolutionSource;
  catalogEntry: ModelCatalogEntry | null;
}

export interface RunAgentOptions<TOutput = string> {
  role: AgentRole;
  modelId: string;
  system: string;
  prompt: string;
  tools?: Record<string, unknown>;
  maxSteps?: number;
  outputSchema?: z.ZodType<TOutput>;
  signal?: AbortSignal;
  onTextDelta?: (text: string) => void;
  onReasoningDelta?: (text: string) => void;
  onToolCall?: (toolName: string, args: unknown, callId?: string) => void;
  onToolResult?: (toolName: string, result: unknown, callId?: string) => void;
}

export interface RunAgentResult<TOutput = string> {
  text: string;
  output: TOutput;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  durationMs: number;
  stepsCount: number;
}

/** Contract 2: LLM execution & model routing (implemented by core/llm.ts) */
export interface LlmRunner {
  resolveModel(params: ResolveModelParams): ResolvedModel;
  calculateCost(modelId: string, inputTokens: number, outputTokens: number, catalog?: ModelCatalogEntry[]): number;
  runAgent<TOutput = string>(options: RunAgentOptions<TOutput>): Promise<RunAgentResult<TOutput>>;
  getProviderStatuses(): ProviderStatus[];
}

export interface GateStepResult {
  name: keyof GateCommands;
  command: string;
  passed: boolean;
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
}

export interface QualityGateResult {
  passed: boolean;
  steps: GateStepResult[];
  failedStep?: GateStepResult;
  totalDurationMs: number;
}

/** Contract 3: Git worktree & Quality Gate execution (implemented by core/git.ts + core/gate.ts) */
export interface Workspace {
  prepareWorktree(params: {
    repoPath: string;
    runId: string;
    taskKey: string;
    baseBranch?: string;
  }): Promise<{ worktreePath: string; branchName: string }>;
  removeWorktree(params: { repoPath: string; worktreePath: string }): Promise<void>;
  getDiff(worktreePath: string): Promise<string>;
  runQualityGate(params: {
    cwd: string;
    commands: GateCommands;
    signal?: AbortSignal;
    onOutput?: (command: string, stream: "stdout" | "stderr", chunk: string) => void;
  }): Promise<QualityGateResult>;
}

/** Contract 4: Dual-channel event distribution (SSE + trace.jsonl) */
export interface EventBus {
  emitRunEvent(event: RunStreamEvent): void;
  emitSummary(event: SummaryEvent): void;
  subscribeRun(runId: string, listener: (event: RunStreamEvent) => void): () => void;
  subscribeSummary(listener: (event: SummaryEvent) => void): () => void;
}
