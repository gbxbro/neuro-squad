import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AgentRole,
  CreateRunPayload,
  InstructionsListResponse,
  ModeConfig,
  ModeId,
  ModelPreset,
  PresetName,
  ProviderStatus,
  ReasoningEffort,
  RepoFileItem,
  RunLimitsOverride,
  SettingsResponse,
} from "../../shared/api/contracts";
import { httpClient } from "../../shared/api/http-client";

export type SelectedPreset = PresetName | "custom";

export interface TaskLimitsState {
  maxStepsUnlimited: boolean;
  maxSteps: string;
  maxTokensUnlimited: boolean;
  maxOutputTokens: string;
  maxBudgetUnlimited: boolean;
  maxBudgetUsd: string;
  maxGateRetries: string;
  maxReviewRounds: string;
}

export const ALL_ROLES: readonly { id: AgentRole; label: string; shortLabel: string }[] = [
  { id: "scout", label: "Scout (Разведка)", shortLabel: "Scout" },
  { id: "researcher", label: "Researcher (Исследование)", shortLabel: "Researcher" },
  { id: "planner", label: "Planner (Планирование)", shortLabel: "Planner" },
  { id: "coder", label: "Coder (Разработка)", shortLabel: "Coder" },
  { id: "reviewer", label: "Reviewer (Ревью)", shortLabel: "Reviewer" },
];

const FALLBACK_EFFORTS: Record<AgentRole, ReasoningEffort> = {
  scout: "low",
  researcher: "medium",
  planner: "high",
  coder: "medium",
  reviewer: "high",
};

const CLAUDE_CODE_DEFAULT_ROLES: Record<AgentRole, string> = {
  scout: "claude-code/sonnet",
  researcher: "claude-code/sonnet",
  planner: "claude-code/opus",
  coder: "claude-code/sonnet",
  reviewer: "claude-code/opus",
};

const OPENAI_CODEX_DEFAULT_ROLES: Record<AgentRole, string> = {
  scout: "openai-codex/gpt-6-luna",
  researcher: "openai-codex/gpt-6.1-terra",
  planner: "openai-codex/gpt-6.2-sol",
  coder: "openai-codex/gpt-6.1-terra",
  reviewer: "openai-codex/gpt-6.2-sol",
};

const OPENAI_DEFAULT_ROLES: Record<AgentRole, string> = {
  scout: "openai/gpt-6-luna",
  researcher: "openai/gpt-6.1-terra",
  planner: "openai/gpt-6.2-sol",
  coder: "openai/gpt-6.1-terra",
  reviewer: "openai/gpt-6.2-sol",
};

function buildRoleModelsFromPreset(
  preset: ModelPreset | undefined,
  settings: SettingsResponse,
  instructions: InstructionsListResponse | null,
): Record<AgentRole, string> {
  const firstCatalogId = settings.model_catalog[0]?.id ?? "anthropic/claude-sonnet-5-5";
  const result = {} as Record<AgentRole, string>;
  for (const role of ALL_ROLES) {
    const agentDefault = instructions?.agents.find((a) => a.id === role.id)?.defaultModel;
    result[role.id] = preset?.roles[role.id] ?? settings.role_defaults[role.id] ?? agentDefault ?? firstCatalogId;
  }
  return result;
}

function buildRoleEffortsFromPreset(
  preset: ModelPreset | undefined,
  settings: SettingsResponse,
): Record<AgentRole, ReasoningEffort> {
  const result = {} as Record<AgentRole, ReasoningEffort>;
  for (const role of ALL_ROLES) {
    result[role.id] = preset?.efforts?.[role.id] ?? settings.role_efforts[role.id] ?? FALLBACK_EFFORTS[role.id];
  }
  return result;
}

