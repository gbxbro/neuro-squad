import {
	CheckCircle2,
	ExternalLink,
	FileCode,
	FolderGit2,
	FolderOpen,
	FolderSearch,
	KeyRound,
	LogIn,
	Plus,
	RefreshCw,
	Save,
	Settings,
	Sliders,
	Trash2,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AgentRole } from "../../../core/modes";
import type {
	LimitsConfig,
	ModelCatalogEntry,
	ModelPreset,
	ProviderId,
	ProviderStatus,
	ReasoningEffort,
	RepoEntry,
	RoleEffortMap,
	RoleModelMap,
} from "../../../core/types";
import {
	api,
	EFFORT_OPTIONS,
	type InstructionsListResponse,
	type ModelCheckResult,
	type ProviderCheckEntry,
	type SettingsResponse,
} from "../api/client";
import { DirectoryPickerModal } from "../components/DirectoryPickerModal";

const ROLES: readonly AgentRole[] = ["scout", "researcher", "planner", "coder", "reviewer"];
const PROVIDERS: readonly ProviderId[] = ["claude-code", "openai-codex", "anthropic", "openai", "google", "openai-compatible"];

const PROVIDER_META: Record<
	ProviderId,
	{ label: string; envVar: string; keyUrl?: string; keyLabel?: string; hint: string }
