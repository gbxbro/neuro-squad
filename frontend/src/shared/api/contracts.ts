/**
 * Frontend ↔ Backend Type Contract Boundary.
 *
 * Architectural rule: this is the ONLY file in `frontend/src/` allowed to reference
 * `backend/src/`, and strictly via `import type` (zero runtime dependency).
 */

export type { AgentRole, ModeConfig, ModeId, StageName } from "../../../../backend/src/domain/modes";
export type {
  AnalyticsSummary,
  LimitsConfig,
  ModelCatalogEntry,
  ModelPreset,
  OutcomeRating,
  Plan,
  PresetName,
  ProviderId,
  ProviderStatus,
  ReasoningEffort,
  RepoEntry,
  RepoProfile,
  Review,
  RoleEffortMap,
  RoleModelMap,
  RunLimitsOverride,
  RunRecord,
  RunStatus,
  RunStreamEvent,
  StageRunRecord,
  SummaryEvent,
} from "../../../../backend/src/domain/types";
export type { ModelCheckResult } from "../../../../backend/src/modules/llm/error-classifier";

import type { ModeId } from "../../../../backend/src/domain/modes";
import type {
  LimitsConfig,
  ModelCatalogEntry,
  ModelPreset,
  Plan,
  PresetName,
  ProviderStatus,
  RepoEntry,
  RepoProfile,
  Review,
  RoleEffortMap,
  RoleModelMap,
  RunLimitsOverride,
  RunRecord,
  StageRunRecord,
} from "../../../../backend/src/domain/types";

export interface RunArtifactsResponse {
  repoProfile: RepoProfile | null;
  researchMd: string | null;
  plan: Plan | null;
  designMd: string | null;
  review: Review | null;
  auditMd: string | null;
  summaryMd: string | null;
  diff: string | null;
}

export interface RunDetailResponse {
  run: RunRecord;
  stageRuns: StageRunRecord[];
  artifacts: RunArtifactsResponse;
  active: boolean;
}

export interface SettingsResponse {
  model_catalog: ModelCatalogEntry[];
  model_presets: ModelPreset[];
  role_defaults: RoleModelMap;
  role_efforts: RoleEffortMap;
  repos: RepoEntry[];
  limits: LimitsConfig;
}

export interface InstructionsListResponse {
  agents: Array<{
    id: string;
    defaultModel: string;
    access: "read-only" | "full";
    maxSteps: number;
    pinnedSkills: string[];
  }>;
  skills: Array<{
    id: string;
    description: string;
    source: "builtin" | "repo";
  }>;
}

export interface InstructionDocumentResponse {
  type: "agents" | "skills";
  id: string;
  frontmatter: Record<string, unknown>;
  content: string;
  raw: string;
}

export interface ProviderCheckEntry extends ProviderStatus {
  checkedAt: string;
  message: string;
}

export interface RepoFileItem {
  path: string;
  type: "file" | "dir";
}

export interface DirectoryBrowseEntry {
  name: string;
  path: string;
  isGitRepo: boolean;
}

export interface DirectoryBrowseResponse {
  currentPath: string;
  currentName: string;
  isGitRepo: boolean;
  parentPath: string | null;
  homePath: string;
  quickLinks: Array<{ name: string; path: string }>;
  entries: DirectoryBrowseEntry[];
}

export interface PickDirectoryResponse {
  cancelled: boolean;
  unsupported?: boolean;
  path: string | null;
  name?: string;
  isGitRepo?: boolean;
  message?: string;
}

export interface CreateRunPayload {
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
}

export interface ApproveRunPayload {
  action?: "approve" | "revise";
  plan?: Plan;
  feedback?: string;
  answers?: Record<string, string>;
}

export interface RetryRunPayload {
  presetId?: PresetName;
  modelOverrides?: RoleModelMap;
  effortOverrides?: RoleEffortMap;
  limitsOverride?: RunLimitsOverride;
}
