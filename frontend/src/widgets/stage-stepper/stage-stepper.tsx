import {
	CheckCircle2,
	ChevronDown,
	Clock,
	Coins,
	GitBranch,
	RotateCcw,
	Square,
	ThumbsDown,
	ThumbsUp,
	Wrench,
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
import { Badge, BentoCard, Button, ModelSelect, Popover, PopoverContent, PopoverTrigger } from "../../shared/ui";

const AGENT_ROLES = new Set<string>(["scout", "researcher", "planner", "coder", "reviewer"]);

export interface StageStepperProps {
	run: RunRecord;
	mode?: ModeConfig;
	stageRuns: StageRunRecord[];
	liveSummary?: SummaryEvent;
	selectedStage: StageName | "all";
	onSelectStage: (stage: StageName | "all") => void;
	stageEventCounts?: Partial<Record<StageName, number>>;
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
	selectedStage,
	onSelectStage,
	stageEventCounts,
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
	const isStoppable = effectiveStatus === "running" || effectiveStatus === "waiting_hitl";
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

	const stages: readonly StageName[] = mode?.stages ?? [];
	const activeStageIndex = effectiveStage ? stages.indexOf(effectiveStage) : -1;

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

	const getStepState = (stage: StageName, idx: number): "completed" | "active" | "waiting" | "failed" | "idle" => {
		if (effectiveStatus === "done" || effectiveStatus === "ready") return "completed";
		if (effectiveStage === stage) {
			if (effectiveStatus === "waiting_hitl") return "waiting";
			if (effectiveStatus === "failed") return "failed";
			return "active";
		}
		const matchingRuns = stageRuns.filter((s) => s.stage === stage);
		if (matchingRuns.some((s) => s.passed === true)) return "completed";
		if (activeStageIndex !== -1 && idx < activeStageIndex) return "completed";
		if (effectiveStatus === "failed" && matchingRuns.some((s) => s.passed === false)) {
			return "failed";
		}
		return "idle";
	};

	return (
		<BentoCard className="shrink-0 p-4">
			<div className="flex flex-col gap-3">
				<div className="flex flex-wrap items-start justify-between gap-3">
					<div className="flex min-w-0 flex-col gap-1">
						<div className="flex flex-wrap items-center gap-2">
							<h1 className="m-0 font-sans text-base font-semibold tracking-tight text-foreground">{run.taskKey}</h1>
							{mode && (
								<Badge variant="status" tone={mode.badge === "read-only" ? "info" : "warning"}>
									{mode.name} · {mode.badge === "read-only" ? "Read-Only" : "Writes Code"}
								</Badge>
							)}
							{latestAttemptStage && maxAttemptsHint && latestAttemptStage.attempt > 1 && (
								<Badge variant="status" tone="warning">
									Попытка {latestAttemptStage.attempt}/{maxAttemptsHint}
								</Badge>
							)}
						</div>

						<div className="flex flex-wrap items-center gap-2.5 text-xs text-muted-foreground">
							<span className="truncate font-mono">{run.repoPath}</span>
							{run.branchName && (
								<span className="inline-flex items-center gap-1 rounded-md bg-secondary/75 px-1.5 py-0.5 font-mono text-[11px] text-foreground">
									<GitBranch className="size-3 text-[var(--model-accent)]" />
									{run.branchName}
								</span>
							)}
						</div>
					</div>

					<div className="flex flex-wrap items-center gap-2">
						<span
							className="inline-flex items-center gap-1.5 rounded-full border border-border/75 bg-background/60 px-2.5 py-1 text-xs text-muted-foreground"
							title="Затраченное время"
						>
							<Clock className="size-3.5 text-[var(--model-accent)]" />
							<span className="font-mono text-foreground tabular-nums">{formatDuration(elapsedMs)}</span>
						</span>

						<span
							className="inline-flex items-center gap-1.5 rounded-full border border-border/75 bg-background/60 px-2.5 py-1 text-xs text-muted-foreground"
							title={`Токены: ${totalInputTokens.toLocaleString()} in / ${totalOutputTokens.toLocaleString()} out`}
						>
							<Coins className="size-3.5 text-amber-500" />
							<span className="font-mono text-foreground tabular-nums">
								{formatUsd(run.totalCostUsd)} · {(totalInputTokens + totalOutputTokens).toLocaleString()} tok
							</span>
						</span>

						{isRetryable && onRetry && (
							<>
								<Button
									size="sm"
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
										previewSide="left"
										align="end"
										disabled={busyAction !== null}
										searchPlaceholder={`Модель для «${STAGE_LABELS[retryTargetRole]}»...`}
										trigger={
											<Button
												variant="glass"
												size="sm"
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
							<Button variant="destructive" size="sm" disabled={busyAction !== null} onClick={() => void onStop()}>
								<Square className="size-3" />
								{busyAction === "stop" ? "Остановка..." : "Стоп"}
							</Button>
						)}

						{isCompletable && (
							<Popover open={completeMenuOpen} onOpenChange={setCompleteMenuOpen}>
								<PopoverTrigger asChild>
									<Button variant="success" size="sm" disabled={busyAction !== null}>
										<CheckCircle2 className="size-3.5" />
										{busyAction === "complete" ? "Очистка..." : "Готово"}
									</Button>
								</PopoverTrigger>
								<PopoverContent align="end" className="w-[270px] p-3">
									<div className="mb-2.5 text-xs font-medium text-muted-foreground">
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
											variant="glass"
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

				{stages.length > 0 && (
					<div
						className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
						aria-label="Этапы выполнения (нажмите, чтобы открыть чат этапа)"
					>
						<button
							type="button"
							onClick={() => onSelectStage("all")}
							title="Показать общий поток всех этапов"
							className={cn(
								"inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-all outline-none",
								"focus-visible:ring-2 focus-visible:ring-[var(--model-accent)]/50",
								selectedStage === "all"
									? "border-transparent bg-primary text-primary-foreground shadow-sm"
									: "border-border/80 bg-background/60 text-muted-foreground hover:border-foreground/20 hover:text-foreground",
							)}
						>
							<span>Все этапы</span>
						</button>

						<span aria-hidden="true" className="px-0.5 text-xs text-muted-foreground/50">
							/
						</span>

						{stages.map((stage, idx) => {
							const state = getStepState(stage, idx);
							const pulsing = state === "active" || state === "waiting";
							const isViewing = selectedStage === stage;
							const count = stageEventCounts?.[stage] ?? 0;

							return (
								<div key={stage} className="inline-flex shrink-0 items-center gap-1.5">
									<button
										type="button"
										onClick={() => onSelectStage(isViewing ? "all" : stage)}
										title={`Открыть чат этапа «${STAGE_LABELS[stage]}»`}
										className={cn(
											"inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-all outline-none",
											"focus-visible:ring-2 focus-visible:ring-[var(--model-accent)]/50",
											state === "completed" && "border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
											state === "active" &&
												"border-[var(--model-accent)]/60 bg-[var(--model-accent)]/14 font-semibold text-cyan-800 dark:text-[var(--model-accent)]",
											state === "waiting" &&
												"border-amber-500/50 bg-amber-500/14 font-semibold text-amber-700 dark:text-amber-300",
											state === "failed" && "border-destructive/45 bg-destructive/12 text-destructive dark:text-red-300",
											state === "idle" &&
												"border-border/75 bg-background/55 text-muted-foreground hover:border-foreground/20 hover:text-foreground",
											isViewing && "ring-2 ring-[var(--model-accent)]/60 ring-offset-1 ring-offset-background",
										)}
									>
										<span className="relative flex h-1.5 w-1.5 shrink-0">
											{pulsing && (
												<span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-65" />
											)}
											<span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-current" />
										</span>
										<span>{STAGE_LABELS[stage]}</span>
										{count > 0 && (
											<span className="rounded-full bg-foreground/10 px-1.5 py-0 font-mono text-[10px] leading-tight tabular-nums">
												{count}
											</span>
										)}
									</button>
									{idx < stages.length - 1 && (
										<span aria-hidden="true" className="text-xs text-muted-foreground/50">
											→
										</span>
									)}
								</div>
							);
						})}
					</div>
				)}
			</div>
		</BentoCard>
	);
}
