import {
	CheckCircle2,
	ChevronDown,
	Clock,
	Coins,
	Cpu,
	FolderGit2,
	GitBranch,
	Hand,
	RotateCcw,
	Square,
	ThumbsDown,
	ThumbsUp,
	Wrench,
	Zap,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type {
	AgentRole,
	ModeConfig,
	ModelCatalogEntry,
	OutcomeRating,
	RetryRunPayload,
	RunRecord,
	StageName,
	StageRunRecord,
	SummaryEvent,
} from "../../shared/api/contracts";
import { cn } from "../../shared/lib/cn";
import { formatDuration, formatUsd, STAGE_LABELS } from "../../shared/lib/formatters";
import { mapCatalogToModelOptions } from "../../shared/lib/model-options";
import { Badge, Button, ModelSelect, Popover, PopoverContent, PopoverTrigger, StatTile } from "../../shared/ui";

const AGENT_ROLES = new Set<string>(["scout", "researcher", "planner", "coder", "reviewer"]);

export interface StageStepperProps {
	run: RunRecord;
	mode?: ModeConfig;
	stageRuns: StageRunRecord[];
	liveSummary?: SummaryEvent;
	pausedStage?: StageName | null;
	approvedStages?: StageName[];
	selectedStage: StageName | "all";
	onSelectStage: (stage: StageName | "all") => void;
	stageEventCounts?: Partial<Record<StageName, number>>;
	stageEventOutcomes?: Partial<Record<StageName, "passed" | "failed">>;
	modelCatalog?: ModelCatalogEntry[];
	onRetry?: (payload?: RetryRunPayload) => Promise<void>;
	onStop: () => Promise<void>;
	onComplete: (rating?: OutcomeRating) => Promise<void>;
	busyAction: string | null;
}

export function StageStepper({
	run,
	mode,
	stageRuns,
	liveSummary,
	pausedStage,
	approvedStages,
	selectedStage,
	onSelectStage,
	stageEventCounts,
	stageEventOutcomes,
	modelCatalog = [],
	onRetry,
	onStop,
	onComplete,
	busyAction,
}: StageStepperProps) {
	const [now, setNow] = useState(Date.now());
	const [completeMenuOpen, setCompleteMenuOpen] = useState(false);

	const effectiveStatus = liveSummary?.status ?? run.status;
	const effectiveStage = liveSummary ? liveSummary.currentStage : run.currentStage;
	const isRunning = effectiveStatus === "running";
	const isWaitingHitl = effectiveStatus === "waiting_hitl";
	const isStoppable = isRunning || isWaitingHitl;
	const isRetryable = (effectiveStatus === "failed" || effectiveStatus === "stopped") && Boolean(onRetry);
	const isCompletable = effectiveStatus !== "done";

	const modelOptions = useMemo(() => mapCatalogToModelOptions(modelCatalog), [modelCatalog]);

	useEffect(() => {
		if (!isRunning) return;
		const timer = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(timer);
	}, [isRunning]);

	const elapsedMs = isRunning
		? Math.max(0, now - run.startedAt)
		: run.totalMs || (run.finishedAt ? Math.max(0, run.finishedAt - run.startedAt) : 0);

	const totalInputTokens = stageRuns.reduce((sum, sr) => sum + sr.inputTokens, 0);
	const totalOutputTokens = stageRuns.reduce((sum, sr) => sum + sr.outputTokens, 0);

	const rawStages: readonly StageName[] = mode?.stages ?? [];
	const stages: readonly StageName[] = useMemo(() => {
		if (run.stageApprovalMode === "manual" || run.stageApprovalMode === "auto") {
			return rawStages.filter((s) => s !== "hitl");
		}
		return rawStages;
	}, [rawStages, run.stageApprovalMode]);

	const waitingStage = isWaitingHitl ? (pausedStage ?? (effectiveStage === "hitl" ? "planner" : effectiveStage)) : null;
	const highlightedStage = isWaitingHitl ? waitingStage : effectiveStage;
	const activeStageIndex = highlightedStage ? stages.indexOf(highlightedStage) : -1;

	const lastFailedStageRun = [...stageRuns].reverse().find((s) => s.passed === false) ?? stageRuns.at(-1);
	const retryTargetRole: AgentRole | null =
		lastFailedStageRun && AGENT_ROLES.has(lastFailedStageRun.stage)
			? (lastFailedStageRun.stage as AgentRole)
			: stages.find((s) => AGENT_ROLES.has(s))
				? (stages.find((s) => AGENT_ROLES.has(s)) as AgentRole)
				: null;

	const latestAttemptStage =
		effectiveStage && effectiveStage !== "hitl"
			? stageRuns.filter((s) => s.stage === effectiveStage).at(-1)
			: stageRuns.at(-1);
	const maxAttemptsHint =
		latestAttemptStage?.stage === "gate" || latestAttemptStage?.stage === "coder"
			? 3
			: latestAttemptStage?.stage === "reviewer"
				? 2
				: null;

	const approvedSet = useMemo(() => new Set<StageName>(approvedStages ?? []), [approvedStages]);

	const hasAnyFailedStage = useMemo(() => {
		for (const stage of stages) {
			const eventOutcome = stageEventOutcomes?.[stage];
			if (eventOutcome === "failed") return true;
			if (eventOutcome === "passed") continue;
			const latestRun = stageRuns.filter((s) => s.stage === stage).at(-1);
			if (latestRun?.passed === false) return true;
			if (effectiveStatus === "failed" && latestRun && latestRun.passed !== true) return true;
		}
		return false;
	}, [stages, stageRuns, stageEventOutcomes, effectiveStatus]);

	const getStepState = (stage: StageName, idx: number): "completed" | "active" | "waiting" | "failed" | "idle" => {
		if (isWaitingHitl && (waitingStage === stage || effectiveStage === stage)) return "waiting";
		if (isRunning && effectiveStage === stage) return "active";

		const eventOutcome = stageEventOutcomes?.[stage];
		const matchingRuns = stageRuns.filter((s) => s.stage === stage);
		const latestRun = matchingRuns.at(-1);

		if (effectiveStage === stage && effectiveStatus === "failed") return "failed";
		if (eventOutcome === "failed") return "failed";
		if (eventOutcome === "passed") return "completed";
		if (latestRun?.passed === false) return "failed";
		if (effectiveStatus === "failed" && latestRun && latestRun.passed !== true) return "failed";

		if (latestRun?.passed === true || approvedSet.has(stage)) return "completed";

		if (effectiveStatus === "ready" || (effectiveStatus === "done" && !hasAnyFailedStage)) {
			return "completed";
		}

		if (activeStageIndex !== -1 && idx < activeStageIndex) return "completed";
		return "idle";
	};

	return (
		<div className="flex shrink-0 flex-col gap-4 px-1">
			<div className="flex flex-wrap items-end justify-between gap-4">
				<div className="flex min-w-0 flex-col gap-2">
					<div className="flex flex-wrap items-center gap-2">
						{mode && (
							<Badge variant="status" tone={mode.badge === "read-only" ? "info" : "warning"}>
								{mode.name} · {mode.badge === "read-only" ? "Read-Only" : "Writes Code"}
							</Badge>
						)}
						{run.stageApprovalMode === "manual" && (
							<Badge variant="status" tone="warning">
								<Hand className="size-3" />
								Вручную по этапам
							</Badge>
						)}
						{run.stageApprovalMode === "auto" && (
							<Badge variant="status" tone="neutral">
								<Zap className="size-3" />
								Автопередача
							</Badge>
						)}
						{isRunning && (
							<Badge variant="status" tone="accent">
								Выполняется{effectiveStage ? ` · ${STAGE_LABELS[effectiveStage]}` : ""}
							</Badge>
						)}
						{isWaitingHitl && (
							<Badge variant="status" tone="warning">
								Ждёт проверки{waitingStage ? ` · ${STAGE_LABELS[waitingStage]}` : ""}
							</Badge>
						)}
						{latestAttemptStage && maxAttemptsHint && latestAttemptStage.attempt > 1 && (
							<Badge variant="status" tone="warning">
								Попытка {latestAttemptStage.attempt}/{maxAttemptsHint}
							</Badge>
						)}
					</div>

					<h1 className="m-0 truncate text-[34px] leading-none font-normal tracking-[-0.035em] text-foreground">
						{run.taskKey}
					</h1>

					<div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
						<span className="inline-flex min-w-0 items-center gap-1.5">
							<FolderGit2 className="size-3.5 shrink-0 text-foreground" />
							<span className="truncate font-mono">{run.repoPath}</span>
						</span>
						{run.branchName && (
							<span className="inline-flex items-center gap-1 font-mono text-[11px] text-foreground/85">
								<GitBranch className="size-3 text-[var(--model-accent)]" />
								{run.branchName}
							</span>
						)}
					</div>
				</div>

				{/* Uniform 40px height across metrics and action buttons */}
				<div className="flex flex-wrap items-center gap-2">
					<StatTile size="compact" label="Время" value={formatDuration(elapsedMs)} icon={Clock} title="Затраченное время" />
					<StatTile size="compact" label="Стоимость" value={formatUsd(run.totalCostUsd)} icon={Coins} />
					<StatTile
						size="compact"
						label="Токены"
						value={(totalInputTokens + totalOutputTokens).toLocaleString()}
						icon={Cpu}
						title={`Токены: ${totalInputTokens.toLocaleString()} in / ${totalOutputTokens.toLocaleString()} out`}
					/>

					{isRetryable && onRetry && (
						<>
							<Button
								size="md"
								disabled={busyAction !== null}
								onClick={() => void onRetry()}
								title="Повторить упавший этап (уже готовые артефакты сохранятся)"
							>
								<RotateCcw className="size-3.5" />
								{busyAction === "retry" ? "Перезапуск..." : "Повторить"}
							</Button>

							{retryTargetRole && modelOptions.length > 0 && (
								<ModelSelect
									options={modelOptions}
									value={lastFailedStageRun?.modelId}
									onChange={(modelId) => {
										void onRetry({ modelOverrides: { [retryTargetRole]: modelId } });
									}}
									disabled={busyAction !== null}
									roleTag={retryTargetRole.toUpperCase()}
									title={`Реванш · ${STAGE_LABELS[retryTargetRole]}`}
									confirmLabel="Повторить этап"
									trigger={
										<Button
											variant="secondary"
											size="md"
											disabled={busyAction !== null}
											title={`Повторить этап «${STAGE_LABELS[retryTargetRole]}» с другой моделью`}
										>
											Другая модель
											<ChevronDown className="size-3.5 text-muted-foreground" />
										</Button>
									}
								/>
							)}
						</>
					)}

					{isStoppable && (
						<Button variant="destructive" size="md" disabled={busyAction !== null} onClick={() => void onStop()}>
							<Square className="size-3" />
							{busyAction === "stop" ? "Остановка..." : "Стоп"}
						</Button>
					)}

					{isCompletable && (
						<Popover open={completeMenuOpen} onOpenChange={setCompleteMenuOpen}>
							<PopoverTrigger asChild>
								<Button variant="success" size="md" disabled={busyAction !== null}>
									<CheckCircle2 className="size-3.5" />
									{busyAction === "complete" ? "Очистка..." : "Готово"}
								</Button>
							</PopoverTrigger>
							<PopoverContent align="end" className="w-[276px] p-3.5">
								<div className="mb-3 text-xs font-medium text-muted-foreground">
									Оцените результат (worktree и временные логи будут очищены):
								</div>
								<div className="flex flex-col gap-1.5">
									<Button
										variant="success"
										size="sm"
										className="justify-start"
										onClick={() => {
											setCompleteMenuOpen(false);
											void onComplete("accepted_as_is");
										}}
									>
										<ThumbsUp className="size-3.5" />
										Принято как есть
									</Button>
									<Button
										variant="secondary"
										size="sm"
										className="justify-start"
										onClick={() => {
											setCompleteMenuOpen(false);
											void onComplete("edited");
										}}
									>
										<Wrench className="size-3.5" />
										Принято с правками
									</Button>
									<Button
										variant="destructive"
										size="sm"
										className="justify-start"
										onClick={() => {
											setCompleteMenuOpen(false);
											void onComplete("rejected");
										}}
									>
										<ThumbsDown className="size-3.5" />
										Отклонено
									</Button>
									<Button
										variant="ghost"
										size="sm"
										className="justify-start"
										onClick={() => {
											setCompleteMenuOpen(false);
											void onComplete(undefined);
										}}
									>
										Закрыть без оценки
									</Button>
								</div>
							</PopoverContent>
						</Popover>
					)}
				</div>
			</div>

			{/* Stage switcher — sole home of the smooth pulsing indicator */}
			{stages.length > 0 && (
				<div
					className="-mx-1 flex items-center gap-1.5 overflow-x-auto px-1 py-1.5 scrollbar-none"
					aria-label="Этапы выполнения (нажмите, чтобы открыть чат и результат этапа)"
				>
					<Button
						variant="tab"
						size="sm"
						data-active={selectedStage === "all"}
						onClick={() => onSelectStage("all")}
						title="Показать общий поток и артефакты всех этапов"
						className="h-9 shrink-0 rounded-[12px] px-3.5"
					>
						Все этапы
					</Button>

					{stages.map((stage, idx) => {
						const state = getStepState(stage, idx);
						const pulsing = state === "active" || state === "waiting";
						const isViewing = selectedStage === stage;
						const count = stageEventCounts?.[stage] ?? 0;

						const dotColor =
							state === "completed"
								? "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.65)]"
								: state === "active"
									? "bg-cyan-400 shadow-[0_0_10px_rgba(34,211,238,0.85)]"
									: state === "waiting"
										? "bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.85)]"
										: state === "failed"
											? "bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.85)]"
											: "bg-muted-foreground/35";

						const haloColor = state === "active" ? "bg-cyan-400" : "bg-amber-400";

						return (
							<div key={stage} className="inline-flex shrink-0 items-center gap-1.5">
								<span
									aria-hidden="true"
									className={cn(
										"h-px w-4 rounded-full transition-colors",
										state === "completed"
											? "bg-emerald-500/70"
											: state === "active"
												? "bg-cyan-400/80"
												: state === "waiting"
													? "bg-amber-400/80"
													: state === "failed"
														? "bg-red-500/75"
														: "bg-foreground/15 dark:bg-white/15",
									)}
								/>
								<Button
									variant="tab"
									size="sm"
									data-active={isViewing}
									data-stage={stage}
									data-state={state}
									onClick={() => onSelectStage(stage)}
									title={`Открыть этап «${STAGE_LABELS[stage]}» (чат и результат)`}
									className={cn(
										"group h-9 rounded-[12px] px-3.5",
										state === "active" &&
											"ring-2 ring-cyan-500/75 shadow-[0_0_18px_-4px_rgba(6,182,212,0.55)] dark:ring-[#5ce6f5]/80 dark:shadow-[0_0_22px_-4px_rgba(92,230,245,0.55)]",
										state === "waiting" &&
											"ring-2 ring-amber-500/80 shadow-[0_0_18px_-4px_rgba(245,158,11,0.5)] dark:ring-amber-400/85 dark:shadow-[0_0_22px_-4px_rgba(251,191,36,0.45)]",
										state === "failed" && "ring-1 ring-red-500/60 dark:ring-red-400/65",
										state === "active" && !isViewing && "bg-cyan-500/12 text-foreground dark:bg-cyan-400/12",
										state === "waiting" && !isViewing && "bg-amber-500/14 text-foreground dark:bg-amber-400/14",
										state === "failed" && !isViewing && "bg-red-500/10 text-foreground dark:bg-red-500/12",
									)}
								>
									<span className={cn("relative flex shrink-0 items-center justify-center", pulsing ? "size-2.5" : "size-2")}>
										{pulsing && (
											<span className={cn("absolute inline-flex h-full w-full animate-live-beacon rounded-full", haloColor)} />
										)}
										<span
											className={cn(
												"relative inline-flex rounded-full",
												pulsing ? "size-2.5 animate-live-dot-breathe" : "size-2",
												dotColor,
											)}
										/>
									</span>
									<span>{STAGE_LABELS[stage]}</span>
									{count > 0 && (
										<span className="font-mono text-[10px] text-muted-foreground/80 tabular-nums group-data-[active=true]:text-primary-foreground/70">
											{count}
										</span>
									)}
								</Button>
							</div>
						);
					})}
				</div>
			)}
		</div>
	);
}
