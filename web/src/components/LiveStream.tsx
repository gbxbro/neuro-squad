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
import type { ReasoningEffort, RunStreamEvent, StageName } from "../../../core/types";
import { formatDuration, STAGE_LABELS } from "../api/client";
import { MarkdownView } from "./MarkdownView";

type ToolFeedItem = {
	kind: "tool";
	key: string;
	stage: StageName;
	toolName: string;
	args: unknown;
	result?: unknown;
	ok?: boolean;
	callId?: string;
	ts: string;
};

type StreamFeedItem =
	| {
			kind: "stage_start";
			key: string;
			stage: StageName;
			attempt: number;
			modelId?: string;
			effort?: ReasoningEffort;
			ts: string;
	  }
	| {
			kind: "stage_end";
			key: string;
			stage: StageName;
			attempt: number;
			passed: boolean;
			durationMs: number;
			costUsd?: number;
			ts: string;
	  }
	| { kind: "status"; key: string; stage: StageName; message: string; ts: string }
	| { kind: "text"; key: string; stage: StageName; text: string; ts: string }
	| { kind: "reasoning"; key: string; stage: StageName; text: string; ts: string }
	| ToolFeedItem
	| {
			kind: "tool_batch";
			key: string;
			stage: StageName;
			tools: ToolFeedItem[];
			ts: string;
	  }
	| {
			kind: "gate";
			key: string;
			command: string;
			chunks: Array<{ stream: "stdout" | "stderr"; chunk: string }>;
			ts: string;
	  }
	| { kind: "error"; key: string; stage?: StageName; message: string; ts: string };

const READ_ONLY_TOOLS = new Set(["Read", "readFile", "Glob", "listFiles", "Grep", "searchCode"]);

const TOOL_LABELS: Record<string, string> = {
	Read: "Чтение",
	readFile: "Чтение",
	Glob: "Файлы",
	listFiles: "Файлы",
	Grep: "Поиск",
	searchCode: "Поиск",
	Edit: "Правка",
	Write: "Запись",
	writeFile: "Запись",
	Bash: "Команда",
	runCommand: "Команда",
	loadSkill: "Скилл",
};

function getEventStage(ev: RunStreamEvent): StageName | null {
	if ("stage" in ev && ev.stage) return ev.stage;
	if (ev.type === "gate_output") return "gate";
	if (ev.type === "hitl_waiting") return "hitl";
	return null;
}

function isTransientStatusMessage(message: string): boolean {
	return /^(Шаг \d+|Готовит вызов |Подключение к |Подключено к |Запуск Claude Code)/i.test(message.trim());
}

function shortenPath(rawPath: string, repoPath?: string): string {
	const cleaned = rawPath.trim();
	if (!cleaned) return "";
	if (repoPath) {
		const normRepo = repoPath.replace(/\/+$/, "");
		if (cleaned === normRepo) return ".";
		if (cleaned.startsWith(`${normRepo}/`)) {
			return cleaned.slice(normRepo.length + 1);
		}
	}
	// Fallback: trim long absolute paths to last 3 segments
	if (cleaned.startsWith("/") && cleaned.length > 55) {
		const parts = cleaned.split("/").filter(Boolean);
		if (parts.length > 3) {
			return `.../${parts.slice(-3).join("/")}`;
		}
	}
	return cleaned;
}

function summarizeToolArgs(toolName: string, args: unknown, repoPath?: string): string {
	if (!args || typeof args !== "object") return "";
	const a = args as Record<string, unknown>;

	if (toolName === "readFile" || toolName === "Read") {
		const rawPath = typeof a.path === "string" ? a.path : typeof a.file_path === "string" ? a.file_path : "";
		const p = shortenPath(rawPath, repoPath);
		const range =
			typeof a.startLine === "number" || typeof a.endLine === "number"
				? `:${a.startLine ?? 1}-${a.endLine ?? ""}`
				: typeof a.offset === "number"
					? `:${a.offset}${typeof a.limit === "number" ? `+${a.limit}` : ""}`
					: "";
		return p ? `${p}${range}` : "";
	}
	if (toolName === "writeFile" || toolName === "Write" || toolName === "Edit") {
		const rawPath = typeof a.path === "string" ? a.path : typeof a.file_path === "string" ? a.file_path : "";
		return shortenPath(rawPath, repoPath);
	}
	if (toolName === "listFiles") {
		return typeof a.dir === "string" && a.dir ? shortenPath(a.dir, repoPath) : ".";
	}
	if (toolName === "Glob") {
		const pat = typeof a.pattern === "string" ? a.pattern : "";
		const p = typeof a.path === "string" && a.path ? ` в ${shortenPath(a.path, repoPath)}` : "";
		return `${pat}${p}`.trim();
	}
	if (toolName === "searchCode" || toolName === "Grep") {
		const q = typeof a.query === "string" ? `"${a.query}"` : typeof a.pattern === "string" ? `"${a.pattern}"` : "";
		const rawDir = typeof a.dir === "string" && a.dir ? a.dir : typeof a.path === "string" && a.path ? a.path : "";
		const dir = rawDir ? ` в ${shortenPath(rawDir, repoPath)}` : "";
		return `${q}${dir}`.trim();
	}
	if (toolName === "runCommand" || toolName === "Bash") {
		return typeof a.command === "string" ? a.command : "";
	}
	if (toolName === "loadSkill") {
		return typeof a.skillId === "string" ? a.skillId : "";
	}

	const firstVal = Object.values(a).find((v) => typeof v === "string");
	return typeof firstVal === "string" ? shortenPath(firstVal, repoPath).slice(0, 60) : "";
}

