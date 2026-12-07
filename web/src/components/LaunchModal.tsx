import {
	AlertTriangle,
	AtSign,
	ChevronDown,
	ChevronRight,
	FileText,
	Folder,
	FolderOpen,
	FolderSearch,
	Gauge,
	LogIn,
	Play,
	Sliders,
	X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AgentRole, ModeConfig, ModeId } from "../../../core/modes";
import type {
	ModelPreset,
	PresetName,
	ProviderId,
	ProviderStatus,
	ReasoningEffort,
	RunLimitsOverride,
} from "../../../core/types";
import {
	api,
	EFFORT_OPTIONS,
	type CreateRunPayload,
	type InstructionsListResponse,
	type RepoFileItem,
	type SettingsResponse,
} from "../api/client";
import { DirectoryPickerModal } from "./DirectoryPickerModal";

type SelectedPreset = PresetName | "custom";

interface TaskLimitsState {
	maxStepsUnlimited: boolean;
	maxSteps: string;
	maxTokensUnlimited: boolean;
	maxOutputTokens: string;
	maxBudgetUnlimited: boolean;
	maxBudgetUsd: string;
	maxGateRetries: string;
	maxReviewRounds: string;
}

const ALL_ROLES: readonly { id: AgentRole; label: string; shortLabel: string }[] = [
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

function getFolderName(path: string): string {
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

function findActiveAtMention(text: string, cursor: number): { start: number; end: number; query: string } | null {
	const before = text.slice(0, cursor);
	const match = before.match(/(?:^|[\s(\[{"',;:])@([A-Za-z0-9_./-]*)$/);
	if (!match) return null;
	const query = match[1] ?? "";
	const atPos = cursor - query.length - 1;
	if (atPos < 0 || text[atPos] !== "@") return null;
	return { start: atPos, end: cursor, query };
}

export interface LaunchModalProps {
	open: boolean;
	modes: ModeConfig[];
	onClose: () => void;
	onLaunched: (runId: string) => void;
}

export function LaunchModal({ open, modes, onClose, onLaunched }: LaunchModalProps) {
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

	// @mention autocomplete state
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
	const [roleEfforts, setRoleEfforts] = useState<Record<AgentRole, ReasoningEffort>>({
		...FALLBACK_EFFORTS,
	});
	const [showAllRoles, setShowAllRoles] = useState(false);

	// Per-task limits state (initialized from global settings)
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
			return;
		}
		setError(null);

		Promise.all([api.getSettings(), api.getInstructions(), api.getProviderStatuses()])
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
					const hasAnthropic = prov.providers.some((p) => p.provider === "anthropic" && p.configured);
					const hasGoogle = prov.providers.some((p) => p.provider === "google" && p.configured);
					const hasOpenAI = prov.providers.some((p) => p.provider === "openai" && p.configured);

					if (hasClaudeCode) {
						setSelectedPreset("custom");
						setRoleModels({ ...CLAUDE_CODE_DEFAULT_ROLES });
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

	// Fetch repo files/folders whenever @mention autocomplete is open
	useEffect(() => {
		if (!open || !atAnchor || !effectiveRepoPath) {
			setAtItems([]);
			setAtLoading(false);
			return;
		}
		let cancelled = false;
		setAtLoading(true);
		const timer = window.setTimeout(() => {
			api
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

			// Auto-save newly chosen folder into Settings -> repos so user doesn't pick it twice
			if (settings) {
				const entry = {
					id: crypto.randomUUID(),
					name: dirName?.trim() || getFolderName(clean),
					path: clean,
				};
				try {
					const updated = await api.updateSettings({ repos: [...settings.repos, entry] });
					setSettings(updated);
					setSelectedRepo(entry.path);
					return;
				} catch {
					// Fallback: just use custom path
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
			const res = await api.pickDirectory();
			if (res.unsupported) {
				setShowDirBrowser(true);
				return;
			}
			if (!res.cancelled && res.path) {
				await applyPickedDirectory(res.path, res.name);
			}
		} catch {
			// Fallback to built-in folder browser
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

	if (!open) return null;

	const repos = settings?.repos ?? [];
	const presets = settings?.model_presets ?? [];
	const catalog = settings?.model_catalog ?? [];
	const skills = instructions?.skills ?? [];

	const handleSelectPreset = (preset: ModelPreset) => {
		if (!settings) return;
		setSelectedPreset(preset.id);
		setRoleModels(buildRoleModelsFromPreset(preset, settings, instructions));
		setRoleEfforts(buildRoleEffortsFromPreset(preset, settings));
	};

	const handleRoleModelChange = (role: AgentRole, modelId: string) => {
		const nextModels = { ...roleModels, [role]: modelId };
		setRoleModels(nextModels);
		if (settings) {
			setSelectedPreset(matchPresetId(nextModels, roleEfforts, presets, settings, instructions));
		} else {
			setSelectedPreset("custom");
		}
	};

	const handleRoleEffortChange = (role: AgentRole, effort: ReasoningEffort) => {
		const nextEfforts = { ...roleEfforts, [role]: effort };
		setRoleEfforts(nextEfforts);
		if (settings) {
			setSelectedPreset(matchPresetId(roleModels, nextEfforts, presets, settings, instructions));
		} else {
			setSelectedPreset("custom");
		}
	};

	const handleApplyModelToAll = (modelId: string) => {
		if (!modelId) return;
		const nextModels = { ...roleModels };
		for (const r of ALL_ROLES) {
			nextModels[r.id] = modelId;
		}
		setRoleModels(nextModels);
		if (settings) {
			setSelectedPreset(matchPresetId(nextModels, roleEfforts, presets, settings, instructions));
		} else {
			setSelectedPreset("custom");
		}
	};

	const handleClaudeOAuthLogin = async () => {
		setLoggingInClaude(true);
		setError(null);
		if (pollTimerRef.current) {
			clearInterval(pollTimerRef.current);
			pollTimerRef.current = null;
		}
		try {
			await api.loginClaudeCode();
			let attempts = 0;
			pollTimerRef.current = setInterval(() => {
				attempts += 1;
				api
					.getProviderStatuses()
					.then((res) => {
						setProviders(res.providers);
						const ok = res.providers.some((p) => p.provider === "claude-code" && p.configured);
						if (ok || attempts >= 24) {
							if (pollTimerRef.current) {
								clearInterval(pollTimerRef.current);
								pollTimerRef.current = null;
							}
							setLoggingInClaude(false);
						}
					})
					.catch(() => {
						if (attempts >= 24) {
							if (pollTimerRef.current) {
								clearInterval(pollTimerRef.current);
								pollTimerRef.current = null;
							}
							setLoggingInClaude(false);
						}
					});
			}, 2500);
		} catch (err) {
			setError(err instanceof Error ? err.message : "Не удалось запустить вход Claude OAuth");
			setLoggingInClaude(false);
		}
	};

	const toggleSkill = (id: string) => {
		setSelectedSkills((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
	};

	const buildLimitsOverride = (): RunLimitsOverride => {
		const parsedSteps = Math.max(1, Math.floor(Number(taskLimits.maxSteps) || 25));
		const parsedTokens = Math.max(256, Math.floor(Number(taskLimits.maxOutputTokens) || 16384));
		const parsedBudget = Math.max(0.05, Number(taskLimits.maxBudgetUsd) || 5);
		const parsedGates = Math.max(1, Math.floor(Number(taskLimits.maxGateRetries) || 3));
		const parsedReviews = Math.max(1, Math.floor(Number(taskLimits.maxReviewRounds) || 2));

		return {
			maxSteps: taskLimits.maxStepsUnlimited ? null : parsedSteps,
			maxOutputTokens: taskLimits.maxTokensUnlimited ? null : parsedTokens,
			maxBudgetUsd: taskLimits.maxBudgetUnlimited ? null : parsedBudget,
			maxGateRetries: parsedGates,
			maxReviewRounds: parsedReviews,
		};
	};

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

		// Always pass concrete per-role models, efforts & task limits shown in the UI (WYSIWYG)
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
			const { run } = await api.createRun(payload);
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

	const configuredProviders = new Set<ProviderId>(providers.filter((p) => p.configured).map((p) => p.provider));
	const missingRoleEntries: Array<{ role: AgentRole; provider: ProviderId }> = [];
	const missingProviders = new Set<ProviderId>();
	if (providers.length > 0 && activeModeConfig) {
		for (const stage of activeModeConfig.stages) {
			if (stage === "gate" || stage === "hitl") continue;
			const role = stage as AgentRole;
			const modelId = roleModels[role];
			if (!modelId) continue;
			const provider = modelId.split("/")[0] as ProviderId;
			if (!configuredProviders.has(provider)) {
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

	return (
		<>
			<div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Запуск новой задачи">
				<form className="modal-card modal-card-wide" onSubmit={handleSubmit}>
					<div className="modal-header">
						<h2>Новая задача</h2>
						<button type="button" className="btn btn-sm" onClick={onClose} aria-label="Закрыть">
							<X size={14} />
						</button>
					</div>

					<div className="modal-body">
						{error && <div className="error-banner">{error}</div>}

						<div className="form-grid-2">
							<div className="field-group">
								<div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
									<label className="field-label" htmlFor="launch-repo">
										Директория проекта
									</label>
									<div style={{ display: "inline-flex", gap: 4 }}>
										<button
											type="button"
											className="btn btn-sm"
											style={{ padding: "2px 8px", fontSize: 11 }}
											disabled={pickingDir}
											onClick={() => void handleNativePickDirectory()}
											title="Открыть системный выбор папки (Finder)"
										>
											<FolderOpen size={12} />
											{pickingDir ? "Выбор..." : "Выбрать папку"}
										</button>
										<button
											type="button"
											className="btn btn-sm"
											style={{ padding: "2px 8px", fontSize: 11 }}
											onClick={() => setShowDirBrowser(true)}
											title="Выбрать папку во встроенном проводнике"
										>
											<FolderSearch size={12} />
											Обзор
										</button>
									</div>
								</div>

								{repos.length > 0 ? (
									<>
										<select
											id="launch-repo"
											className="select"
											value={selectedRepo || "__custom__"}
											onChange={(e) => setSelectedRepo(e.target.value)}
										>
											{repos.map((r) => (
												<option key={r.id} value={r.path}>
													{r.name}
												</option>
											))}
											<option value="__custom__">Другая директория...</option>
										</select>
										{selectedRepo && selectedRepo !== "__custom__" && (
											<div
												className="mono"
												style={{ fontSize: 11, color: "var(--text-muted)", overflow: "hidden", textOverflow: "ellipsis" }}
											>
												{selectedRepo}
											</div>
										)}
										{(selectedRepo === "__custom__" || !selectedRepo) && (
											<input
												className="input mono"
												placeholder="Выберите кнопкой выше или введите путь..."
												value={customRepoPath}
												onChange={(e) => setCustomRepoPath(e.target.value)}
											/>
										)}
									</>
								) : (
									<div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
										<input
											id="launch-repo"
											className="input mono"
											placeholder="Нажмите «Выбрать папку» или «Обзор»..."
											value={customRepoPath}
											onChange={(e) => setCustomRepoPath(e.target.value)}
										/>
									</div>
								)}
							</div>

							<div className="field-group">
								<label className="field-label" htmlFor="launch-task-key">
									Номер задачи
								</label>
								<input
									id="launch-task-key"
									className="input mono"
									placeholder="FRONT-412"
									value={taskKey}
									onChange={(e) => setTaskKey(e.target.value)}
								/>
							</div>
						</div>

						<div className="field-group">
							<span className="field-label">Режим работы</span>
							<div className="mode-grid">
								{modes.map((m) => (
									<button
										key={m.id}
										type="button"
										className={`mode-card ${mode === m.id ? "selected" : ""}`}
										onClick={() => setMode(m.id)}
									>
										<div style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
											<strong style={{ fontSize: 13 }}>{m.name}</strong>
											<span className={`badge ${m.badge === "read-only" ? "badge-readonly" : "badge-writes"}`}>
												{m.badge === "read-only" ? "Read-Only" : "Writes Code"}
											</span>
										</div>
										<span style={{ fontSize: 11, color: "var(--text-secondary)", lineHeight: 1.35 }}>{m.description}</span>
									</button>
								))}
							</div>
						</div>

						<div className="field-group">
							<div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
								<label className="field-label" htmlFor="launch-prompt">
									Описание задачи (промпт){" "}
									<span style={{ fontWeight: 400, color: "var(--text-muted)" }}>— введите @ для ссылки на файл/папку</span>
								</label>
								<button
									type="button"
									className="btn btn-sm"
									style={{ padding: "2px 8px", fontSize: 11 }}
									disabled={!effectiveRepoPath}
									onClick={handleTriggerAtButton}
									title={effectiveRepoPath ? "Вставить ссылку на файл или папку проекта" : "Сначала выберите директорию"}
								>
									<AtSign size={12} />
									Файл / папка
								</button>
							</div>

							<div className="prompt-mention-wrap">
								<textarea
									ref={promptRef}
									id="launch-prompt"
									className="textarea"
									rows={4}
									placeholder="Например: разбери @src/shared/api/ и найди проблемы типизации в @src/shared/api/client.ts..."
									value={prompt}
									onChange={(e) => {
										const val = e.target.value;
										const pos = e.target.selectionStart ?? val.length;
										setPrompt(val);
										setAtAnchor(findActiveAtMention(val, pos));
									}}
									onClick={(e) => {
										const el = e.currentTarget;
										setAtAnchor(findActiveAtMention(el.value, el.selectionStart ?? el.value.length));
									}}
									onKeyDown={(e) => {
										if (!atAnchor) return;
										if (e.key === "ArrowDown") {
											e.preventDefault();
											setAtIndex((prev) => (atItems.length > 0 ? (prev + 1) % atItems.length : 0));
										} else if (e.key === "ArrowUp") {
											e.preventDefault();
											setAtIndex((prev) => (atItems.length > 0 ? (prev - 1 + atItems.length) % atItems.length : 0));
										} else if ((e.key === "Enter" || e.key === "Tab") && atItems.length > 0) {
											e.preventDefault();
											const chosen = atItems[Math.min(atIndex, atItems.length - 1)];
											if (chosen) insertAtItem(chosen);
										} else if (e.key === "Escape") {
											e.preventDefault();
											setAtAnchor(null);
										}
									}}
								/>

								{atAnchor && (
									<div className="at-popover" role="listbox" aria-label="Файлы и папки проекта">
										<div className="at-popover-header">
											<span>
												{effectiveRepoPath
													? `Файлы и папки (${getFolderName(effectiveRepoPath)})${atAnchor.query ? ` · поиск: ${atAnchor.query}` : ""}`
													: "Сначала выберите директорию проекта"}
											</span>
											<span className="mono" style={{ fontSize: 10 }}>
												↑↓ · Enter · Esc
											</span>
										</div>
										{!effectiveRepoPath ? (
											<div className="at-popover-empty">Выберите директорию выше, чтобы искать файлы.</div>
										) : atLoading ? (
											<div className="at-popover-empty">Поиск...</div>
										) : atItems.length === 0 ? (
											<div className="at-popover-empty">Ничего не найдено по «{atAnchor.query}».</div>
										) : (
											<div className="at-popover-list">
												{atItems.map((item, idx) => (
													<button
														key={`${item.type}:${item.path}`}
														type="button"
														className={`at-popover-item ${idx === atIndex ? "active" : ""}`}
														onMouseEnter={() => setAtIndex(idx)}
														onMouseDown={(e) => {
															e.preventDefault();
															insertAtItem(item);
														}}
													>
														{item.type === "dir" ? (
															<Folder size={13} color="#818cf8" style={{ flexShrink: 0 }} />
														) : (
															<FileText size={13} color="var(--text-secondary)" style={{ flexShrink: 0 }} />
														)}
														<span className="mono at-popover-path">
															{item.path}
															{item.type === "dir" ? "/" : ""}
														</span>
														<span className="at-popover-kind">{item.type === "dir" ? "папка" : "файл"}</span>
													</button>
												))}
											</div>
										)}
									</div>
								)}
							</div>

							{mentionedPaths.length > 0 && (
								<div className="mention-chips">
									{mentionedPaths.map((m) => (
										<span key={m} className="mention-chip mono">
											{m.endsWith("/") ? <Folder size={11} color="#818cf8" /> : <FileText size={11} color="#94a3b8" />}
											<span>@{m}</span>
											<button
												type="button"
												className="mention-chip-remove"
												onClick={() => handleRemoveMentionChip(m)}
												aria-label={`Убрать @${m}`}
											>
												<X size={10} />
											</button>
										</span>
									))}
								</div>
							)}
						</div>

						<div className="field-group">
							<span className="field-label">Пресет</span>
							<div className="preset-row">
								{presets.map((p) => (
									<button
										key={p.id}
										type="button"
										className={`preset-btn ${selectedPreset === p.id ? "selected" : ""}`}
										onClick={() => handleSelectPreset(p)}
									>
										<strong style={{ fontSize: 13 }}>{p.label}</strong>
									</button>
								))}
								<button
									type="button"
									className={`preset-btn ${selectedPreset === "custom" ? "selected" : ""}`}
									onClick={() => setSelectedPreset("custom")}
								>
									<strong style={{ fontSize: 13, display: "inline-flex", alignItems: "center", gap: 5 }}>
										<Sliders size={12} />
										Кастом
									</strong>
								</button>
							</div>

							{missingProviders.size > 0 && (
								<div
									style={{
										display: "flex",
										alignItems: "center",
										justifyContent: "space-between",
										flexWrap: "wrap",
										gap: 8,
										padding: "8px 10px",
										borderRadius: "var(--radius-sm)",
										background: "var(--amber-soft)",
										border: "1px solid rgba(245, 158, 11, 0.45)",
										color: "#fde68a",
										fontSize: 12,
									}}
								>
									<div style={{ display: "flex", alignItems: "flex-start", gap: 8, flex: 1 }}>
										<AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 2 }} />
										<span>
											Для выбранных ролей провайдер не подключён:{" "}
											<strong className="mono">{missingRoleEntries.map((m) => `${m.role} → ${m.provider}`).join(", ")}</strong>.{" "}
											{missingProviders.has("claude-code")
												? "Выполните вход через Claude OAuth или смените модель ниже."
												: "Выберите другой пресет или смените модель для этих ролей ниже (или добавьте ключ в `.env`)."}
										</span>
									</div>
									{missingProviders.has("claude-code") && (
										<button
											type="button"
											className="btn btn-primary btn-sm"
											disabled={loggingInClaude}
											onClick={() => void handleClaudeOAuthLogin()}
										>
											<LogIn size={12} />
											{loggingInClaude ? "Ждём браузер..." : "Войти через Claude OAuth"}
										</button>
									)}
								</div>
							)}
						</div>

						<div className="field-group">
							<div
								style={{
									display: "flex",
									alignItems: "center",
									justifyContent: "space-between",
									gap: 8,
									flexWrap: "wrap",
								}}
							>
								<span className="field-label">
									Модели и effort по ролям{" "}
									<span style={{ fontWeight: 400, color: "var(--text-muted)" }}>
										({showAllRoles ? "все 5 ролей" : `активные в режиме «${activeModeConfig?.name ?? mode}»`})
									</span>
								</span>
								<div style={{ display: "flex", alignItems: "center", gap: 8 }}>
									<select
										aria-label="Применить одну модель ко всем ролям"
										className="select select-compact"
										value=""
										onChange={(e) => handleApplyModelToAll(e.target.value)}
										style={{ width: "auto", minWidth: 190 }}
									>
										<option value="">Назначить всем ролям...</option>
										{catalog.map((m) => (
											<option key={m.id} value={m.id}>
												{m.label} ({m.provider})
											</option>
										))}
									</select>
									<button type="button" className="btn btn-sm" onClick={() => setShowAllRoles((v) => !v)}>
										{showAllRoles ? "Только роли режима" : "Все 5 ролей"}
									</button>
								</div>
							</div>

							<div className="role-config-box">
								<div className="role-config-header">
									<span>Роль</span>
									<span>Модель</span>
									<span>Effort</span>
								</div>
								{visibleRoles.map((role) => {
									const currentModelId = roleModels[role.id];
									const currentEffort = roleEfforts[role.id];
									const isKnownInCatalog = catalog.some((m) => m.id === currentModelId);
									const isUsedInMode = activeModeRoles.has(role.id);

									return (
										<div key={role.id} className={`role-config-row ${isUsedInMode ? "" : "role-config-row-muted"}`}>
											<label className="role-config-label" htmlFor={`role-model-${role.id}`}>
												<span>{role.label}</span>
											</label>
											<select
												id={`role-model-${role.id}`}
												className="select select-compact"
												value={currentModelId}
												onChange={(e) => handleRoleModelChange(role.id, e.target.value)}
											>
												{!isKnownInCatalog && currentModelId && <option value={currentModelId}>{currentModelId}</option>}
												{catalog.map((m) => (
													<option key={m.id} value={m.id}>
														{m.provider === "claude-code"
															? `${m.label} — Подписка`
															: `${m.label} (${m.provider}) — $${m.inputCostPer1M}/$${m.outputCostPer1M}`}
													</option>
												))}
											</select>
											<select
												id={`role-effort-${role.id}`}
												aria-label={`Effort для ${role.shortLabel}`}
												className="select select-compact mono"
												value={currentEffort}
												onChange={(e) => handleRoleEffortChange(role.id, e.target.value as ReasoningEffort)}
											>
												{EFFORT_OPTIONS.map((opt) => (
													<option key={opt.id} value={opt.id}>
														{opt.label}
													</option>
												))}
											</select>
										</div>
									);
								})}
							</div>
						</div>

						{/* Detailed per-task limits */}
						<div className="field-group">
							<button
								type="button"
								className="accordion-trigger"
								onClick={() => setLimitsOpen((v) => !v)}
								aria-expanded={limitsOpen}
							>
								<span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
									{limitsOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
									<Gauge size={14} color="#818cf8" />
									<span>Лимиты задачи (шаги, токены, бюджет)</span>
								</span>
								<span className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
									{limitsSummaryText}
								</span>
							</button>

							{limitsOpen && (
								<div className="limits-panel-box">
									<div className="limits-grid">
										<div className="limit-control-card">
											<div className="limit-control-top">
												<label className="field-label" htmlFor="run-lim-steps">
													Макс. шагов агента
												</label>
												<label className="unlimited-toggle">
													<input
														type="checkbox"
														checked={taskLimits.maxStepsUnlimited}
														onChange={(e) => setTaskLimits({ ...taskLimits, maxStepsUnlimited: e.target.checked })}
													/>
													<span>Безлимит</span>
												</label>
											</div>
											<input
												id="run-lim-steps"
												type="number"
												min={1}
												disabled={taskLimits.maxStepsUnlimited}
												className="input mono select-compact"
												value={taskLimits.maxStepsUnlimited ? "" : taskLimits.maxSteps}
												placeholder={taskLimits.maxStepsUnlimited ? "∞ Без ограничений" : "25"}
												onChange={(e) => setTaskLimits({ ...taskLimits, maxSteps: e.target.value })}
											/>
										</div>

										<div className="limit-control-card">
											<div className="limit-control-top">
												<label className="field-label" htmlFor="run-lim-tokens">
													Макс. токенов ответа
												</label>
												<label className="unlimited-toggle">
													<input
														type="checkbox"
														checked={taskLimits.maxTokensUnlimited}
														onChange={(e) => setTaskLimits({ ...taskLimits, maxTokensUnlimited: e.target.checked })}
													/>
													<span>Авто / ∞</span>
												</label>
											</div>
											<input
												id="run-lim-tokens"
												type="number"
												min={256}
												step={1024}
												disabled={taskLimits.maxTokensUnlimited}
												className="input mono select-compact"
												value={taskLimits.maxTokensUnlimited ? "" : taskLimits.maxOutputTokens}
												placeholder={taskLimits.maxTokensUnlimited ? "По умолчанию модели" : "16384"}
												onChange={(e) => setTaskLimits({ ...taskLimits, maxOutputTokens: e.target.value })}
											/>
										</div>

										<div className="limit-control-card">
											<div className="limit-control-top">
												<label className="field-label" htmlFor="run-lim-budget">
													Бюджет задачи (USD)
												</label>
												<label className="unlimited-toggle">
													<input
														type="checkbox"
														checked={taskLimits.maxBudgetUnlimited}
														onChange={(e) => setTaskLimits({ ...taskLimits, maxBudgetUnlimited: e.target.checked })}
													/>
													<span>Безлимит</span>
												</label>
											</div>
											<input
												id="run-lim-budget"
												type="number"
												min={0.05}
												step={0.5}
												disabled={taskLimits.maxBudgetUnlimited}
												className="input mono select-compact"
												value={taskLimits.maxBudgetUnlimited ? "" : taskLimits.maxBudgetUsd}
												placeholder={taskLimits.maxBudgetUnlimited ? "∞ Без ограничений" : "5.00"}
												onChange={(e) => setTaskLimits({ ...taskLimits, maxBudgetUsd: e.target.value })}
											/>
										</div>

										<div className="limit-control-card">
											<div className="limit-control-top">
												<label className="field-label" htmlFor="run-lim-gate">
													Повторов Quality Gate
												</label>
											</div>
											<input
												id="run-lim-gate"
												type="number"
												min={1}
												className="input mono select-compact"
												value={taskLimits.maxGateRetries}
												onChange={(e) => setTaskLimits({ ...taskLimits, maxGateRetries: e.target.value })}
											/>
										</div>

										<div className="limit-control-card">
											<div className="limit-control-top">
												<label className="field-label" htmlFor="run-lim-review">
													Кругов ревью
												</label>
											</div>
											<input
												id="run-lim-review"
												type="number"
												min={1}
												className="input mono select-compact"
												value={taskLimits.maxReviewRounds}
												onChange={(e) => setTaskLimits({ ...taskLimits, maxReviewRounds: e.target.value })}
											/>
										</div>
									</div>
								</div>
							)}
						</div>

						{skills.length > 0 && (
							<div className="field-group">
								<span className="field-label">Закрепить скиллы в контексте (Pinned Skills)</span>
								<div className="skills-grid">
									{skills.map((skill) => (
										<label key={skill.id} className="skill-checkbox" title={skill.description}>
											<input type="checkbox" checked={selectedSkills.includes(skill.id)} onChange={() => toggleSkill(skill.id)} />
											<span className="mono">{skill.id}</span>
										</label>
									))}
								</div>
							</div>
						)}
					</div>

					<div className="modal-footer">
						<button type="button" className="btn" onClick={onClose} disabled={submitting}>
							Отмена
						</button>
						<button type="submit" className="btn btn-primary" disabled={submitting}>
							<Play size={14} />
							{submitting ? "Запуск..." : "Запустить"}
						</button>
					</div>
				</form>
			</div>

			<DirectoryPickerModal
				open={showDirBrowser}
				initialPath={effectiveRepoPath || undefined}
				onClose={() => setShowDirBrowser(false)}
				onSelect={(dirPath, dirName) => {
					void applyPickedDirectory(dirPath, dirName);
				}}
			/>
		</>
	);
}
