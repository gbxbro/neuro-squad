import { Plus, Sparkles } from "lucide-react";
import { HitlApprovalPanel } from "../../features/hitl-approval/hitl-approval-panel";
import type { ModeConfig, StageName, SummaryEvent } from "../../shared/api/contracts";
import { STAGE_LABELS } from "../../shared/lib/formatters";
import { BentoCard, CtaButton } from "../../shared/ui";
import { ArtifactViewer } from "../../widgets/artifact-viewer/artifact-viewer";
import { LiveStream } from "../../widgets/live-stream/live-stream";
import { StageStepper } from "../../widgets/stage-stepper/stage-stepper";
import { useWorkspaceRun } from "./use-workspace-run";

export interface WorkspacePageProps {
	runId: string | null;
	modesById: Record<string, ModeConfig>;
	liveSummary?: SummaryEvent;
	onRefreshRuns: () => void;
	onSelectRun: (runId: string) => void;
	onOpenLaunch: () => void;
}

export function WorkspacePage({
	runId,
	modesById,
	liveSummary,
	onRefreshRuns,
	onSelectRun,
	onOpenLaunch,
}: WorkspacePageProps) {
	const {
		detail,
		modelCatalog,
		loading,
		error,
		busyAction,
		selectedStage,
		setSelectedStage,
		events,
		connected,
		stageEventCounts,
		stageEventOutcomes,
		handleRetry,
		handleStop,
		handleComplete,
		handleApprove,
		handleHandoff,
	} = useWorkspaceRun({ runId, onRefreshRuns, onSelectRun });

	if (!runId) {
		return (
			<div className="flex h-full items-center justify-center p-8">
				<div className="flex max-w-lg flex-col items-center gap-4 rounded-[32px] surface-glass px-10 py-10 text-center">
					<div className="flex size-14 items-center justify-center rounded-full surface-field">
						<Sparkles className="size-5 text-[var(--model-accent)]" />
					</div>
					<h2 className="m-0 text-[28px] leading-tight font-normal tracking-[-0.03em] text-foreground">
						Выберите задачу или соберите отряд
					</h2>
					<p className="m-0 text-xs leading-relaxed text-muted-foreground">
						Можно запускать несколько задач параллельно и свободно переключаться между ними — фоновые прогоны не прерываются.
					</p>
					<CtaButton onClick={onOpenLaunch} icon={<Plus />} className="mt-2">
						Новая задача
					</CtaButton>
				</div>
			</div>
		);
	}

	if (loading && !detail) {
		return (
			<div className="flex h-full items-center justify-center p-8">
				<BentoCard className="px-7 py-5 text-xs text-muted-foreground">Загрузка задачи...</BentoCard>
			</div>
		);
	}

	if (!detail) {
		return (
			<div className="flex h-full items-center justify-center p-8">
				<div className="rounded-2xl bg-destructive/12 px-5 py-3.5 text-xs text-destructive dark:text-red-200">
					{error ?? "Задача не найдена"}
				</div>
			</div>
		);
	}

	const { run, stageRuns, artifacts, stageState } = detail;
	const mode = modesById[run.mode];
	const effectiveStatus = liveSummary?.status ?? run.status;
	const effectiveStage = liveSummary ? liveSummary.currentStage : run.currentStage;
	const isRunning = effectiveStatus === "running";

	const pausedStage: StageName | null =
		effectiveStatus === "waiting_hitl"
			? (stageState?.pausedStage ?? (effectiveStage === "hitl" ? "planner" : effectiveStage) ?? null)
			: null;
	const nextStage: StageName | null = effectiveStatus === "waiting_hitl" ? (stageState?.nextStage ?? null) : null;
	const needsClarification = pausedStage === "planner" && artifacts.plan?.status === "needs_clarification";

	const handleReviseStage = async (stage: StageName, feedback: string) => {
		await handleApprove({ action: "revise", stage, feedback });
	};

	const handleApproveStage = async (stage: StageName) => {
		await handleApprove({ action: "approve", stage });
	};

	return (
		<div className="flex h-full min-h-0 flex-col gap-5 overflow-hidden">
			<StageStepper
				run={run}
				mode={mode}
				stageRuns={stageRuns}
				liveSummary={liveSummary}
				pausedStage={pausedStage}
				approvedStages={stageState?.approvedStages}
				selectedStage={selectedStage}
				onSelectStage={setSelectedStage}
				stageEventCounts={stageEventCounts}
				stageEventOutcomes={stageEventOutcomes}
				modelCatalog={modelCatalog}
				onRetry={handleRetry}
				onStop={handleStop}
				onComplete={handleComplete}
				busyAction={busyAction}
			/>

			{error && (
				<div className="shrink-0 rounded-2xl bg-destructive/12 px-4 py-3 text-xs text-destructive dark:text-red-200">
					{error}
				</div>
			)}

			<div className="grid min-h-0 flex-1 grid-cols-1 gap-6 overflow-hidden xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
				{/* Left: Chat / Stream + interactive manual stage dock */}
				<LiveStream
					events={events}
					connected={connected}
					selectedStage={selectedStage}
					onSelectStage={setSelectedStage}
					isRunning={isRunning}
					activeStage={effectiveStage}
					effectiveStatus={effectiveStatus}
					pausedStage={pausedStage}
					nextStage={nextStage}
					needsClarification={needsClarification}
					approveBusy={busyAction === "approve"}
					onReviseStage={handleReviseStage}
					onApproveStage={handleApproveStage}
					repoPath={run.repoPath}
					runError={
						effectiveStatus === "failed"
							? "Этап завершился с ошибкой (подробности не записаны в поток событий — проверьте лог сервера)."
							: null
					}
				/>

				{/* Right: stage-scoped artifacts & finalized result panel */}
				<section
					aria-label="Сводка и артефакты"
					className="flex min-h-0 flex-col overflow-hidden rounded-[28px] surface-glass"
				>
					<div className="flex shrink-0 items-center justify-between gap-2 border-b border-hairline px-6 pt-5 pb-4">
						<div className="flex min-w-0 items-center gap-2">
							<span className="truncate text-[15px] font-semibold tracking-tight text-foreground">
								{selectedStage === "all" ? "Артефакты и результат" : `Результат · ${STAGE_LABELS[selectedStage]}`}
							</span>
						</div>
						<span className="shrink-0 rounded-full surface-field px-2.5 py-0.5 font-mono text-[11px] text-muted-foreground">
							#{run.id.slice(0, 8)}
						</span>
					</div>

					<div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain px-6 pt-5 pb-6">
						<div className="border-l-2 border-[var(--model-accent)]/60 pl-4">
							<div className="mb-1 text-xs font-medium text-muted-foreground">Постановка задачи</div>
							<div className="text-[13px] leading-relaxed whitespace-pre-wrap text-foreground">{run.prompt}</div>
						</div>

						{effectiveStatus === "waiting_hitl" && needsClarification && artifacts.plan && (
							<HitlApprovalPanel plan={artifacts.plan} busy={busyAction === "approve"} onSubmit={handleApprove} />
						)}

						<ArtifactViewer
							run={run}
							mode={mode}
							artifacts={artifacts}
							selectedStage={selectedStage}
							effectiveStatus={effectiveStatus}
							effectiveStage={effectiveStage}
							events={events}
							stageRuns={stageRuns}
							pausedStage={pausedStage}
							nextStage={nextStage}
							approveBusy={busyAction === "approve"}
							onApprovePayload={handleApprove}
							onHandoff={handleHandoff}
							handoffBusy={busyAction === "handoff"}
						/>
					</div>
				</section>
			</div>
		</div>
	);
}
