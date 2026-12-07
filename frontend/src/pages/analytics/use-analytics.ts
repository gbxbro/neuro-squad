import { useCallback, useEffect, useMemo, useState } from "react";
import type { AnalyticsSummary, ModeConfig, ModeId, RepoEntry } from "../../shared/api/contracts";
import { httpClient } from "../../shared/api/http-client";
import { STAGE_LABELS } from "../../shared/lib/formatters";

export function useAnalytics() {
  const [modes, setModes] = useState<ModeConfig[]>([]);
  const [repos, setRepos] = useState<RepoEntry[]>([]);
  const [modeFilter, setModeFilter] = useState<string>("");
  const [repoFilter, setRepoFilter] = useState<string>("");
  const [data, setData] = useState<AnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([httpClient.getModes(), httpClient.getSettings()])
      .then(([m, s]) => {
        setModes(m.modes);
        setRepos(s.repos);
      })
      .catch(() => {});
  }, []);

  const fetchAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await httpClient.getAnalytics({
        mode: (modeFilter || undefined) as ModeId | undefined,
        repoPath: repoFilter || undefined,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка загрузки аналитики");
    } finally {
      setLoading(false);
    }
  }, [modeFilter, repoFilter]);

  useEffect(() => {
    void fetchAnalytics();
  }, [fetchAnalytics]);

  const firstPassData = useMemo(
    () =>
      (data?.models ?? []).map((m) => ({
        name: m.modelId.split("/").pop() ?? m.modelId,
        fullName: m.modelId,
        rate: Math.round(m.firstPassRate * 100),
        runs: m.firstPassEligible,
      })),
    [data],
  );

  const { totalFirstPassEligible, totalFirstPassCount, overallFirstPassRate } = useMemo(() => {
    const eligible = (data?.models ?? []).reduce((sum, m) => sum + m.firstPassEligible, 0);
    const count = (data?.models ?? []).reduce((sum, m) => sum + m.firstPassCount, 0);
    const rate = eligible > 0 ? Math.round((count / eligible) * 100) : 0;
    return {
      totalFirstPassEligible: eligible,
      totalFirstPassCount: count,
      overallFirstPassRate: rate,
    };
  }, [data]);

  const stageDurationData = useMemo(
    () =>
      (data?.stageDurations ?? []).map((s) => ({
        stage: STAGE_LABELS[s.stage] ?? s.stage,
        seconds: Number((s.avgDurationMs / 1000).toFixed(2)),
        count: s.count,
      })),
    [data],
  );

  const costVsAcceptedData = useMemo(
    () =>
      (data?.models ?? []).map((m) => ({
        name: m.modelId.split("/").pop() ?? m.modelId,
        avgCost: Number(m.avgCostUsd.toFixed(4)),
        acceptedPct: Math.round(m.acceptedAsIsRate * 100),
        runs: Math.max(1, m.totalStageRuns),
      })),
    [data],
  );

  const dailyClosedData = data?.dailyClosed ?? [];

  return {
    modes,
    repos,
    modeFilter,
    setModeFilter,
    repoFilter,
    setRepoFilter,
    data,
    loading,
    error,
    fetchAnalytics,
    firstPassData,
    totalFirstPassEligible,
    totalFirstPassCount,
    overallFirstPassRate,
    stageDurationData,
    costVsAcceptedData,
    dailyClosedData,
  };
}
