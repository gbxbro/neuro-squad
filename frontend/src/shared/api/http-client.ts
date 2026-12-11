import type {
  AnalyticsSummary,
  ApproveRunPayload,
  CreateRunPayload,
  DirectoryBrowseResponse,
  InstructionDocumentResponse,
  InstructionsListResponse,
  ModeConfig,
  ModeId,
  ModelCheckResult,
  OutcomeRating,
  PickDirectoryResponse,
  ProviderCheckEntry,
  ProviderStatus,
  RepoFileItem,
  RetryRunPayload,
  RunDetailResponse,
  RunRecord,
  RunStatus,
  SettingsResponse,
} from "./contracts";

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

export const httpClient = {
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

  loginGoogleAntigravity: () =>
    apiFetch<{ started: boolean; message: string; authUrl?: string }>("/api/providers/google-antigravity/login", {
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
