import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AgentRole,
  InstructionsListResponse,
  LimitsConfig,
  ModelCheckResult,
  ModelPreset,
  ProviderCheckEntry,
  ProviderId,
  ProviderStatus,
  ReasoningEffort,
  RepoEntry,
  RoleEffortMap,
  RoleModelMap,
  SettingsResponse,
} from "../../shared/api/contracts";
import { httpClient } from "../../shared/api/http-client";

export const ROLES: readonly AgentRole[] = ["scout", "researcher", "planner", "coder", "reviewer"];

export const PROVIDER_META: Record<
  ProviderId,
  { label: string; envVar: string; keyUrl?: string; keyLabel?: string; hint: string }
> = {
  "claude-code": {
    label: "Claude Pro/Max (OAuth)",
    envVar: "CLAUDE_CLI_PATH (опционально)",
    hint: "Подписка Claude Pro/Max ($20/мес) через официальный Claude Code OAuth — как в Zed. Без API-ключа и доп. оплаты.",
  },
  "openai-codex": {
    label: "ChatGPT Plus/Pro (OAuth)",
    envVar: "CODEX_AUTH_PATH",
    hint: "Подписка ChatGPT Plus/Pro через OAuth (~/.codex/auth.json, как в Zed) — GPT-6 Luna/Terra/Sol/Astra без доп. API-кредитов",
  },
  "google-antigravity": {
    label: "Google AI Pro (Antigravity OAuth)",
    envVar: "ANTIGRAVITY_ACP_PATH (опционально)",
    hint: "Подписка Google AI Pro / Ultra через Antigravity OAuth (как в Zed) — Gemini 4 Neon/Carbon/Hydrogen без лимитов Free Tier AI Studio",
  },
  anthropic: {
    label: "anthropic (API)",
    envVar: "ANTHROPIC_API_KEY",
    keyUrl: "https://platform.claude.com/keys/api-keys",
    keyLabel: "platform.claude.com/keys/api-keys",
    hint: "Claude Haiku/Sonnet/Opus 5.5, Fable 5.2 (отдельный API-баланс Console)",
  },
  openai: {
    label: "openai (API)",
    envVar: "OPENAI_API_KEY",
    keyUrl: "https://platform.openai.com/api-keys",
    keyLabel: "platform.openai.com/api-keys",
    hint: "GPT-6 Luna, GPT-6.1 Terra, GPT-6.2 Sol/Astra",
  },
  google: {
    label: "google (API)",
    envVar: "GOOGLE_GENERATIVE_AI_API_KEY",
    keyUrl: "https://aistudio.google.com/api-keys",
    keyLabel: "aistudio.google.com/api-keys",
    hint: "Gemini 3.5/3.8 Flash, Gemini 4 Hydrogen/Neon/Carbon (есть Free Tier)",
  },
  "openai-compatible": {
    label: "openai-compatible",
    envVar: "OPENAI_COMPATIBLE_BASE_URL",
    keyUrl: "https://openrouter.ai/settings/keys",
    keyLabel: "openrouter.ai/settings/keys",
    hint: "OpenRouter (https://openrouter.ai/api/v1) или локальный Ollama",
  },
};

export type SettingsSection = "providers" | "models" | "repos" | "limits" | "instructions";

