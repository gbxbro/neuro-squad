import { Plus, Sparkles } from "lucide-react";
import { HitlApprovalPanel } from "../../features/hitl-approval/hitl-approval-panel";
import type { ModeConfig, SummaryEvent } from "../../shared/api/contracts";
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
      <div className="empty-state">
        <Sparkles size={34} color="#818cf8" />
        <h2 style={{ margin: 0, color: "var(--text-primary)" }}>Выберите задачу или создайте новую</h2>
        <p style={{ margin: 0, maxWidth: 440, fontSize: 13 }}>
          Можно запускать несколько задач параллельно и свободно переключаться между ними — фоновые прогоны не
          прерываются.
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
        </section>
      </div>
    </div>
  );
}
