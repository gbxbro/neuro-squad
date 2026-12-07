import {
	CheckCircle2,
	FileCode,
	FolderGit2,
	KeyRound,
	Plus,
	RefreshCw,
	Save,
	Settings,
	Sliders,
	Trash2,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { AgentRole } from "../../../core/modes";
import type {
	LimitsConfig,
	ModelCatalogEntry,
	ModelPreset,
	ProviderId,
	ProviderStatus,
	RepoEntry,
	RoleModelMap,
} from "../../../core/types";
import { api, type InstructionsListResponse, type ProviderCheckEntry, type SettingsResponse } from "../api/client";

const ROLES: readonly AgentRole[] = ["scout", "researcher", "planner", "coder", "reviewer"];
const PROVIDERS: readonly ProviderId[] = ["anthropic", "openai", "google", "openai-compatible"];

type SettingsSection = "providers" | "models" | "repos" | "limits" | "instructions";

export function SettingsPage() {
	const [section, setSection] = useState<SettingsSection>("providers");
	const [settings, setSettings] = useState<SettingsResponse | null>(null);
	const [providers, setProviders] = useState<ProviderStatus[]>([]);
	const [providerChecks, setProviderChecks] = useState<Record<string, ProviderCheckEntry>>({});
	const [checkingProviders, setCheckingProviders] = useState(false);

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
		provider: "anthropic",
		model: "",
		label: "",
		inputCostPer1M: "1",
		outputCostPer1M: "5",
	});

	const [newRepo, setNewRepo] = useState({ name: "", path: "", defaultBranch: "main" });

	const [saving, setSaving] = useState(false);
	const [notice, setNotice] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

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

	const handleLimitChange = (field: keyof LimitsConfig, value: string) => {
		if (!settings) return;
		const num = Math.max(1, Number(value) || 1);
		setSettings({
			...settings,
			limits: {
				...settings.limits,
				[field]: num,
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
						API-ключи читаются только из `.env`; конфиги и тарифы хранятся в SQLite; промпты и скиллы — в Git (`agents/*.md`,
						`skills/*.md`).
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
					Провайдеры (.env)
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

			{/* 1. Providers (.env) */}
			{section === "providers" && (
				<div className="chart-card" style={{ gap: 14 }}>
					<div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
						<div>
							<div className="chart-title">Статус провайдеров из .env</div>
							<div className="chart-subtitle">
								Секреты никогда не сохраняются в SQLite и не передаются целиком во фронтенд.
							</div>
						</div>
						<button
							type="button"
							className="btn btn-primary btn-sm"
							disabled={checkingProviders}
							onClick={() => void handleCheckProviders()}
						>
							<RefreshCw size={13} />
							{checkingProviders ? "Проверка..." : "Проверить"}
						</button>
					</div>

					<div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 10 }}>
						{providers.map((p) => {
							const check = providerChecks[p.provider];
							return (
								<div
									key={p.provider}
									className="stream-card"
									style={{ padding: 14, display: "flex", flexDirection: "column", gap: 6 }}
								>
									<div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
										<strong className="mono">{p.provider}</strong>
										<span className={`badge ${p.configured ? "badge-ready" : "badge-stopped"}`}>
											{p.configured ? "Подключён" : "Не задан"}
										</span>
									</div>
									<div className="mono" style={{ fontSize: 12, color: "var(--text-secondary)" }}>
										{p.maskedKey ?? p.baseUrl ?? "Задайте ключ в .env"}
									</div>
									{check && <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{check.message}</div>}
								</div>
							);
						})}
					</div>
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
								{ROLES.map((role) => (
									<tr key={role}>
										<td className="mono" style={{ fontWeight: 600 }}>
											{role}
										</td>
										<td>
											<select
												className="select"
												value={settings.role_defaults[role] ?? ""}
												onChange={(e) => handleUpdateRoleDefault(role, e.target.value)}
											>
												<option value="">Из agents/{role}.md</option>
												{catalog.map((m) => (
													<option key={m.id} value={m.id}>
														{m.label}
													</option>
												))}
											</select>
										</td>
										{settings.model_presets.map((preset, pIdx) => (
											<td key={preset.id}>
												<select
													className="select"
													value={preset.roles[role] ?? ""}
													onChange={(e) => handleUpdatePresetRole(pIdx, role, e.target.value)}
												>
													<option value="">—</option>
													{catalog.map((m) => (
														<option key={m.id} value={m.id}>
															{m.label}
														</option>
													))}
												</select>
											</td>
										))}
									</tr>
								))}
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
							placeholder="/Users/you/projects/web-app"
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
			)}

			{/* 4. Limits & TTL */}
			{section === "limits" && settings && (
				<div className="chart-card" style={{ maxWidth: 640, gap: 14 }}>
					<div>
						<div className="chart-title">Лимиты выполнения и TTL очистки</div>
						<div className="chart-subtitle">Ограничения предохранителей пайплайна и срок хранения старых `trace.jsonl`.</div>
					</div>

					<div className="form-grid-2">
						<div className="field-group">
							<label className="field-label" htmlFor="lim-steps">
								Макс. шагов агента (`maxSteps`)
							</label>
							<input
								id="lim-steps"
								type="number"
								min={1}
								className="input mono"
								value={settings.limits.maxSteps}
								onChange={(e) => handleLimitChange("maxSteps", e.target.value)}
							/>
						</div>

						<div className="field-group">
							<label className="field-label" htmlFor="lim-gate">
								Попыток Quality Gate (`maxGateRetries`)
							</label>
							<input
								id="lim-gate"
								type="number"
								min={1}
								className="input mono"
								value={settings.limits.maxGateRetries}
								onChange={(e) => handleLimitChange("maxGateRetries", e.target.value)}
							/>
						</div>

						<div className="field-group">
							<label className="field-label" htmlFor="lim-review">
								Кругов ревью (`maxReviewRounds`)
							</label>
							<input
								id="lim-review"
								type="number"
								min={1}
								className="input mono"
								value={settings.limits.maxReviewRounds}
								onChange={(e) => handleLimitChange("maxReviewRounds", e.target.value)}
							/>
						</div>

						<div className="field-group">
							<label className="field-label" htmlFor="lim-conc">
								Семафор гейтов (`maxConcurrentGates`)
							</label>
							<input
								id="lim-conc"
								type="number"
								min={1}
								className="input mono"
								value={settings.limits.maxConcurrentGates}
								onChange={(e) => handleLimitChange("maxConcurrentGates", e.target.value)}
							/>
						</div>

						<div className="field-group">
							<label className="field-label" htmlFor="lim-ttl">
								TTL очистки `.runs/` в днях (`traceTtlDays`)
							</label>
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
		</div>
	);
}
