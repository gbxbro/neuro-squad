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
	Hand,
	LogIn,
	Play,
	Sliders,
	Users,
	X,
	Zap,
} from "lucide-react";
import { type MouseEvent, type ReactNode, useEffect, useMemo, useState } from "react";
import { DirectoryPickerModal } from "../../features/directory-picker/directory-picker-modal";
import type { AgentRole, ModeConfig, ReasoningEffort, StageApprovalMode } from "../../shared/api/contracts";
import { cn } from "../../shared/lib/cn";
import { STAGE_LABELS } from "../../shared/lib/formatters";
import { ensureModelOption, mapCatalogToModelOptions, type ModelOption } from "../../shared/lib/model-options";
import {
	Badge,
	Button,
	CharacterShowcase,
	CtaButton,
	Input,
	ModelSelect,
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
	Textarea,
} from "../../shared/ui";
import { SquadSlot } from "./squad-slot";
import { findActiveAtMention, getFolderName, useLaunchTaskForm } from "./use-launch-task-form";

export interface LaunchTaskModalProps {
	open: boolean;
	modes: ModeConfig[];
	onClose: () => void;
	onLaunched: (runId: string) => void;
}

const HANDOFF_OPTIONS: ReadonlyArray<{
	id: StageApprovalMode;
	title: string;
	badge: string;
	description: string;
	icon: typeof Hand;
}> = [
	{
		id: "manual",
		title: "Вручную по этапам",
		badge: "Чат + проверка",
		description:
			"Пауза после каждого этапа: вы проверяете результат справа, можете скорректировать агента в чате и затем передать дальше.",
		icon: Hand,
	},
	{
		id: "auto",
		title: "Автоматически",
		badge: "Без пауз",
		description: "Агенты сами передают задачу по цепочке этапов до финала без ручного подтверждения.",
		icon: Zap,
	},
];

function FieldLabel({
	htmlFor,
	children,
	hint,
	required = false,
}: {
	htmlFor?: string;
	children: ReactNode;
	hint?: ReactNode;
	required?: boolean;
}) {
	const content = (
		<>
			{children}
			{required && (
				<span aria-hidden="true" className="ml-0.5 text-destructive">
					*
				</span>
			)}
			{hint && <span className="font-normal text-muted-foreground/80"> — {hint}</span>}
		</>
	);
	return htmlFor ? (
		<label className="text-[12px] font-medium text-muted-foreground" htmlFor={htmlFor}>
			{content}
		</label>
	) : (
		<span className="text-[12px] font-medium text-muted-foreground">{content}</span>
	);
}

