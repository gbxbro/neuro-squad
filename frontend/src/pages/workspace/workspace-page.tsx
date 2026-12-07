import { Plus, Sparkles } from "lucide-react";
import { HitlApprovalPanel } from "../../features/hitl-approval/hitl-approval-panel";
import type { ModeConfig, SummaryEvent } from "../../shared/api/contracts";
import { BentoCard, Button } from "../../shared/ui";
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
		handleRetry,
		handleStop,
		handleComplete,
		handleApprove,
		handleHandoff,
	} = useWorkspaceRun({ runId, onRefreshRuns, onSelectRun });

	if (!runId) {
		return (
			<div className="flex h-full items-center justify-center p-6">
				<BentoCard
					techCode="STANDBY // 00"
					crosshairs
					className="flex max-w-md flex-col items-center gap-3.5 p-8 text-center"
				>
					<div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-border/80 bg-secondary/70">
						<Sparkles className="size-5 text-[var(--model-accent)]" />
					</div>
					<h2 className="m-0 text-lg font-semibold tracking-tight text-foreground">Выберите задачу или создайте новую</h2>
					<p className="m-0 text-xs leading-relaxed text-muted-foreground">
						Можно запускать несколько задач параллельно и свободно переключаться между ними — фоновые прогоны не прерываются.
					</p>
					<Button onClick={onOpenLaunch} className="mt-1">
						<Plus className="size-4" />
						Новая задача
					</Button>
				</BentoCard>
			</div>
		);
	}

	if (loading && !detail) {
		return (
			<div className="flex h-full items-center justify-center p-6">
				<BentoCard className="px-6 py-4 text-xs text-muted-foreground">Загрузка задачи...</BentoCard>
			</div>
		);
	}

	if (!detail) {
		return (
			<div className="flex h-full items-center justify-center p-6">
				<div className="rounded-2xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs text-destructive dark:text-red-200">
					{error ?? "Задача не найдена"}
				</div>
			</div>
		);
	}

	const { run, stageRuns, artifacts } = detail;
	const mode = modesById[run.mode];
	const effectiveStatus = liveSummary?.status ?? run.status;
	const effectiveStage = liveSummary ? liveSummary.currentStage : run.currentStage;
	const isRunning = effectiveStatus === "running";

	return (
		<div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden">
			<StageStepper
				run={run}
				mode={mode}
				stageRuns={stageRuns}
				liveSummary={liveSummary}
				selectedStage={selectedStage}
				onSelectStage={setSelectedStage}
				stageEventCounts={stageEventCounts}
				modelCatalog={modelCatalog}
				onRetry={handleRetry}
				onStop={handleStop}
				onComplete={handleComplete}
				busyAction={busyAction}
			/>

			{error && (
				<div className="shrink-0 rounded-2xl border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-xs text-destructive dark:text-red-200">
					{error}
				</div>
			)}

			<div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-hidden xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
				<LiveStream
					events={events}
					connected={connected}
					selectedStage={selectedStage}
					onSelectStage={setSelectedStage}
					isRunning={isRunning}
					activeStage={effectiveStage}
					repoPath={run.repoPath}
					runError={
						effectiveStatus === "failed"
							? "Этап завершился с ошибкой (подробности не записаны в поток событий — проверьте лог сервера)."
							: null
					}
				/>

				<BentoCard className="flex min-h-0 flex-col overflow-hidden">
					<div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/60 px-4 py-2.5 text-xs font-medium text-foreground">
						<span>Артефакты и управление (HITL)</span>
						<span className="font-pixel text-[10px] tracking-[0.1em] text-muted-foreground uppercase">
							ID // {run.id.slice(0, 8)}
						</span>
					</div>

					<div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain p-4">
						<div className="rounded-2xl border border-border/75 bg-background/55 p-3.5 dark:bg-card/60">
							<div className="mb-1 font-pixel text-[10px] tracking-[0.1em] text-muted-foreground uppercase">
								Постановка задачи
							</div>
							<div className="text-[13px] leading-relaxed whitespace-pre-wrap text-foreground">{run.prompt}</div>
						</div>

						{effectiveStatus === "waiting_hitl" && artifacts.plan && (
							<HitlApprovalPanel plan={artifacts.plan} busy={busyAction === "approve"} onSubmit={handleApprove} />
						)}

						<ArtifactViewer
							run={run}
							mode={mode}
							artifacts={artifacts}
							onHandoff={handleHandoff}
							handoffBusy={busyAction === "handoff"}
						/>
					</div>
				</BentoCard>
			</div>
		</div>
	);
}
