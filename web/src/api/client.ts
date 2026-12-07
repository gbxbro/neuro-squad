import type { ModelCheckResult } from "../../../core/llm";
import type { ModeConfig, ModeId, StageName } from "../../../core/modes";
import type {
  AnalyticsSummary,
  LimitsConfig,
  ModelCatalogEntry,
  ModelPreset,
  OutcomeRating,
  Plan,
  PresetName,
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
  StageRunRecord,
} from "../../../core/types";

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

export type { ModelCheckResult };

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

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const errBody = (await res.json()) as { error?: string };
      if (errBody.error) message = errBody.error;
    } catch {
      // ignore non-json error bodies
    }
    throw new Error(message);
  }

  return (await res.json()) as T;
}

export const api = {
  getModes: () => apiFetch<{ modes: ModeConfig[] }>("/api/modes"),

  listRuns: (params?: { mode?: ModeId; status?: RunStatus; repoPath?: string; limit?: number }) => {
    const search = new URLSearchParams();
    if (params?.mode) search.set("mode", params.mode);
    if (params?.status) search.set("status", params.status);
    if (params?.repoPath) search.set("repoPath", params.repoPath);
    if (params?.limit) search.set("limit", String(params.limit));
    const qs = search.toString();
    return apiFetch<{ runs: RunRecord[]; activeRunIds: string[] }>(`/api/runs${qs ? `?${qs}` : ""}`);
  },

  getRun: (runId: string) => apiFetch<RunDetailResponse>(`/api/runs/${encodeURIComponent(runId)}`),

  createRun: (payload: CreateRunPayload) =>
    apiFetch<{ run: RunRecord }>("/api/runs", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  stopRun: (runId: string) =>
    apiFetch<{ run: RunRecord }>(`/api/runs/${encodeURIComponent(runId)}/stop`, {
      method: "POST",
    }),

  retryRun: (runId: string, payload?: RetryRunPayload) =>
    apiFetch<{ run: RunRecord }>(`/api/runs/${encodeURIComponent(runId)}/retry`, {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    }),

  approveRun: (runId: string, payload: ApproveRunPayload) =>
    apiFetch<{ run: RunRecord }>(`/api/runs/${encodeURIComponent(runId)}/approve`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  handoffRun: (runId: string) =>
    apiFetch<{ run: RunRecord }>(`/api/runs/${encodeURIComponent(runId)}/handoff`, {
      method: "POST",
      body: JSON.stringify({}),
    }),

  completeRun: (runId: string, outcomeRating?: OutcomeRating) =>
    apiFetch<{ run: RunRecord }>(`/api/runs/${encodeURIComponent(runId)}/complete`, {
      method: "POST",
      body: JSON.stringify(outcomeRating ? { outcomeRating } : {}),
    }),

  getSettings: () => apiFetch<SettingsResponse>("/api/settings"),

  updateSettings: (payload: Partial<SettingsResponse>) =>
    apiFetch<SettingsResponse>("/api/settings", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  getProviderStatuses: () => apiFetch<{ providers: ProviderStatus[] }>("/api/providers/status"),

  checkProviders: () =>
    apiFetch<{ providers: ProviderCheckEntry[]; checkedAt: string }>("/api/providers/check", {
      method: "POST",
    }),

  checkModels: () =>
    apiFetch<{ models: ModelCheckResult[]; checkedAt: string }>("/api/models/check", {
      method: "POST",
    }),

  loginClaudeCode: () =>
    apiFetch<{ started: boolean; message: string; authUrl?: string }>("/api/providers/claude-code/login", {
      method: "POST",
    }),

  loginOpenAiCodex: () =>
    apiFetch<{ started: boolean; message: string; authUrl?: string }>("/api/providers/openai-codex/login", {
      method: "POST",
    }),

  getInstructions: (repoPath?: string) => {
    const qs = repoPath ? `?repoPath=${encodeURIComponent(repoPath)}` : "";
    return apiFetch<InstructionsListResponse>(`/api/instructions${qs}`);
  },

  getInstruction: (type: "agents" | "skills", id: string) =>
    apiFetch<InstructionDocumentResponse>(`/api/instructions/${encodeURIComponent(type)}/${encodeURIComponent(id)}`),

  saveInstruction: (type: "agents" | "skills", id: string, raw: string) =>
    apiFetch<InstructionDocumentResponse>(`/api/instructions/${encodeURIComponent(type)}/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify({ raw }),
    }),

  getAnalytics: (params?: { mode?: ModeId; repoPath?: string }) => {
    const search = new URLSearchParams();
    if (params?.mode) search.set("mode", params.mode);
    if (params?.repoPath) search.set("repoPath", params.repoPath);
    const qs = search.toString();
    return apiFetch<AnalyticsSummary>(`/api/analytics${qs ? `?${qs}` : ""}`);
  },

  pickDirectory: () =>
    apiFetch<PickDirectoryResponse>("/api/fs/pick-directory", {
      method: "POST",
    }),

  browseDirectory: (path?: string) => {
    const qs = path ? `?path=${encodeURIComponent(path)}` : "";
    return apiFetch<DirectoryBrowseResponse>(`/api/fs/browse${qs}`);
  },

  searchRepoFiles: (repoPath: string, q: string, limit = 30) => {
    const search = new URLSearchParams({
      repoPath,
      q,
      limit: String(limit),
    });
    return apiFetch<{ repoPath: string; items: RepoFileItem[] }>(`/api/repos/files?${search.toString()}`);
  },
};

export const EFFORT_OPTIONS: readonly { id: ReasoningEffort; label: string }[] = [
  { id: "low", label: "Low" },
  { id: "medium", label: "Medium" },
  { id: "high", label: "High" },
  { id: "max", label: "Max" },
];

export const STAGE_LABELS: Record<StageName, string> = {
  scout: "Разведка",
  researcher: "Исследование",
  planner: "Планирование",
  hitl: "Ждёт апрува",
  coder: "Разработка",
  gate: "Тестирование",
  reviewer: "Ревью",
};

export const STATUS_LABELS: Record<RunStatus, string> = {
  running: "Выполняется",
  waiting_hitl: "Ждёт апрува",
  ready: "Готово к проверке",
  done: "Готово",
  failed: "Ошибка",
  stopped: "Остановлено",
};

export const OUTCOME_LABELS: Record<OutcomeRating, string> = {
  accepted_as_is: "Принято как есть",
  edited: "С правками",
  rejected: "Отклонено",
};

export function formatDuration(ms: number): string {
  const safe = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins === 0) return `${secs}с`;
  return `${mins}м ${secs.toString().padStart(2, "0")}с`;
}

export function formatUsd(cost: number): string {
  if (cost === 0) return "$0.00";
  if (cost < 0.01) return `$${cost.toFixed(4)}`;
  return `$${cost.toFixed(3)}`;
}

export function getRunStageBadgeText(status: RunStatus, currentStage: StageName | null): string {
  if (status === "waiting_hitl") return "Ждёт апрува";
  if (status === "running" && currentStage) return STAGE_LABELS[currentStage];
  return STATUS_LABELS[status];
}
