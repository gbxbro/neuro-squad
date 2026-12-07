import { useEffect, useRef, useState } from "react";
import type { RunStreamEvent, SummaryEvent } from "../../../core/types";

const RUN_STREAM_EVENT_TYPES: readonly RunStreamEvent["type"][] = [
  "stage_start",
  "stage_end",
  "text_delta",
  "reasoning_delta",
  "status",
  "tool_call",
  "tool_result",
  "gate_output",
  "hitl_waiting",
  "run_status",
  "error",
];

function appendCoalescedEvents(prev: RunStreamEvent[], incoming: RunStreamEvent[]): RunStreamEvent[] {
  if (incoming.length === 0) return prev;
  const next = prev.slice();
  for (const ev of incoming) {
    const last = next.at(-1);
    if (last && ev.type === "text_delta" && last.type === "text_delta" && last.stage === ev.stage) {
      next[next.length - 1] = { ...last, text: last.text + ev.text, ts: ev.ts };
      continue;
    }
    if (last && ev.type === "reasoning_delta" && last.type === "reasoning_delta" && last.stage === ev.stage) {
      next[next.length - 1] = { ...last, text: last.text + ev.text, ts: ev.ts };
      continue;
    }
    next.push(ev);
  }
  return next;
}

/**
 * Channel 1 SSE hook: subscribes to lightweight `/api/events/summary`
 * for real-time sidebar pulsing status badges across all active tasks.
 */
export function useSummarySSE(onSummaryEvent?: (event: SummaryEvent) => void): {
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

/**
 * Channel 2 SSE hook: connects ONLY to the currently open run tab (`/api/runs/:id/stream`),
 * receiving trace.jsonl history first and then live reasoning/tool/gate events.
 * Batches & coalesces high-frequency text/reasoning deltas to prevent main-thread overload.
 */
export function useRunStreamSSE(
  runId: string | null,
  onLifecycleEvent?: (event: RunStreamEvent) => void,
): {
  events: RunStreamEvent[];
  connected: boolean;
} {
  const [events, setEvents] = useState<RunStreamEvent[]>([]);
  const [connected, setConnected] = useState(false);
  const callbackRef = useRef(onLifecycleEvent);
  callbackRef.current = onLifecycleEvent;

  useEffect(() => {
    if (!runId) {
      setEvents([]);
      setConnected(false);
      return;
    }

    setEvents([]);
    const seen = new Set<string>();
    const pending: RunStreamEvent[] = [];
    let flushTimer: number | null = null;
    const source = new EventSource(`/api/runs/${encodeURIComponent(runId)}/stream`);

    const flush = () => {
      flushTimer = null;
      if (pending.length === 0) return;
      const batch = pending.splice(0, pending.length);
      setEvents((prev) => appendCoalescedEvents(prev, batch));
    };

    source.onopen = () => setConnected(true);
    source.onerror = () => setConnected(false);

    const handler = (ev: MessageEvent) => {
      const raw = ev.data as string;
      if (seen.has(raw)) return;
      seen.add(raw);
      try {
        const parsed = JSON.parse(raw) as RunStreamEvent;
        pending.push(parsed);
        if (flushTimer === null) {
          flushTimer = window.setTimeout(flush, 32);
        }
        if (
          parsed.type === "stage_start" ||
          parsed.type === "stage_end" ||
          parsed.type === "hitl_waiting" ||
          parsed.type === "run_status" ||
          parsed.type === "error"
        ) {
          callbackRef.current?.(parsed);
        }
      } catch {
        // ignore malformed chunk
      }
    };

    for (const type of RUN_STREAM_EVENT_TYPES) {
      source.addEventListener(type, handler);
    }

    return () => {
      if (flushTimer !== null) {
        window.clearTimeout(flushTimer);
        flushTimer = null;
      }
      for (const type of RUN_STREAM_EVENT_TYPES) {
        source.removeEventListener(type, handler);
      }
      source.close();
      setConnected(false);
    };
  }, [runId]);

  return { events, connected };
}
