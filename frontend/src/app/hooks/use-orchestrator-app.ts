import { useCallback, useEffect, useMemo, useState } from "react";
import type { ModeConfig, RunRecord, SummaryEvent } from "../../shared/api/contracts";
import { httpClient } from "../../shared/api/http-client";
import { useSummaryStream } from "../../shared/hooks/use-summary-stream";
import type { NavTab } from "../../widgets/sidebar/sidebar";

export function useOrchestratorApp() {
  const [activeTab, setActiveTab] = useState<NavTab>("tasks");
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
      const { runs: fetched } = await httpClient.listRuns({ limit: 50 });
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
    httpClient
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
        if (current.status === ev.status && current.currentStage === ev.currentStage) {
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

  const { summaries, connected: sseConnected } = useSummaryStream(handleSummaryEvent);

  const handleLaunched = useCallback(
    (runId: string) => {
      setSelectedRunId(runId);
      setActiveTab("tasks");
      void refreshRuns();
    },
    [refreshRuns],
  );

  return {
    activeTab,
    setActiveTab,
    modes,
    modesById,
    runs,
    selectedRunId,
    setSelectedRunId,
    launchOpen,
    setLaunchOpen,
    summaries,
    sseConnected,
    refreshRuns,
    handleLaunched,
  };
}