export function LaunchTaskModal({ open, modes, onClose, onLaunched }: LaunchTaskModalProps) {
	const form = useLaunchTaskForm({ open, modes, onClose, onLaunched });
	const modelOptions = useMemo(() => mapCatalogToModelOptions(form.catalog), [form.catalog]);

	const [focusedRole, setFocusedRole] = useState<AgentRole>("planner");

	useEffect(() => {
		if (!open) return;
		if (!form.visibleRoles.some((r) => r.id === focusedRole) && form.visibleRoles[0]) {
			setFocusedRole(form.visibleRoles[0].id);
		}
	}, [open, form.visibleRoles, focusedRole]);

	const showcaseRole: AgentRole = form.visibleRoles.some((r) => r.id === focusedRole)
		? focusedRole
		: (form.visibleRoles[0]?.id ?? "planner");

	const showcaseModel: ModelOption | null = useMemo(() => {
		const roleModelId = form.roleModels[showcaseRole];
		const withFallback = ensureModelOption(modelOptions, roleModelId);
		return withFallback.find((m) => m.id === roleModelId) ?? withFallback[0] ?? null;
	}, [form.roleModels, showcaseRole, modelOptions]);

	const showcaseEffort: ReasoningEffort = form.roleEfforts[showcaseRole] ?? "medium";
	const showcaseTemperature: number = form.roleTemperatures[showcaseRole] ?? 0.4;

	if (!open) return null;

	const closeOnBackdrop = (e: MouseEvent<HTMLDivElement>) => {
		if (e.target === e.currentTarget && !form.submitting) onClose();
	};

	const invalidRingClass = "ring-2 ring-destructive/65 border-destructive/50";

	return (
		<>
			<div
				role="dialog"
				aria-modal="true"
				aria-label="Запуск новой задачи"
				className="fixed inset-0 z-[100] flex items-center justify-center bg-[color-mix(in_srgb,var(--aurora-base)_45%,transparent)] p-5 backdrop-blur-xl animate-in fade-in-0 duration-200 dark:bg-black/55"
				onClick={closeOnBackdrop}
			>
				{/* Showroom composition: frosted launch form + focused squad hero on its neon underglow strip */}
				<div
					className="flex max-h-[92vh] w-full max-w-[1440px] items-center justify-center gap-8"
					onClick={closeOnBackdrop}
				>
					<div className="flex max-h-[90vh] w-full max-w-[840px] flex-col overflow-hidden rounded-[32px] surface-glass-strong text-card-foreground animate-in fade-in-0 zoom-in-[0.98] duration-200">
						<form noValidate className="flex min-h-0 flex-1 flex-col overflow-hidden" onSubmit={form.handleSubmit}>
							<div className="flex shrink-0 items-start justify-between gap-3 px-7 pt-6 pb-3">
								<div className="flex flex-col gap-1.5">
									<span className="inline-flex items-center gap-1.5 font-pixel text-[9px] tracking-[0.16em] text-muted-foreground uppercase select-none">
										<span className="size-1.5 rounded-full bg-signal shadow-[0_0_8px_var(--signal-glow)]" />
										Task // Launch
									</span>
									<h2 className="m-0 text-[30px] leading-none font-normal tracking-[-0.035em] text-foreground">Новая задача</h2>
								</div>
								<Button variant="glass" size="icon" onClick={onClose} aria-label="Закрыть">
									<X className="size-4" />
								</Button>
							</div>

							<div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-7 pt-3 pb-6">
								<div className="grid grid-cols-1 gap-5 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
									<div className="flex flex-col gap-2">
										<div className="flex items-center justify-between gap-2">
											<FieldLabel htmlFor="launch-repo" required>
												Директория проекта
											</FieldLabel>
											<div className="inline-flex gap-1.5">
												<Button
													variant="secondary"
													size="xs"
													disabled={form.pickingDir}
													onClick={() => void form.handleNativePickDirectory()}
													title="Открыть системный выбор папки (Finder)"
												>
													<FolderOpen className="size-3" />
													{form.pickingDir ? "Выбор..." : "Выбрать папку"}
												</Button>
												<Button
													variant="secondary"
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
													<SelectTrigger
														id="launch-repo"
														aria-invalid={form.invalidField === "repo"}
														className={cn(form.invalidField === "repo" && invalidRingClass)}
													>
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
													<div className="truncate px-1 font-mono text-[11px] text-muted-foreground">{form.selectedRepo}</div>
												)}
												{(form.selectedRepo === "__custom__" || !form.selectedRepo) && (
													<Input
														id="launch-repo-custom"
														aria-invalid={form.invalidField === "repo"}
														className={cn("font-mono text-xs", form.invalidField === "repo" && invalidRingClass)}
														placeholder="Выберите кнопкой выше или введите путь..."
														value={form.customRepoPath}
														onChange={(e) => form.setCustomRepoPath(e.target.value)}
													/>
												)}
											</>
										) : (
											<Input
												id="launch-repo"
												aria-invalid={form.invalidField === "repo"}
												className={cn("font-mono text-xs", form.invalidField === "repo" && invalidRingClass)}
												placeholder="Нажмите «Выбрать папку» или «Обзор»..."
												value={form.customRepoPath}
												onChange={(e) => form.setCustomRepoPath(e.target.value)}
											/>
										)}
									</div>

									<div className="flex flex-col gap-2">
										<div className="flex h-7 items-center">
											<FieldLabel htmlFor="launch-task-key" required>
												Номер задачи
											</FieldLabel>
										</div>
										<Input
											id="launch-task-key"
											aria-invalid={form.invalidField === "taskKey"}
											className={cn("font-mono", form.invalidField === "taskKey" && invalidRingClass)}
											placeholder="FRONT-412"
											value={form.taskKey}
											onChange={(e) => form.setTaskKey(e.target.value)}
										/>
									</div>
								</div>

								<div className="flex flex-col gap-2.5">
									<FieldLabel>Режим работы</FieldLabel>
									<div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
										{modes.map((m) => {
											const selected = form.mode === m.id;
											return (
												<button
													key={m.id}
													type="button"
													aria-pressed={selected}
													onClick={() => form.setMode(m.id)}
													className={cn(
														"flex flex-col gap-1.5 rounded-[20px] p-4 text-left transition-all duration-200 outline-none",
														"focus-visible:ring-2 focus-visible:ring-[var(--model-accent)]/45",
														selected
															? "bg-primary text-primary-foreground shadow-[0_16px_34px_-16px_rgba(17,21,31,0.6)] dark:shadow-[0_16px_34px_-16px_rgba(0,0,0,0.85)]"
															: "surface-tile hover:-translate-y-px hover:bg-[var(--tile-bg-hover)]",
													)}
												>
													<div className="flex items-center justify-between gap-2">
														<strong className="text-[13px] font-semibold">{m.name}</strong>
														<Badge
															variant="status"
															tone={m.badge === "read-only" ? "info" : "warning"}
															className={cn(
																"px-2 py-0 text-[10px]",
																selected &&
																	"border-white/20 bg-white/15 text-primary-foreground dark:border-black/15 dark:bg-black/10 dark:text-primary-foreground",
															)}
														>
															{m.badge === "read-only" ? "Read-Only" : "Writes"}
														</Badge>
													</div>
													<span
														className={cn(
															"text-[11px] leading-snug",
															selected ? "text-primary-foreground/70" : "text-muted-foreground",
														)}
													>
														{m.description}
													</span>
												</button>
											);
										})}
									</div>
								</div>

								<div className="flex flex-col gap-2.5">
									<FieldLabel hint="контроль перехода между агентами">Передача между этапами</FieldLabel>
									<div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
										{HANDOFF_OPTIONS.map((opt) => {
											const Icon = opt.icon;
											const selected = form.stageApprovalMode === opt.id;
											return (
												<button
													key={opt.id}
													type="button"
													aria-pressed={selected}
													onClick={() => form.setStageApprovalMode(opt.id)}
													className={cn(
														"flex flex-col gap-1.5 rounded-[20px] p-4 text-left transition-all duration-200 outline-none",
														"focus-visible:ring-2 focus-visible:ring-[var(--model-accent)]/45",
														selected
															? "bg-primary text-primary-foreground shadow-[0_16px_34px_-16px_rgba(17,21,31,0.6)] dark:shadow-[0_16px_34px_-16px_rgba(0,0,0,0.85)]"
															: "surface-tile hover:-translate-y-px hover:bg-[var(--tile-bg-hover)]",
													)}
												>
													<div className="flex items-center justify-between gap-2">
														<span className="inline-flex items-center gap-2 text-[13px] font-semibold">
															<Icon className={cn("size-3.5", selected ? "text-primary-foreground" : "text-[var(--model-accent)]")} />
															{opt.title}
														</span>
														<Badge
															variant="status"
															tone={opt.id === "manual" ? "warning" : "accent"}
															className={cn(
																"px-2 py-0 text-[10px]",
																selected &&
																	"border-white/20 bg-white/15 text-primary-foreground dark:border-black/15 dark:bg-black/10 dark:text-primary-foreground",
															)}
														>
															{opt.badge}
														</Badge>
													</div>
													<span
														className={cn(
															"text-[11px] leading-snug",
															selected ? "text-primary-foreground/75" : "text-muted-foreground",
														)}
													>
														{opt.description}
													</span>
												</button>
											);
										})}
									</div>
								</div>

								<div className="flex flex-col gap-2">
									<div className="flex flex-wrap items-center justify-between gap-2">
										<FieldLabel htmlFor="launch-prompt" required hint="введите @ для ссылки на файл/папку">
											Описание задачи (промпт)
										</FieldLabel>
										<Button
											variant="secondary"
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
											aria-invalid={form.invalidField === "prompt"}
											className={cn(form.invalidField === "prompt" && invalidRingClass)}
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
												className="absolute top-[calc(100%+6px)] right-0 left-0 z-50 overflow-hidden rounded-[20px] surface-glass-strong text-popover-foreground"
											>
												<div className="flex items-center justify-between gap-2 border-b border-hairline px-4 py-2 text-[11px] text-muted-foreground">
													<span>
														{form.effectiveRepoPath
															? `Файлы и папки (${getFolderName(form.effectiveRepoPath)})${form.atAnchor.query ? ` · поиск: ${form.atAnchor.query}` : ""}`
															: "Сначала выберите директорию проекта"}
													</span>
													<span className="font-mono text-[10px]">↑↓ · Enter · Esc</span>
												</div>
												{!form.effectiveRepoPath ? (
													<div className="p-4 text-xs text-muted-foreground">Выберите директорию выше, чтобы искать файлы.</div>
												) : form.atLoading ? (
													<div className="p-4 text-xs text-muted-foreground">Поиск...</div>
												) : form.atItems.length === 0 ? (
													<div className="p-4 text-xs text-muted-foreground">Ничего не найдено по «{form.atAnchor.query}».</div>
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
																	"flex w-full items-center gap-2 rounded-[14px] px-3 py-2 text-left text-xs transition-colors",
																	idx === form.atIndex
																		? "bg-white/75 font-medium text-foreground dark:bg-white/[0.09]"
																		: "text-foreground hover:bg-white/45 dark:hover:bg-white/[0.05]",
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
																<span className="font-mono text-[10px] text-muted-foreground uppercase">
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
													className="inline-flex items-center gap-1.5 rounded-full surface-tile py-1 pr-1.5 pl-3 font-mono text-[11px] text-foreground"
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
														className="rounded-full p-0.5 text-muted-foreground transition-colors hover:bg-white/70 hover:text-foreground dark:hover:bg-white/10"
													>
														<X className="size-2.5" />
													</button>
												</span>
											))}
										</div>
									)}
								</div>

								<div className="flex flex-col gap-2.5">
									<FieldLabel>Пресет</FieldLabel>
									<div className="flex flex-wrap gap-1.5">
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
										<div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl bg-amber-500/12 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
											<div className="flex min-w-0 flex-1 items-start gap-2">
												<AlertTriangle className="mt-0.5 size-4 shrink-0" />
												<span>
													Для выбранных ролей провайдер не подключён:{" "}
													<strong className="font-mono">
														{form.missingRoleEntries.map((m) => `${m.role} → ${m.provider}`).join(", ")}
													</strong>
													.{" "}
													{form.missingProviders.has("claude-code") || form.missingProviders.has("openai-codex") || form.missingProviders.has("google-antigravity")
														? "Выполните вход через OAuth или смените персонажа в отряде ниже."
														: "Выберите другой пресет или смените персонажа для этих ролей ниже (или добавьте ключ в `.env`)."}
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
												{form.missingProviders.has("google-antigravity") && (
													<Button size="xs" disabled={form.loggingInGoogle} onClick={() => void form.handleGoogleOAuthLogin()}>
														<LogIn className="size-3" />
														{form.loggingInGoogle ? "Ждём браузер..." : "Войти Google OAuth"}
													</Button>
												)}
											</div>
										</div>
									)}
								</div>

								{/* Squad: one character per pipeline role — click a card to open the character select */}
								<div className="flex flex-col gap-3">
									<div className="flex flex-wrap items-end justify-between gap-2">
										<div className="flex flex-col gap-0.5">
											<span className="text-[15px] font-semibold tracking-tight text-foreground">Отряд агентов</span>
											<span className="text-[11.5px] text-muted-foreground">
												{form.showAllRoles ? "Все 5 ролей" : `Роли режима «${form.activeModeConfig?.name ?? form.mode}»`} · неон =
												effort, свечение = температура
											</span>
										</div>
										<div className="flex flex-wrap items-center gap-2">
											<ModelSelect
												options={modelOptions}
												value=""
												onChange={(modelId) => form.handleApplyModelToAll(modelId)}
												title="Один персонаж на все роли"
												confirmLabel="Назначить всем"
												effort={showcaseEffort}
												temperature={showcaseTemperature}
												unavailableProviders={form.unavailableProviders}
												trigger={
													<Button variant="secondary" size="sm" aria-label="Применить одного персонажа ко всем ролям">
														<Users className="size-3.5" />
														Один на всех
													</Button>
												}
											/>
											<Button
												variant="pill"
												size="sm"
												data-active={form.showAllRoles}
												onClick={() => form.setShowAllRoles((v) => !v)}
											>
												{form.showAllRoles ? "Только роли режима" : "Все 5 ролей"}
											</Button>
										</div>
									</div>

									<div className="grid grid-cols-[repeat(auto-fill,minmax(162px,1fr))] gap-3.5">
										{form.visibleRoles.map((role) => {
											const currentModelId = form.roleModels[role.id];
											const currentEffort = form.roleEfforts[role.id] ?? "medium";
											const currentTemp = form.roleTemperatures[role.id] ?? 0.4;
											const roleModelOptions = ensureModelOption(modelOptions, currentModelId);
											const roleModel = roleModelOptions.find((m) => m.id === currentModelId) ?? null;

											return (
												<ModelSelect
													key={role.id}
													options={roleModelOptions}
													value={currentModelId}
													onChange={(modelId, loadout) => {
														setFocusedRole(role.id);
														form.handleRoleLoadoutChange(role.id, {
															modelId,
															effort: loadout.effort,
															temperature: loadout.temperature,
														});
													}}
													effort={currentEffort}
													temperature={currentTemp}
													editableLoadout={{ effort: true, temperature: true }}
													roleTag={role.shortLabel.toUpperCase()}
													title={STAGE_LABELS[role.id]}
													confirmLabel="В отряд"
													unavailableProviders={form.unavailableProviders}
													trigger={
														<SquadSlot
															roleLabel={role.shortLabel}
															model={roleModel}
															effort={currentEffort}
															temperature={currentTemp}
															focused={showcaseRole === role.id}
															dimmed={!form.activeModeRoles.has(role.id)}
															missingProvider={form.missingRoleEntries.some((m) => m.role === role.id)}
															aria-label={`${role.label}: ${roleModel?.name ?? "персонаж не выбран"} — открыть выбор персонажа`}
															onMouseEnter={() => setFocusedRole(role.id)}
															onFocus={() => setFocusedRole(role.id)}
														/>
													}
												/>
											);
										})}
									</div>
								</div>

								<div className="flex flex-col gap-3">
									<button
										type="button"
										onClick={() => form.setLimitsOpen((v) => !v)}
										aria-expanded={form.limitsOpen}
										className="flex w-full items-center justify-between gap-2 rounded-[18px] surface-tile px-4 py-3 text-left text-xs font-medium text-foreground transition-colors hover:bg-[var(--tile-bg-hover)]"
									>
										<span className="inline-flex items-center gap-2">
											{form.limitsOpen ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
											<Gauge className="size-3.5 text-[var(--model-accent)]" />
											<span>Лимиты задачи (шаги, токены, бюджет)</span>
										</span>
										<span className="truncate pl-2 font-mono text-[11px] text-muted-foreground tabular-nums">
											{form.limitsSummaryText}
										</span>
									</button>

									{form.limitsOpen && (
										<div className="grid grid-cols-1 gap-3.5 rounded-[20px] surface-tile p-4 sm:grid-cols-2 lg:grid-cols-3">
											<div className="flex flex-col gap-1.5">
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
													step={1}
													disabled={form.taskLimits.maxStepsUnlimited}
													className="h-8 font-mono text-xs tabular-nums"
													value={form.taskLimits.maxStepsUnlimited ? "" : form.taskLimits.maxSteps}
													placeholder={form.taskLimits.maxStepsUnlimited ? "∞ Без ограничений" : "25"}
													onChange={(e) => form.setTaskLimits({ ...form.taskLimits, maxSteps: e.target.value })}
												/>
											</div>

											<div className="flex flex-col gap-1.5">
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
													step={1}
													disabled={form.taskLimits.maxTokensUnlimited}
													className="h-8 font-mono text-xs tabular-nums"
													value={form.taskLimits.maxTokensUnlimited ? "" : form.taskLimits.maxOutputTokens}
													placeholder={form.taskLimits.maxTokensUnlimited ? "По умолчанию модели" : "16384"}
													onChange={(e) => form.setTaskLimits({ ...form.taskLimits, maxOutputTokens: e.target.value })}
												/>
											</div>

											<div className="flex flex-col gap-1.5">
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
													step={0.05}
													disabled={form.taskLimits.maxBudgetUnlimited}
													className="h-8 font-mono text-xs tabular-nums"
													value={form.taskLimits.maxBudgetUnlimited ? "" : form.taskLimits.maxBudgetUsd}
													placeholder={form.taskLimits.maxBudgetUnlimited ? "∞ Без ограничений" : "5.00"}
													onChange={(e) => form.setTaskLimits({ ...form.taskLimits, maxBudgetUsd: e.target.value })}
												/>
											</div>

											<div className="flex flex-col gap-1.5">
												<label className="text-[11px] font-medium text-muted-foreground" htmlFor="run-lim-gate">
													Повторов Quality Gate
												</label>
												<Input
													id="run-lim-gate"
													type="number"
													min={1}
													step={1}
													className="h-8 font-mono text-xs tabular-nums"
													value={form.taskLimits.maxGateRetries}
													onChange={(e) => form.setTaskLimits({ ...form.taskLimits, maxGateRetries: e.target.value })}
												/>
											</div>

											<div className="flex flex-col gap-1.5">
												<label className="text-[11px] font-medium text-muted-foreground" htmlFor="run-lim-review">
													Кругов ревью
												</label>
												<Input
													id="run-lim-review"
													type="number"
													min={1}
													step={1}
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
										<FieldLabel>Закрепить скиллы в контексте (Pinned Skills)</FieldLabel>
										<div className="flex flex-wrap gap-2">
											{form.skills.map((skill) => {
												const checked = form.selectedSkills.includes(skill.id);
												return (
													<label
														key={skill.id}
														title={skill.description}
														className={cn(
															"inline-flex cursor-pointer items-center gap-2 rounded-full px-3.5 py-1.5 text-xs transition-colors select-none",
															checked
																? "bg-primary text-primary-foreground"
																: "surface-tile text-muted-foreground hover:bg-[var(--tile-bg-hover)] hover:text-foreground",
														)}
													>
														<input
															type="checkbox"
															className="accent-[var(--signal)]"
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

							<div className="flex shrink-0 flex-col gap-2.5 border-t border-hairline px-7 py-4">
								{form.error && (
									<div
										role="alert"
										className="flex items-center gap-2 rounded-2xl border border-destructive/25 bg-destructive/12 px-4 py-2.5 text-xs font-medium text-destructive dark:text-red-200"
									>
										<AlertTriangle className="size-4 shrink-0" />
										<span className="min-w-0 flex-1">{form.error}</span>
									</div>
								)}
								<div className="flex items-center justify-between gap-3">
									<span className="hidden truncate text-[11px] text-muted-foreground sm:block">
										Отряд: {form.visibleRoles.length} · Передача: {form.stageApprovalMode === "manual" ? "вручную" : "авто"} ·
										Бюджет: {form.taskLimits.maxBudgetUnlimited ? "∞" : `$${form.taskLimits.maxBudgetUsd}`}
									</span>
									<div className="ml-auto flex items-center gap-2.5">
										<Button variant="ghost" size="md" onClick={onClose} disabled={form.submitting}>
											Отмена
										</Button>
										<CtaButton type="submit" disabled={form.submitting} icon={<Play className="fill-current" />}>
											{form.submitting ? "Запуск..." : "Запустить"}
										</CtaButton>
									</div>
								</div>
							</div>
						</form>
					</div>

					{/* Side showroom: the focused squad member standing on its neon underglow strip */}
					<CharacterShowcase
						model={showcaseModel}
						effort={showcaseEffort}
						temperature={showcaseTemperature}
						roleTag={showcaseRole.toUpperCase()}
						className="hidden lg:flex"
					/>
				</div>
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
