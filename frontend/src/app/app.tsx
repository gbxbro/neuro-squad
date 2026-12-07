import { AnalyticsPage } from "../pages/analytics/analytics-page";
import { ArchitecturePage } from "../pages/architecture/architecture-page";
import { SettingsPage } from "../pages/settings/settings-page";
import { WorkspacePage } from "../pages/workspace/workspace-page";
import { LaunchTaskModal } from "../widgets/launch-task/launch-task-modal";
import { Sidebar } from "../widgets/sidebar/sidebar";
import { useOrchestratorApp } from "./hooks/use-orchestrator-app";

export function App() {
  const app = useOrchestratorApp();

  return (
    <div className="app-shell">
      <Sidebar
        activeTab={app.activeTab}
        onSelectTab={app.setActiveTab}
        runs={app.runs}
        modesById={app.modesById}
        summaries={app.summaries}
        sseConnected={app.sseConnected}
        selectedRunId={app.selectedRunId}
        onSelectRun={app.setSelectedRunId}
        onOpenLaunch={() => app.setLaunchOpen(true)}
      />

      <main className="main-area">
        {app.activeTab === "tasks" ? (
          <WorkspacePage
            runId={app.selectedRunId}
            modesById={app.modesById}
            liveSummary={app.selectedRunId ? app.summaries[app.selectedRunId] : undefined}
            onRefreshRuns={() => void app.refreshRuns()}
            onSelectRun={app.setSelectedRunId}
            onOpenLaunch={() => app.setLaunchOpen(true)}
          />
        ) : app.activeTab === "analytics" ? (
          <AnalyticsPage />
        ) : app.activeTab === "architecture" ? (
          <ArchitecturePage />
        ) : (
          <SettingsPage />
        )}
      </main>

      <LaunchTaskModal
        open={app.launchOpen}
        modes={app.modes}
        onClose={() => app.setLaunchOpen(false)}
        onLaunched={app.handleLaunched}
      />
    </div>
  );
}
