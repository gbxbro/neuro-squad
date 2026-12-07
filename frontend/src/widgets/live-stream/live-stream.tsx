import {
  AlertTriangle,
  Bot,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileSearch,
  Loader2,
  Radio,
  Terminal,
  Wrench,
  XCircle,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { RunStreamEvent, StageName } from "../../shared/api/contracts";
import { formatDuration, STAGE_LABELS } from "../../shared/lib/formatters";
import { MarkdownView } from "../../shared/ui/markdown-view";
import {
  formatReadableErrorMessage,
  getEventStage,
  groupStreamEvents,
  type StreamFeedItem,
  summarizeToolArgs,
  summarizeToolResult,
  TOOL_LABELS,
  type ToolFeedItem,
} from "./stream-grouper";

function ReasoningCard({
  item,
  isLatestActive,
}: {
  item: Extract<StreamFeedItem, { kind: "reasoning" }>;
  isLatestActive: boolean;
}) {
  const [expanded, setExpanded] = useState(true);

  return (
    <div className="stream-card">
      <button type="button" className="reasoning-header" onClick={() => setExpanded((v) => !v)}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          <Brain size={13} color="#a5b4fc" />
          <span>Размышления ({STAGE_LABELS[item.stage]})</span>
          {isLatestActive && <Loader2 size={12} className="spin-icon" />}
        </span>
        <span className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
          {item.text.length} симв.
        </span>
      </button>
      {expanded && (
        <div className="stream-reasoning-block">
          {item.text}
          {isLatestActive && <span className="stream-cursor">▍</span>}
        </div>
      )}
    </div>
  );
}

function ToolCallCard({ item, repoPath }: { item: ToolFeedItem; repoPath?: string }) {
  const [expanded, setExpanded] = useState(false);
  const finished = item.result !== undefined;
  const actionLabel = TOOL_LABELS[item.toolName] ?? item.toolName;
  const argPreview = summarizeToolArgs(item.toolName, item.args, repoPath);
  const resPreview = finished ? summarizeToolResult(item.toolName, item.result) : "";

  return (
    <div className="stream-card">
      <button type="button" className="tool-card-header" onClick={() => setExpanded((v) => !v)}>
        <span className="tool-header-left">
          {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          {finished ? <Wrench size={13} color="#a5b4fc" /> : <Loader2 size={13} color="#fde68a" className="spin-icon" />}
          <span className="tool-action-label">{actionLabel}</span>
          {argPreview && (
            <span className="tool-inline-preview mono" title={argPreview}>
              {argPreview}
            </span>
          )}
        </span>
        <span className="tool-header-right">
          {resPreview && <span className="tool-inline-result mono">{resPreview}</span>}
          {finished ? (
            item.ok === false ? (
              <span style={{ color: "#fca5a5", display: "inline-flex", alignItems: "center", gap: 4 }}>
                <XCircle size={12} /> ошибка
              </span>
            ) : (
              <span style={{ color: "#86efac", display: "inline-flex", alignItems: "center", gap: 4 }}>
                <CheckCircle2 size={12} /> ok
              </span>
            )
          ) : (
            <span style={{ color: "#fde68a" }}>выполняется...</span>
          )}
        </span>
      </button>

      {expanded && (
        <div className="tool-card-body">
          <div>
            <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 4 }}>Аргументы ({item.toolName})</div>
            <pre className="code-pre">{JSON.stringify(item.args, null, 2)}</pre>
          </div>
          {finished && (
            <div>
              <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 4 }}>Результат</div>
              <pre className="code-pre">
                {typeof (item.result as { output?: unknown })?.output === "string"
                  ? (item.result as { output: string }).output
                  : JSON.stringify(item.result, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ToolBatchCard({
  item,
  repoPath,
}: {
  item: Extract<StreamFeedItem, { kind: "tool_batch" }>;
  repoPath?: string;
}) {
  const [expanded, setExpanded] = useState(false);

  const previewNames = item.tools
    .slice(0, 3)
    .map((t) => summarizeToolArgs(t.toolName, t.args, repoPath) || t.toolName)
    .filter(Boolean);
  const remaining = Math.max(0, item.tools.length - previewNames.length);
  const previewText = `${previewNames.join(", ")}${remaining > 0 ? ` +${remaining}` : ""}`;

  return (
    <div className="stream-card">
      <button type="button" className="tool-card-header" onClick={() => setExpanded((v) => !v)}>
        <span className="tool-header-left">
          {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          <FileSearch size={13} color="#a5b4fc" />
          <span className="tool-action-label">Изучено файлов и поисков: {item.tools.length}</span>
          {previewText && (
            <span className="tool-inline-preview mono" title={previewText}>
              {previewText}
            </span>
          )}
        </span>
        <span className="tool-header-right">
          <span style={{ color: "#86efac", display: "inline-flex", alignItems: "center", gap: 4 }}>
            <CheckCircle2 size={12} /> ok
          </span>
        </span>
      </button>

      {expanded && (
        <div className="tool-card-body" style={{ gap: 6 }}>
          {item.tools.map((t) => (
            <ToolCallCard key={t.key} item={t} repoPath={repoPath} />
          ))}
        </div>
      )}
    </div>
  );
}

function AssistantMessageCard({
  item,
  isStreaming,
}: {
  item: Extract<StreamFeedItem, { kind: "text" }>;
  isStreaming: boolean;
}) {
  const trimmed = item.text.trim();
  const looksLikeJson = trimmed.startsWith("{") || trimmed.startsWith("[");

  const displayBody = useMemo(() => {
    if (!looksLikeJson) return item.text;
    try {
      return JSON.stringify(JSON.parse(trimmed), null, 2);
    } catch {
      return item.text;
    }
  }, [item.text, looksLikeJson, trimmed]);

  return (
    <div className="stream-card chat-bubble">
      <div className="chat-bubble-header">
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <Bot size={13} color="#818cf8" />
          <strong>{STAGE_LABELS[item.stage]}</strong>
        </span>
        {isStreaming && (
          <span style={{ fontSize: 11, color: "#a5b4fc", display: "inline-flex", alignItems: "center", gap: 5 }}>
            <Loader2 size={11} className="spin-icon" />
            печатает...
          </span>
        )}
      </div>
      {looksLikeJson ? (
        <pre className="code-pre" style={{ border: "none", borderRadius: 0 }}>
          {displayBody}
          {isStreaming && <span className="stream-cursor">▍</span>}
        </pre>
      ) : (
        <div className="stream-text-block">
          <MarkdownView content={displayBody} />
          {isStreaming && <span className="stream-cursor">▍</span>}
        </div>
      )}
    </div>
  );
}

export interface LiveStreamProps {
  events: RunStreamEvent[];
  connected: boolean;
  selectedStage: StageName | "all";
  onSelectStage: (stage: StageName | "all") => void;
  isRunning: boolean;
  activeStage: StageName | null;
  repoPath?: string;
  runError?: string | null;
}

export function LiveStream({
  events,
  connected,
  selectedStage,
  onSelectStage,
  isRunning,
  activeStage,
  repoPath,
  runError,
}: LiveStreamProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const pinnedBottomRef = useRef(true);
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    if (!isRunning) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [isRunning]);

  const failedStages = useMemo(() => {
    const set = new Set<StageName>();
    for (const ev of events) {
      if (ev.type === "stage_end" && !ev.passed) {
        set.add(ev.stage);
      }
    }
    return set;
  }, [events]);

  const filteredEvents = useMemo(() => {
    if (selectedStage === "all") return events;
    return events.filter((ev) => {
      const st = getEventStage(ev);
      if (st === selectedStage) return true;
      if (ev.type === "error" && !ev.stage && (activeStage === selectedStage || failedStages.has(selectedStage))) {
        return true;
      }
      return false;
    });
  }, [events, selectedStage, activeStage, failedStages]);

  const feed = useMemo(() => groupStreamEvents(filteredEvents), [filteredEvents]);

  const hasErrorInFeed = useMemo(() => feed.some((item) => item.kind === "error"), [feed]);
  const showFallbackRunError =
    Boolean(runError) &&
    !hasErrorInFeed &&
    (selectedStage === "all" || selectedStage === activeStage || failedStages.has(selectedStage));

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    pinnedBottomRef.current = distanceFromBottom < 90;
  };

  useEffect(() => {
    pinnedBottomRef.current = true;
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [selectedStage]);

  useEffect(() => {
    if (!pinnedBottomRef.current) return;
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [feed]);

  const showLiveBar = isRunning && (selectedStage === "all" || (activeStage !== null && selectedStage === activeStage));

  const lastEvent = filteredEvents.at(-1);
  const lastItem = feed.at(-1);
  const lastEventTsMs = lastEvent ? Date.parse(lastEvent.ts) : nowMs;
  const silentSec = Math.max(0, Math.floor((nowMs - (Number.isFinite(lastEventTsMs) ? lastEventTsMs : nowMs)) / 1000));

  const liveActivityText = useMemo(() => {
    const runningTool = [...feed]
      .reverse()
      .find((item): item is ToolFeedItem => item.kind === "tool" && item.result === undefined);
    if (runningTool) {
      const label = TOOL_LABELS[runningTool.toolName] ?? runningTool.toolName;
      const preview = summarizeToolArgs(runningTool.toolName, runningTool.args, repoPath);
      return `${label}: ${preview || runningTool.toolName}...`;
    }
    if (lastEvent?.type === "status") return lastEvent.message;
    if (lastItem?.kind === "reasoning") return `Модель размышляет (${STAGE_LABELS[lastItem.stage]})...`;
    if (lastItem?.kind === "text") return `Печатает ответ (${STAGE_LABELS[lastItem.stage]})...`;
    if (lastItem?.kind === "stage_start") return `Ожидание ответа от ${lastItem.modelId ?? "модели"}...`;
    if (activeStage) return `Выполняется этап «${STAGE_LABELS[activeStage]}»...`;
    return "Ожидание ответа модели...";
  }, [feed, lastEvent, lastItem, activeStage, repoPath]);

  return (
    <section className="workspace-pane">
      <div className="pane-header">
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <Radio size={13} color={isRunning ? "#818cf8" : "var(--text-muted)"} />
          <span>Чат · {selectedStage === "all" ? "Все этапы" : STAGE_LABELS[selectedStage]}</span>
          {selectedStage !== "all" && (
            <button
              type="button"
              className="btn btn-sm"
              style={{ padding: "2px 7px", fontSize: 11, marginLeft: 4 }}
              onClick={() => onSelectStage("all")}
            >
              Показать все
            </button>
          )}
        </span>
        <span className="sse-pill">
          <span className={`sse-dot ${connected ? "online" : ""}`} />
          {connected ? "live" : "offline"}
        </span>
      </div>

      <div className="pane-scroll" ref={scrollRef} onScroll={handleScroll}>
        {feed.length === 0 && !showFallbackRunError ? (
          <div style={{ color: "var(--text-muted)", fontSize: 13, padding: "8px 2px" }}>
            {selectedStage === "all"
              ? isRunning
                ? "Подключаемся к потоку событий и запускаем первый этап..."
                : "Событий пока нет."
              : `В этапе «${STAGE_LABELS[selectedStage]}» пока нет сообщений.`}
          </div>
        ) : (
          feed.map((item, idx) => {
            const isLast = idx === feed.length - 1;

            if (item.kind === "stage_start") {
              return (
                <div key={item.key} className="stream-stage-banner">
                  <strong>
                    ▶ {STAGE_LABELS[item.stage]}
                    {item.attempt > 1 ? ` (попытка ${item.attempt})` : ""}
                  </strong>
                  <span className="mono" style={{ fontSize: 11 }}>
                    {item.modelId ?? ""}
                    {item.effort ? ` · effort: ${item.effort}` : ""}
                  </span>
                </div>
              );
            }

            if (item.kind === "stage_end") {
              return (
                <div key={item.key} className="stream-stage-banner">
                  <span style={{ color: item.passed ? "#86efac" : "#fca5a5" }}>
                    {item.passed ? `✓ ${STAGE_LABELS[item.stage]} — готово` : `✕ ${STAGE_LABELS[item.stage]} — ошибка`}
                  </span>
                  <span className="mono" style={{ fontSize: 11 }}>
                    {formatDuration(item.durationMs)}
                  </span>
                </div>
              );
            }

            if (item.kind === "status") {
              return (
                <div key={item.key} className="stream-status-line">
                  <span className="stream-status-dot" />
                  <span>{item.message}</span>
                </div>
              );
            }

            if (item.kind === "reasoning") {
              return <ReasoningCard key={item.key} item={item} isLatestActive={isRunning && isLast && activeStage === item.stage} />;
            }

            if (item.kind === "text") {
              return (
                <AssistantMessageCard key={item.key} item={item} isStreaming={isRunning && isLast && activeStage === item.stage} />
              );
            }

            if (item.kind === "tool") {
              return <ToolCallCard key={item.key} item={item} repoPath={repoPath} />;
            }

            if (item.kind === "tool_batch") {
              return <ToolBatchCard key={item.key} item={item} repoPath={repoPath} />;
            }

            if (item.kind === "gate") {
              return (
                <div key={item.key} className="stream-card">
                  <div className="tool-card-header" style={{ cursor: "default" }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      <Terminal size={13} color="#38bdf8" />
                      <span>Quality Gate:</span>
                      <span className="mono">{item.command}</span>
                    </span>
                  </div>
                  <div className="gate-terminal">
                    {item.chunks.map((c, cIdx) => (
                      <span key={cIdx} className={c.stream === "stderr" ? "gate-stderr" : "gate-stdout"}>
                        {c.chunk}
                      </span>
                    ))}
                  </div>
                </div>
              );
            }

            const errorLines = item.message.split("\n").filter(Boolean);
            const primaryLine = errorLines[0] ?? item.message;
            const detailLines = errorLines.slice(1).join("\n");
            return (
              <div key={item.key} className="error-banner" style={{ display: "flex", gap: 8, whiteSpace: "pre-wrap" }}>
                <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 600, marginBottom: 3 }}>
                    {item.stage ? `Ошибка этапа «${STAGE_LABELS[item.stage]}»` : "Ошибка выполнения"}
                  </div>
                  <div style={{ fontWeight: 500, fontSize: 13, marginBottom: detailLines ? 4 : 0 }}>{primaryLine}</div>
                  {detailLines && (
                    <div className="mono" style={{ fontSize: 11.5, opacity: 0.9, wordBreak: "break-word" }}>
                      {detailLines}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}

        {showFallbackRunError && runError && (
          <div className="error-banner" style={{ display: "flex", gap: 8, whiteSpace: "pre-wrap" }}>
            <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <div style={{ fontWeight: 600, marginBottom: 2 }}>Причина ошибки</div>
              <div className="mono" style={{ fontSize: 12 }}>
                {formatReadableErrorMessage(runError)}
              </div>
            </div>
          </div>
        )}

        {showLiveBar && (
          <div className="live-activity-bar">
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Loader2 size={14} color="#818cf8" className="spin-icon" />
              <span style={{ fontWeight: 500, color: "var(--text-primary)" }}>{liveActivityText}</span>
              <span className="mono" style={{ marginLeft: "auto", fontSize: 11, color: "var(--text-muted)" }}>
                {silentSec}с
              </span>
            </div>
            {silentSec >= 15 && (
              <div style={{ fontSize: 11, color: "var(--text-muted)", paddingLeft: 22 }}>
                Модель думает или анализирует файлы — ждём следующий шаг...
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