function summarizeToolResult(toolName: string, result: unknown): string {
	if (!result || typeof result !== "object") return "";
	const r = result as Record<string, unknown>;
	if (r.ok === false && typeof r.error === "string") {
		return r.error.slice(0, 70);
	}
	if (toolName === "listFiles" && Array.isArray(r.files)) {
		return `${r.files.length} файл.`;
	}
	if (toolName === "searchCode" && Array.isArray(r.matches)) {
		return `${r.matches.length} совп.`;
	}
	if (toolName === "readFile" && typeof r.totalLines === "number") {
		return `${r.totalLines} стр.`;
	}
	if (toolName === "writeFile" && typeof r.bytesWritten === "number") {
		return `${r.bytesWritten} B`;
	}
	if (toolName === "runCommand" && typeof r.exitCode === "number") {
		return `exit ${r.exitCode}`;
	}
	if (typeof r.output === "string" && r.output.trim()) {
		const lines = r.output.trim().split("\n").length;
		return lines > 1 ? `${lines} стр.` : r.output.trim().slice(0, 48);
	}
	return "";
}

function formatReadableErrorMessage(message: string): string {
	const trimmed = message.trim();
	// Convert legacy raw ZodError JSON arrays into a crisp readable line
	if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
		try {
			const parsed = JSON.parse(trimmed) as Array<{ path?: Array<string | number>; message?: string }>;
			if (Array.isArray(parsed) && parsed.length > 0 && typeof parsed[0]?.message === "string") {
				const issues = parsed
					.map((issue) => {
						const field = Array.isArray(issue.path) && issue.path.length > 0 ? issue.path.join(".") : "schema";
						return `${field}: ${issue.message}`;
					})
					.join("; ");
				return `Ошибка валидации ответа модели: ${issues}`;
			}
		} catch {
			// keep original
		}
	}
	return trimmed;
}

