import { useEffect, useRef, useState } from 'react';
import type { RunStreamEvent, SummaryEvent } from '../../../core/types';

const RUN_STREAM_EVENT_TYPES: readonly RunStreamEvent['type'][] = [
  'stage_start',
  'stage_end',
  'text_delta',
  'reasoning_delta',
  'tool_call',
  'tool_result',
  'gate_output',
  'hitl_waiting',
  'run_status',
  'error',
];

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
    const source = new EventSource('/api/events/summary');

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

    source.addEventListener('summary', handleSummary);

    return () => {
      source.removeEventListener('summary', handleSummary);
      source.close();
      setConnected(false);
    };
  }, []);

  return { summaries, connected };
}

/**
 * Channel 2 SSE hook: connects ONLY to the currently open run tab (`/api/runs/:id/stream`),
 * receiving trace.jsonl history first and then live reasoning/tool/gate events.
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
    const source = new EventSource(`/api/runs/${encodeURIComponent(runId)}/stream`);

    source.onopen = () => setConnected(true);
    source.onerror = () => setConnected(false);

    const handler = (ev: MessageEvent) => {
      try {
        const parsed = JSON.parse(ev.data as string) as RunStreamEvent;
        setEvents((prev) => [...prev, parsed]);
        if (
          parsed.type === 'stage_end' ||
          parsed.type === 'hitl_waiting' ||
          parsed.type === 'run_status' ||
          parsed.type === 'error'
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
      for (const type of RUN_STREAM_EVENT_TYPES) {
        source.removeEventListener(type, handler);
      }
      source.close();
      setConnected(false);
    };
  }, [runId]);

  return { events, connected };
}