function matchPresetId(
  models: Record<AgentRole, string>,
  efforts: Record<AgentRole, ReasoningEffort>,
  presets: ModelPreset[],
  settings: SettingsResponse,
  instructions: InstructionsListResponse | null,
): SelectedPreset {
  for (const preset of presets) {
    const presetModels = buildRoleModelsFromPreset(preset, settings, instructions);
    const presetEfforts = buildRoleEffortsFromPreset(preset, settings);
    const matches = ALL_ROLES.every((r) => models[r.id] === presetModels[r.id] && efforts[r.id] === presetEfforts[r.id]);
    if (matches) return preset.id;
  }
  return "custom";
}

function initLimitsFromSettings(settings: SettingsResponse): TaskLimitsState {
  const lim = settings.limits;
  return {
    maxStepsUnlimited: lim.maxSteps === null,
    maxSteps: String(lim.maxSteps ?? 25),
    maxTokensUnlimited: lim.maxOutputTokens === null,
    maxOutputTokens: String(lim.maxOutputTokens ?? 16384),
    maxBudgetUnlimited: lim.maxBudgetUsd === null,
    maxBudgetUsd: String(lim.maxBudgetUsd ?? 5),
    maxGateRetries: String(lim.maxGateRetries ?? 3),
    maxReviewRounds: String(lim.maxReviewRounds ?? 2),
  };
}

export function getFolderName(path: string): string {
  const trimmed = path.replace(/\/+$/, "");
  const idx = trimmed.lastIndexOf("/");
  return idx >= 0 ? trimmed.slice(idx + 1) || trimmed : trimmed;
}

