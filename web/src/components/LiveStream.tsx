import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Terminal,
  Wrench,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { RunStreamEvent, StageName } from '../../../core/types';
import { formatDuration, STAGE_LABELS } from '../api/client';

type StreamFeedItem =
  | { kind: 'stage_start'; key: string; stage: StageName; attempt: number; modelId?: string }
  | {
      kind: 'stage_end';
      key: string;
      stage: StageName;
      attempt: number;
      passed: boolean;
      durationMs: number;
    }
  | { kind: 'text'; key: string; stage: StageName; text: string }
  | { kind: 'reasoning'; key: string; stage: StageName; text: string }
  | {
      kind: 'tool';
      key: string;
      stage: StageName;
      toolName: string;
      args: unknown;
      result?: unknown;
      ok?: boolean;
      callId?: string;
    }
  | {
      kind: 'gate';
      key: string;
      command: string;
      chunks: Array<{ stream: 'stdout' | 'stderr'; chunk: string }>;
    }
  | { kind: 'error'; key: string; message: string };

function groupStreamEvents(events: RunStreamEvent[]): StreamFeedItem[] {
  const items: StreamFeedItem[] = [];
  const toolByCallId = new Map<string, Extract<StreamFeedItem, { kind: 'tool' }>>();

  events.forEach((ev, idx) => {
    const key = `${ev.type}-${idx}`;

    if (ev.type === 'stage_start') {
      items.push({
        kind: 'stage_start',
        key,
        stage: ev.stage,
        attempt: ev.attempt,
        modelId: ev.modelId,
      });
      return;
    }

    if (ev.type === 'stage_end') {
      items.push({
        kind: 'stage_end',
        key,
        stage: ev.stage,
        attempt: ev.attempt,
        passed: ev.passed,
        durationMs: ev.durationMs,
      });
      return;
    }

    if (ev.type === 'text_delta') {
      const last = items.at(-1);
      if (last && last.kind === 'text' && last.stage === ev.stage) {
        last.text += ev.text;
      } else {
        items.push({ kind: 'text', key, stage: ev.stage, text: ev.text });
      }
      return;
    }

    if (ev.type === 'reasoning_delta') {
      const last = items.at(-1);
      if (last && last.kind === 'reasoning' && last.stage === ev.stage) {
        last.text += ev.text;
      } else {
        items.push({ kind: 'reasoning', key, stage: ev.stage, text: ev.text });
      }
      return;
    }

    if (ev.type === 'tool_call') {
      const card: Extract<StreamFeedItem, { kind: 'tool' }> = {
        kind: 'tool',
        key,
        stage: ev.stage,
        toolName: ev.toolName,
        args: ev.args,
        callId: ev.callId,
      };
      items.push(card);
      if (ev.callId) {
        toolByCallId.set(ev.callId, card);
      }
      return;
    }

    if (ev.type === 'tool_result') {
      const existing = ev.callId ? toolByCallId.get(ev.callId) : undefined;
      if (existing) {
        existing.result = ev.result;
        existing.ok = ev.ok;
      } else {
        // Fallback match last unfinished tool with same name
        const match = [...items]
          .reverse()
          .find(
            (item): item is Extract<StreamFeedItem, { kind: 'tool' }> =>
              item.kind === 'tool' &&
              item.toolName === ev.toolName &&
              item.result === undefined,
          );
        if (match) {
          match.result = ev.result;
          match.ok = ev.ok;
        }
      }
      return;
    }

    if (ev.type === 'gate_output') {
      const last = items.at(-1);
      if (last && last.kind === 'gate' && last.command === ev.command) {
        last.chunks.push({ stream: ev.stream, chunk: ev.chunk });
      } else {
        items.push({
          kind: 'gate',
          key,
          command: ev.command,
          chunks: [{ stream: ev.stream, chunk: ev.chunk }],
        });
      }
      return;
    }

    if (ev.type === 'error') {
      items.push({ kind: 'error', key, message: ev.message });
    }
  });

  return items;
}

