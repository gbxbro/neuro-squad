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
import { useMemo } from "react";
import { DirectoryPickerModal } from "../../features/directory-picker/directory-picker-modal";
import type { ModeConfig, ReasoningEffort } from "../../shared/api/contracts";
import { cn } from "../../shared/lib/cn";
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
import { findActiveAtMention, getFolderName, useLaunchTaskForm } from "./use-launch-task-form";

export interface LaunchTaskModalProps {
	open: boolean;
	modes: ModeConfig[];
	onClose: () => void;
	onLaunched: (runId: string) => void;
}

export function LaunchTaskModal({ open, modes, onClose, onLaunched }: LaunchTaskModalProps) {
	const form = useLaunchTaskForm({ open, modes, onClose, onLaunched });
	const modelOptions = useMemo(() => mapCatalogToModelOptions(form.catalog), [form.catalog]);

	if (!open) return null;

	return (
		<>
			<div
				role="dialog"
				aria-modal="true"
				aria-label="Запуск новой задачи"
				className="fixed inset-0 z-[100] flex items-center justify-center bg-background/60 p-4 backdrop-blur-md dark:bg-black/70"
				onClick={(e) => {
					if (e.target === e.currentTarget && !form.submitting) onClose();
				}}
			>
				<BentoCard techCode="LAUNCH // CORE" className="flex max-h-[90vh] w-full max-w-[780px] flex-col overflow-hidden">
					<form className="flex min-h-0 flex-1 flex-col overflow-hidden" onSubmit={form.handleSubmit}>
						<div className="flex shrink-0 items-center justify-between gap-3 border-b border-border/60 px-5 py-3.5">
							<div className="flex items-center gap-2">
								<h2 className="m-0 text-base font-semibold tracking-tight text-foreground">Новая задача</h2>
							</div>
							<Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Закрыть">
								<X className="size-4" />
							</Button>
						</div>

						<div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5">
							{form.error && (
								<div className="rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive dark:text-red-200">
									{form.error}
								</div>
							)}

							<div className="grid grid-cols-1 gap-4 md:grid-cols-2">
								<div className="flex flex-col gap-1.5">
									<div className="flex items-center justify-between gap-2">
										<label className="text-xs font-medium text-muted-foreground" htmlFor="launch-repo">
											Директория проекта
										</label>
										<div className="inline-flex gap-1">
											<Button
												variant="glass"
												size="xs"
												disabled={form.pickingDir}
												onClick={() => void form.handleNativePickDirectory()}
												title="Открыть системный выбор папки (Finder)"
											>
												<FolderOpen className="size-3" />
												{form.pickingDir ? "Выбор..." : "Выбрать папку"}
											</Button>
											<Button
												variant="glass"
												size="xs"
												onClick={() => form.setShowDirBrowser(true)}
												title="Выбрать папку во встроенном проводнике"
											>
												<FolderSearch className="size-3" />
												Обзор
											</Button>
										</div>
									</div>

									{form.repos.length > 0 ? (
										<>
											<Select value={form.selectedRepo || "__custom__"} onValueChange={(val) => form.setSelectedRepo(val)}>
												<SelectTrigger id="launch-repo">
													<SelectValue placeholder="Выберите репозиторий..." />
												</SelectTrigger>
												<SelectContent>
													{form.repos.map((r) => (
														<SelectItem key={r.id} value={r.path}>
															{r.name}
														</SelectItem>
													))}
													<SelectItem value="__custom__">Другая директория...</SelectItem>
												</SelectContent>
											</Select>
											{form.selectedRepo && form.selectedRepo !== "__custom__" && (
												<div className="truncate font-mono text-[11px] text-muted-foreground">{form.selectedRepo}</div>
											)}
											{(form.selectedRepo === "__custom__" || !form.selectedRepo) && (
												<Input
													className="font-mono text-xs"
													placeholder="Выберите кнопкой выше или введите путь..."
													value={form.customRepoPath}
													onChange={(e) => form.setCustomRepoPath(e.target.value)}
												/>
											)}
										</>
									) : (
										<Input
											id="launch-repo"
											className="font-mono text-xs"
											placeholder="Нажмите «Выбрать папку» или «Обзор»..."
											value={form.customRepoPath}
											onChange={(e) => form.setCustomRepoPath(e.target.value)}
										/>
									)}
								</div>

								<div className="flex flex-col gap-1.5">
									<label className="text-xs font-medium text-muted-foreground" htmlFor="launch-task-key">
										Номер задачи
									</label>
									<Input
										id="launch-task-key"
										className="font-mono"
										placeholder="FRONT-412"
										value={form.taskKey}
										onChange={(e) => form.setTaskKey(e.target.value)}
									/>
								</div>
							</div>

							<div className="flex flex-col gap-2">
								<span className="text-xs font-medium text-muted-foreground">Режим работы</span>
								<div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
									{modes.map((m) => {
										const selected = form.mode === m.id;
										return (
											<button
												key={m.id}
												type="button"
												onClick={() => form.setMode(m.id)}
												className={cn(
													"flex flex-col gap-1.5 rounded-2xl border p-3 text-left transition-all outline-none",
													"focus-visible:ring-2 focus-visible:ring-[var(--model-accent)]/45",
													selected
														? "border-[var(--model-accent)] bg-[var(--model-accent)]/10 shadow-sm"
														: "border-border/75 bg-background/55 hover:border-foreground/20 hover:bg-card/85 dark:bg-card/55",
												)}
											>
												<div className="flex items-center justify-between gap-2">
													<strong className="text-[13px] font-semibold text-foreground">{m.name}</strong>
													<Badge
														variant="pixel"
														tone={m.badge === "read-only" ? "info" : "warning"}
														className="px-1.5 py-0 text-[9px]"
													>
														{m.badge === "read-only" ? "Read-Only" : "Writes"}
													</Badge>
												</div>
												<span className="text-[11px] leading-snug text-muted-foreground">{m.description}</span>
											</button>
										);
									})}
								</div>
							</div>

							<div className="flex flex-col gap-1.5">
								<div className="flex flex-wrap items-center justify-between gap-2">
									<label className="text-xs font-medium text-muted-foreground" htmlFor="launch-prompt">
										Описание задачи (промпт) <span className="font-normal opacity-80">— введите @ для ссылки на файл/папку</span>
									</label>
									<Button
										variant="glass"
										size="xs"
										disabled={!form.effectiveRepoPath}
										onClick={form.handleTriggerAtButton}
										title={form.effectiveRepoPath ? "Вставить ссылку на файл или папку проекта" : "Сначала выберите директорию"}
									>
										<AtSign className="size-3" />
										Файл / папка
									</Button>
								</div>

								<div className="relative">
									<Textarea
										ref={form.promptRef}
										id="launch-prompt"
										rows={4}
										placeholder="Например: разбери @frontend/src/shared/ и найди проблемы типизации..."
										value={form.prompt}
										onChange={(e) => {
											const val = e.target.value;
											const pos = e.target.selectionStart ?? val.length;
											form.setPrompt(val);
											form.setAtAnchor(findActiveAtMention(val, pos));
										}}
										onClick={(e) => {
											const el = e.currentTarget;
											form.setAtAnchor(findActiveAtMention(el.value, el.selectionStart ?? el.value.length));
										}}
										onKeyDown={(e) => {
											if (!form.atAnchor) return;
											if (e.key === "ArrowDown") {
												e.preventDefault();
												form.setAtIndex((prev) => (form.atItems.length > 0 ? (prev + 1) % form.atItems.length : 0));
											} else if (e.key === "ArrowUp") {
												e.preventDefault();
												form.setAtIndex((prev) =>
													form.atItems.length > 0 ? (prev - 1 + form.atItems.length) % form.atItems.length : 0,
												);
											} else if ((e.key === "Enter" || e.key === "Tab") && form.atItems.length > 0) {
												e.preventDefault();
												const chosen = form.atItems[Math.min(form.atIndex, form.atItems.length - 1)];
												if (chosen) form.insertAtItem(chosen);
											} else if (e.key === "Escape") {
												e.preventDefault();
												form.setAtAnchor(null);
											}
										}}
									/>

									{form.atAnchor && (
										<div
											role="listbox"
											aria-label="Файлы и папки проекта"
											className="absolute right-0 left-0 top-[calc(100%+6px)] z-50 overflow-hidden rounded-2xl surface-glass shadow-[0_18px_44px_-16px_rgba(17,19,23,0.3)] dark:shadow-[0_22px_50px_-14px_rgba(0,0,0,0.8)]"
										>
											<div className="flex items-center justify-between gap-2 border-b border-border/60 bg-secondary/45 px-3 py-1.5 text-[11px] text-muted-foreground">
												<span>
													{form.effectiveRepoPath
														? `Файлы и папки (${getFolderName(form.effectiveRepoPath)})${form.atAnchor.query ? ` · поиск: ${form.atAnchor.query}` : ""}`
														: "Сначала выберите директорию проекта"}
												</span>
												<span className="font-mono text-[10px]">↑↓ · Enter · Esc</span>
											</div>
											{!form.effectiveRepoPath ? (
												<div className="p-3 text-xs text-muted-foreground">Выберите директорию выше, чтобы искать файлы.</div>
											) : form.atLoading ? (
												<div className="p-3 text-xs text-muted-foreground">Поиск...</div>
											) : form.atItems.length === 0 ? (
												<div className="p-3 text-xs text-muted-foreground">Ничего не найдено по «{form.atAnchor.query}».</div>
											) : (
												<div className="flex max-h-56 flex-col overflow-y-auto p-1.5">
													{form.atItems.map((item, idx) => (
														<button
															key={`${item.type}:${item.path}`}
															type="button"
															onMouseEnter={() => form.setAtIndex(idx)}
															onMouseDown={(e) => {
																e.preventDefault();
																form.insertAtItem(item);
															}}
															className={cn(
																"flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs transition-colors",
																idx === form.atIndex ? "bg-accent text-accent-foreground" : "text-foreground hover:bg-accent/60",
															)}
														>
															{item.type === "dir" ? (
																<Folder className="size-3.5 shrink-0 text-[var(--model-accent)]" />
															) : (
																<FileText className="size-3.5 shrink-0 text-muted-foreground" />
															)}
															<span className="min-w-0 flex-1 truncate font-mono">
																{item.path}
																{item.type === "dir" ? "/" : ""}
															</span>
															<span className="font-pixel text-[9px] text-muted-foreground uppercase">
																{item.type === "dir" ? "DIR" : "FILE"}
															</span>
														</button>
													))}
												</div>
											)}
										</div>
									)}
								</div>

								{form.mentionedPaths.length > 0 && (
									<div className="flex flex-wrap gap-1.5 pt-0.5">
										{form.mentionedPaths.map((m) => (
											<span
												key={m}
												className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-secondary/70 px-2.5 py-0.5 font-mono text-[11px] text-foreground"
											>
												{m.endsWith("/") ? (
													<Folder className="size-3 text-[var(--model-accent)]" />
												) : (
													<FileText className="size-3 text-muted-foreground" />
												)}
												<span>@{m}</span>
												<button
													type="button"
													onClick={() => form.handleRemoveMentionChip(m)}
													aria-label={`Убрать @${m}`}
													className="rounded-full p-0.5 text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
												>
													<X className="size-2.5" />
												</button>
											</span>
										))}
									</div>
								)}
							</div>

							<div className="flex flex-col gap-2">
								<span className="text-xs font-medium text-muted-foreground">Пресет</span>
								<div className="flex flex-wrap gap-2">
									{form.presets.map((p) => (
										<Button
											key={p.id}
											variant="pill"
											size="sm"
											data-active={form.selectedPreset === p.id}
											onClick={() => form.handleSelectPreset(p)}
										>
											{p.label}
										</Button>
									))}
									<Button
										variant="pill"
										size="sm"
										data-active={form.selectedPreset === "custom"}
										onClick={() => form.setSelectedPreset("custom")}
									>
										<Sliders className="size-3" />
										Кастом
									</Button>
								</div>

								{form.missingProviders.size > 0 && (
									<div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-amber-500/45 bg-amber-500/12 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
										<div className="flex min-w-0 flex-1 items-start gap-2">
											<AlertTriangle className="mt-0.5 size-4 shrink-0" />
											<span>
												Для выбранных ролей провайдер не подключён:{" "}
												<strong className="font-mono">
													{form.missingRoleEntries.map((m) => `${m.role} → ${m.provider}`).join(", ")}
												</strong>
												.{" "}
												{form.missingProviders.has("claude-code") || form.missingProviders.has("openai-codex")
													? "Выполните вход через OAuth или смените модель ниже."
													: "Выберите другой пресет или смените модель для этих ролей ниже (или добавьте ключ в `.env`)."}
											</span>
										</div>
										<div className="inline-flex gap-1.5">
											{form.missingProviders.has("claude-code") && (
												<Button size="xs" disabled={form.loggingInClaude} onClick={() => void form.handleClaudeOAuthLogin()}>
													<LogIn className="size-3" />
													{form.loggingInClaude ? "Ждём браузер..." : "Войти Claude OAuth"}
												</Button>
											)}
											{form.missingProviders.has("openai-codex") && (
												<Button size="xs" disabled={form.loggingInCodex} onClick={() => void form.handleCodexOAuthLogin()}>
													<LogIn className="size-3" />
													{form.loggingInCodex ? "Ждём браузер..." : "Войти ChatGPT OAuth"}
												</Button>
											)}
										</div>
									</div>
								)}
							</div>

							<div className="flex flex-col gap-2">
								<div className="flex flex-wrap items-center justify-between gap-2">
									<span className="text-xs font-medium text-muted-foreground">
										Модели и effort по ролям{" "}
										<span className="font-normal opacity-80">
											({form.showAllRoles ? "все 5 ролей" : `активные в режиме «${form.activeModeConfig?.name ?? form.mode}»`})
										</span>
									</span>
									<div className="flex flex-wrap items-center gap-2">
										<div className="w-[215px]">
											<ModelSelect
												options={modelOptions}
												value=""
												onChange={(modelId) => form.handleApplyModelToAll(modelId)}
												placeholder="Назначить всем ролям..."
												ariaLabel="Применить одну модель ко всем ролям"
												size="sm"
												previewSide="left"
												align="end"
											/>
										</div>
										<Button variant="glass" size="sm" onClick={() => form.setShowAllRoles((v) => !v)}>
											{form.showAllRoles ? "Только роли режима" : "Все 5 ролей"}
										</Button>
									</div>
								</div>

								<div className="overflow-hidden rounded-2xl border border-border/75 bg-background/50 dark:bg-card/55">
									<div className="grid grid-cols-[150px_minmax(0,1fr)_110px] items-center gap-2.5 border-b border-border/60 bg-secondary/45 px-3 py-2 font-pixel text-[10px] tracking-[0.1em] text-muted-foreground uppercase">
										<span>Роль</span>
										<span>Модель</span>
										<span>Effort</span>
									</div>
									<div className="flex flex-col divide-y divide-border/50">
										{form.visibleRoles.map((role) => {
											const currentModelId = form.roleModels[role.id];
											const currentEffort = form.roleEfforts[role.id];
											const isUsedInMode = form.activeModeRoles.has(role.id);
											const roleModelOptions = ensureModelOption(modelOptions, currentModelId);

											return (
												<div
													key={role.id}
													className={cn(
														"grid grid-cols-1 items-center gap-2 px-3 py-2 sm:grid-cols-[150px_minmax(0,1fr)_110px] sm:gap-2.5",
														!isUsedInMode && "opacity-55",
													)}
												>
													<label className="truncate text-xs font-medium text-foreground" htmlFor={`role-model-${role.id}`}>
														{role.label}
													</label>
													<ModelSelect
														id={`role-model-${role.id}`}
														size="sm"
														options={roleModelOptions}
														value={currentModelId}
														onChange={(val) => form.handleRoleModelChange(role.id, val)}
														previewSide="right"
													/>
													<Select
														value={currentEffort}
														onValueChange={(val) => form.handleRoleEffortChange(role.id, val as ReasoningEffort)}
													>
														<SelectTrigger
															id={`role-effort-${role.id}`}
															size="sm"
															aria-label={`Effort для ${role.shortLabel}`}
															className="font-mono"
														>
															<SelectValue />
														</SelectTrigger>
														<SelectContent>
															{EFFORT_OPTIONS.map((opt) => (
																<SelectItem key={opt.id} value={opt.id}>
																	{opt.label}
																</SelectItem>
															))}
														</SelectContent>
													</Select>
												</div>
											);
										})}
									</div>
								</div>
							</div>

							<div className="flex flex-col gap-2">
								<button
									type="button"
									onClick={() => form.setLimitsOpen((v) => !v)}
									aria-expanded={form.limitsOpen}
									className="flex w-full items-center justify-between gap-2 rounded-2xl border border-border/75 bg-background/55 px-3.5 py-2.5 text-left text-xs font-medium text-foreground transition-colors hover:bg-card/85 dark:bg-card/55"
								>
									<span className="inline-flex items-center gap-2">
										{form.limitsOpen ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
										<Gauge className="size-3.5 text-[var(--model-accent)]" />
										<span>Лимиты задачи (шаги, токены, бюджет)</span>
									</span>
									<span className="font-mono text-[11px] text-muted-foreground tabular-nums">{form.limitsSummaryText}</span>
								</button>

								{form.limitsOpen && (
									<div className="grid grid-cols-1 gap-2.5 rounded-2xl border border-border/75 bg-background/45 p-3 sm:grid-cols-2 lg:grid-cols-3 dark:bg-card/45">
										<div className="flex flex-col gap-1.5 rounded-xl border border-border/60 bg-card/70 p-2.5">
											<div className="flex items-center justify-between gap-2">
												<label className="text-[11px] font-medium text-muted-foreground" htmlFor="run-lim-steps">
													Макс. шагов агента
												</label>
												<label className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-muted-foreground">
													<input
														type="checkbox"
														className="accent-[var(--model-accent)]"
														checked={form.taskLimits.maxStepsUnlimited}
														onChange={(e) => form.setTaskLimits({ ...form.taskLimits, maxStepsUnlimited: e.target.checked })}
													/>
													<span>Безлимит</span>
												</label>
											</div>
											<Input
												id="run-lim-steps"
												type="number"
												min={1}
												disabled={form.taskLimits.maxStepsUnlimited}
												className="h-8 font-mono text-xs tabular-nums"
												value={form.taskLimits.maxStepsUnlimited ? "" : form.taskLimits.maxSteps}
												placeholder={form.taskLimits.maxStepsUnlimited ? "∞ Без ограничений" : "25"}
												onChange={(e) => form.setTaskLimits({ ...form.taskLimits, maxSteps: e.target.value })}
											/>
										</div>

										<div className="flex flex-col gap-1.5 rounded-xl border border-border/60 bg-card/70 p-2.5">
											<div className="flex items-center justify-between gap-2">
												<label className="text-[11px] font-medium text-muted-foreground" htmlFor="run-lim-tokens">
													Макс. токенов ответа
												</label>
												<label className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-muted-foreground">
													<input
														type="checkbox"
														className="accent-[var(--model-accent)]"
														checked={form.taskLimits.maxTokensUnlimited}
														onChange={(e) => form.setTaskLimits({ ...form.taskLimits, maxTokensUnlimited: e.target.checked })}
													/>
													<span>Авто / ∞</span>
												</label>
											</div>
											<Input
												id="run-lim-tokens"
												type="number"
												min={256}
												step={1024}
												disabled={form.taskLimits.maxTokensUnlimited}
												className="h-8 font-mono text-xs tabular-nums"
												value={form.taskLimits.maxTokensUnlimited ? "" : form.taskLimits.maxOutputTokens}
												placeholder={form.taskLimits.maxTokensUnlimited ? "По умолчанию модели" : "16384"}
												onChange={(e) => form.setTaskLimits({ ...form.taskLimits, maxOutputTokens: e.target.value })}
											/>
										</div>

										<div className="flex flex-col gap-1.5 rounded-xl border border-border/60 bg-card/70 p-2.5">
											<div className="flex items-center justify-between gap-2">
												<label className="text-[11px] font-medium text-muted-foreground" htmlFor="run-lim-budget">
													Бюджет задачи (USD)
												</label>
												<label className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-muted-foreground">
													<input
														type="checkbox"
														className="accent-[var(--model-accent)]"
														checked={form.taskLimits.maxBudgetUnlimited}
														onChange={(e) => form.setTaskLimits({ ...form.taskLimits, maxBudgetUnlimited: e.target.checked })}
													/>
													<span>Безлимит</span>
												</label>
											</div>
											<Input
												id="run-lim-budget"
												type="number"
												min={0.05}
												step={0.5}
												disabled={form.taskLimits.maxBudgetUnlimited}
												className="h-8 font-mono text-xs tabular-nums"
												value={form.taskLimits.maxBudgetUnlimited ? "" : form.taskLimits.maxBudgetUsd}
												placeholder={form.taskLimits.maxBudgetUnlimited ? "∞ Без ограничений" : "5.00"}
												onChange={(e) => form.setTaskLimits({ ...form.taskLimits, maxBudgetUsd: e.target.value })}
											/>
										</div>

										<div className="flex flex-col gap-1.5 rounded-xl border border-border/60 bg-card/70 p-2.5">
											<label className="text-[11px] font-medium text-muted-foreground" htmlFor="run-lim-gate">
												Повторов Quality Gate
											</label>
											<Input
												id="run-lim-gate"
												type="number"
												min={1}
												className="h-8 font-mono text-xs tabular-nums"
												value={form.taskLimits.maxGateRetries}
												onChange={(e) => form.setTaskLimits({ ...form.taskLimits, maxGateRetries: e.target.value })}
											/>
										</div>

										<div className="flex flex-col gap-1.5 rounded-xl border border-border/60 bg-card/70 p-2.5">
											<label className="text-[11px] font-medium text-muted-foreground" htmlFor="run-lim-review">
												Кругов ревью
											</label>
											<Input
												id="run-lim-review"
												type="number"
												min={1}
												className="h-8 font-mono text-xs tabular-nums"
												value={form.taskLimits.maxReviewRounds}
												onChange={(e) => form.setTaskLimits({ ...form.taskLimits, maxReviewRounds: e.target.value })}
											/>
										</div>
									</div>
								)}
							</div>

							{form.skills.length > 0 && (
								<div className="flex flex-col gap-2">
									<span className="text-xs font-medium text-muted-foreground">Закрепить скиллы в контексте (Pinned Skills)</span>
									<div className="flex flex-wrap gap-2">
										{form.skills.map((skill) => {
											const checked = form.selectedSkills.includes(skill.id);
											return (
												<label
													key={skill.id}
													title={skill.description}
													className={cn(
														"inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1 text-xs transition-colors select-none",
														checked
															? "border-[var(--model-accent)] bg-[var(--model-accent)]/12 text-foreground"
															: "border-border/75 bg-background/55 text-muted-foreground hover:text-foreground",
													)}
												>
													<input
														type="checkbox"
														className="accent-[var(--model-accent)]"
														checked={checked}
														onChange={() => form.toggleSkill(skill.id)}
													/>
													<span className="font-mono text-[11px]">{skill.id}</span>
												</label>
											);
										})}
									</div>
								</div>
							)}
						</div>

						<div className="flex shrink-0 items-center justify-end gap-2 border-t border-border/60 px-5 py-3.5">
							<Button variant="glass" onClick={onClose} disabled={form.submitting}>
								Отмена
							</Button>
							<Button type="submit" disabled={form.submitting}>
								<Play className="size-3.5" />
								{form.submitting ? "Запуск..." : "Запустить"}
							</Button>
						</div>
					</form>
				</BentoCard>
			</div>

			<DirectoryPickerModal
				open={form.showDirBrowser}
				initialPath={form.effectiveRepoPath || undefined}
				onClose={() => form.setShowDirBrowser(false)}
				onSelect={(dirPath, dirName) => {
					void form.applyPickedDirectory(dirPath, dirName);
				}}
			/>
		</>
	);
}