function groupStreamEvents(events: RunStreamEvent[]): StreamFeedItem[] {
	const rawItems: StreamFeedItem[] = [];
	const toolByCallId = new Map<string, ToolFeedItem>();

	events.forEach((ev, idx) => {
		const key = `${ev.type}-${idx}`;

		if (ev.type === "stage_start") {
			rawItems.push({
				kind: "stage_start",
				key,
				stage: ev.stage,
				attempt: ev.attempt,
				modelId: ev.modelId,
				effort: ev.effort,
				ts: ev.ts,
			});
			return;
		}

		if (ev.type === "stage_end") {
			rawItems.push({
				kind: "stage_end",
				key,
				stage: ev.stage,
				attempt: ev.attempt,
				passed: ev.passed,
				durationMs: ev.durationMs,
				costUsd: ev.costUsd,
				ts: ev.ts,
			});
			return;
		}

		if (ev.type === "status") {
			// Skip repetitive per-step / per-tool status spam in the permanent chat feed
			if (isTransientStatusMessage(ev.message)) return;
			rawItems.push({
				kind: "status",
				key,
				stage: ev.stage,
				message: ev.message,
				ts: ev.ts,
			});
			return;
		}

		if (ev.type === "text_delta") {
			const last = rawItems.at(-1);
			if (last && last.kind === "text" && last.stage === ev.stage) {
				last.text += ev.text;
				last.ts = ev.ts;
			} else {
				rawItems.push({ kind: "text", key, stage: ev.stage, text: ev.text, ts: ev.ts });
			}
			return;
		}

		if (ev.type === "reasoning_delta") {
			const last = rawItems.at(-1);
			if (last && last.kind === "reasoning" && last.stage === ev.stage) {
				last.text += ev.text;
				last.ts = ev.ts;
			} else {
				rawItems.push({ kind: "reasoning", key, stage: ev.stage, text: ev.text, ts: ev.ts });
			}
			return;
		}

		if (ev.type === "tool_call") {
			const card: ToolFeedItem = {
				kind: "tool",
				key,
				stage: ev.stage,
				toolName: ev.toolName,
				args: ev.args,
				callId: ev.callId,
				ts: ev.ts,
			};
			rawItems.push(card);
			if (ev.callId) {
				toolByCallId.set(ev.callId, card);
			}
			return;
		}

		if (ev.type === "tool_result") {
			const existing = ev.callId ? toolByCallId.get(ev.callId) : undefined;
			if (existing) {
				existing.result = ev.result;
				existing.ok = ev.ok;
			} else {
				const match = [...rawItems]
					.reverse()
					.find(
						(item): item is ToolFeedItem =>
							item.kind === "tool" && item.toolName === ev.toolName && item.result === undefined,
					);
				if (match) {
					match.result = ev.result;
					match.ok = ev.ok;
				}
			}
			return;
		}

		if (ev.type === "gate_output") {
			const last = rawItems.at(-1);
			if (last && last.kind === "gate" && last.command === ev.command) {
				last.chunks.push({ stream: ev.stream, chunk: ev.chunk });
				last.ts = ev.ts;
			} else {
				rawItems.push({
					kind: "gate",
					key,
					command: ev.command,
					chunks: [{ stream: ev.stream, chunk: ev.chunk }],
					ts: ev.ts,
				});
			}
			return;
		}

		if (ev.type === "error") {
			rawItems.push({
				kind: "error",
				key,
				stage: ev.stage,
				message: formatReadableErrorMessage(ev.message),
				ts: ev.ts,
			});
		}
	});

	// Collapse consecutive bursts of 3+ completed read-only tool calls into one clean expandable batch card
	const collapsed: StreamFeedItem[] = [];
	let readRun: ToolFeedItem[] = [];

	const flushReadRun = () => {
		if (readRun.length >= 3) {
			const first = readRun[0]!;
			const last = readRun.at(-1)!;
			collapsed.push({
				kind: "tool_batch",
				key: `batch-${first.key}-${readRun.length}`,
				stage: first.stage,
				tools: readRun,
				ts: last.ts,
			});
		} else {
			for (const t of readRun) collapsed.push(t);
		}
		readRun = [];
	};

	for (const item of rawItems) {
		const isCompletedReadOnly =
			item.kind === "tool" && item.result !== undefined && item.ok !== false && READ_ONLY_TOOLS.has(item.toolName);

		if (isCompletedReadOnly) {
			if (readRun.length > 0 && readRun[0]!.stage !== item.stage) {
				flushReadRun();
			}
			readRun.push(item);
		} else {
			flushReadRun();
			collapsed.push(item);
		}
	}
	flushReadRun();

	return collapsed;
}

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
			// Show global errors (without stage) inside whichever stage failed or is currently active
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

	// Scroll to bottom when switching stages via StageStepper
	useEffect(() => {
		pinnedBottomRef.current = true;
		const el = scrollRef.current;
		if (el) {
			el.scrollTop = el.scrollHeight;
		}
	}, [selectedStage]);

	// Auto-scroll on incoming live events if user hasn't scrolled up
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
		if (lastEvent?.type === "status") {
			return lastEvent.message;
		}
		if (lastItem?.kind === "reasoning") {
			return `Модель размышляет (${STAGE_LABELS[lastItem.stage]})...`;
		}
		if (lastItem?.kind === "text") {
			return `Печатает ответ (${STAGE_LABELS[lastItem.stage]})...`;
		}
		if (lastItem?.kind === "stage_start") {
			return `Ожидание ответа от ${lastItem.modelId ?? "модели"}...`;
		}
		if (activeStage) {
			return `Выполняется этап «${STAGE_LABELS[activeStage]}»...`;
		}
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
							return (
								<ReasoningCard key={item.key} item={item} isLatestActive={isRunning && isLast && activeStage === item.stage} />
							);
						}

						if (item.kind === "text") {
							return (
								<AssistantMessageCard
									key={item.key}
									item={item}
									isStreaming={isRunning && isLast && activeStage === item.stage}
								/>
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
									<div style={{ fontWeight: 500, fontSize: 13, marginBottom: detailLines ? 4 : 0 }}>
										{primaryLine}
									</div>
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