function extractAtMentions(text: string): string[] {
  const pattern = /(?:^|[\s(\[{"',;:])@([A-Za-z0-9_./-]+)/g;
  const found: string[] = [];
  const seen = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(text)) !== null) {
    const val = (m[1] ?? "").replace(/[.,;:!?)\]}"']+$/, "");
    if (val && !seen.has(val)) {
      seen.add(val);
      found.push(val);
    }
  }
  return found;
}

export function findActiveAtMention(text: string, cursor: number): { start: number; end: number; query: string } | null {
  const before = text.slice(0, cursor);
  const match = before.match(/(?:^|[\s(\[{"',;:])@([A-Za-z0-9_./-]*)$/);
  if (!match) return null;
  const query = match[1] ?? "";
  const atPos = cursor - query.length - 1;
  if (atPos < 0 || text[atPos] !== "@") return null;
  return { start: atPos, end: cursor, query };
}

export function useLaunchTaskForm(params: {
  open: boolean;
  modes: ModeConfig[];
  onClose: () => void;
  onLaunched: (runId: string) => void;
}) {
  const { open, modes, onClose, onLaunched } = params;

  const [settings, setSettings] = useState<SettingsResponse | null>(null);
  const [instructions, setInstructions] = useState<InstructionsListResponse | null>(null);
  const [providers, setProviders] = useState<ProviderStatus[]>([]);

  const [selectedRepo, setSelectedRepo] = useState<string>("");
  const [customRepoPath, setCustomRepoPath] = useState<string>("");
  const [pickingDir, setPickingDir] = useState(false);
  const [showDirBrowser, setShowDirBrowser] = useState(false);
  const [taskKey, setTaskKey] = useState<string>("");
  const [mode, setMode] = useState<ModeId>("feature");
  const [prompt, setPrompt] = useState<string>("");

  const promptRef = useRef<HTMLTextAreaElement | null>(null);
  const [atAnchor, setAtAnchor] = useState<{ start: number; end: number; query: string } | null>(null);
  const [atItems, setAtItems] = useState<RepoFileItem[]>([]);
  const [atLoading, setAtLoading] = useState(false);
  const [atIndex, setAtIndex] = useState(0);

  const [selectedPreset, setSelectedPreset] = useState<SelectedPreset>("balanced");
  const [roleModels, setRoleModels] = useState<Record<AgentRole, string>>({
    scout: "anthropic/claude-sonnet-5-5",
    researcher: "anthropic/claude-sonnet-5-5",
    planner: "anthropic/claude-opus-5-5",
    coder: "anthropic/claude-sonnet-5-5",
    reviewer: "anthropic/claude-opus-5-5",
  });
  const [roleEfforts, setRoleEfforts] = useState<Record<AgentRole, ReasoningEffort>>({ ...FALLBACK_EFFORTS });
  const [showAllRoles, setShowAllRoles] = useState(false);

  const [limitsOpen, setLimitsOpen] = useState(false);
  const [taskLimits, setTaskLimits] = useState<TaskLimitsState>({
    maxStepsUnlimited: false,
    maxSteps: "25",
    maxTokensUnlimited: true,
    maxOutputTokens: "16384",
    maxBudgetUnlimited: true,
    maxBudgetUsd: "5",
    maxGateRetries: "3",
    maxReviewRounds: "2",
  });

  const [selectedSkills, setSelectedSkills] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [loggingInClaude, setLoggingInClaude] = useState(false);
  const [loggingInCodex, setLoggingInCodex] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const initializedRef = useRef(false);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!open) {
      initializedRef.current = false;
      setAtAnchor(null);
      setShowDirBrowser(false);
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      setLoggingInClaude(false);
      setLoggingInCodex(false);
      return;
    }
    setError(null);

    Promise.all([httpClient.getSettings(), httpClient.getInstructions(), httpClient.getProviderStatuses()])
      .then(([s, inst, prov]) => {
        setSettings(s);
        setInstructions(inst);
        setProviders(prov.providers);

        if (s.repos.length > 0 && !selectedRepo && !customRepoPath) {
          setSelectedRepo(s.repos[0]!.path);
        }

        if (!initializedRef.current) {
          initializedRef.current = true;
          setTaskLimits(initLimitsFromSettings(s));

          const hasClaudeCode = prov.providers.some((p) => p.provider === "claude-code" && p.configured);
          const hasCodex = prov.providers.some((p) => p.provider === "openai-codex" && p.configured);
          const hasAnthropic = prov.providers.some((p) => p.provider === "anthropic" && p.configured);
          const hasGoogle = prov.providers.some((p) => p.provider === "google" && p.configured);
          const hasOpenAI = prov.providers.some((p) => p.provider === "openai" && p.configured);

          if (hasClaudeCode) {
            setSelectedPreset("custom");
            setRoleModels({ ...CLAUDE_CODE_DEFAULT_ROLES });
            setRoleEfforts(buildRoleEffortsFromPreset(undefined, s));
          } else if (hasCodex) {
            setSelectedPreset("custom");
            setRoleModels({ ...OPENAI_CODEX_DEFAULT_ROLES });
            setRoleEfforts(buildRoleEffortsFromPreset(undefined, s));
          } else if (!hasAnthropic && hasGoogle) {
            const eco = s.model_presets.find((p) => p.id === "economy");
            setSelectedPreset("economy");
            setRoleModels(buildRoleModelsFromPreset(eco, s, inst));
            setRoleEfforts(buildRoleEffortsFromPreset(eco, s));
          } else if (!hasAnthropic && !hasGoogle && hasOpenAI) {
            setSelectedPreset("custom");
            setRoleModels({ ...OPENAI_DEFAULT_ROLES });
            setRoleEfforts(buildRoleEffortsFromPreset(undefined, s));
          } else {
            const bal = s.model_presets.find((p) => p.id === "balanced") ?? s.model_presets[0];
            setSelectedPreset(bal?.id ?? "balanced");
            setRoleModels(buildRoleModelsFromPreset(bal, s, inst));
            setRoleEfforts(buildRoleEffortsFromPreset(bal, s));
          }
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Не удалось загрузить настройки");
      });
  }, [open, selectedRepo, customRepoPath]);

  const effectiveRepoPath = selectedRepo === "__custom__" || !selectedRepo ? customRepoPath.trim() : selectedRepo;

  useEffect(() => {
    if (!open || !atAnchor || !effectiveRepoPath) {
      setAtItems([]);
      setAtLoading(false);
      return;
    }
    let cancelled = false;
    setAtLoading(true);
    const timer = window.setTimeout(() => {
      httpClient
        .searchRepoFiles(effectiveRepoPath, atAnchor.query, 25)
        .then((res) => {
          if (cancelled) return;
          setAtItems(res.items);
          setAtIndex(0);
        })
        .catch(() => {
          if (cancelled) return;
          setAtItems([]);
        })
        .finally(() => {
          if (!cancelled) setAtLoading(false);
        });
    }, 70);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, atAnchor, effectiveRepoPath]);

  const mentionedPaths = useMemo(() => extractAtMentions(prompt), [prompt]);

  const applyPickedDirectory = useCallback(
    async (dirPath: string, dirName?: string) => {
      const clean = dirPath.trim();
      if (!clean) return;
      setCustomRepoPath(clean);

      const existing = settings?.repos.find((r) => r.path === clean);
      if (existing) {
        setSelectedRepo(existing.path);
        return;
      }

      if (settings) {
        const entry = {
          id: crypto.randomUUID(),
          name: dirName?.trim() || getFolderName(clean),
          path: clean,
        };
        try {
          const updated = await httpClient.updateSettings({ repos: [...settings.repos, entry] });
          setSettings(updated);
          setSelectedRepo(entry.path);
          return;
        } catch {
          // fallback to custom
        }
      }
      setSelectedRepo("__custom__");
    },
    [settings],
  );

  const handleNativePickDirectory = async () => {
    setPickingDir(true);
    setError(null);
    try {
      const res = await httpClient.pickDirectory();
      if (res.unsupported) {
        setShowDirBrowser(true);
        return;
      }
      if (!res.cancelled && res.path) {
        await applyPickedDirectory(res.path, res.name);
      }
    } catch {
      setShowDirBrowser(true);
    } finally {
      setPickingDir(false);
    }
  };

  const insertAtItem = (item: RepoFileItem) => {
    if (!atAnchor) return;
    const insertion = `@${item.path}${item.type === "dir" ? "/" : ""} `;
    const nextPrompt = `${prompt.slice(0, atAnchor.start)}${insertion}${prompt.slice(atAnchor.end)}`;
    const nextCursor = atAnchor.start + insertion.length;
    setPrompt(nextPrompt);
    setAtAnchor(null);
    setAtItems([]);
    window.requestAnimationFrame(() => {
      const el = promptRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(nextCursor, nextCursor);
      }
    });
  };

  const handleTriggerAtButton = () => {
    const el = promptRef.current;
    const cursor = el?.selectionStart ?? prompt.length;
    const needsSpace = cursor > 0 && !/\s/.test(prompt[cursor - 1]!);
    const prefix = needsSpace ? " @" : "@";
    const nextPrompt = `${prompt.slice(0, cursor)}${prefix}${prompt.slice(cursor)}`;
    const nextCursor = cursor + prefix.length;
    setPrompt(nextPrompt);
    setAtAnchor({ start: nextCursor - 1, end: nextCursor, query: "" });
    window.requestAnimationFrame(() => {
      if (el) {
        el.focus();
        el.setSelectionRange(nextCursor, nextCursor);
      }
    });
  };

  const handleRemoveMentionChip = (mention: string) => {
    const escaped = mention.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    setPrompt((prev) => prev.replace(new RegExp(`@${escaped}\\s?`, "g"), "").replace(/\s{2,}/g, " "));
  };

  const presets = settings?.model_presets ?? [];

  const handleSelectPreset = (preset: ModelPreset) => {
    if (!settings) return;
    setSelectedPreset(preset.id);
    setRoleModels(buildRoleModelsFromPreset(preset, settings, instructions));
    setRoleEfforts(buildRoleEffortsFromPreset(preset, settings));
  };

  const handleRoleModelChange = (role: AgentRole, modelId: string) => {
    const nextModels = { ...roleModels, [role]: modelId };
    setRoleModels(nextModels);
    setSelectedPreset(settings ? matchPresetId(nextModels, roleEfforts, presets, settings, instructions) : "custom");
  };

  const handleRoleEffortChange = (role: AgentRole, effort: ReasoningEffort) => {
    const nextEfforts = { ...roleEfforts, [role]: effort };
    setRoleEfforts(nextEfforts);
    setSelectedPreset(settings ? matchPresetId(roleModels, nextEfforts, presets, settings, instructions) : "custom");
  };

  const handleApplyModelToAll = (modelId: string) => {
    if (!modelId) return;
    const nextModels = { ...roleModels };
    for (const r of ALL_ROLES) {
      nextModels[r.id] = modelId;
    }
    setRoleModels(nextModels);
    setSelectedPreset(settings ? matchPresetId(nextModels, roleEfforts, presets, settings, instructions) : "custom");
  };

  const startOAuthPoll = (providerId: "claude-code" | "openai-codex", setBusy: (v: boolean) => void) => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    let attempts = 0;
    pollTimerRef.current = setInterval(() => {
      attempts += 1;
      httpClient
        .getProviderStatuses()
        .then((res) => {
          setProviders(res.providers);
          const ok = res.providers.some((p) => p.provider === providerId && p.configured);
          if (ok || attempts >= 24) {
            if (pollTimerRef.current) {
              clearInterval(pollTimerRef.current);
              pollTimerRef.current = null;
            }
            setBusy(false);
          }
        })
        .catch(() => {
          if (attempts >= 24) {
            if (pollTimerRef.current) {
              clearInterval(pollTimerRef.current);
              pollTimerRef.current = null;
            }
            setBusy(false);
          }
        });
    }, 2500);
  };

  const handleClaudeOAuthLogin = async () => {
    setLoggingInClaude(true);
    setError(null);
    try {
      await httpClient.loginClaudeCode();
      startOAuthPoll("claude-code", setLoggingInClaude);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось запустить вход Claude OAuth");
      setLoggingInClaude(false);
    }
  };

  const handleCodexOAuthLogin = async () => {
    setLoggingInCodex(true);
    setError(null);
    try {
      await httpClient.loginOpenAiCodex();
      startOAuthPoll("openai-codex", setLoggingInCodex);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось запустить вход ChatGPT OAuth");
      setLoggingInCodex(false);
    }
  };

  const toggleSkill = (id: string) => {
    setSelectedSkills((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const buildLimitsOverride = (): RunLimitsOverride => ({
    maxSteps: taskLimits.maxStepsUnlimited ? null : Math.max(1, Math.floor(Number(taskLimits.maxSteps) || 25)),
    maxOutputTokens: taskLimits.maxTokensUnlimited ? null : Math.max(256, Math.floor(Number(taskLimits.maxOutputTokens) || 16384)),
    maxBudgetUsd: taskLimits.maxBudgetUnlimited ? null : Math.max(0.05, Number(taskLimits.maxBudgetUsd) || 5),
    maxGateRetries: Math.max(1, Math.floor(Number(taskLimits.maxGateRetries) || 3)),
    maxReviewRounds: Math.max(1, Math.floor(Number(taskLimits.maxReviewRounds) || 2)),
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!effectiveRepoPath) {
      setError("Выберите директорию проекта.");
      return;
    }
    if (!taskKey.trim()) {
      setError("Укажите ключ задачи (например, FRONT-412).");
      return;
    }
    if (!prompt.trim()) {
      setError("Опишите задачу в поле промпта.");
      return;
    }

    const payload: CreateRunPayload = {
      taskKey: taskKey.trim(),
      mode,
      prompt: prompt.trim(),
      repoPath: effectiveRepoPath,
      presetId: selectedPreset === "custom" ? undefined : selectedPreset,
      modelOverrides: { ...roleModels },
      effortOverrides: { ...roleEfforts },
      limitsOverride: buildLimitsOverride(),
      extraPinnedSkills: selectedSkills.length > 0 ? selectedSkills : undefined,
    };

    setSubmitting(true);
    try {
      const { run } = await httpClient.createRun(payload);
      setTaskKey("");
      setPrompt("");
      setSelectedSkills([]);
      onLaunched(run.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка запуска задачи");
    } finally {
      setSubmitting(false);
    }
  };

  const activeModeConfig = modes.find((m) => m.id === mode);
  const activeModeRoles = new Set<AgentRole>(
    (activeModeConfig?.stages ?? []).filter((stage): stage is AgentRole => stage !== "gate" && stage !== "hitl"),
  );
  const visibleRoles = showAllRoles ? ALL_ROLES : ALL_ROLES.filter((r) => activeModeRoles.has(r.id));

  const configuredProviders = new Set(providers.filter((p) => p.configured).map((p) => p.provider));
  const missingRoleEntries: Array<{ role: AgentRole; provider: string }> = [];
  const missingProviders = new Set<string>();
  if (providers.length > 0 && activeModeConfig) {
    for (const stage of activeModeConfig.stages) {
      if (stage === "gate" || stage === "hitl") continue;
      const role = stage as AgentRole;
      const modelId = roleModels[role];
      if (!modelId) continue;
      const provider = modelId.split("/")[0]!;
      if (!configuredProviders.has(provider as ProviderStatus["provider"])) {
        missingProviders.add(provider);
        missingRoleEntries.push({ role, provider });
      }
    }
  }

  const limitsSummaryText = [
    `Шаги: ${taskLimits.maxStepsUnlimited ? "∞" : taskLimits.maxSteps}`,
    `Токены: ${taskLimits.maxTokensUnlimited ? "авто" : taskLimits.maxOutputTokens}`,
    `Бюджет: ${taskLimits.maxBudgetUnlimited ? "∞" : `$${taskLimits.maxBudgetUsd}`}`,
    `Гейты: ${taskLimits.maxGateRetries}`,
    `Ревью: ${taskLimits.maxReviewRounds}`,
  ].join(" · ");

  return {
    settings,
    instructions,
    repos: settings?.repos ?? [],
    presets,
    catalog: settings?.model_catalog ?? [],
    skills: instructions?.skills ?? [],
    selectedRepo,
    setSelectedRepo,
    customRepoPath,
    setCustomRepoPath,
    effectiveRepoPath,
    pickingDir,
    showDirBrowser,
    setShowDirBrowser,
    taskKey,
    setTaskKey,
    mode,
    setMode,
    prompt,
    setPrompt,
    promptRef,
    atAnchor,
    setAtAnchor,
    atItems,
    atLoading,
    atIndex,
    setAtIndex,
    mentionedPaths,
    selectedPreset,
    setSelectedPreset,
    roleModels,
    roleEfforts,
    showAllRoles,
    setShowAllRoles,
    limitsOpen,
    setLimitsOpen,
    taskLimits,
    setTaskLimits,
    limitsSummaryText,
    selectedSkills,
    submitting,
    loggingInClaude,
    loggingInCodex,
    error,
    activeModeConfig,
    activeModeRoles,
    visibleRoles,
    missingRoleEntries,
    missingProviders,
    applyPickedDirectory,
    handleNativePickDirectory,
    insertAtItem,
    handleTriggerAtButton,
    handleRemoveMentionChip,
    handleSelectPreset,
    handleRoleModelChange,
    handleRoleEffortChange,
    handleApplyModelToAll,
    handleClaudeOAuthLogin,
    handleCodexOAuthLogin,
    toggleSkill,
    handleSubmit,
  };
}
