import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  ApproveRunPayload,
  ModelCatalogEntry,
  OutcomeRating,
  RetryRunPayload,
  RunDetailResponse,
  StageName,
} from "../../shared/api/contracts";
import { httpClient } from "../../shared/api/http-client";
import { useRunStream } from "../../shared/hooks/use-run-stream";

export interface UseWorkspaceRunParams {
  runId: string | null;
  onRefreshRuns: () => void;
  onSelectRun: (runId: string) => void;
}

export function useWorkspaceRun({ runId, onRefreshRuns, onSelectRun }: UseWorkspaceRunParams) {
  const [detail, setDetail] = useState<RunDetailResponse | null>(null);
  const [modelCatalog, setModelCatalog] = useState<ModelCatalogEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [selectedStage, setSelectedStage] = useState<StageName | "all">("all");

  useEffect(() => {
    let active = true;
    httpClient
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
      const data = await httpClient.getRun(runId);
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

  const { events, connected } = useRunStream(runId, handleLifecycleEvent);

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

  const handleRetry = useCallback(
    async (payload?: RetryRunPayload) => {
      if (!detail) return;
      setBusyAction("retry");
      setError(null);
      try {
        await httpClient.retryRun(detail.run.id, payload);
        await loadDetail();
        onRefreshRuns();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Ошибка перезапуска задачи");
      } finally {
        setBusyAction(null);
      }
    },
    [detail, loadDetail, onRefreshRuns],
  );

  const handleStop = useCallback(async () => {
    if (!detail) return;
    setBusyAction("stop");
    setError(null);
    try {
      await httpClient.stopRun(detail.run.id);
      await loadDetail();
      onRefreshRuns();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка остановки");
    } finally {
      setBusyAction(null);
    }
  }, [detail, loadDetail, onRefreshRuns]);

  const handleComplete = useCallback(
    async (rating?: OutcomeRating) => {
      if (!detail) return;
      setBusyAction("complete");
      setError(null);
      try {
        await httpClient.completeRun(detail.run.id, rating);
        await loadDetail();
        onRefreshRuns();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Ошибка завершения задачи");
      } finally {
        setBusyAction(null);
      }
    },
    [detail, loadDetail, onRefreshRuns],
  );

  const handleApprove = useCallback(
    async (payload: ApproveRunPayload) => {
      if (!detail) return;
      setBusyAction("approve");
      setError(null);
      try {
        await httpClient.approveRun(detail.run.id, payload);
        await loadDetail();
        onRefreshRuns();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Ошибка HITL-действия");
      } finally {
        setBusyAction(null);
      }
    },
    [detail, loadDetail, onRefreshRuns],
  );

  const handleHandoff = useCallback(async () => {
    if (!detail) return;
    setBusyAction("handoff");
    setError(null);
    try {
      const { run: nextRun } = await httpClient.handoffRun(detail.run.id);
      onRefreshRuns();
      onSelectRun(nextRun.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка передачи по эстафете");
    } finally {
      setBusyAction(null);
    }
  }, [detail, onRefreshRuns, onSelectRun]);

  return {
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
  };
}
