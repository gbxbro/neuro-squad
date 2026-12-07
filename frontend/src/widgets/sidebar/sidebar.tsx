import { BarChart3, Layers, Network, Plus, Settings, Terminal } from "lucide-react";
import type { ModeConfig, RunRecord, SummaryEvent } from "../../shared/api/contracts";
import { getRunStageBadgeText } from "../../shared/lib/formatters";

export type NavTab = "tasks" | "analytics" | "architecture" | "settings";

export interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  runs: RunRecord[];
  modesById: Record<string, ModeConfig>;
  summaries: Record<string, SummaryEvent>;
  sseConnected: boolean;
  selectedRunId: string | null;
  onSelectRun: (runId: string) => void;
  onOpenLaunch: () => void;
}

function getStatusBadgeClass(status: RunRecord["status"]): string {
  switch (status) {
    case "running":
      return "badge-running";
    case "waiting_hitl":
      return "badge-hitl";
    case "ready":
      return "badge-ready";
    case "done":
      return "badge-done";
    case "failed":
      return "badge-failed";
    case "stopped":
      return "badge-stopped";
  }
}

export function Sidebar({
  activeTab,
  onSelectTab,
  runs,
  modesById,
  summaries,
  sseConnected,
  selectedRunId,
  onSelectRun,
  onOpenLaunch,
}: SidebarProps) {
  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <div className="brand-row">
          <div className="brand-title">
            <Terminal size={17} color="#818cf8" />
            <span>AI Orchestrator</span>
          </div>
          <span className="sse-pill" title="Общий поток событий SSE">
            <span className={`sse-dot ${sseConnected ? "online" : ""}`} />
            {sseConnected ? "Live" : "Offline"}
          </span>
        </div>

        <button type="button" className="btn btn-primary btn-block" onClick={onOpenLaunch}>
          <Plus size={15} />
          Новая задача
        </button>
      </div>

      <nav className="sidebar-nav sidebar-nav-grid" aria-label="Основная навигация">
        <button
          type="button"
          className={`nav-tab ${activeTab === "tasks" ? "active" : ""}`}
          onClick={() => onSelectTab("tasks")}
        >
          <Layers size={13} />
          Задачи
        </button>
        <button
          type="button"
          className={`nav-tab ${activeTab === "analytics" ? "active" : ""}`}
          onClick={() => onSelectTab("analytics")}
        >
          <BarChart3 size={13} />
          Аналитика
        </button>
        <button
          type="button"
          className={`nav-tab ${activeTab === "architecture" ? "active" : ""}`}
          onClick={() => onSelectTab("architecture")}
        >
          <Network size={13} />
          Архитектура
        </button>
        <button
          type="button"
          className={`nav-tab ${activeTab === "settings" ? "active" : ""}`}
          onClick={() => onSelectTab("settings")}
        >
          <Settings size={13} />
          Настройки
        </button>
      </nav>

      <div className="sidebar-section-title">Задачи ({runs.length})</div>

      <div className="run-list">
        {runs.length === 0 ? (
          <div style={{ padding: "14px 8px", fontSize: 12, color: "var(--text-muted)" }}>
            Пока нет прогонов. Нажмите «+ Новая задача», чтобы запустить пайплайн.
          </div>
        ) : (
          runs.map((run) => {
            const live = summaries[run.id];
            const status = live?.status ?? run.status;
            const stage = live ? live.currentStage : run.currentStage;
            const activeTool = live?.activeTool ?? null;
            const mode = modesById[run.mode];
            const isPulsing = status === "running" || status === "waiting_hitl";
            const badgeText = getRunStageBadgeText(status, stage);

            return (
              <button
                key={run.id}
                type="button"
                className={`run-item ${selectedRunId === run.id && activeTab === "tasks" ? "selected" : ""}`}
                onClick={() => {
                  onSelectRun(run.id);
                  onSelectTab("tasks");
                }}
              >
                <div className="run-item-top">
                  <span className="run-task-key">{run.taskKey}</span>
                  <span className={`badge ${getStatusBadgeClass(status)}`}>
                    <span className={`pulse-dot ${isPulsing ? "pulsing" : ""}`} />
                    {badgeText}
                  </span>
                </div>

                <div className="run-prompt-preview" title={run.prompt}>
                  {run.prompt}
                </div>

                <div className="run-item-meta">
                  <span>{mode?.name ?? run.mode}</span>
                  {activeTool ? (
                    <span className="mono" style={{ color: "#a5b4fc" }}>
                      {activeTool}()
                    </span>
                  ) : mode ? (
                    <span className={`badge ${mode.badge === "read-only" ? "badge-readonly" : "badge-writes"}`}>
                      {mode.badge === "read-only" ? "Read-Only" : "Writes Code"}
                    </span>
                  ) : null}
                </div>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
}
