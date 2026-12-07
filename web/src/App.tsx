import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ModeConfig } from '../../core/modes';
import type { RunRecord, SummaryEvent } from '../../core/types';
import { api } from './api/client';
import { useSummarySSE } from './api/hooks';
import { LaunchModal } from './components/LaunchModal';
import { Sidebar, type NavTab } from './components/Sidebar';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { SettingsPage } from './pages/SettingsPage';
import { WorkspacePage } from './pages/WorkspacePage';

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('tasks');
  const [modes, setModes] = useState<ModeConfig[]>([]);
  const [runs, setRuns] = useState<RunRecord[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [launchOpen, setLaunchOpen] = useState(false);

  const modesById = useMemo(
    () => Object.fromEntries(modes.map((m) => [m.id, m])) as Record<string, ModeConfig>,
    [modes],
  );

  const refreshRuns = useCallback(async () => {
    try {
      const { runs: fetched } = await api.listRuns({ limit: 50 });
      setRuns(fetched);
      setSelectedRunId((prev) => {
        if (prev && fetched.some((r) => r.id === prev)) return prev;
        return fetched[0]?.id ?? null;
      });
    } catch {
      // ignore transient network errors
    }
  }, []);

  useEffect(() => {
    api
      .getModes()
      .then((res) => setModes(res.modes))
      .catch(() => {});
    void refreshRuns();
  }, [refreshRuns]);

  const handleSummaryEvent = useCallback(
    (ev: SummaryEvent) => {
      setRuns((prev) => {
        const idx = prev.findIndex((r) => r.id === ev.runId);
        if (idx === -1) {
          void refreshRuns();
          return prev;
        }
        const current = prev[idx]!;
        if (
          current.status === ev.status &&
          current.currentStage === ev.currentStage
        ) {
          return prev;
        }
        const next = [...prev];
        next[idx] = {
          ...current,
          status: ev.status,
          currentStage: ev.currentStage,
        };
        return next;
      });
    },
    [refreshRuns],
  );

  const { summaries, connected: sseConnected } = useSummarySSE(handleSummaryEvent);

  const handleLaunched = (runId: string) => {
    setSelectedRunId(runId);
    setActiveTab('tasks');
    void refreshRuns();
  };

  return (
    <div className="app-shell">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        runs={runs}
        modesById={modesById}
        summaries={summaries}
        sseConnected={sseConnected}
        selectedRunId={selectedRunId}
        onSelectRun={setSelectedRunId}
        onOpenLaunch={() => setLaunchOpen(true)}
      />

      <main className="main-area">
        {activeTab === 'tasks' ? (
          <WorkspacePage
            runId={selectedRunId}
            modesById={modesById}
            liveSummary={selectedRunId ? summaries[selectedRunId] : undefined}
            onRefreshRuns={() => void refreshRuns()}
            onSelectRun={setSelectedRunId}
            onOpenLaunch={() => setLaunchOpen(true)}
          />
        ) : activeTab === 'analytics' ? (
          <AnalyticsPage />
        ) : (
          <SettingsPage />
        )}
      </main>

      <LaunchModal
        open={launchOpen}
        modes={modes}
        onClose={() => setLaunchOpen(false)}
        onLaunched={handleLaunched}
      />
    </div>
  );
}
