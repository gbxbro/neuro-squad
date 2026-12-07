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
import { useMemo } from "react";
import { DirectoryPickerModal } from "../../features/directory-picker/directory-picker-modal";
import type { ProviderId, ReasoningEffort } from "../../shared/api/contracts";
import { EFFORT_OPTIONS } from "../../shared/lib/formatters";
import { ensureModelOption, mapCatalogToModelOptions } from "../../shared/lib/model-options";
import {
	Badge,
	BentoCard,
	Button,
	Input,
	ModelSelect,
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
	Textarea,
} from "../../shared/ui";
import { PROVIDER_META, PROVIDERS, ROLES, useSettingsState } from "./use-settings-state";

export function SettingsPage() {
	const s = useSettingsState();

	const modelOptions = useMemo(() => mapCatalogToModelOptions(s.catalog), [s.catalog]);

	return (
		<div className="h-full overflow-y-auto px-4 pt-2 pb-8 sm:px-6">
			<div className="mx-auto flex w-full max-w-[1380px] flex-col gap-5">
				<div className="flex flex-wrap items-start justify-between gap-4">
					<div>
						<div className="flex items-center gap-2.5">
							<span className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--model-accent)]/30 bg-[var(--model-accent)]/12 text-cyan-700 dark:text-[var(--model-accent)]">
								<Settings className="size-4" />
							</span>
							<h1 className="m-0 text-xl font-semibold tracking-tight text-foreground">Настройки оркестратора</h1>
						</div>
						<p className="mt-1.5 mb-0 text-xs leading-relaxed text-muted-foreground">
							Подписки Claude Pro/Max и ChatGPT Plus/Pro работают через официальный OAuth (как в Zed); API-ключи читаются
							только из{" "}
							<code className="rounded bg-secondary/80 px-1.5 py-0.5 font-mono text-[11px] text-foreground">.env</code>;
							промпты и скиллы — в Git (
							<code className="rounded bg-secondary/80 px-1.5 py-0.5 font-mono text-[11px] text-foreground">agents/*.md</code>,{" "}
							<code className="rounded bg-secondary/80 px-1.5 py-0.5 font-mono text-[11px] text-foreground">skills/*.md</code>
							).
						</p>
					</div>
				</div>

				<div className="surface-glass inline-flex w-fit flex-wrap items-center gap-1.5 rounded-full p-1">
					<Button
						variant="pill"
						size="sm"
						data-active={s.section === "providers"}
						className="border-0 shadow-none"
						onClick={() => s.setSection("providers")}
					>
						<KeyRound className="size-3.5" />
						Провайдеры и OAuth
					</Button>
					<Button
						variant="pill"
						size="sm"
						data-active={s.section === "models"}
						className="border-0 shadow-none"
						onClick={() => s.setSection("models")}
					>
						<Sliders className="size-3.5" />
						Модели и пресеты
					</Button>
					<Button
						variant="pill"
						size="sm"
						data-active={s.section === "repos"}
						className="border-0 shadow-none"
						onClick={() => s.setSection("repos")}
					>
						<FolderGit2 className="size-3.5" />
						Репозитории
					</Button>
					<Button
						variant="pill"
						size="sm"
						data-active={s.section === "limits"}
						className="border-0 shadow-none"
						onClick={() => s.setSection("limits")}
					>
						<Settings className="size-3.5" />
						Лимиты и TTL
					</Button>
					<Button
						variant="pill"
						size="sm"
						data-active={s.section === "instructions"}
						className="border-0 shadow-none"
						onClick={() => s.setSection("instructions")}
					>
						<FileCode className="size-3.5" />
						Редактор agents/ и skills/
					</Button>
				</div>

				{s.error && (
					<div className="rounded-2xl border border-destructive/35 bg-destructive/10 px-4 py-2.5 text-xs text-destructive dark:text-red-300">
						{s.error}
					</div>
				)}
				{s.notice && (
					<div className="flex items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
						<CheckCircle2 className="size-4 shrink-0" />
						<span>{s.notice}</span>
					</div>
				)}

				{s.section === "providers" && (
					<BentoCard techCode="AUTH // 01" className="flex flex-col gap-4 p-5">
						<div className="flex flex-wrap items-start justify-between gap-3 pr-24">
							<div>
								<h2 className="m-0 text-sm font-semibold tracking-tight text-foreground">Провайдеры (OAuth и .env)</h2>
								<p className="mt-1 mb-0 text-xs text-muted-foreground">
									Токены и секреты никогда не сохраняются в SQLite и не передаются во фронтенд. После правки{" "}
									<code className="rounded bg-secondary/80 px-1 py-0.5 font-mono text-[11px] text-foreground">.env</code>{" "}
									перезапустите сервер.
								</p>
							</div>
							<div className="flex flex-wrap items-center gap-2">
								<Button
									variant="glass"
									size="sm"
									disabled={s.checkingProviders || s.checkingModels}
									onClick={() => void s.handleCheckProviders()}
								>
									<RefreshCw className={`size-3.5 ${s.checkingProviders ? "animate-spin" : ""}`} />
									{s.checkingProviders ? "Обновление..." : "Обновить ключи"}
								</Button>
								<Button
									variant="default"
									size="sm"
									disabled={s.checkingModels}
									onClick={() => void s.handleCheckModels()}
									title="Отправить реальный тестовый запрос ко всем моделям каталога"
								>
									<RefreshCw className={`size-3.5 ${s.checkingModels ? "animate-spin" : ""}`} />
									{s.checkingModels ? "Проверка моделей..." : "Проверить все модели"}
								</Button>
							</div>
						</div>

						<div className="grid grid-cols-1 gap-3 md:grid-cols-2">
							{s.providers.map((p) => {
								const check = s.providerChecks[p.provider];
								const meta = PROVIDER_META[p.provider];
								const isClaudeCode = p.provider === "claude-code";
								const isOpenAiCodex = p.provider === "openai-codex";
								const isOAuthProvider = isClaudeCode || isOpenAiCodex;

								return (
									<div
										key={p.provider}
										className={`flex flex-col gap-2 rounded-2xl border p-4 transition-colors ${
											isOAuthProvider
												? "border-[var(--model-accent)]/40 bg-[var(--model-accent)]/[0.04] dark:bg-[var(--model-accent)]/[0.06]"
												: "border-border/75 bg-background/55 dark:bg-background/35"
										}`}
									>
										<div className="flex items-center justify-between gap-2">
											<div className="flex min-w-0 items-center gap-2">
												<strong className="truncate font-mono text-[13px] font-semibold text-foreground">{meta.label}</strong>
												{isClaudeCode && p.baseUrl && (
													<span className="truncate font-mono text-[11px] text-muted-foreground">· {p.baseUrl}</span>
												)}
											</div>
											<Badge variant="status" tone={p.configured ? "success" : "neutral"} dot={p.configured}>
												{p.configured ? "Подключён" : isOAuthProvider ? "Нужен вход" : "Не задан"}
											</Badge>
										</div>

										{isClaudeCode ? (
											<div className="font-mono text-xs text-foreground/85">
												{p.configured
													? `OAuth активен: ${p.accountLabel ?? "Claude Pro/Max"}`
													: p.baseUrl
														? "Официальный CLI найден — войдите через браузер один раз"
														: "CLI не найден — установите @anthropic-ai/claude-code или укажите CLAUDE_CLI_PATH"}
											</div>
										) : isOpenAiCodex ? (
											<div className="font-mono text-xs text-foreground/85">
												{p.configured
													? `OAuth активен: ${p.accountLabel ?? "ChatGPT Plus/Pro"}`
													: "Нажмите кнопку ниже — откроется вход OpenAI в браузере (сохраняется в ~/.codex/auth.json)"}
											</div>
										) : (
											<div className="font-mono text-xs text-foreground/85">
												{p.maskedKey ?? p.baseUrl ?? `Задайте ${meta.envVar} в .env`}
											</div>
										)}

										<div className="text-[11px] leading-relaxed text-muted-foreground">{meta.hint}</div>

										{isClaudeCode ? (
											<div className="mt-1 flex items-center gap-2">
												<Button
													variant={p.configured ? "glass" : "default"}
													size="sm"
													disabled={s.loggingInClaude || !p.baseUrl}
													onClick={() => void s.handleClaudeOAuthLogin()}
												>
													<LogIn className="size-3.5" />
													{s.loggingInClaude
														? "Ожидание входа в браузере..."
														: p.configured
															? "Переавторизоваться через OAuth"
															: "Войти через Claude OAuth"}
												</Button>
											</div>
										) : isOpenAiCodex ? (
											<div className="mt-1 flex items-center gap-2">
												<Button
													variant={p.configured ? "glass" : "default"}
													size="sm"
													disabled={s.loggingInCodex}
													onClick={() => void s.handleOpenAiCodexOAuthLogin()}
												>
													<LogIn className="size-3.5" />
													{s.loggingInCodex
														? "Ожидание входа в браузере..."
														: p.configured
															? "Переавторизоваться через OAuth"
															: "Войти через ChatGPT OAuth"}
												</Button>
											</div>
										) : (
											meta.keyUrl && (
												<a
													href={meta.keyUrl}
													target="_blank"
													rel="noreferrer"
													className="mt-0.5 inline-flex w-fit items-center gap-1.5 text-xs font-medium text-cyan-700 transition-colors hover:underline dark:text-[var(--model-accent)]"
												>
													<ExternalLink className="size-3" />
													<span>Получить ключ: {meta.keyLabel}</span>
												</a>
											)
										)}

										{check && <div className="text-[11px] text-muted-foreground">{check.message}</div>}
									</div>
								);
							})}
						</div>

						{s.modelChecks && (
							<div className="mt-2 flex flex-col gap-2.5">
								<div className="text-sm font-semibold text-foreground">
									Результаты реальной проверки моделей ({s.modelChecks.filter((m) => m.ok).length} / {s.modelChecks.length}{" "}
									работают)
								</div>
								<div className="overflow-x-auto rounded-2xl border border-border/75 bg-background/50 dark:bg-background/30">
									<table className="w-full border-collapse text-left text-xs">
										<thead>
											<tr className="border-b border-border/75 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
												<th className="px-3.5 py-2.5">Модель</th>
												<th className="px-3.5 py-2.5">Статус</th>
												<th className="px-3.5 py-2.5">Ответ API / подробности</th>
												<th className="px-3.5 py-2.5 text-right">Время</th>
											</tr>
										</thead>
										<tbody className="divide-y divide-border/50">
											{s.modelChecks.map((m) => {
												const tone = m.ok
													? "success"
													: m.status === "not_configured"
														? "neutral"
														: m.status === "high_demand" || m.status === "rate_limit" || m.status === "network"
															? "warning"
															: "danger";
												return (
													<tr key={m.modelId} className="transition-colors hover:bg-accent/40">
														<td className="px-3.5 py-2.5">
															<div className="font-medium text-foreground">{m.label}</div>
															<div className="font-mono text-[11px] text-muted-foreground">{m.modelId}</div>
														</td>
														<td className="px-3.5 py-2.5 whitespace-nowrap">
															<Badge variant="status" tone={tone} dot={m.ok}>
																{m.ok ? "Работает" : m.title}
															</Badge>
														</td>
														<td className="max-w-[420px] px-3.5 py-2.5 text-xs text-muted-foreground">
															{m.httpStatus && !m.ok && (
																<span className="mr-1.5 font-mono font-medium text-foreground">HTTP {m.httpStatus}</span>
															)}
															{m.detail || "—"}
														</td>
														<td className="px-3.5 py-2.5 text-right font-mono text-[11px] whitespace-nowrap text-muted-foreground tabular-nums">
															{m.latencyMs > 0 ? `${m.latencyMs}ms` : "—"}
														</td>
													</tr>
												);
											})}
										</tbody>
									</table>
								</div>
							</div>
						)}
					</BentoCard>
				)}

				{s.section === "models" && s.settings && (
					<div className="flex flex-col gap-5">
						<BentoCard techCode="CATALOG // 02" className="flex flex-col gap-4 p-5">
							<div className="pr-28">
								<h2 className="m-0 text-sm font-semibold tracking-tight text-foreground">
									Каталог моделей и тарифы ($ / 1M токенов)
								</h2>
								<p className="mt-1 mb-0 text-xs text-muted-foreground">
									Доступные модели для выбора в оркестраторе, пресетах и переключении на этапе.
								</p>
							</div>

							<div className="overflow-x-auto rounded-2xl border border-border/75 bg-background/50 dark:bg-background/30">
								<table className="w-full border-collapse text-left text-xs">
									<thead>
										<tr className="border-b border-border/75 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
											<th className="px-3.5 py-2.5">ID</th>
											<th className="px-3.5 py-2.5">Название</th>
											<th className="px-3.5 py-2.5">Input / 1M</th>
											<th className="px-3.5 py-2.5">Output / 1M</th>
											<th className="px-3.5 py-2.5 text-right" />
										</tr>
									</thead>
									<tbody className="divide-y divide-border/50">
										{s.catalog.map((m) => (
											<tr key={m.id} className="transition-colors hover:bg-accent/40">
												<td className="px-3.5 py-2.5 font-mono text-[12px] text-foreground">{m.id}</td>
												<td className="px-3.5 py-2.5 font-medium text-foreground">{m.label}</td>
												<td className="px-3.5 py-2.5 font-mono text-muted-foreground tabular-nums">${m.inputCostPer1M}</td>
												<td className="px-3.5 py-2.5 font-mono text-muted-foreground tabular-nums">${m.outputCostPer1M}</td>
												<td className="px-3.5 py-2.5 text-right">
													<Button
														variant="destructive"
														size="icon-sm"
														onClick={() => void s.handleDeleteModel(m.id)}
														title="Удалить модель"
													>
														<Trash2 className="size-3.5" />
													</Button>
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>

							<div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-2 lg:grid-cols-[160px_minmax(0,1fr)_minmax(0,1fr)_110px_110px_auto]">
								<Select
									value={s.newModel.provider}
									onValueChange={(val) => s.setNewModel({ ...s.newModel, provider: val as ProviderId })}
								>
									<SelectTrigger aria-label="Провайдер новой модели">
										<SelectValue placeholder="Провайдер" />
									</SelectTrigger>
									<SelectContent>
										{PROVIDERS.map((p) => (
											<SelectItem key={p} value={p}>
												{p}
											</SelectItem>
										))}
									</SelectContent>
								</Select>

								<Input
									className="font-mono text-xs"
									placeholder="model-name"
									value={s.newModel.model}
									onChange={(e) => s.setNewModel({ ...s.newModel, model: e.target.value })}
								/>
								<Input
									placeholder="Отображаемое имя"
									value={s.newModel.label}
									onChange={(e) => s.setNewModel({ ...s.newModel, label: e.target.value })}
								/>
								<Input
									className="font-mono text-xs tabular-nums"
									type="number"
									step="0.01"
									placeholder="In $/1M"
									value={s.newModel.inputCostPer1M}
									onChange={(e) => s.setNewModel({ ...s.newModel, inputCostPer1M: e.target.value })}
								/>
								<Input
									className="font-mono text-xs tabular-nums"
									type="number"
									step="0.01"
									placeholder="Out $/1M"
									value={s.newModel.outputCostPer1M}
									onChange={(e) => s.setNewModel({ ...s.newModel, outputCostPer1M: e.target.value })}
								/>
								<Button variant="default" size="sm" disabled={s.saving} onClick={() => void s.handleAddModel()}>
									<Plus className="size-3.5" />
									Добавить
								</Button>
							</div>
						</BentoCard>

						<BentoCard techCode="MATRIX // 03" className="flex flex-col gap-4 p-5">
							<div className="flex flex-wrap items-start justify-between gap-3 pr-24">
								<div>
									<h2 className="m-0 text-sm font-semibold tracking-tight text-foreground">
										Матрица дефолтных моделей и пресеты
									</h2>
									<p className="mt-1 mb-0 text-xs text-muted-foreground">
										Уровень приоритета 2 (перекрывает{" "}
										<code className="rounded bg-secondary/80 px-1 py-0.5 font-mono text-[11px] text-foreground">
											defaultModel
										</code>{" "}
										из{" "}
										<code className="rounded bg-secondary/80 px-1 py-0.5 font-mono text-[11px] text-foreground">agents/*.md</code>
										)
									</p>
								</div>
								<Button
									variant="default"
									size="sm"
									disabled={s.saving}
									onClick={() =>
										void s.saveSettingsPatch(
											{
												role_defaults: s.settings!.role_defaults,
												role_efforts: s.settings!.role_efforts,
												model_presets: s.settings!.model_presets,
											},
											"Матрица моделей и пресеты сохранены.",
										)
									}
								>
									<Save className="size-3.5" />
									Сохранить матрицу
								</Button>
							</div>

							<div className="overflow-x-auto rounded-2xl border border-border/75 bg-background/50 dark:bg-background/30">
								<table className="w-full min-w-[780px] border-collapse text-left text-xs">
									<thead>
										<tr className="border-b border-border/75 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
											<th className="w-[140px] px-3.5 py-2.5">Роль</th>
											<th className="min-w-[210px] px-3.5 py-2.5">По умолчанию (role_defaults)</th>
											{s.settings.model_presets.map((p) => (
												<th key={p.id} className="min-w-[200px] px-3.5 py-2.5">
													{p.label}
												</th>
											))}
										</tr>
									</thead>
									<tbody className="divide-y divide-border/50">
										{ROLES.map((role) => {
											const agentDefaultId = s.instructions?.agents.find((a) => a.id === role)?.defaultModel;
											const agentDefaultLabel =
												s.catalog.find((m) => m.id === agentDefaultId)?.label ?? agentDefaultId ?? `agents/${role}.md`;
											const roleDefaultValue = s.settings!.role_defaults[role] ?? "";
											const roleDefaultOptions = ensureModelOption(modelOptions, roleDefaultValue);

											return (
												<tr key={role} className="align-top transition-colors hover:bg-accent/30">
													<td className="px-3.5 py-3 font-mono text-xs font-semibold text-foreground">{role}</td>
													<td className="px-3.5 py-2.5">
														<div className="flex flex-col gap-1.5">
															<ModelSelect
																size="sm"
																previewSide="right"
																align="start"
																options={roleDefaultOptions}
																value={roleDefaultValue}
																onChange={(val) => s.handleUpdateRoleDefault(role, val)}
																placeholder={`По файлу: ${agentDefaultLabel}`}
																emptyOption={{
																	value: "",
																	label: `По файлу: ${agentDefaultLabel}`,
																	description: `agents/${role}.md`,
																}}
																ariaLabel={`Модель по умолчанию для ${role}`}
															/>
															<Select
																value={s.settings!.role_efforts[role] ?? "medium"}
																onValueChange={(val) => s.handleUpdateRoleEffort(role, val as ReasoningEffort)}
															>
																<SelectTrigger
																	size="sm"
																	className="font-mono text-[11px]"
																	aria-label={`Effort по умолчанию для ${role}`}
																>
																	<SelectValue />
																</SelectTrigger>
																<SelectContent>
																	{EFFORT_OPTIONS.map((opt) => (
																		<SelectItem key={opt.id} value={opt.id}>
																			Effort: {opt.label}
																		</SelectItem>
																	))}
																</SelectContent>
															</Select>
														</div>
													</td>
													{s.settings!.model_presets.map((preset, pIdx) => {
														const presetModelValue = preset.roles[role] ?? "";
														const presetModelOptions = ensureModelOption(modelOptions, presetModelValue);
														const isRightmost = pIdx >= s.settings!.model_presets.length - 1;

														return (
															<td key={preset.id} className="px-3.5 py-2.5">
																<div className="flex flex-col gap-1.5">
																	<ModelSelect
																		size="sm"
																		previewSide={isRightmost ? "left" : "right"}
																		align={isRightmost ? "end" : "start"}
																		options={presetModelOptions}
																		value={presetModelValue}
																		onChange={(val) => s.handleUpdatePresetRole(pIdx, role, val)}
																		placeholder="—"
																		ariaLabel={`Модель для ${role} в пресете ${preset.label}`}
																	/>
																	<Select
																		value={preset.efforts?.[role] ?? s.settings!.role_efforts[role] ?? "medium"}
																		onValueChange={(val) => s.handleUpdatePresetEffort(pIdx, role, val as ReasoningEffort)}
																	>
																		<SelectTrigger
																			size="sm"
																			className="font-mono text-[11px]"
																			aria-label={`Effort для ${role} в пресете ${preset.label}`}
																		>
																			<SelectValue />
																		</SelectTrigger>
																		<SelectContent>
																			{EFFORT_OPTIONS.map((opt) => (
																				<SelectItem key={opt.id} value={opt.id}>
																					Effort: {opt.label}
																				</SelectItem>
																			))}
																		</SelectContent>
																	</Select>
																</div>
															</td>
														);
													})}
												</tr>
											);
										})}
									</tbody>
								</table>
							</div>
						</BentoCard>
					</div>
				)}

				{s.section === "repos" && s.settings && (
					<BentoCard techCode="REPOS // 04" className="flex flex-col gap-4 p-5">
						<div className="pr-24">
							<h2 className="m-0 text-sm font-semibold tracking-tight text-foreground">Локальные фронтенд-репозитории</h2>
							<p className="mt-1 mb-0 text-xs text-muted-foreground">
								Сохранённые проекты отображаются в выпадающем списке при запуске новой задачи.
							</p>
						</div>

						{s.settings.repos.length === 0 ? (
							<div className="rounded-2xl border border-dashed border-border/80 bg-background/40 px-4 py-6 text-center text-xs text-muted-foreground">
								Список репозиториев пока пуст.
							</div>
						) : (
							<div className="overflow-x-auto rounded-2xl border border-border/75 bg-background/50 dark:bg-background/30">
								<table className="w-full border-collapse text-left text-xs">
									<thead>
										<tr className="border-b border-border/75 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
											<th className="px-3.5 py-2.5">Название</th>
											<th className="px-3.5 py-2.5">Локальный путь</th>
											<th className="px-3.5 py-2.5">Ветка</th>
											<th className="px-3.5 py-2.5 text-right" />
										</tr>
									</thead>
									<tbody className="divide-y divide-border/50">
										{s.settings.repos.map((r) => (
											<tr key={r.id} className="transition-colors hover:bg-accent/40">
												<td className="px-3.5 py-2.5 font-semibold text-foreground">{r.name}</td>
												<td className="px-3.5 py-2.5 font-mono text-muted-foreground">{r.path}</td>
												<td className="px-3.5 py-2.5 font-mono text-foreground">{r.defaultBranch ?? "HEAD"}</td>
												<td className="px-3.5 py-2.5 text-right">
													<Button
														variant="destructive"
														size="icon-sm"
														onClick={() => void s.handleDeleteRepo(r.id)}
														title="Удалить репозиторий"
													>
														<Trash2 className="size-3.5" />
													</Button>
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
						)}

						<div className="flex flex-col gap-2.5">
							<div className="flex flex-wrap items-center gap-2">
								<Button variant="glass" size="sm" disabled={s.pickingRepoDir} onClick={() => void s.handlePickRepoDirectory()}>
									<FolderOpen className="size-3.5" />
									{s.pickingRepoDir ? "Выбор папки..." : "Выбрать папку (Finder)"}
								</Button>
								<Button variant="glass" size="sm" onClick={() => s.setShowRepoDirBrowser(true)}>
									<FolderSearch className="size-3.5" />
									Обзор папок
								</Button>
								<span className="text-[11px] text-muted-foreground">Название и путь подставятся автоматически</span>
							</div>

							<div className="grid grid-cols-1 items-center gap-2 md:grid-cols-[1fr_2fr_130px_auto]">
								<Input
									placeholder="Название (напр. Web App)"
									value={s.newRepo.name}
									onChange={(e) => s.setNewRepo({ ...s.newRepo, name: e.target.value })}
								/>
								<Input
									className="font-mono text-xs"
									placeholder="Выберите папку кнопкой выше или введите путь"
									value={s.newRepo.path}
									onChange={(e) => s.setNewRepo({ ...s.newRepo, path: e.target.value })}
								/>
								<Input
									className="font-mono text-xs"
									placeholder="main"
									value={s.newRepo.defaultBranch}
									onChange={(e) => s.setNewRepo({ ...s.newRepo, defaultBranch: e.target.value })}
								/>
								<Button variant="default" size="sm" disabled={s.saving} onClick={() => void s.handleAddRepo()}>
									<Plus className="size-3.5" />
									Добавить
								</Button>
							</div>
						</div>
					</BentoCard>
				)}

				{s.section === "limits" && s.settings && (
					<BentoCard techCode="LIMITS // 05" className="flex max-w-3xl flex-col gap-4 p-5">
						<div className="pr-24">
							<h2 className="m-0 text-sm font-semibold tracking-tight text-foreground">
								Лимиты выполнения по умолчанию и TTL очистки
							</h2>
							<p className="mt-1 mb-0 text-xs text-muted-foreground">
								Эти значения подставляются в новые задачи (их можно переопределить при запуске каждой задачи).
							</p>
						</div>

						<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
							<div className="flex flex-col gap-2 rounded-2xl border border-border/75 bg-background/55 p-3.5 dark:bg-background/35">
								<div className="flex items-center justify-between gap-2">
									<label className="text-xs font-semibold text-foreground" htmlFor="lim-steps">
										Макс. шагов агента (<code className="font-mono text-[11px] text-muted-foreground">maxSteps</code>)
									</label>
									<label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium whitespace-nowrap text-cyan-700 dark:text-[var(--model-accent)]">
										<input
											type="checkbox"
											className="size-3.5 rounded accent-[var(--model-accent)]"
											checked={s.settings.limits.maxSteps === null}
											onChange={(e) => s.handleToggleNullableLimit("maxSteps", e.target.checked, 25)}
										/>
										<span>Безлимит</span>
									</label>
								</div>
								<Input
									id="lim-steps"
									type="number"
									min={1}
									disabled={s.settings.limits.maxSteps === null}
									className="font-mono text-xs tabular-nums"
									value={s.settings.limits.maxSteps ?? ""}
									placeholder={s.settings.limits.maxSteps === null ? "∞ Без ограничений" : "25"}
									onChange={(e) => s.handleLimitChange("maxSteps", e.target.value)}
								/>
							</div>

							<div className="flex flex-col gap-2 rounded-2xl border border-border/75 bg-background/55 p-3.5 dark:bg-background/35">
								<div className="flex items-center justify-between gap-2">
									<label className="text-xs font-semibold text-foreground" htmlFor="lim-tokens">
										Макс. токенов ответа (<code className="font-mono text-[11px] text-muted-foreground">maxOutputTokens</code>)
									</label>
									<label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium whitespace-nowrap text-cyan-700 dark:text-[var(--model-accent)]">
										<input
											type="checkbox"
											className="size-3.5 rounded accent-[var(--model-accent)]"
											checked={s.settings.limits.maxOutputTokens === null}
											onChange={(e) => s.handleToggleNullableLimit("maxOutputTokens", e.target.checked, 16384)}
										/>
										<span>Авто / ∞</span>
									</label>
								</div>
								<Input
									id="lim-tokens"
									type="number"
									min={256}
									step={1024}
									disabled={s.settings.limits.maxOutputTokens === null}
									className="font-mono text-xs tabular-nums"
									value={s.settings.limits.maxOutputTokens ?? ""}
									placeholder={s.settings.limits.maxOutputTokens === null ? "По умолчанию модели" : "16384"}
									onChange={(e) => s.handleLimitChange("maxOutputTokens", e.target.value)}
								/>
							</div>

							<div className="flex flex-col gap-2 rounded-2xl border border-border/75 bg-background/55 p-3.5 dark:bg-background/35">
								<div className="flex items-center justify-between gap-2">
									<label className="text-xs font-semibold text-foreground" htmlFor="lim-budget">
										Бюджет на задачу, $ (<code className="font-mono text-[11px] text-muted-foreground">maxBudgetUsd</code>)
									</label>
									<label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium whitespace-nowrap text-cyan-700 dark:text-[var(--model-accent)]">
										<input
											type="checkbox"
											className="size-3.5 rounded accent-[var(--model-accent)]"
											checked={s.settings.limits.maxBudgetUsd === null}
											onChange={(e) => s.handleToggleNullableLimit("maxBudgetUsd", e.target.checked, 5)}
										/>
										<span>Безлимит</span>
									</label>
								</div>
								<Input
									id="lim-budget"
									type="number"
									min={0.05}
									step={0.5}
									disabled={s.settings.limits.maxBudgetUsd === null}
									className="font-mono text-xs tabular-nums"
									value={s.settings.limits.maxBudgetUsd ?? ""}
									placeholder={s.settings.limits.maxBudgetUsd === null ? "∞ Без ограничений" : "5.00"}
									onChange={(e) => s.handleLimitChange("maxBudgetUsd", e.target.value)}
								/>
							</div>

							<div className="flex flex-col gap-2 rounded-2xl border border-border/75 bg-background/55 p-3.5 dark:bg-background/35">
								<label className="text-xs font-semibold text-foreground" htmlFor="lim-gate">
									Попыток Quality Gate (<code className="font-mono text-[11px] text-muted-foreground">maxGateRetries</code>)
								</label>
								<Input
									id="lim-gate"
									type="number"
									min={1}
									className="font-mono text-xs tabular-nums"
									value={s.settings.limits.maxGateRetries}
									onChange={(e) => s.handleLimitChange("maxGateRetries", e.target.value)}
								/>
							</div>

							<div className="flex flex-col gap-2 rounded-2xl border border-border/75 bg-background/55 p-3.5 dark:bg-background/35">
								<label className="text-xs font-semibold text-foreground" htmlFor="lim-review">
									Кругов ревью (<code className="font-mono text-[11px] text-muted-foreground">maxReviewRounds</code>)
								</label>
								<Input
									id="lim-review"
									type="number"
									min={1}
									className="font-mono text-xs tabular-nums"
									value={s.settings.limits.maxReviewRounds}
									onChange={(e) => s.handleLimitChange("maxReviewRounds", e.target.value)}
								/>
							</div>

							<div className="flex flex-col gap-2 rounded-2xl border border-border/75 bg-background/55 p-3.5 dark:bg-background/35">
								<label className="text-xs font-semibold text-foreground" htmlFor="lim-conc">
									Семафор гейтов (<code className="font-mono text-[11px] text-muted-foreground">maxConcurrentGates</code>)
								</label>
								<Input
									id="lim-conc"
									type="number"
									min={1}
									className="font-mono text-xs tabular-nums"
									value={s.settings.limits.maxConcurrentGates}
									onChange={(e) => s.handleLimitChange("maxConcurrentGates", e.target.value)}
								/>
							</div>

							<div className="flex flex-col gap-2 rounded-2xl border border-border/75 bg-background/55 p-3.5 dark:bg-background/35">
								<label className="text-xs font-semibold text-foreground" htmlFor="lim-ttl">
									TTL очистки <code className="font-mono text-[11px] text-muted-foreground">.runs/</code> в днях (
									<code className="font-mono text-[11px] text-muted-foreground">traceTtlDays</code>)
								</label>
								<Input
									id="lim-ttl"
									type="number"
									min={1}
									className="font-mono text-xs tabular-nums"
									value={s.settings.limits.traceTtlDays}
									onChange={(e) => s.handleLimitChange("traceTtlDays", e.target.value)}
								/>
							</div>
						</div>

						<div className="flex justify-end pt-1">
							<Button
								variant="default"
								size="sm"
								disabled={s.saving}
								onClick={() => void s.saveSettingsPatch({ limits: s.settings!.limits }, "Лимиты сохранены.")}
							>
								<Save className="size-3.5" />
								Сохранить лимиты
							</Button>
						</div>
					</BentoCard>
				)}

				{s.section === "instructions" && s.instructions && (
					<div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
						<BentoCard techCode="FILES // 06" className="flex flex-col gap-3 p-4">
							<div className="pr-16 font-pixel text-[10px] tracking-[0.1em] text-muted-foreground uppercase">
								Агенты (agents/*.md)
							</div>
							<div className="flex flex-col gap-1">
								{s.instructions.agents.map((a) => {
									const active = s.docType === "agents" && s.docId === a.id;
									return (
										<Button
											key={a.id}
											variant={active ? "default" : "ghost"}
											size="sm"
											className="w-full justify-start font-mono text-xs"
											onClick={() => void s.loadInstructionDoc("agents", a.id)}
										>
											{a.id}.md
										</Button>
									);
								})}
							</div>

							<div className="mt-2 font-pixel text-[10px] tracking-[0.1em] text-muted-foreground uppercase">
								Скиллы (skills/*.md)
							</div>
							<div className="flex flex-col gap-1">
								{s.instructions.skills.map((sk) => {
									const active = s.docType === "skills" && s.docId === sk.id;
									return (
										<Button
											key={sk.id}
											variant={active ? "default" : "ghost"}
											size="sm"
											className="w-full justify-start font-mono text-xs"
											onClick={() => void s.loadInstructionDoc("skills", sk.id)}
										>
											{sk.id}.md
										</Button>
									);
								})}
							</div>

							<div className="mt-1 flex items-center gap-1.5">
								<Input
									className="h-8 font-mono text-xs"
									placeholder="new-skill-id"
									value={s.newSkillId}
									onChange={(e) => s.setNewSkillId(e.target.value)}
								/>
								<Button variant="glass" size="icon-sm" title="Создать новый скилл" onClick={s.handleCreateNewSkill}>
									<Plus className="size-3.5" />
								</Button>
							</div>
						</BentoCard>

						<BentoCard techCode="EDITOR // 07" className="flex flex-col gap-3 p-5">
							<div className="flex flex-wrap items-center justify-between gap-2 pr-24">
								<strong className="font-mono text-sm font-semibold text-foreground">
									{s.docId ? `${s.docType}/${s.docId}.md` : "Выберите файл слева"}
								</strong>
								<Button
									variant="default"
									size="sm"
									disabled={!s.docId || s.saving}
									onClick={() => void s.handleSaveInstruction()}
								>
									<Save className="size-3.5" />
									{s.saving ? "Сохранение..." : "Сохранить .md"}
								</Button>
							</div>

							<Textarea
								className="min-h-[440px] font-mono text-xs leading-relaxed"
								value={s.docRaw}
								onChange={(e) => s.setDocRaw(e.target.value)}
								placeholder="YAML frontmatter + Markdown..."
							/>
						</BentoCard>
					</div>
				)}

				<DirectoryPickerModal
					open={s.showRepoDirBrowser}
					initialPath={s.newRepo.path || undefined}
					onClose={() => s.setShowRepoDirBrowser(false)}
					onSelect={(dirPath, dirName) => {
						s.setNewRepo((prev) => ({
							...prev,
							path: dirPath,
							name: prev.name.trim() || dirName,
						}));
					}}
				/>
			</div>
		</div>
	);
}
