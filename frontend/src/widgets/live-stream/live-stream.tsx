import {
	AlertTriangle,
	ArrowRight,
	BookOpen,
	Bot,
	Brain,
	CheckCircle2,
	ChevronDown,
	ChevronRight,
	FileSearch,
	Hand,
	Loader2,
	Radio,
	Send,
	Terminal,
	User,
	Wrench,
	XCircle,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { RunStatus, RunStreamEvent, StageName } from "../../shared/api/contracts";
import { cn } from "../../shared/lib/cn";
import { formatDuration, STAGE_LABELS } from "../../shared/lib/formatters";
import { BentoCard, Button, MarkdownView, Textarea } from "../../shared/ui";
import {
	extractSkillName,
	formatReadableErrorMessage,
	getEventStage,
	groupStreamEvents,
	isSkillToolName,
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
		<div className="shrink-0 overflow-hidden rounded-2xl bg-[var(--model-accent)]/[0.055] dark:bg-[var(--model-accent)]/[0.08]">
			<button
				type="button"
				onClick={() => setExpanded((v) => !v)}
				className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left text-xs font-medium text-foreground transition-colors hover:bg-[var(--model-accent)]/[0.08]"
			>
				<span className="inline-flex items-center gap-2">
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
				<div className="max-h-80 overflow-y-auto border-t border-[var(--model-accent)]/15 px-4 py-3 text-xs leading-relaxed whitespace-pre-wrap break-words text-muted-foreground">
					{item.text}
					{isLatestActive && <span className="ml-0.5 inline-block animate-pulse text-[var(--model-accent)]">▍</span>}
				</div>
			)}
		</div>
	);
}

function formatToolResultBody(item: ToolFeedItem): string {
	const res = item.result as { output?: unknown; content?: unknown } | undefined;
	if (isSkillToolName(item.toolName) && typeof res?.content === "string") {
		return res.content;
	}
	if (typeof res?.output === "string") {
		return res.output;
	}
	return JSON.stringify(item.result, null, 2);
}