> = {
	"claude-code": {
		label: "Claude Pro/Max (OAuth)",
		envVar: "CLAUDE_CLI_PATH (опционально)",
		hint:
			"Подписка Claude Pro/Max ($20/мес) через официальный Claude Code OAuth — как в Zed. Без API-ключа и доп. оплаты.",
	},
	"openai-codex": {
		label: "ChatGPT Plus/Pro (OAuth)",
		envVar: "CODEX_AUTH_PATH",
		hint: "Твоя подписка ChatGPT Plus/Pro через OAuth (~/.codex/auth.json, как в Zed) — GPT-6 Luna/Terra/Sol/Astra без доп. API-кредитов",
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

type SettingsSection = "providers" | "models" | "repos" | "limits" | "instructions";

export function SettingsPage() {
	const [section, setSection] = useState<SettingsSection>("providers");
	const [settings, setSettings] = useState<SettingsResponse | null>(null);
	const [providers, setProviders] = useState<ProviderStatus[]>([]);
	const [providerChecks, setProviderChecks] = useState<Record<string, ProviderCheckEntry>>({});
	const [checkingProviders, setCheckingProviders] = useState(false);
	const [modelChecks, setModelChecks] = useState<ModelCheckResult[] | null>(null);
	const [checkingModels, setCheckingModels] = useState(false);
	const [loggingInClaude, setLoggingInClaude] = useState(false);
	const [loggingInCodex, setLoggingInCodex] = useState(false);
	const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

	const [instructions, setInstructions] = useState<InstructionsListResponse | null>(null);
	const [docType, setDocType] = useState<"agents" | "skills">("agents");
	const [docId, setDocId] = useState<string>("");
	const [docRaw, setDocRaw] = useState<string>("");
	const [newSkillId, setNewSkillId] = useState<string>("");

	const [newModel, setNewModel] = useState<{
		provider: ProviderId;
		model: string;
		label: string;
		inputCostPer1M: string;
		outputCostPer1M: string;
	}>({
		provider: "claude-code",
		model: "",
		label: "",
		inputCostPer1M: "0",
		outputCostPer1M: "0",
	});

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
			const [s, p, inst] = await Promise.all([api.getSettings(), api.getProviderStatuses(), api.getInstructions()]);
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
			const doc = await api.getInstruction(type, id);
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
			const updated = await api.updateSettings(patch);
			setSettings(updated);
			setNotice(successMsg);
		} catch (err) {
			setError(err instanceof Error ? err.message : "Ошибка сохранения настроек");
		} finally {
			setSaving(false);
		}
	};

	const handleCheckProviders = async () => {
		setCheckingProviders(true);
		setError(null);
		setNotice(null);
		try {
			const res = await api.checkProviders();
			setProviders(res.providers);
			const map: Record<string, ProviderCheckEntry> = {};
			for (const entry of res.providers) {
				map[entry.provider] = entry;
			}
			setProviderChecks(map);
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
			const [provRes, modRes] = await Promise.all([api.checkProviders(), api.checkModels()]);
			setProviders(provRes.providers);
			const map: Record<string, ProviderCheckEntry> = {};
			for (const entry of provRes.providers) {
				map[entry.provider] = entry;
			}
			setProviderChecks(map);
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
			const res = await api.loginClaudeCode();
			setNotice(res.message);

			let attempts = 0;
			pollTimerRef.current = setInterval(() => {
				attempts += 1;
				api
					.checkProviders()
					.then((checked) => {
						setProviders(checked.providers);
						const map: Record<string, ProviderCheckEntry> = {};
						for (const entry of checked.providers) {
							map[entry.provider] = entry;
						}
						setProviderChecks(map);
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
			const res = await api.loginOpenAiCodex();
			setNotice(res.message);

			let attempts = 0;
			pollTimerRef.current = setInterval(() => {
				attempts += 1;
				api
					.checkProviders()
					.then((checked) => {
						setProviders(checked.providers);
						const map: Record<string, ProviderCheckEntry> = {};
						for (const entry of checked.providers) {
							map[entry.provider] = entry;
						}
						setProviderChecks(map);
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

	const handleAddModel = async () => {
		if (!settings) return;
		if (!newModel.model.trim() || !newModel.label.trim()) {
			setError("Укажите идентификатор модели и отображаемое имя.");
			return;
		}
		const id = `${newModel.provider}/${newModel.model.trim()}`;
		const entry: ModelCatalogEntry = {
			id,
			provider: newModel.provider,
			model: newModel.model.trim(),
			label: newModel.label.trim(),
			inputCostPer1M: Math.max(0, Number(newModel.inputCostPer1M) || 0),
			outputCostPer1M: Math.max(0, Number(newModel.outputCostPer1M) || 0),
		};
		const nextCatalog = [...settings.model_catalog.filter((m) => m.id !== id), entry];
		await saveSettingsPatch({ model_catalog: nextCatalog }, `Модель ${id} добавлена в каталог.`);
		setNewModel({ ...newModel, model: "", label: "" });
	};

	const handleDeleteModel = async (id: string) => {
		if (!settings) return;
		const nextCatalog = settings.model_catalog.filter((m) => m.id !== id);
		await saveSettingsPatch({ model_catalog: nextCatalog }, `Модель ${id} удалена из каталога.`);
	};

	const handleUpdateRoleDefault = (role: AgentRole, modelId: string) => {
		if (!settings) return;
		const next: RoleModelMap = { ...settings.role_defaults };
		if (modelId) {
			next[role] = modelId;
		} else {
			delete next[role];
		}
		setSettings({ ...settings, role_defaults: next });
	};

	const handleUpdateRoleEffort = (role: AgentRole, effort: ReasoningEffort) => {
		if (!settings) return;
		const next: RoleEffortMap = { ...settings.role_efforts, [role]: effort };
		setSettings({ ...settings, role_efforts: next });
	};

	const handleUpdatePresetRole = (presetIdx: number, role: AgentRole, modelId: string) => {
		if (!settings) return;
		const nextPresets: ModelPreset[] = settings.model_presets.map((p, idx) => {
			if (idx !== presetIdx) return p;
			const roles: RoleModelMap = { ...p.roles };
			if (modelId) {
				roles[role] = modelId;
			} else {
				delete roles[role];
			}
			return { ...p, roles };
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
			const res = await api.pickDirectory();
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
			await api.saveInstruction(docType, docId, docRaw);
			const refreshed = await api.getInstructions();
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

	const catalog = settings?.model_catalog ?? [];

	return (
		<div className="page-scroll">
			<div className="page-header">
				<div>
					<div style={{ display: "flex", alignItems: "center", gap: 10 }}>
						<Settings size={20} color="#818cf8" />
						<h1 style={{ margin: 0, fontSize: 20 }}>Настройки оркестратора</h1>
					</div>
					<div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 4 }}>
						Подписка Claude Pro/Max работает через официальный OAuth (как в Zed); API-ключи читаются только из `.env`; промпты
						и скиллы — в Git (`agents/*.md`, `skills/*.md`).
					</div>
				</div>
			</div>

			<div className="settings-tabs">
				<button
					type="button"
					className={`btn btn-sm ${section === "providers" ? "btn-primary" : ""}`}
					onClick={() => setSection("providers")}
				>
					<KeyRound size={13} />
					Провайдеры и OAuth
				</button>
				<button
					type="button"
					className={`btn btn-sm ${section === "models" ? "btn-primary" : ""}`}
					onClick={() => setSection("models")}
				>
					<Sliders size={13} />
					Модели и пресеты
				</button>
				<button
					type="button"
					className={`btn btn-sm ${section === "repos" ? "btn-primary" : ""}`}
					onClick={() => setSection("repos")}
				>
					<FolderGit2 size={13} />
					Репозитории
				</button>
				<button
					type="button"
					className={`btn btn-sm ${section === "limits" ? "btn-primary" : ""}`}
					onClick={() => setSection("limits")}
				>
					<Settings size={13} />
					Лимиты и TTL
				</button>
				<button
					type="button"
					className={`btn btn-sm ${section === "instructions" ? "btn-primary" : ""}`}
					onClick={() => setSection("instructions")}
				>
					<FileCode size={13} />
					Редактор agents/ и skills/
				</button>
			</div>

			{error && <div className="error-banner">{error}</div>}
			{notice && (
				<div className="success-banner">
					<CheckCircle2 size={14} />
					<span>{notice}</span>
				</div>
			)}

			{/* 1. Providers & OAuth */}
			{section === "providers" && (
				<div className="chart-card" style={{ gap: 14 }}>
					<div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
						<div>
							<div className="chart-title">Провайдеры (OAuth и .env)</div>
							<div className="chart-subtitle">
								Токены и секреты никогда не сохраняются в SQLite и не передаются во фронтенд. После правки `.env` перезапустите
								сервер.
							</div>
						</div>
						<div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
							<button
								type="button"
								className="btn btn-sm"
								disabled={checkingProviders || checkingModels}
								onClick={() => void handleCheckProviders()}
							>
								<RefreshCw size={13} />
								{checkingProviders ? "Обновление..." : "Обновить ключи"}
							</button>
							<button
								type="button"
								className="btn btn-primary btn-sm"
								disabled={checkingModels}
								onClick={() => void handleCheckModels()}
								title="Отправить реальный тестовый запрос ко всем моделям каталога"
							>
								<RefreshCw size={13} />
								{checkingModels ? "Проверка моделей..." : "Проверить все модели"}
							</button>
						</div>
					</div>

					<div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 10 }}>
						{providers.map((p) => {
							const check = providerChecks[p.provider];
							const meta = PROVIDER_META[p.provider];
							const isClaudeCode = p.provider === "claude-code";
							const isOpenAiCodex = p.provider === "openai-codex";
							const isOAuthProvider = isClaudeCode || isOpenAiCodex;

							return (
								<div
									key={p.provider}
									className="stream-card"
									style={{
										padding: 14,
										display: "flex",
										flexDirection: "column",
										gap: 6,
										borderColor: isOAuthProvider ? "rgba(99, 102, 241, 0.45)" : undefined,
									}}
								>
									<div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
										<div style={{ display: "flex", alignItems: "center", gap: 8 }}>
											<strong className="mono">{meta.label}</strong>
											{isClaudeCode && p.baseUrl && (
												<span className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
													· {p.baseUrl}
												</span>
											)}
										</div>
										<span className={`badge ${p.configured ? "badge-ready" : "badge-stopped"}`}>
											{p.configured ? "Подключён" : isOAuthProvider ? "Нужен вход" : "Не задан"}
										</span>
									</div>

									{isClaudeCode ? (
										<div className="mono" style={{ fontSize: 12, color: "var(--text-secondary)" }}>
											{p.configured
												? `OAuth активен: ${p.accountLabel ?? "Claude Pro/Max"}`
												: p.baseUrl
													? "Официальный CLI найден — войдите через браузер один раз"
													: "CLI не найден — установите @anthropic-ai/claude-code или укажите CLAUDE_CLI_PATH"}
										</div>
									) : isOpenAiCodex ? (
										<div className="mono" style={{ fontSize: 12, color: "var(--text-secondary)" }}>
											{p.configured
												? `OAuth активен: ${p.accountLabel ?? "ChatGPT Plus/Pro"}`
												: "Нажмите кнопку ниже — откроется вход OpenAI в браузере (сохраняется в ~/.codex/auth.json)"}
										</div>
									) : (
										<div className="mono" style={{ fontSize: 12, color: "var(--text-secondary)" }}>
											{p.maskedKey ?? p.baseUrl ?? `Задайте ${meta.envVar} в .env`}
										</div>
									)}

									<div style={{ fontSize: 11, color: "var(--text-muted)" }}>{meta.hint}</div>

									{isClaudeCode ? (
										<div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4 }}>
											<button
												type="button"
												className={`btn btn-sm ${p.configured ? "" : "btn-primary"}`}
												disabled={loggingInClaude || !p.baseUrl}
												onClick={() => void handleClaudeOAuthLogin()}
											>
												<LogIn size={13} />
												{loggingInClaude
													? "Ожидание входа в браузере..."
													: p.configured
														? "Переавторизоваться через OAuth"
														: "Войти через Claude OAuth"}
											</button>
										</div>
									) : isOpenAiCodex ? (
										<div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4 }}>
											<button
												type="button"
												className={`btn btn-sm ${p.configured ? "" : "btn-primary"}`}
												disabled={loggingInCodex}
												onClick={() => void handleOpenAiCodexOAuthLogin()}
											>
												<LogIn size={13} />
												{loggingInCodex
													? "Ожидание входа в браузере..."
													: p.configured
														? "Переавторизоваться через OAuth"
														: "Войти через ChatGPT OAuth"}
											</button>
										</div>
									) : (
										meta.keyUrl && (
											<a
												href={meta.keyUrl}
												target="_blank"
												rel="noreferrer"
												style={{
													display: "inline-flex",
													alignItems: "center",
													gap: 5,
													fontSize: 12,
													color: "#818cf8",
													textDecoration: "none",
													marginTop: 2,
												}}
											>
												<ExternalLink size={12} />
												<span>Получить ключ: {meta.keyLabel}</span>
											</a>
										)
									)}
									{check && <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{check.message}</div>}
								</div>
							);
						})}
					</div>

					{modelChecks && (
						<div style={{ marginTop: 8 }}>
							<div className="chart-title" style={{ marginBottom: 8 }}>
								Результаты реальной проверки моделей ({modelChecks.filter((m) => m.ok).length} / {modelChecks.length} работают)
							</div>
							<table className="data-table">
								<thead>
									<tr>
										<th>Модель</th>
										<th>Статус</th>
										<th>Ответ API / подробности</th>
										<th style={{ textAlign: "right" }}>Время</th>
									</tr>
								</thead>
								<tbody>
									{modelChecks.map((m) => {
										const badgeClass = m.ok
											? "badge-ready"
											: m.status === "not_configured"
												? "badge-stopped"
												: m.status === "high_demand" || m.status === "rate_limit" || m.status === "network"
													? "badge-hitl"
													: "badge-failed";
										return (
											<tr key={m.modelId}>
												<td>
													<div style={{ fontWeight: 500 }}>{m.label}</div>
													<div className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
														{m.modelId}
													</div>
												</td>
												<td style={{ whiteSpace: "nowrap" }}>
													<span className={`badge ${badgeClass}`}>
														{m.ok ? "Работает" : m.title}
													</span>
												</td>
												<td style={{ fontSize: 12, color: "var(--text-secondary)", maxWidth: 420 }}>
													{m.httpStatus && !m.ok && (
														<span className="mono" style={{ marginRight: 6, color: "var(--text-primary)" }}>
															HTTP {m.httpStatus}
														</span>
													)}
													{m.detail || "—"}
												</td>
												<td className="mono" style={{ textAlign: "right", fontSize: 11, whiteSpace: "nowrap" }}>
													{m.latencyMs > 0 ? `${m.latencyMs}ms` : "—"}
												</td>
											</tr>
										);
									})}
								</tbody>
							</table>
						</div>
					)}
				</div>
			)}

			{/* 2. Model Catalog, Role Matrix, Presets */}
			{section === "models" && settings && (
				<div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
					<div className="chart-card">
						<div className="chart-title">Каталог моделей и тарифы ($ / 1M токенов)</div>
						<table className="data-table">
							<thead>
								<tr>
									<th>ID</th>
									<th>Название</th>
									<th>Input / 1M</th>
									<th>Output / 1M</th>
									<th />
								</tr>
							</thead>
							<tbody>
								{catalog.map((m) => (
									<tr key={m.id}>
										<td className="mono">{m.id}</td>
										<td>{m.label}</td>
										<td className="mono">${m.inputCostPer1M}</td>
										<td className="mono">${m.outputCostPer1M}</td>
										<td style={{ textAlign: "right" }}>
											<button
												type="button"
												className="btn btn-danger btn-sm"
												onClick={() => void handleDeleteModel(m.id)}
												title="Удалить модель"
											>
												<Trash2 size={12} />
											</button>
										</td>
									</tr>
								))}
							</tbody>
						</table>

						<div className="inline-add-grid">
							<select
								className="select"
								value={newModel.provider}
								onChange={(e) => setNewModel({ ...newModel, provider: e.target.value as ProviderId })}
							>
								{PROVIDERS.map((p) => (
									<option key={p} value={p}>
										{p}
									</option>
								))}
							</select>
							<input
								className="input mono"
								placeholder="model-name"
								value={newModel.model}
								onChange={(e) => setNewModel({ ...newModel, model: e.target.value })}
							/>
							<input
								className="input"
								placeholder="Отображаемое имя"
								value={newModel.label}
								onChange={(e) => setNewModel({ ...newModel, label: e.target.value })}
							/>
							<input
								className="input mono"
								type="number"
								step="0.01"
								placeholder="In $/1M"
								value={newModel.inputCostPer1M}
								onChange={(e) => setNewModel({ ...newModel, inputCostPer1M: e.target.value })}
							/>
							<input
								className="input mono"
								type="number"
								step="0.01"
								placeholder="Out $/1M"
								value={newModel.outputCostPer1M}
								onChange={(e) => setNewModel({ ...newModel, outputCostPer1M: e.target.value })}
							/>
							<button type="button" className="btn btn-primary btn-sm" disabled={saving} onClick={() => void handleAddModel()}>
								<Plus size={13} />
								Добавить
							</button>
						</div>
					</div>

					<div className="chart-card">
						<div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
							<div>
								<div className="chart-title">Матрица дефолтных моделей и пресеты</div>
								<div className="chart-subtitle">Уровень приоритета 2 (перекрывает `defaultModel` из `agents/*.md`)</div>
							</div>
							<button
								type="button"
								className="btn btn-primary btn-sm"
								disabled={saving}
								onClick={() =>
									void saveSettingsPatch(
										{
											role_defaults: settings.role_defaults,
											role_efforts: settings.role_efforts,
											model_presets: settings.model_presets,
										},
										"Матрица моделей и пресеты сохранены.",
									)
								}
							>
								<Save size={13} />
								Сохранить матрицу
							</button>
						</div>

						<table className="data-table">
							<thead>
								<tr>
									<th>Роль</th>
									<th>По умолчанию (`role_defaults`)</th>
									{settings.model_presets.map((p) => (
										<th key={p.id}>{p.label}</th>
									))}
								</tr>
							</thead>
							<tbody>
								{ROLES.map((role) => {
									const agentDefaultId = instructions?.agents.find((a) => a.id === role)?.defaultModel;
									const agentDefaultLabel =
										catalog.find((m) => m.id === agentDefaultId)?.label ?? agentDefaultId ?? `agents/${role}.md`;
									return (
										<tr key={role}>
											<td className="mono" style={{ fontWeight: 600 }}>
												{role}
											</td>
											<td>
												<div className="matrix-cell-stack">
													<select
														className="select select-compact"
														value={settings.role_defaults[role] ?? ""}
														onChange={(e) => handleUpdateRoleDefault(role, e.target.value)}
													>
														<option value="">По файлу: {agentDefaultLabel}</option>
														{catalog.map((m) => (
															<option key={m.id} value={m.id}>
																{m.label}
															</option>
														))}
													</select>
													<select
														className="select select-compact mono"
														aria-label={`Effort по умолчанию для ${role}`}
														value={settings.role_efforts[role] ?? "medium"}
														onChange={(e) => handleUpdateRoleEffort(role, e.target.value as ReasoningEffort)}
													>
														{EFFORT_OPTIONS.map((opt) => (
															<option key={opt.id} value={opt.id}>
																Effort: {opt.label}
															</option>
														))}
													</select>
												</div>
											</td>
											{settings.model_presets.map((preset, pIdx) => (
												<td key={preset.id}>
													<div className="matrix-cell-stack">
														<select
															className="select select-compact"
															value={preset.roles[role] ?? ""}
															onChange={(e) => handleUpdatePresetRole(pIdx, role, e.target.value)}
														>
															{!preset.roles[role] && <option value="">—</option>}
															{catalog.map((m) => (
																<option key={m.id} value={m.id}>
																	{m.label}
																</option>
															))}
														</select>
														<select
															className="select select-compact mono"
															aria-label={`Effort для ${role} в пресете ${preset.label}`}
															value={preset.efforts?.[role] ?? settings.role_efforts[role] ?? "medium"}
															onChange={(e) => handleUpdatePresetEffort(pIdx, role, e.target.value as ReasoningEffort)}
														>
															{EFFORT_OPTIONS.map((opt) => (
																<option key={opt.id} value={opt.id}>
																	Effort: {opt.label}
																</option>
															))}
														</select>
													</div>
												</td>
											))}
										</tr>
									);
								})}
							</tbody>
						</table>
					</div>
				</div>
			)}

			{/* 3. Local Repos */}
			{section === "repos" && settings && (
				<div className="chart-card" style={{ gap: 14 }}>
					<div>
						<div className="chart-title">Локальные фронтенд-репозитории</div>
						<div className="chart-subtitle">
							Сохранённые проекты отображаются в выпадающем списке при запуске новой задачи.
						</div>
					</div>

					{settings.repos.length === 0 ? (
						<div style={{ fontSize: 13, color: "var(--text-muted)" }}>Список репозиториев пока пуст.</div>
					) : (
						<table className="data-table">
							<thead>
								<tr>
									<th>Название</th>
									<th>Локальный путь</th>
									<th>Ветка</th>
									<th />
								</tr>
							</thead>
							<tbody>
								{settings.repos.map((r) => (
									<tr key={r.id}>
										<td>
											<strong>{r.name}</strong>
										</td>
										<td className="mono">{r.path}</td>
										<td className="mono">{r.defaultBranch ?? "HEAD"}</td>
										<td style={{ textAlign: "right" }}>
											<button type="button" className="btn btn-danger btn-sm" onClick={() => void handleDeleteRepo(r.id)}>
												<Trash2 size={12} />
											</button>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					)}

					<div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
						<div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
							<button
								type="button"
								className="btn btn-sm"
								disabled={pickingRepoDir}
								onClick={() => void handlePickRepoDirectory()}
							>
								<FolderOpen size={13} />
								{pickingRepoDir ? "Выбор папки..." : "Выбрать папку (Finder)"}
							</button>
							<button type="button" className="btn btn-sm" onClick={() => setShowRepoDirBrowser(true)}>
								<FolderSearch size={13} />
								Обзор папок
							</button>
							<span style={{ fontSize: 11, color: "var(--text-muted)" }}>
								Название и путь подставятся автоматически
							</span>
						</div>

						<div
							style={{
								display: "grid",
								gridTemplateColumns: "1fr 2fr 120px auto",
								gap: 8,
								alignItems: "center",
							}}
						>
							<input
								className="input"
								placeholder="Название (напр. Web App)"
								value={newRepo.name}
								onChange={(e) => setNewRepo({ ...newRepo, name: e.target.value })}
							/>
							<input
								className="input mono"
								placeholder="Выберите папку кнопкой выше или введите путь"
								value={newRepo.path}
								onChange={(e) => setNewRepo({ ...newRepo, path: e.target.value })}
							/>
							<input
								className="input mono"
								placeholder="main"
								value={newRepo.defaultBranch}
								onChange={(e) => setNewRepo({ ...newRepo, defaultBranch: e.target.value })}
							/>
							<button type="button" className="btn btn-primary btn-sm" disabled={saving} onClick={() => void handleAddRepo()}>
								<Plus size={13} />
								Добавить
							</button>
						</div>
					</div>
				</div>
			)}

			{/* 4. Limits & TTL */}
			{section === "limits" && settings && (
				<div className="chart-card" style={{ maxWidth: 740, gap: 14 }}>
					<div>
						<div className="chart-title">Лимиты выполнения по умолчанию и TTL очистки</div>
						<div className="chart-subtitle">
							Эти значения подставляются в новые задачи (их можно переопределить при запуске каждой задачи).
						</div>
					</div>

					<div className="limits-grid">
						<div className="limit-control-card">
							<div className="limit-control-top">
								<label className="field-label" htmlFor="lim-steps">
									Макс. шагов агента (`maxSteps`)
								</label>
								<label className="unlimited-toggle">
									<input
										type="checkbox"
										checked={settings.limits.maxSteps === null}
										onChange={(e) => handleToggleNullableLimit("maxSteps", e.target.checked, 25)}
									/>
									<span>Безлимит</span>
								</label>
							</div>
							<input
								id="lim-steps"
								type="number"
								min={1}
								disabled={settings.limits.maxSteps === null}
								className="input mono"
								value={settings.limits.maxSteps ?? ""}
								placeholder={settings.limits.maxSteps === null ? "∞ Без ограничений" : "25"}
								onChange={(e) => handleLimitChange("maxSteps", e.target.value)}
							/>
						</div>

						<div className="limit-control-card">
							<div className="limit-control-top">
								<label className="field-label" htmlFor="lim-tokens">
									Макс. токенов ответа (`maxOutputTokens`)
								</label>
								<label className="unlimited-toggle">
									<input
										type="checkbox"
										checked={settings.limits.maxOutputTokens === null}
										onChange={(e) => handleToggleNullableLimit("maxOutputTokens", e.target.checked, 16384)}
									/>
									<span>Авто / ∞</span>
								</label>
							</div>
							<input
								id="lim-tokens"
								type="number"
								min={256}
								step={1024}
								disabled={settings.limits.maxOutputTokens === null}
								className="input mono"
								value={settings.limits.maxOutputTokens ?? ""}
								placeholder={settings.limits.maxOutputTokens === null ? "По умолчанию модели" : "16384"}
								onChange={(e) => handleLimitChange("maxOutputTokens", e.target.value)}
							/>
						</div>

						<div className="limit-control-card">
							<div className="limit-control-top">
								<label className="field-label" htmlFor="lim-budget">
									Бюджет на задачу, $ (`maxBudgetUsd`)
								</label>
								<label className="unlimited-toggle">
									<input
										type="checkbox"
										checked={settings.limits.maxBudgetUsd === null}
										onChange={(e) => handleToggleNullableLimit("maxBudgetUsd", e.target.checked, 5)}
									/>
									<span>Безлимит</span>
								</label>
							</div>
							<input
								id="lim-budget"
								type="number"
								min={0.05}
								step={0.5}
								disabled={settings.limits.maxBudgetUsd === null}
								className="input mono"
								value={settings.limits.maxBudgetUsd ?? ""}
								placeholder={settings.limits.maxBudgetUsd === null ? "∞ Без ограничений" : "5.00"}
								onChange={(e) => handleLimitChange("maxBudgetUsd", e.target.value)}
							/>
						</div>

						<div className="limit-control-card">
							<div className="limit-control-top">
								<label className="field-label" htmlFor="lim-gate">
									Попыток Quality Gate (`maxGateRetries`)
								</label>
							</div>
							<input
								id="lim-gate"
								type="number"
								min={1}
								className="input mono"
								value={settings.limits.maxGateRetries}
								onChange={(e) => handleLimitChange("maxGateRetries", e.target.value)}
							/>
						</div>

						<div className="limit-control-card">
							<div className="limit-control-top">
								<label className="field-label" htmlFor="lim-review">
									Кругов ревью (`maxReviewRounds`)
								</label>
							</div>
							<input
								id="lim-review"
								type="number"
								min={1}
								className="input mono"
								value={settings.limits.maxReviewRounds}
								onChange={(e) => handleLimitChange("maxReviewRounds", e.target.value)}
							/>
						</div>

						<div className="limit-control-card">
							<div className="limit-control-top">
								<label className="field-label" htmlFor="lim-conc">
									Семафор гейтов (`maxConcurrentGates`)
								</label>
							</div>
							<input
								id="lim-conc"
								type="number"
								min={1}
								className="input mono"
								value={settings.limits.maxConcurrentGates}
								onChange={(e) => handleLimitChange("maxConcurrentGates", e.target.value)}
							/>
						</div>

						<div className="limit-control-card">
							<div className="limit-control-top">
								<label className="field-label" htmlFor="lim-ttl">
									TTL очистки `.runs/` в днях (`traceTtlDays`)
								</label>
							</div>
							<input
								id="lim-ttl"
								type="number"
								min={1}
								className="input mono"
								value={settings.limits.traceTtlDays}
								onChange={(e) => handleLimitChange("traceTtlDays", e.target.value)}
							/>
						</div>
					</div>

					<div style={{ display: "flex", justifyContent: "flex-end" }}>
						<button
							type="button"
							className="btn btn-primary btn-sm"
							disabled={saving}
							onClick={() => void saveSettingsPatch({ limits: settings.limits }, "Лимиты сохранены.")}
						>
							<Save size={13} />
							Сохранить лимиты
						</button>
					</div>
				</div>
			)}

			{/* 5. Built-in Markdown Editor for agents/*.md & skills/*.md */}
			{section === "instructions" && instructions && (
				<div className="editor-layout">
					<div className="chart-card" style={{ gap: 10 }}>
						<div className="field-label">Агенты (`agents/*.md`)</div>
						<div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
							{instructions.agents.map((a) => (
								<button
									key={a.id}
									type="button"
									className={`btn btn-sm ${docType === "agents" && docId === a.id ? "btn-primary" : ""}`}
									style={{ justifyContent: "flex-start" }}
									onClick={() => void loadInstructionDoc("agents", a.id)}
								>
									<span className="mono">{a.id}.md</span>
								</button>
							))}
						</div>

						<div className="field-label" style={{ marginTop: 8 }}>
							Скиллы (`skills/*.md`)
						</div>
						<div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
							{instructions.skills.map((s) => (
								<button
									key={s.id}
									type="button"
									className={`btn btn-sm ${docType === "skills" && docId === s.id ? "btn-primary" : ""}`}
									style={{ justifyContent: "flex-start" }}
									onClick={() => void loadInstructionDoc("skills", s.id)}
								>
									<span className="mono">{s.id}.md</span>
								</button>
							))}
						</div>

						<div style={{ display: "flex", gap: 6, marginTop: 8 }}>
							<input
								className="input mono"
								placeholder="new-skill-id"
								value={newSkillId}
								onChange={(e) => setNewSkillId(e.target.value)}
							/>
							<button type="button" className="btn btn-sm" title="Создать новый скилл" onClick={handleCreateNewSkill}>
								<Plus size={13} />
							</button>
						</div>
					</div>

					<div className="chart-card" style={{ gap: 10 }}>
						<div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
							<strong className="mono">{docId ? `${docType}/${docId}.md` : "Выберите файл слева"}</strong>
							<button
								type="button"
								className="btn btn-primary btn-sm"
								disabled={!docId || saving}
								onClick={() => void handleSaveInstruction()}
							>
								<Save size={13} />
								{saving ? "Сохранение..." : "Сохранить .md"}
							</button>
						</div>

						<textarea
							className="textarea mono"
							style={{ minHeight: 420 }}
							value={docRaw}
							onChange={(e) => setDocRaw(e.target.value)}
							placeholder="YAML frontmatter + Markdown..."
						/>
					</div>
				</div>
			)}

			<DirectoryPickerModal
				open={showRepoDirBrowser}
				initialPath={newRepo.path || undefined}
				onClose={() => setShowRepoDirBrowser(false)}
				onSelect={(dirPath, dirName) => {
					setNewRepo((prev) => ({
						...prev,
						path: dirPath,
						name: prev.name.trim() || dirName,
					}));
				}}
			/>
		</div>
	);
}
