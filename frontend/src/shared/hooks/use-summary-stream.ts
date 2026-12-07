import { useEffect, useRef, useState } from "react";
import type { SummaryEvent } from "../api/contracts";

/**
 * Channel 1 SSE hook: subscribes to lightweight `/api/events/summary`
 * for real-time sidebar pulsing status badges across all active tasks.
 */
export function useSummaryStream(onSummaryEvent?: (event: SummaryEvent) => void): {
  summaries: Record<string, SummaryEvent>;
  connected: boolean;
} {
  const [summaries, setSummaries] = useState<Record<string, SummaryEvent>>({});
  const [connected, setConnected] = useState(false);
  const callbackRef = useRef(onSummaryEvent);
  callbackRef.current = onSummaryEvent;

  useEffect(() => {
    const source = new EventSource("/api/events/summary");

    source.onopen = () => setConnected(true);
    source.onerror = () => setConnected(false);

    const handleSummary = (ev: MessageEvent) => {
      try {
        const parsed = JSON.parse(ev.data as string) as SummaryEvent;
        setSummaries((prev) => ({
          ...prev,
          [parsed.runId]: parsed,
        }));
        callbackRef.current?.(parsed);
      } catch {
        // ignore malformed chunk
      }
    };

    source.addEventListener("summary", handleSummary);

    return () => {
      source.removeEventListener("summary", handleSummary);
      source.close();
      setConnected(false);
    };
  }, []);

  return { summaries, connected };
}