function ToolCallCard({ item, repoPath, nested = false }: { item: ToolFeedItem; repoPath?: string; nested?: boolean }) {
	const [expanded, setExpanded] = useState(false);
	const finished = item.result !== undefined;
	const isSkill = isSkillToolName(item.toolName);
	const skillName = isSkill ? extractSkillName(item.args, item.result) : "";
	const actionLabel = TOOL_LABELS[item.toolName] ?? item.toolName;
	const argPreview = isSkill ? skillName : summarizeToolArgs(item.toolName, item.args, repoPath);
	const resPreview = finished ? summarizeToolResult(item.toolName, item.result) : "";

	return (
		<div className={cn("shrink-0", !nested && "overflow-hidden rounded-2xl bg-foreground/[0.03] dark:bg-white/[0.04]")}>
			<button
				type="button"
				onClick={() => setExpanded((v) => !v)}
				className={cn(
					"flex w-full items-center justify-between gap-2 text-left text-xs text-foreground transition-colors",
					nested
						? "py-2 pr-4 pl-8 hover:bg-foreground/[0.03] dark:hover:bg-white/[0.04]"
						: "px-4 py-2.5 hover:bg-foreground/[0.04] dark:hover:bg-white/[0.05]",
				)}
			>
				<span className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
					{expanded ? (
						<ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
					) : (
						<ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
					)}
					{!finished ? (
						<Loader2 className="size-3.5 shrink-0 animate-spin text-amber-500" />
					) : isSkill ? (
						<BookOpen className="size-3.5 shrink-0 text-[var(--model-accent)]" />
					) : (
						<Wrench className="size-3.5 shrink-0 text-[var(--model-accent)]" />
					)}
					{isSkill ? (
						<span className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
							<span className="shrink-0 font-medium">{skillName ? `${actionLabel}:` : actionLabel}</span>
							{skillName && (
								<span className="min-w-0 truncate font-mono text-[11.5px] font-semibold text-foreground" title={skillName}>
									{skillName}
								</span>
							)}
						</span>
					) : (
						<>
							<span className="shrink-0 font-medium">{actionLabel}</span>
							{argPreview && (
								<span className="min-w-0 flex-1 truncate font-mono text-[11px] text-muted-foreground" title={argPreview}>
									{argPreview}
								</span>
							)}
						</>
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
				<div
					className={cn(
						"flex flex-col gap-3",
						nested ? "mr-4 mb-2.5 ml-10 border-l border-hairline pl-3 pt-1 pb-0.5" : "border-t border-hairline px-4 py-3",
					)}
				>
					<div>
						<div className="mb-1 text-[10.5px] font-medium tracking-wide text-muted-foreground uppercase">
							Аргументы · {item.toolName}
						</div>
						<pre className="m-0 max-h-60 overflow-auto font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-words text-foreground/90">
							{JSON.stringify(item.args, null, 2)}
						</pre>
					</div>
					{finished && (
						<div className="border-t border-hairline pt-2.5">
							<div className="mb-1 text-[10.5px] font-medium tracking-wide text-muted-foreground uppercase">Результат</div>
							<pre className="m-0 max-h-60 overflow-auto font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-words text-foreground/90">
								{formatToolResultBody(item)}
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
		<div className="shrink-0 overflow-hidden rounded-2xl bg-foreground/[0.03] dark:bg-white/[0.04]">
			<button
				type="button"
				onClick={() => setExpanded((v) => !v)}
				className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left text-xs text-foreground transition-colors hover:bg-foreground/[0.04] dark:hover:bg-white/[0.05]"
			>
				<span className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
					{expanded ? (
						<ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
					) : (
						<ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
					)}
					<FileSearch className="size-3.5 shrink-0 text-[var(--model-accent)]" />
					<span className="shrink-0 font-medium">Изучено файлов и поисков: {item.tools.length}</span>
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
				<div className="divide-y divide-hairline border-t border-hairline">
					{item.tools.map((t) => (
						<ToolCallCard key={t.key} item={t} repoPath={repoPath} nested />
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
		<div className="shrink-0 overflow-hidden rounded-2xl bg-white/50 shadow-[0_6px_18px_-12px_rgba(17,21,31,0.12)] dark:bg-white/[0.06]">
			<div className="flex items-center justify-between gap-2 px-4 pt-3.5 pb-1.5 text-xs text-foreground">
				<span className="inline-flex items-center gap-2">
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
				<pre className="m-0 overflow-x-auto px-4 pt-1 pb-4 font-mono text-[11.5px] leading-relaxed text-foreground">
					{displayBody}
					{isStreaming && <span className="ml-0.5 inline-block animate-pulse text-[var(--model-accent)]">▍</span>}
				</pre>
			) : (
				<div className="px-4 pt-1 pb-4">
					<MarkdownView content={displayBody} />
					{isStreaming && <span className="ml-0.5 inline-block animate-pulse text-[var(--model-accent)]">▍</span>}
				</div>
			)}
		</div>
	);
}

export interface LiveStreamProps {
	events: RunStreamEvent[];
	connected?: boolean;
	selectedStage: StageName | "all";
	onSelectStage: (stage: StageName | "all") => void;
	isRunning: boolean;
	activeStage: StageName | null;
	effectiveStatus?: RunStatus;
	pausedStage?: StageName | null;
	nextStage?: StageName | null;
	needsClarification?: boolean;
	approveBusy?: boolean;
	onReviseStage?: (stage: StageName, feedback: string) => Promise<void>;
	onApproveStage?: (stage: StageName) => Promise<void>;
	repoPath?: string;
	runError?: string | null;
}

export function LiveStream({
	events,
	selectedStage,
	onSelectStage,
	isRunning,
	activeStage,
	effectiveStatus,
	pausedStage,
	nextStage,
	needsClarification = false,
	approveBusy = false,
	onReviseStage,
	onApproveStage,
	repoPath,
	runError,
}: LiveStreamProps) {
	const scrollRef = useRef<HTMLDivElement | null>(null);
	const pinnedBottomRef = useRef(true);
	const [nowMs, setNowMs] = useState(Date.now());
	const [draft, setDraft] = useState("");

	const isChatActive = isRunning || approveBusy;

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
	const showStageChatDock =
		effectiveStatus === "waiting_hitl" && Boolean(pausedStage) && Boolean(onReviseStage) && Boolean(onApproveStage);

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

	const handleSendFeedback = async () => {
		if (!pausedStage || !onReviseStage || approveBusy) return;
		const text = draft.trim();
		if (!text) return;
		setDraft("");
		if (selectedStage !== "all" && selectedStage !== pausedStage) {
			onSelectStage(pausedStage);
		}
		await onReviseStage(pausedStage, text);
	};

	return (
		<BentoCard className="flex min-h-0 flex-col overflow-hidden rounded-[28px]">
			<div className="flex shrink-0 items-center justify-between gap-2 border-b border-hairline px-6 pt-5 pb-4">
				<span className="inline-flex items-center gap-2">
					<Radio
						data-active={isChatActive}
						className={cn(
							"size-3.5 transition-transform duration-300 will-change-transform",
							isChatActive ? "animate-chat-icon-breathe text-cyan-500 dark:text-[#5ce6f5]" : "text-muted-foreground",
						)}
					/>
					<span className="text-sm font-semibold tracking-tight text-foreground">
						Чат и поток · {selectedStage === "all" ? "Все этапы" : STAGE_LABELS[selectedStage]}
					</span>
					{selectedStage !== "all" && (
						<Button variant="secondary" size="xs" onClick={() => onSelectStage("all")}>
							Показать все
						</Button>
					)}
				</span>
				{isChatActive && (
					<span
						role="status"
						aria-label="Идёт обработка в потоке"
						title="Идёт обработка в потоке"
						className="inline-flex items-center text-cyan-500 select-none dark:text-[#5ce6f5]"
					>
						<Loader2 className="size-3.5 animate-spin" />
					</span>
				)}
			</div>

			<div
				ref={scrollRef}
				onScroll={handleScroll}
				className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain p-5"
			>
				{feed.length === 0 && !showFallbackRunError ? (
					<div className="py-6 text-center text-xs text-muted-foreground">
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
									className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-2xl bg-foreground/[0.04] px-4 py-2.5 text-xs text-muted-foreground dark:bg-white/[0.05]"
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
									className="flex shrink-0 items-center justify-between gap-2 rounded-2xl bg-foreground/[0.04] px-4 py-2.5 text-xs dark:bg-white/[0.05]"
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
								<div key={item.key} className="flex shrink-0 items-center gap-2 px-2 py-0.5 text-[11px] text-muted-foreground">
									<span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--model-accent)]" />
									<span>{item.message}</span>
								</div>
							);
						}

						if (item.kind === "user_message") {
							return (
								<div
									key={item.key}
									className="ml-auto flex max-w-[88%] shrink-0 flex-col gap-1.5 rounded-2xl bg-primary px-4 py-3 text-primary-foreground shadow-[0_10px_24px_-14px_rgba(17,21,31,0.5)]"
								>
									<div className="flex items-center gap-1.5 text-[11px] font-semibold text-primary-foreground/75">
										<User className="size-3" />
										<span>Вы · {STAGE_LABELS[item.stage]}</span>
									</div>
									<div className="text-[13px] leading-relaxed whitespace-pre-wrap break-words">{item.text}</div>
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
								<div key={item.key} className="shrink-0 overflow-hidden rounded-2xl bg-foreground/[0.04] dark:bg-white/[0.04]">
									<div className="flex items-center gap-2 px-4 py-2.5 text-xs">
										<Terminal className="size-3.5 text-sky-500" />
										<span className="font-medium text-foreground">Quality Gate:</span>
										<span className="font-mono text-muted-foreground">{item.command}</span>
									</div>
									<div className="max-h-64 overflow-auto bg-zinc-950 p-3.5 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap text-zinc-100">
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
								className="flex shrink-0 gap-2.5 rounded-2xl bg-destructive/12 p-4 text-xs whitespace-pre-wrap text-destructive dark:text-red-200"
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
					<div className="flex shrink-0 gap-2.5 rounded-2xl bg-destructive/12 p-4 text-xs whitespace-pre-wrap text-destructive dark:text-red-200">
						<AlertTriangle className="mt-0.5 size-4 shrink-0" />
						<div>
							<div className="mb-0.5 font-semibold">Причина ошибки</div>
							<div className="font-mono text-xs">{formatReadableErrorMessage(runError)}</div>
						</div>
					</div>
				)}

				{showLiveBar && (
					<div className="flex shrink-0 flex-col gap-1 rounded-2xl border border-cyan-500/35 bg-cyan-500/12 px-4 py-3 text-xs shadow-[0_0_24px_-10px_rgba(6,182,212,0.55)] dark:border-cyan-400/35 dark:bg-cyan-400/12">
						<div className="flex items-center gap-2.5">
							<Loader2 className="size-3.5 shrink-0 animate-spin text-cyan-600 dark:text-[#5ce6f5]" />
							<span className="font-medium text-foreground">{liveActivityText}</span>
							<span className="ml-auto font-mono text-[11px] text-muted-foreground tabular-nums">{silentSec}с</span>
						</div>
						{silentSec >= 15 && (
							<div className="pl-6 text-[11px] text-muted-foreground">
								Модель думает или анализирует файлы — ждём следующий шаг...
							</div>
						)}
					</div>
				)}
			</div>

			{showStageChatDock && pausedStage && (
				<div className="shrink-0 border-t border-amber-500/30 bg-amber-500/[0.08] px-5 pt-3.5 pb-4 dark:border-amber-400/25 dark:bg-amber-400/[0.07]">
					<div className="mb-3 flex flex-wrap items-center justify-between gap-2">
						<div className="flex min-w-0 items-center gap-2">
							{approveBusy ? (
								<Loader2 className="size-3.5 shrink-0 animate-spin text-amber-600 dark:text-amber-300" />
							) : (
								<Hand className="size-3.5 shrink-0 text-amber-600 dark:text-amber-300" />
							)}
							<span className="truncate text-xs font-semibold text-foreground">
								Этап «{STAGE_LABELS[pausedStage]}» ждёт проверки
							</span>
							{selectedStage !== "all" && selectedStage !== pausedStage && (
								<Button variant="secondary" size="xs" onClick={() => onSelectStage(pausedStage)}>
									Открыть этап
								</Button>
							)}
						</div>

						<Button
							variant="success"
							size="sm"
							disabled={approveBusy || needsClarification}
							onClick={() => void onApproveStage?.(pausedStage)}
							title={
								needsClarification
									? "Сначала ответьте на уточняющие вопросы Планировщика"
									: nextStage
										? `Одобрить результат и передать задачу этапу «${STAGE_LABELS[nextStage]}»`
										: "Утвердить финальный результат этапа"
							}
						>
							<CheckCircle2 className="size-3.5" />
							<span>
								{approveBusy ? "Передача..." : nextStage ? `Одобрить → ${STAGE_LABELS[nextStage]}` : "Утвердить результат"}
							</span>
							{nextStage && !approveBusy && <ArrowRight className="size-3.5" />}
						</Button>
					</div>

					<div className="flex items-end gap-2">
						<Textarea
							rows={2}
							value={draft}
							disabled={approveBusy}
							onChange={(e) => setDraft(e.target.value)}
							onKeyDown={(e) => {
								if (e.key === "Enter" && !e.shiftKey) {
									e.preventDefault();
									void handleSendFeedback();
								}
							}}
							placeholder={
								needsClarification
									? `Ответьте на вопросы этапа «${STAGE_LABELS[pausedStage]}» здесь или в карточке справа...`
									: `Напишите правку для этапа «${STAGE_LABELS[pausedStage]}» — результат справа обновится после завершения...`
							}
							className="min-h-[60px] flex-1 resize-none text-xs"
						/>
						<Button
							size="md"
							disabled={approveBusy || !draft.trim()}
							onClick={() => void handleSendFeedback()}
							title="Отправить правку агенту (Enter)"
							className="shrink-0"
						>
							<Send className="size-3.5" />
							<span>{approveBusy ? "..." : "Править"}</span>
						</Button>
					</div>
				</div>
			)}
		</BentoCard>
	);
}