function ToolCallCard({ item }: { item: Extract<StreamFeedItem, { kind: 'tool' }> }) {
  const [expanded, setExpanded] = useState(false);
  const finished = item.result !== undefined;

  return (
    <div className="stream-card">
      <button
        type="button"
        className="tool-card-header"
        onClick={() => setExpanded((v) => !v)}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          <Wrench size={13} color="#a5b4fc" />
          <span className="mono" style={{ fontWeight: 600 }}>
            {item.toolName}
          </span>
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11 }}>
          {finished ? (
            item.ok === false ? (
              <span style={{ color: '#fca5a5', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <XCircle size={12} /> error
              </span>
            ) : (
              <span style={{ color: '#86efac', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <CheckCircle2 size={12} /> ok
              </span>
            )
          ) : (
            <span style={{ color: '#fde68a' }}>выполняется...</span>
          )}
        </span>
      </button>

      {expanded && (
        <div className="tool-card-body">
          <div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>Аргументы</div>
            <pre className="code-pre">{JSON.stringify(item.args, null, 2)}</pre>
          </div>
          {finished && (
            <div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>
                Результат
              </div>
              <pre className="code-pre">{JSON.stringify(item.result, null, 2)}</pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export interface LiveStreamProps {
  events: RunStreamEvent[];
  connected: boolean;
}

export function LiveStream({ events, connected }: LiveStreamProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const feed = useMemo(() => groupStreamEvents(events), [events]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [feed.length, events.length]);

  return (
    <section className="workspace-pane">
      <div className="pane-header">
        <span>Лента стрима</span>
        <span className="sse-pill">
          <span className={`sse-dot ${connected ? 'online' : ''}`} />
          {events.length} соб.
        </span>
      </div>

      <div className="pane-scroll" ref={scrollRef}>
        {feed.length === 0 ? (
          <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>
            Ожидание событий потока (`trace.jsonl` / live SSE)...
          </div>
        ) : (
          feed.map((item) => {
            if (item.kind === 'stage_start') {
              return (
                <div key={item.key} className="stream-stage-banner">
                  <strong>
                    ▶ {STAGE_LABELS[item.stage]}
                    {item.attempt > 1 ? ` (попытка ${item.attempt})` : ''}
                  </strong>
                  {item.modelId && <span className="mono">{item.modelId}</span>}
                </div>
              );
            }

            if (item.kind === 'stage_end') {
              return (
                <div key={item.key} className="stream-stage-banner">
                  <span style={{ color: item.passed ? '#86efac' : '#fca5a5' }}>
                    {item.passed ? '✓' : '✕'} {STAGE_LABELS[item.stage]} завершён
                  </span>
                  <span className="mono">{formatDuration(item.durationMs)}</span>
                </div>
              );
            }

            if (item.kind === 'reasoning') {
              return (
                <div key={item.key} className="stream-card">
                  <div className="stream-reasoning-block">{item.text}</div>
                </div>
              );
            }

            if (item.kind === 'text') {
              return (
                <div key={item.key} className="stream-card">
                  <div className="stream-text-block">{item.text}</div>
                </div>
              );
            }

            if (item.kind === 'tool') {
              return <ToolCallCard key={item.key} item={item} />;
            }

            if (item.kind === 'gate') {
              return (
                <div key={item.key} className="stream-card">
                  <div className="tool-card-header" style={{ cursor: 'default' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <Terminal size={13} color="#38bdf8" />
                      <span>Quality Gate:</span>
                      <span className="mono">{item.command}</span>
                    </span>
                  </div>
                  <div className="gate-terminal">
                    {item.chunks.map((c, idx) => (
                      <span
                        key={idx}
                        className={c.stream === 'stderr' ? 'gate-stderr' : 'gate-stdout'}
                      >
                        {c.chunk}
                      </span>
                    ))}
                  </div>
                </div>
              );
            }

            return (
              <div key={item.key} className="error-banner" style={{ display: 'flex', gap: 8 }}>
                <AlertTriangle size={15} />
                <span>{item.message}</span>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
