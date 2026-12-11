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

export const STAGE_APPROVAL_MODES = ["auto", "manual"] as const;
export const StageApprovalModeSchema = z.enum(STAGE_APPROVAL_MODES);
export type StageApprovalMode = z.infer<typeof StageApprovalModeSchema>;

export const RUN_STATUSES = ["running", "waiting_hitl", "ready", "done", "failed", "stopped"] as const;
export const RunStatusSchema = z.enum(RUN_STATUSES);
export type RunStatus = z.infer<typeof RunStatusSchema>;

export const OUTCOME_RATINGS = ["accepted_as_is", "edited", "rejected"] as const;
export const OutcomeRatingSchema = z.enum(OUTCOME_RATINGS);
export type OutcomeRating = z.infer<typeof OutcomeRatingSchema>;

export const PROVIDER_IDS = [
  "claude-code",
  "openai-codex",
  "google-antigravity",
  "anthropic",
  "openai",
  "google",
  "openai-compatible",
] as const;
export const ProviderIdSchema = z.enum(PROVIDER_IDS);
export type ProviderId = z.infer<typeof ProviderIdSchema>;

export const PRESET_NAMES = ["economy", "balanced", "maximum"] as const;
export const PresetNameSchema = z.enum(PRESET_NAMES);
export type PresetName = z.infer<typeof PresetNameSchema>;

export const REASONING_EFFORTS = ["low", "medium", "high", "max"] as const;
export const ReasoningEffortSchema = z.enum(REASONING_EFFORTS);
export type ReasoningEffort = z.infer<typeof ReasoningEffortSchema>;

export const SETTING_KEYS = [
  "model_catalog",
  "model_presets",
  "role_defaults",
  "role_efforts",
  "role_temperatures",
  "repos",
  "limits",
] as const;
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

/**
 * Flat top-level object schema for LLM structured outputs (`response_format`).
 * OpenAI / Codex Responses API requires the root JSON Schema to have `type: "object"`
 * rather than a top-level `oneOf`/`anyOf` emitted by `z.discriminatedUnion`.
 * Always narrow the result back to the strict discriminated union via `PlanSchema.parse(...)`.
 */
export const PlanLlmOutputSchema = z.object({
  status: z
    .enum(["ready", "needs_clarification"])
    .describe(
      "Use 'ready' when requirements are clear enough to implement, or 'needs_clarification' when critical ambiguities must be answered first.",
    ),
  summary: z.string().min(1).describe("Concise summary of the plan or the ambiguities requiring clarification."),
  steps: z
    .array(PlanStepSchema)
    .optional()
    .describe("Required (non-empty) when status is 'ready'. Omit when status is 'needs_clarification'."),
  docsToRead: z
    .array(z.string())
    .optional()
    .describe("Relevant documentation files to read before coding (used when status is 'ready')."),
  testCases: z
    .array(z.string())
    .optional()
    .describe("Concrete happy-path and edge-case test cases (used when status is 'ready')."),
  risks: z
    .array(z.string())
    .optional()
    .describe("Key risks to watch during implementation (used when status is 'ready')."),
  questions: z
    .array(ClarificationQuestionSchema)
    .optional()
    .describe("Required (non-empty) when status is 'needs_clarification'. Omit when status is 'ready'."),
});
export type PlanLlmOutput = z.infer<typeof PlanLlmOutputSchema>;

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

export const RoleEffortMapSchema = z.partialRecord(AgentRoleSchema, ReasoningEffortSchema);
export type RoleEffortMap = Partial<Record<AgentRole, ReasoningEffort>>;

export const TemperatureSchema = z.number().min(0).max(2);
export const RoleTemperatureMapSchema = z.partialRecord(AgentRoleSchema, TemperatureSchema);
export type RoleTemperatureMap = Partial<Record<AgentRole, number>>;

export const ModelPresetSchema = z.object({
  id: PresetNameSchema,
  label: z.string().min(1),
  description: z.string().optional(),
  roles: RoleModelMapSchema,
  efforts: RoleEffortMapSchema.optional(),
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
  /** Max agent steps per stage. `null` = unlimited (безлимит). */
  maxSteps: z.number().int().positive().nullable().default(25),
  /** Max output tokens per LLM response. `null` = model default / unlimited. */
  maxOutputTokens: z.number().int().positive().nullable().default(null),
  /** Max total run budget in USD. `null` = unlimited. */
  maxBudgetUsd: z.number().positive().nullable().default(null),
  maxGateRetries: z.number().int().positive().default(3),
  maxReviewRounds: z.number().int().positive().default(2),
  maxConcurrentGates: z.number().int().positive().default(1),
  traceTtlDays: z.number().int().positive().default(14),
});
export type LimitsConfig = z.infer<typeof LimitsConfigSchema>;

export const RunLimitsOverrideSchema = LimitsConfigSchema.pick({
  maxSteps: true,
  maxOutputTokens: true,
  maxBudgetUsd: true,
  maxGateRetries: true,
  maxReviewRounds: true,
}).partial();
export type RunLimitsOverride = z.infer<typeof RunLimitsOverrideSchema>;

export interface ProviderStatus {
  provider: ProviderId;
  configured: boolean;
  maskedKey: string | null;
  baseUrl?: string | null;
  authMethod?: string | null;
  accountLabel?: string | null;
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
    effort: ReasoningEffortSchema.optional(),
    temperature: z.number().optional(),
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
    type: z.literal("status"),
    runId: z.string().min(1),
    stage: StageNameSchema,
    message: z.string().min(1),
    ts: z.string().min(1),
  }),
  z.object({
    type: z.literal("user_message"),
    runId: z.string().min(1),
    stage: StageNameSchema,
    text: z.string().min(1),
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
    stage: StageNameSchema.optional(),
    nextStage: StageNameSchema.nullable().optional(),
    plan: PlanSchema.optional(),
    message: z.string().optional(),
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
  stageApprovalMode: StageApprovalMode | null;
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
  stageApprovalMode?: StageApprovalMode | null;
  startedAt?: number;
}

export interface UpdateRunInput {
  branchName?: string | null;
  worktreePath?: string | null;
  status?: RunStatus;
  currentStage?: StageName | null;
  stageApprovalMode?: StageApprovalMode | null;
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
  reasoningEffort?: ReasoningEffort;
  temperature?: number;
  cwd?: string;
  access?: AgentAccess;
  system: string;
  prompt: string;
  tools?: Record<string, unknown>;
  /** Max steps/turns for this agent run. `null` = unlimited. */
  maxSteps?: number | null;
  /** Max output tokens per model response. `null` = provider default. */
  maxOutputTokens?: number | null;
  /** Max USD budget for this call (enforced by Claude Code CLI & pipeline). `null` = unlimited. */
  maxBudgetUsd?: number | null;
  outputSchema?: z.ZodType<TOutput>;
  signal?: AbortSignal;
  onTextDelta?: (text: string) => void;
  onReasoningDelta?: (text: string) => void;
  onStatus?: (message: string) => void;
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
