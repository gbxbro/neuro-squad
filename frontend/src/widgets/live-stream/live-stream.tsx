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
import { cn } from "../../shared/lib/cn";
import { formatDuration, STAGE_LABELS } from "../../shared/lib/formatters";
import { Badge, BentoCard, Button, MarkdownView } from "../../shared/ui";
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
		<div className="shrink-0 overflow-hidden rounded-2xl border border-border/75 bg-card/75">
			<button
				type="button"
				onClick={() => setExpanded((v) => !v)}
				className="flex w-full items-center justify-between gap-2 bg-[var(--model-accent)]/8 px-3 py-2 text-left text-xs font-medium text-foreground transition-colors hover:bg-[var(--model-accent)]/12"
			>
				<span className="inline-flex items-center gap-1.5">
					{expanded ? (
						<ChevronDown className="size-3.5 text-muted-foreground" />
					) : (
						<ChevronRight className="size-3.5 text-muted-foreground" />
					)}
					<Brain className="size-3.5 text-[var(--model-accent)]" />
					<span>Размышления ({STAGE_LABELS[item.stage]})</span>
					{isLatestActive && <Loader2 className="size-3 animate-spin text-[var(--model-accent)]" />}
				</span>
				<span className="font-mono text-[11px] text-muted-foreground tabular-nums">{item.text.length} симв.</span>
			</button>
			{expanded && (
				<div className="max-h-80 overflow-y-auto border-l-2 border-[var(--model-accent)] bg-[var(--model-accent)]/4 px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap break-words text-muted-foreground">
					{item.text}
					{isLatestActive && <span className="ml-0.5 inline-block animate-pulse text-[var(--model-accent)]">▍</span>}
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
		<div className="shrink-0 overflow-hidden rounded-2xl border border-border/75 bg-card/75">
			<button
				type="button"
				onClick={() => setExpanded((v) => !v)}
				className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs text-foreground transition-colors hover:bg-accent/60"
			>
				<span className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
					{expanded ? (
						<ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
					) : (
						<ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
					)}
					{finished ? (
						<Wrench className="size-3.5 shrink-0 text-[var(--model-accent)]" />
					) : (
						<Loader2 className="size-3.5 shrink-0 animate-spin text-amber-500" />
					)}
					<span className="shrink-0 font-semibold">{actionLabel}</span>
					{argPreview && (
						<span className="min-w-0 flex-1 truncate font-mono text-[11px] text-muted-foreground" title={argPreview}>
							{argPreview}
						</span>
					)}
				</span>
				<span className="inline-flex shrink-0 items-center gap-2 text-[11px] whitespace-nowrap">
					{resPreview && <span className="max-w-40 truncate font-mono text-muted-foreground">{resPreview}</span>}
					{finished ? (
						item.ok === false ? (
							<span className="inline-flex items-center gap-1 text-destructive dark:text-red-300">
								<XCircle className="size-3" /> ошибка
							</span>
						) : (
							<span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-300">
								<CheckCircle2 className="size-3" /> ok
							</span>
						)
					) : (
						<span className="text-amber-600 dark:text-amber-300">выполняется...</span>
					)}
				</span>
			</button>

			{expanded && (
				<div className="flex flex-col gap-2 border-t border-border/60 bg-background/50 p-3">
					<div>
						<div className="mb-1 text-[11px] text-muted-foreground">Аргументы ({item.toolName})</div>
						<pre className="m-0 max-h-60 overflow-auto rounded-xl border border-border/70 bg-secondary/50 p-2.5 font-mono text-[11px] leading-relaxed text-foreground">
							{JSON.stringify(item.args, null, 2)}
						</pre>
					</div>
					{finished && (
						<div>
							<div className="mb-1 text-[11px] text-muted-foreground">Результат</div>
							<pre className="m-0 max-h-60 overflow-auto rounded-xl border border-border/70 bg-secondary/50 p-2.5 font-mono text-[11px] leading-relaxed text-foreground">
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
		<div className="shrink-0 overflow-hidden rounded-2xl border border-border/75 bg-card/75">
			<button
				type="button"
				onClick={() => setExpanded((v) => !v)}
				className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs text-foreground transition-colors hover:bg-accent/60"
			>
				<span className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
					{expanded ? (
						<ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
					) : (
						<ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
					)}
					<FileSearch className="size-3.5 shrink-0 text-[var(--model-accent)]" />
					<span className="shrink-0 font-semibold">Изучено файлов и поисков: {item.tools.length}</span>
					{previewText && (
						<span className="min-w-0 flex-1 truncate font-mono text-[11px] text-muted-foreground" title={previewText}>
							{previewText}
						</span>
					)}
				</span>
				<span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-300">
					<CheckCircle2 className="size-3" /> ok
				</span>
			</button>

			{expanded && (
				<div className="flex flex-col gap-1.5 border-t border-border/60 bg-background/50 p-2.5">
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
		<div className="shrink-0 overflow-hidden rounded-2xl border border-border/75 bg-card/85">
			<div className="flex items-center justify-between gap-2 border-b border-border/60 bg-secondary/45 px-3 py-2 text-xs text-foreground">
				<span className="inline-flex items-center gap-1.5">
					<Bot className="size-3.5 text-[var(--model-accent)]" />
					<strong className="font-semibold">{STAGE_LABELS[item.stage]}</strong>
				</span>
				{isStreaming && (
					<span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-cyan-700 dark:text-[var(--model-accent)]">
						<Loader2 className="size-3 animate-spin" />
						печатает...
					</span>
				)}
			</div>
			{looksLikeJson ? (
				<pre className="m-0 overflow-x-auto p-3 font-mono text-[11.5px] leading-relaxed text-foreground">
					{displayBody}
					{isStreaming && <span className="ml-0.5 inline-block animate-pulse text-[var(--model-accent)]">▍</span>}
				</pre>
			) : (
				<div className="p-3">
					<MarkdownView content={displayBody} />
					{isStreaming && <span className="ml-0.5 inline-block animate-pulse text-[var(--model-accent)]">▍</span>}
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
		<BentoCard className="flex min-h-0 flex-col overflow-hidden">
			<div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/60 px-4 py-2.5 text-xs font-medium text-muted-foreground">
				<span className="inline-flex items-center gap-2">
					<Radio className={cn("size-3.5", isRunning ? "text-[var(--model-accent)]" : "text-muted-foreground")} />
					<span className="text-foreground">
						Чат · {selectedStage === "all" ? "Все этапы" : STAGE_LABELS[selectedStage]}
					</span>
					{selectedStage !== "all" && (
						<Button variant="glass" size="xs" onClick={() => onSelectStage("all")}>
							Показать все
						</Button>
					)}
				</span>
				<Badge variant="status" tone={connected ? "success" : "neutral"} pulsing={connected} dot={!connected}>
					{connected ? "LIVE" : "OFFLINE"}
				</Badge>
			</div>

			<div
				ref={scrollRef}
				onScroll={handleScroll}
				className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto overscroll-contain p-4"
			>
				{feed.length === 0 && !showFallbackRunError ? (
					<div className="py-4 text-xs text-muted-foreground">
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
								<div
									key={item.key}
									className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-border/75 bg-secondary/55 px-3 py-2 text-xs text-muted-foreground"
								>
									<strong className="font-semibold text-foreground">
										▶ {STAGE_LABELS[item.stage]}
										{item.attempt > 1 ? ` (попытка ${item.attempt})` : ""}
									</strong>
									<span className="font-mono text-[11px] tabular-nums">
										{item.modelId ?? ""}
										{item.effort ? ` · effort: ${item.effort}` : ""}
									</span>
								</div>
							);
						}

						if (item.kind === "stage_end") {
							return (
								<div
									key={item.key}
									className="flex shrink-0 items-center justify-between gap-2 rounded-xl border border-border/75 bg-secondary/55 px-3 py-2 text-xs"
								>
									<span
										className={
											item.passed
												? "font-medium text-emerald-600 dark:text-emerald-300"
												: "font-medium text-destructive dark:text-red-300"
										}
									>
										{item.passed ? `✓ ${STAGE_LABELS[item.stage]} — готово` : `✕ ${STAGE_LABELS[item.stage]} — ошибка`}
									</span>
									<span className="font-mono text-[11px] text-muted-foreground tabular-nums">
										{formatDuration(item.durationMs)}
									</span>
								</div>
							);
						}

						if (item.kind === "status") {
							return (
								<div
									key={item.key}
									className="flex shrink-0 items-center gap-2 px-1.5 py-0.5 text-[11px] text-muted-foreground"
								>
									<span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--model-accent)]" />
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
								<div key={item.key} className="shrink-0 overflow-hidden rounded-2xl border border-border/75 bg-card/85">
									<div className="flex items-center gap-2 border-b border-border/60 bg-secondary/45 px-3 py-2 text-xs">
										<Terminal className="size-3.5 text-sky-500" />
										<span className="font-medium text-foreground">Quality Gate:</span>
										<span className="font-mono text-muted-foreground">{item.command}</span>
									</div>
									<div className="max-h-64 overflow-auto bg-zinc-950 p-3 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap text-zinc-100">
										{item.chunks.map((c, cIdx) => (
											<span key={cIdx} className={c.stream === "stderr" ? "text-red-300" : "text-zinc-200"}>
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
							<div
								key={item.key}
								className="flex shrink-0 gap-2.5 rounded-2xl border border-destructive/40 bg-destructive/10 p-3 text-xs whitespace-pre-wrap text-destructive dark:text-red-200"
							>
								<AlertTriangle className="mt-0.5 size-4 shrink-0" />
								<div className="min-w-0 flex-1">
									<div className="mb-1 font-semibold">
										{item.stage ? `Ошибка этапа «${STAGE_LABELS[item.stage]}»` : "Ошибка выполнения"}
									</div>
									<div className={cn("font-medium text-[13px]", detailLines && "mb-1")}>{primaryLine}</div>
									{detailLines && <div className="font-mono text-[11.5px] break-words opacity-90">{detailLines}</div>}
								</div>
							</div>
						);
					})
				)}

				{showFallbackRunError && runError && (
					<div className="flex shrink-0 gap-2.5 rounded-2xl border border-destructive/40 bg-destructive/10 p-3 text-xs whitespace-pre-wrap text-destructive dark:text-red-200">
						<AlertTriangle className="mt-0.5 size-4 shrink-0" />
						<div>
							<div className="mb-0.5 font-semibold">Причина ошибки</div>
							<div className="font-mono text-xs">{formatReadableErrorMessage(runError)}</div>
						</div>
					</div>
				)}

				{showLiveBar && (
					<div className="flex shrink-0 flex-col gap-1 rounded-2xl border border-[var(--model-accent)]/35 bg-[var(--model-accent)]/8 px-3 py-2.5 text-xs">
						<div className="flex items-center gap-2">
							<Loader2 className="size-3.5 shrink-0 animate-spin text-[var(--model-accent)]" />
							<span className="font-medium text-foreground">{liveActivityText}</span>
							<span className="ml-auto font-mono text-[11px] text-muted-foreground tabular-nums">{silentSec}с</span>
						</div>
						{silentSec >= 15 && (
							<div className="pl-5.5 text-[11px] text-muted-foreground">
								Модель думает или анализирует файлы — ждём следующий шаг...
							</div>
						)}
					</div>
				)}
			</div>
		</BentoCard>
	);
}