export function useSettingsState() {
  const [section, setSection] = useState<SettingsSection>("providers");
  const [settings, setSettings] = useState<SettingsResponse | null>(null);
  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [providerChecks, setProviderChecks] = useState<Record<string, ProviderCheckEntry>>({});
  const [checkingProviders, setCheckingProviders] = useState(false);
  const [modelChecks, setModelChecks] = useState<ModelCheckResult[] | null>(null);
  const [checkingModels, setCheckingModels] = useState(false);
  const [loggingInClaude, setLoggingInClaude] = useState(false);
  const [loggingInCodex, setLoggingInCodex] = useState(false);
  const [loggingInGoogle, setLoggingInGoogle] = useState(false);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [instructions, setInstructions] = useState<InstructionsListResponse | null>(null);
  const [docType, setDocType] = useState<"agents" | "skills">("agents");
  const [docId, setDocId] = useState<string>("");
  const [docRaw, setDocRaw] = useState<string>("");
  const [newSkillId, setNewSkillId] = useState<string>("");

  const [newRepo, setNewRepo] = useState({ name: "", path: "", defaultBranch: "main" });
  const [pickingRepoDir, setPickingRepoDir] = useState(false);
  const [showRepoDirBrowser, setShowRepoDirBrowser] = useState(false);

  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const stopOAuthPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => stopOAuthPolling();
  }, [stopOAuthPolling]);

  const loadAll = useCallback(async () => {
    try {
      const [s, p, inst] = await Promise.all([
        httpClient.getSettings(),
        httpClient.getProviderStatuses(),
        httpClient.getInstructions(),
      ]);
      setSettings(s);
      setProviders(p.providers);
      setInstructions(inst);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка загрузки настроек");
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const loadInstructionDoc = useCallback(async (type: "agents" | "skills", id: string) => {
    if (!id) return;
    setError(null);
    try {
      const doc = await httpClient.getInstruction(type, id);
      setDocType(type);
      setDocId(id);
      setDocRaw(doc.raw);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось открыть файл");
    }
  }, []);

  useEffect(() => {
    if (section !== "instructions" || !instructions || docId) return;
    const firstAgent = instructions.agents[0]?.id;
    if (firstAgent) {
      void loadInstructionDoc("agents", firstAgent);
    }
  }, [section, instructions, docId, loadInstructionDoc]);

  const saveSettingsPatch = async (patch: Partial<SettingsResponse>, successMsg: string) => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await httpClient.updateSettings(patch);
      setSettings(updated);
      setNotice(successMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка сохранения настроек");
    } finally {
      setSaving(false);
    }
  };

  const applyProviderChecks = (entries: ProviderCheckEntry[]) => {
    setProviders(entries);
    const map: Record<string, ProviderCheckEntry> = {};
    for (const entry of entries) {
      map[entry.provider] = entry;
    }
    setProviderChecks(map);
  };

  const handleCheckProviders = async () => {
    setCheckingProviders(true);
    setError(null);
    setNotice(null);
    try {
      const res = await httpClient.checkProviders();
      applyProviderChecks(res.providers);
      setNotice("Статус провайдеров обновлён.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка проверки провайдеров");
    } finally {
      setCheckingProviders(false);
    }
  };

  const handleCheckModels = async () => {
    setCheckingModels(true);
    setError(null);
    setNotice(null);
    try {
      const [provRes, modRes] = await Promise.all([httpClient.checkProviders(), httpClient.checkModels()]);
      applyProviderChecks(provRes.providers);
      setModelChecks(modRes.models);
      const okCount = modRes.models.filter((m) => m.ok).length;
      setNotice(`Живая проверка завершена: работают ${okCount} из ${modRes.models.length} моделей.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка проверки моделей");
    } finally {
      setCheckingModels(false);
    }
  };

  const handleClaudeOAuthLogin = async () => {
    setLoggingInClaude(true);
    setError(null);
    setNotice(null);
    stopOAuthPolling();
    try {
      const res = await httpClient.loginClaudeCode();
      setNotice(res.message);

      let attempts = 0;
      pollTimerRef.current = setInterval(() => {
        attempts += 1;
        httpClient
          .checkProviders()
          .then((checked) => {
            applyProviderChecks(checked.providers);
            const cc = checked.providers.find((p) => p.provider === "claude-code");
            if (cc?.configured) {
              stopOAuthPolling();
              setLoggingInClaude(false);
              setNotice(
                `Claude Pro/Max OAuth подключён${cc.accountLabel ? ` (${cc.accountLabel})` : ""}! Выберите модели «Claude Sonnet/Opus (Подписка OAuth)» при запуске задачи.`,
              );
            } else if (attempts >= 24) {
              stopOAuthPolling();
              setLoggingInClaude(false);
            }
          })
          .catch(() => {
            if (attempts >= 24) {
              stopOAuthPolling();
              setLoggingInClaude(false);
            }
          });
      }, 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось запустить Claude OAuth");
      setLoggingInClaude(false);
    }
  };

  const handleOpenAiCodexOAuthLogin = async () => {
    setLoggingInCodex(true);
    setError(null);
    setNotice(null);
    stopOAuthPolling();
    try {
      const res = await httpClient.loginOpenAiCodex();
      setNotice(res.message);

      let attempts = 0;
      pollTimerRef.current = setInterval(() => {
        attempts += 1;
        httpClient
          .checkProviders()
          .then((checked) => {
            applyProviderChecks(checked.providers);
            const codex = checked.providers.find((p) => p.provider === "openai-codex");
            if (codex?.configured) {
              stopOAuthPolling();
              setLoggingInCodex(false);
              setNotice(
                `ChatGPT Plus/Pro OAuth подключён${codex.accountLabel ? ` (${codex.accountLabel})` : ""}! Выберите модели «(ChatGPT OAuth)» при запуске задачи.`,
              );
            } else if (attempts >= 30) {
              stopOAuthPolling();
              setLoggingInCodex(false);
            }
          })
          .catch(() => {
            if (attempts >= 30) {
              stopOAuthPolling();
              setLoggingInCodex(false);
            }
          });
      }, 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось запустить ChatGPT OAuth");
      setLoggingInCodex(false);
    }
  };

  const handleGoogleAntigravityOAuthLogin = async () => {
    setLoggingInGoogle(true);
    setError(null);
    setNotice(null);
    stopOAuthPolling();
    try {
      const res = await httpClient.loginGoogleAntigravity();
      setNotice(res.message);

      let attempts = 0;
      pollTimerRef.current = setInterval(() => {
        attempts += 1;
        httpClient
          .checkProviders()
          .then((checked) => {
            applyProviderChecks(checked.providers);
            const agy = checked.providers.find((p) => p.provider === "google-antigravity");
            const stillWaiting = agy?.message.includes("Ожидание") ?? false;
            if (agy?.configured && !stillWaiting) {
              stopOAuthPolling();
              setLoggingInGoogle(false);
              setNotice(
                `Google AI Pro OAuth подключён${agy.accountLabel ? ` (${agy.accountLabel})` : ""}! Модели Gemini 4 Neon/Carbon/Hydrogen готовы к работе.`,
              );
            } else if (attempts >= 48) {
              stopOAuthPolling();
              setLoggingInGoogle(false);
            }
          })
          .catch(() => {
            if (attempts >= 48) {
              stopOAuthPolling();
              setLoggingInGoogle(false);
            }
          });
      }, 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось запустить Google OAuth");
      setLoggingInGoogle(false);
    }
  };

  const handleUpdateRoleEffort = (role: AgentRole, effort: ReasoningEffort) => {
    if (!settings) return;
    const next: RoleEffortMap = { ...settings.role_efforts, [role]: effort };
    setSettings({ ...settings, role_efforts: next });
  };

  const handleUpdateRoleTemperature = (role: AgentRole, temperature: number) => {
    if (!settings) return;
    const clamped = Math.round(Math.max(0, Math.min(1.5, temperature)) * 10) / 10;
    const next = { ...(settings.role_temperatures ?? {}), [role]: clamped };
    setSettings({ ...settings, role_temperatures: next });
  };

  /** Applies a character-select pick (model + effort + temperature) for a role default in one update. */
  const handleUpdateRoleLoadout = (
    role: AgentRole,
    next: { modelId: string; effort?: ReasoningEffort; temperature?: number },
  ) => {
    if (!settings) return;
    const roleDefaults: RoleModelMap = { ...settings.role_defaults };
    if (next.modelId) {
      roleDefaults[role] = next.modelId;
    } else {
      delete roleDefaults[role];
    }
    const roleEfforts: RoleEffortMap = next.effort
      ? { ...settings.role_efforts, [role]: next.effort }
      : settings.role_efforts;
    const roleTemperatures =
      typeof next.temperature === "number"
        ? {
            ...(settings.role_temperatures ?? {}),
            [role]: Math.round(Math.max(0, Math.min(1.5, next.temperature)) * 10) / 10,
          }
        : settings.role_temperatures;
    setSettings({
      ...settings,
      role_defaults: roleDefaults,
      role_efforts: roleEfforts,
      role_temperatures: roleTemperatures,
    });
  };

  /** Applies a character-select pick (model + effort) for a preset role in one update. */
  const handleUpdatePresetLoadout = (
    presetIdx: number,
    role: AgentRole,
    next: { modelId: string; effort?: ReasoningEffort },
  ) => {
    if (!settings) return;
    const nextPresets: ModelPreset[] = settings.model_presets.map((p, idx) => {
      if (idx !== presetIdx) return p;
      const roles: RoleModelMap = { ...p.roles };
      if (next.modelId) {
        roles[role] = next.modelId;
      } else {
        delete roles[role];
      }
      if (!next.effort) return { ...p, roles };
      const efforts: RoleEffortMap = { ...(p.efforts ?? {}), [role]: next.effort };
      return { ...p, roles, efforts };
    });
    setSettings({ ...settings, model_presets: nextPresets });
  };

  const handleUpdatePresetEffort = (presetIdx: number, role: AgentRole, effort: ReasoningEffort) => {
    if (!settings) return;
    const nextPresets: ModelPreset[] = settings.model_presets.map((p, idx) => {
      if (idx !== presetIdx) return p;
      const efforts: RoleEffortMap = { ...(p.efforts ?? {}), [role]: effort };
      return { ...p, efforts };
    });
    setSettings({ ...settings, model_presets: nextPresets });
  };

  const handleAddRepo = async () => {
    if (!settings) return;
    if (!newRepo.name.trim() || !newRepo.path.trim()) {
      setError("Укажите название и абсолютный путь к локальному репозиторию.");
      return;
    }
    const entry: RepoEntry = {
      id: crypto.randomUUID(),
      name: newRepo.name.trim(),
      path: newRepo.path.trim(),
      defaultBranch: newRepo.defaultBranch.trim() || undefined,
    };
    await saveSettingsPatch({ repos: [...settings.repos, entry] }, `Репозиторий «${entry.name}» сохранён.`);
    setNewRepo({ name: "", path: "", defaultBranch: "main" });
  };

  const handleDeleteRepo = async (id: string) => {
    if (!settings) return;
    await saveSettingsPatch({ repos: settings.repos.filter((r) => r.id !== id) }, "Репозиторий удалён из списка.");
  };

  const handlePickRepoDirectory = async () => {
    setPickingRepoDir(true);
    setError(null);
    try {
      const res = await httpClient.pickDirectory();
      if (res.unsupported) {
        setShowRepoDirBrowser(true);
        return;
      }
      if (!res.cancelled && res.path) {
        setNewRepo((prev) => ({
          ...prev,
          path: res.path!,
          name: prev.name.trim() || res.name || res.path!.split("/").filter(Boolean).at(-1) || "",
        }));
      }
    } catch {
      setShowRepoDirBrowser(true);
    } finally {
      setPickingRepoDir(false);
    }
  };

  const handleLimitChange = (field: keyof LimitsConfig, value: string) => {
    if (!settings) return;
    const rawNum = Number(value);
    const num =
      field === "maxBudgetUsd"
        ? Math.max(0.05, Number.isFinite(rawNum) && rawNum > 0 ? rawNum : 0.05)
        : Math.max(1, Number.isFinite(rawNum) && rawNum >= 1 ? Math.floor(rawNum) : 1);
    setSettings({
      ...settings,
      limits: {
        ...settings.limits,
        [field]: num,
      },
    });
  };

  const handleToggleNullableLimit = (
    field: "maxSteps" | "maxOutputTokens" | "maxBudgetUsd",
    unlimited: boolean,
    fallbackValue: number,
  ) => {
    if (!settings) return;
    setSettings({
      ...settings,
      limits: {
        ...settings.limits,
        [field]: unlimited ? null : fallbackValue,
      },
    });
  };

  const handleSaveInstruction = async () => {
    if (!docId) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await httpClient.saveInstruction(docType, docId, docRaw);
      const refreshed = await httpClient.getInstructions();
      setInstructions(refreshed);
      setNotice(`Файл ${docType}/${docId}.md сохранён и провалидирован.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка валидации или сохранения .md");
    } finally {
      setSaving(false);
    }
  };

  const handleCreateNewSkill = () => {
    const slug = newSkillId
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-");
    if (!slug) {
      setError("Укажите id нового скилла (латиница/дефисы, например react-patterns).");
      return;
    }
    setError(null);
    setDocType("skills");
    setDocId(slug);
    setDocRaw(
      `---\nid: ${slug}\ndescription: Краткое описание скилла в 1 строку.\n---\n\n# ${slug}\n\n- Правило 1\n- Правило 2\n`,
    );
    setNewSkillId("");
  };

  return {
    section,
    setSection,
    settings,
    providers,
    providerChecks,
    checkingProviders,
    modelChecks,
    checkingModels,
    loggingInClaude,
    loggingInCodex,
    loggingInGoogle,
    instructions,
    docType,
    docId,
    docRaw,
    setDocRaw,
    newSkillId,
    setNewSkillId,
    newRepo,
    setNewRepo,
    pickingRepoDir,
    showRepoDirBrowser,
    setShowRepoDirBrowser,
    saving,
    notice,
    error,
    catalog: settings?.model_catalog ?? [],
    loadInstructionDoc,
    saveSettingsPatch,
    handleCheckProviders,
    handleCheckModels,
    handleClaudeOAuthLogin,
    handleOpenAiCodexOAuthLogin,
    handleGoogleAntigravityOAuthLogin,
    handleUpdateRoleEffort,
    handleUpdateRoleTemperature,
    handleUpdatePresetEffort,
    handleUpdateRoleLoadout,
    handleUpdatePresetLoadout,
    handleAddRepo,
    handleDeleteRepo,
    handlePickRepoDirectory,
    handleLimitChange,
    handleToggleNullableLimit,
    handleSaveInstruction,
    handleCreateNewSkill,
  };
}
