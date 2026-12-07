import { useCallback, useEffect, useMemo, useState } from "react";
import type { DirectoryBrowseResponse } from "../../shared/api/contracts";
import { httpClient } from "../../shared/api/http-client";

export function useDirectoryBrowser(open: boolean, initialPath?: string) {
  const [data, setData] = useState<DirectoryBrowseResponse | null>(null);
  const [filter, setFilter] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDir = useCallback(async (targetPath?: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await httpClient.browseDirectory(targetPath);
      setData(res);
      setFilter("");
    } catch (err) {
      if (targetPath) {
        try {
          const homeRes = await httpClient.browseDirectory();
          setData(homeRes);
          setFilter("");
          return;
        } catch {
          // fall through
        }
      }
      setError(err instanceof Error ? err.message : "Не удалось открыть директорию");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void loadDir(initialPath?.trim() || undefined);
  }, [open, initialPath, loadDir]);

  const filteredEntries = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return (data?.entries ?? []).filter((e) => (q ? e.name.toLowerCase().includes(q) : true));
  }, [data, filter]);

  return {
    data,
    filter,
    setFilter,
    loading,
    error,
    loadDir,
    filteredEntries,
  };
}
