import { Plus, Sparkles } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { ModeConfig, StageName } from "../../../core/modes";
import type { ModelCatalogEntry, OutcomeRating, SummaryEvent } from "../../../core/types";
import { api, type ApproveRunPayload, type RetryRunPayload, type RunDetailResponse } from "../api/client";
import { useRunStreamSSE } from "../api/hooks";
import { ArtifactViewer } from "../components/ArtifactViewer";
import { HitlPanel } from "../components/HitlPanel";
import { LiveStream } from "../components/LiveStream";
import { StageStepper } from "../components/StageStepper";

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
	const [detail, setDetail] = useState<RunDetailResponse | null>(null);
	const [modelCatalog, setModelCatalog] = useState<ModelCatalogEntry[]>([]);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [busyAction, setBusyAction] = useState<string | null>(null);
	const [selectedStage, setSelectedStage] = useState<StageName | "all">("all");

	useEffect(() => {
		let active = true;
		api
			.getSettings()
			.then((res) => {
				if (active) setModelCatalog(res.model_catalog);
			})
			.catch(() => {
				// Non-fatal: retry still works with existing model
			});
		return () => {
			active = false;
		};
	}, []);

	const loadDetail = useCallback(async () => {
		if (!runId) {
			setDetail(null);
			return;
		}
		try {
			const data = await api.getRun(runId);
			setDetail(data);
			setError(null);
		} catch (err) {
			setError(err instanceof Error ? err.message : "Не удалось загрузить задачу");
		} finally {
			setLoading(false);
		}
	}, [runId]);

	useEffect(() => {
		setSelectedStage("all");
		if (!runId) {
			setDetail(null);
			setLoading(false);
			return;
		}
		setLoading(true);
		void loadDetail();
	}, [runId, loadDetail]);

	const handleLifecycleEvent = useCallback(() => {
		void loadDetail();
		onRefreshRuns();
	}, [loadDetail, onRefreshRuns]);

	const { events, connected } = useRunStreamSSE(runId, handleLifecycleEvent);

	// Count meaningful actions per stage (tool calls, messages, gate runs, errors) — not raw token deltas
	const stageEventCounts = useMemo(() => {
		const counts: Partial<Record<StageName, number>> = {};
		let prevTextStage: StageName | null = null;
		for (const ev of events) {
			let st: StageName | null = null;
			if ("stage" in ev && ev.stage) st = ev.stage;
			else if (ev.type === "gate_output") st = "gate";
			if (!st) continue;

			if (ev.type === "text_delta") {
				if (prevTextStage !== st) {
					counts[st] = (counts[st] ?? 0) + 1;
					prevTextStage = st;
				}
				continue;
			}
			prevTextStage = null;

			if (ev.type === "tool_call" || ev.type === "error") {
				counts[st] = (counts[st] ?? 0) + 1;
			}
		}
		return counts;
	}, [events]);

	if (!runId) {
		return (
			<div className="empty-state">
				<Sparkles size={34} color="#818cf8" />
				<h2 style={{ margin: 0, color: "var(--text-primary)" }}>Выберите задачу или создайте новую</h2>
				<p style={{ margin: 0, maxWidth: 440, fontSize: 13 }}>
					Можно запускать несколько задач параллельно и свободно переключаться между ними — фоновые прогоны не прерываются.
				</p>
				<button type="button" className="btn btn-primary" onClick={onOpenLaunch}>
					<Plus size={15} />
					Новая задача
				</button>
			</div>
		);
	}

	if (loading && !detail) {
		return <div className="empty-state">Загрузка задачи...</div>;
	}

	if (!detail) {
		return (
			<div className="empty-state">
				<div className="error-banner">{error ?? "Задача не найдена"}</div>
			</div>
		);
	}

	const { run, stageRuns, artifacts } = detail;
	const mode = modesById[run.mode];
	const effectiveStatus = liveSummary?.status ?? run.status;
	const effectiveStage = liveSummary ? liveSummary.currentStage : run.currentStage;
	const isRunning = effectiveStatus === "running";

	const handleRetry = async (payload?: RetryRunPayload) => {
		setBusyAction("retry");
		setError(null);
		try {
			await api.retryRun(run.id, payload);
			await loadDetail();
			onRefreshRuns();
		} catch (err) {
			setError(err instanceof Error ? err.message : "Ошибка перезапуска задачи");
		} finally {
			setBusyAction(null);
		}
	};

	const handleStop = async () => {
		setBusyAction("stop");
		setError(null);
		try {
			await api.stopRun(run.id);
			await loadDetail();
			onRefreshRuns();
		} catch (err) {
			setError(err instanceof Error ? err.message : "Ошибка остановки");
		} finally {
			setBusyAction(null);
		}
	};

	const handleComplete = async (rating?: OutcomeRating) => {
		setBusyAction("complete");
		setError(null);
		try {
			await api.completeRun(run.id, rating);
			await loadDetail();
			onRefreshRuns();
		} catch (err) {
			setError(err instanceof Error ? err.message : "Ошибка завершения задачи");
		} finally {
			setBusyAction(null);
		}
	};

	const handleApprove = async (payload: ApproveRunPayload) => {
		setBusyAction("approve");
		setError(null);
		try {
			await api.approveRun(run.id, payload);
			await loadDetail();
			onRefreshRuns();
		} catch (err) {
			setError(err instanceof Error ? err.message : "Ошибка HITL-действия");
		} finally {
			setBusyAction(null);
		}
	};

	const handleHandoff = async () => {
		setBusyAction("handoff");
		setError(null);
		try {
			const { run: nextRun } = await api.handoffRun(run.id);
			onRefreshRuns();
			onSelectRun(nextRun.id);
		} catch (err) {
			setError(err instanceof Error ? err.message : "Ошибка передачи по эстафете");
		} finally {
			setBusyAction(null);
		}
	};

	return (
		<div className="workspace-container">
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
				<div style={{ padding: "10px 16px 0" }}>
					<div className="error-banner">{error}</div>
				</div>
			)}

			<div className="workspace-body">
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

				<section className="workspace-pane">
					<div className="pane-header">
						<span>Артефакты и управление (HITL)</span>
						<span className="mono" style={{ color: "var(--text-muted)", fontSize: 11 }}>
							{run.id.slice(0, 8)}
						</span>
					</div>

					<div className="pane-scroll">
						<div
							style={{
								padding: "10px 12px",
								borderRadius: "var(--radius-sm)",
								background: "var(--bg-surface)",
								border: "1px solid var(--border)",
							}}
						>
							<div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 4 }}>Постановка задачи</div>
							<div style={{ fontSize: 13, whiteSpace: "pre-wrap" }}>{run.prompt}</div>
						</div>

						{effectiveStatus === "waiting_hitl" && artifacts.plan && (
							<HitlPanel plan={artifacts.plan} busy={busyAction === "approve"} onSubmit={handleApprove} />
						)}

						<ArtifactViewer
							run={run}
							mode={mode}
							artifacts={artifacts}
							onHandoff={handleHandoff}
							handoffBusy={busyAction === "handoff"}
						/>
					</div>
				</section>
			</div>
		</div>
	);
}
