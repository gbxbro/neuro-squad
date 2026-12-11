import {
	ArrowRight,
	Check,
	CheckCircle2,
	Copy,
	Edit3,
	FileCode2,
	FileText,
	Layers,
	Sparkles,
	Terminal,
	XCircle,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type {
	ApproveRunPayload,
	ModeConfig,
	Plan,
	RepoProfile,
	RunArtifactsResponse,
	RunRecord,
	RunStatus,
	RunStreamEvent,
	StageName,
	StageRunRecord,
} from "../../shared/api/contracts";
import { cn } from "../../shared/lib/cn";
import { formatDuration, STAGE_LABELS } from "../../shared/lib/formatters";
import { Badge, Button, MarkdownView, Textarea } from "../../shared/ui";

type ArtifactTabId =
	| "diff"
	| "research"
	| "design"
	| "plan_json"
	| "plan_edit"
	| "review"
	| "review_json"
	| "audit"
	| "summary"
	| "profile_view"
	| "profile_json"
	| "gate";

export interface ArtifactViewerProps {
	run: RunRecord;
	mode?: ModeConfig;
	artifacts: RunArtifactsResponse;
	selectedStage: StageName | "all";
	effectiveStatus: RunStatus;
	effectiveStage: StageName | null;
	events: RunStreamEvent[];
	stageRuns: StageRunRecord[];
	pausedStage?: StageName | null;
	nextStage?: StageName | null;
	approveBusy?: boolean;
	onApprovePayload?: (payload: ApproveRunPayload) => Promise<void>;
	onHandoff: () => Promise<void>;
	handoffBusy: boolean;
}

interface GateLogGroup {
	command: string;
	chunks: Array<{ stream: "stdout" | "stderr"; chunk: string }>;
}

function renderDiff(diff: string) {
	const lines = diff.split("\n");
	return (
		<div className="overflow-x-auto rounded-2xl bg-foreground/[0.035] py-1.5 font-mono text-[11.5px] leading-relaxed dark:bg-black/30">
			{lines.map((line, idx) => {
				const isMeta = line.startsWith("+++") || line.startsWith("---") || line.startsWith("diff --git");
				const isHunk = line.startsWith("@@");
				const isAdd = !isMeta && line.startsWith("+");
				const isDel = !isMeta && line.startsWith("-");

				return (
					<div
						key={idx}
						className={cn(
							"px-3.5 py-px whitespace-pre",
							isMeta && "bg-foreground/[0.05] font-semibold text-muted-foreground dark:bg-white/[0.06]",
							isHunk && "bg-sky-500/12 text-sky-700 dark:text-sky-300",
							isAdd && "bg-emerald-500/14 text-emerald-800 dark:text-emerald-300",
							isDel && "bg-destructive/14 text-destructive dark:text-red-300",
							!isMeta && !isHunk && !isAdd && !isDel && "text-foreground/90",
						)}
					>
						{line || " "}
					</div>
				);
			})}
		</div>
	);
}

function RepoProfileView({ profile }: { profile: RepoProfile }) {
	const gateEntries = Object.entries(profile.gateCommands).filter(([, cmd]) => Boolean(cmd));

	return (
		<div className="flex flex-col gap-3.5">
			<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
				<div className="rounded-2xl bg-foreground/[0.03] p-4 dark:bg-white/[0.04]">
					<div className="mb-1.5 text-[11px] font-medium text-muted-foreground">Пакетный менеджер</div>
					<div className="font-mono text-sm font-semibold text-foreground">{profile.packageManager}</div>
				</div>
				<div className="rounded-2xl bg-foreground/[0.03] p-4 dark:bg-white/[0.04]">
					<div className="mb-1.5 text-[11px] font-medium text-muted-foreground">Стек проекта</div>
					{profile.stack.length === 0 ? (
						<div className="text-xs text-muted-foreground">Не определён</div>
					) : (
						<div className="flex flex-wrap gap-1.5">
							{profile.stack.map((tech) => (
								<span
									key={tech}
									className="rounded-full bg-foreground/[0.06] px-2.5 py-0.5 font-mono text-[11px] text-foreground dark:bg-white/[0.08]"
								>
									{tech}
								</span>
							))}
						</div>
					)}
				</div>
			</div>

			<div className="rounded-2xl bg-foreground/[0.03] p-4 dark:bg-white/[0.04]">
				<div className="mb-2 text-[11px] font-medium text-muted-foreground">Команды Quality Gate</div>
				{gateEntries.length === 0 ? (
					<div className="text-xs text-muted-foreground">Команды проверок не обнаружены.</div>
				) : (
					<div className="flex flex-col gap-1.5">
						{gateEntries.map(([name, cmd]) => (
							<div key={name} className="flex flex-wrap items-center gap-2 text-xs">
								<span className="min-w-[82px] rounded-md bg-foreground/[0.06] px-2 py-0.5 font-mono text-[11px] font-semibold text-foreground dark:bg-white/[0.08]">
									{name}
								</span>
								<code className="font-mono text-[11.5px] text-foreground/90">{cmd}</code>
							</div>
						))}
					</div>
				)}
			</div>

			{profile.instructionFiles.length > 0 && (
				<div className="rounded-2xl bg-foreground/[0.03] p-4 dark:bg-white/[0.04]">
					<div className="mb-2 text-[11px] font-medium text-muted-foreground">Инструкции и правила проекта</div>
					<div className="flex flex-wrap gap-1.5">
						{profile.instructionFiles.map((file) => (
							<span
								key={file}
								className="rounded-full bg-foreground/[0.05] px-2.5 py-0.5 font-mono text-[11px] text-foreground/90 dark:bg-white/[0.07]"
							>
								{file}
							</span>
						))}
					</div>
				</div>
			)}

			{profile.docsToc.length > 0 && (
				<div className="rounded-2xl bg-foreground/[0.03] p-4 dark:bg-white/[0.04]">
					<div className="mb-2 text-[11px] font-medium text-muted-foreground">Документация ({profile.docsToc.length})</div>
					<div className="flex flex-col gap-1.5">
						{profile.docsToc.map((doc) => (
							<div key={doc.path} className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
								<span className="font-mono text-[11.5px] font-medium text-foreground">{doc.path}</span>
								<span className="text-[11px] text-muted-foreground">{doc.topic}</span>
							</div>
						))}
					</div>
				</div>
			)}
		</div>
	);
}

function PlanFallbackView({ plan }: { plan: Plan }) {
	if (plan.status === "needs_clarification") {
		return (
			<div className="flex flex-col gap-3">
				<div className="rounded-2xl bg-amber-500/12 p-4 text-xs leading-relaxed text-foreground">
					<div className="mb-1 font-semibold text-amber-800 dark:text-amber-200">Планировщик запросил уточнения</div>
					<div>{plan.summary}</div>
				</div>
				{plan.questions.map((q, idx) => (
					<div key={q.id} className="rounded-2xl bg-foreground/[0.03] p-4 text-xs dark:bg-white/[0.04]">
						<div className="font-semibold text-foreground">
							{idx + 1}. {q.question}
						</div>
						{q.context && <div className="mt-1 text-muted-foreground">{q.context}</div>}
					</div>
				))}
			</div>
		);
	}

	return (
		<div className="flex flex-col gap-3">
			<div className="rounded-2xl bg-foreground/[0.03] p-4 text-[13px] leading-relaxed text-foreground dark:bg-white/[0.04]">
				{plan.summary}
			</div>
			<div className="flex flex-col gap-2">
				{plan.steps.map((step, idx) => (
					<div key={step.id} className="rounded-2xl bg-foreground/[0.03] p-4 dark:bg-white/[0.04]">
						<div className="text-xs font-semibold text-foreground">
							{idx + 1}. {step.title}
						</div>
						<div className="mt-1 text-xs leading-relaxed text-muted-foreground">{step.description}</div>
						{step.files.length > 0 && (
							<div className="mt-2 flex flex-wrap gap-1.5">
								{step.files.map((f) => (
									<span
										key={f}
										className="rounded-full bg-foreground/[0.06] px-2 py-0.5 font-mono text-[10.5px] text-foreground/85 dark:bg-white/[0.08]"
									>
										{f}
									</span>
								))}
							</div>
						)}
					</div>
				))}
			</div>
		</div>
	);
}

function GateResultsView({ gateRuns, gateLogs }: { gateRuns: StageRunRecord[]; gateLogs: GateLogGroup[] }) {
	return (
		<div className="flex flex-col gap-3">
			{gateRuns.length > 0 && (
				<div className="flex flex-wrap gap-2">
					{gateRuns.map((sr) => (
						<div
							key={sr.id}
							className="inline-flex items-center gap-2 rounded-2xl bg-foreground/[0.035] px-3.5 py-2 text-xs dark:bg-white/[0.05]"
						>
							<Badge variant="status" tone={sr.passed ? "success" : "danger"}>
								{sr.passed ? (
									<>
										<CheckCircle2 className="size-3" /> Пройден
									</>
								) : (
									<>
										<XCircle className="size-3" /> Провален
									</>
								)}
							</Badge>
							<span className="text-muted-foreground">Попытка {sr.attempt}</span>
							<span className="font-mono text-[11px] text-muted-foreground tabular-nums">{formatDuration(sr.durationMs)}</span>
						</div>
					))}
				</div>
			)}

			{gateLogs.length === 0 ? (
				<div className="rounded-2xl bg-foreground/[0.03] p-4 text-xs text-muted-foreground dark:bg-white/[0.04]">
					Команды Quality Gate выполнены без вывода в консоль.
				</div>
			) : (
				gateLogs.map((group, idx) => (
					<div
						key={`${group.command}-${idx}`}
						className="overflow-hidden rounded-2xl bg-foreground/[0.04] dark:bg-white/[0.04]"
					>
						<div className="flex items-center gap-2 px-4 py-2.5 text-xs">
							<Terminal className="size-3.5 text-sky-500" />
							<span className="font-mono font-medium text-foreground">{group.command}</span>
						</div>
						<div className="max-h-72 overflow-auto bg-zinc-950 p-3.5 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap text-zinc-100">
							{group.chunks.map((c, cIdx) => (
								<span key={cIdx} className={c.stream === "stderr" ? "text-red-300" : "text-zinc-200"}>
									{c.chunk}
								</span>
							))}
						</div>
					</div>
				))
			)}
		</div>
	);
}

function buildStageSignature(
	selectedStage: StageName | "all",
	artifacts: RunArtifactsResponse,
	gateRuns: StageRunRecord[],
	gateLogs: GateLogGroup[],
): string {
	const json = (v: unknown) => (v ? JSON.stringify(v) : "");
	const gateSig = `${gateRuns.map((g) => `${g.attempt}:${g.passed}:${g.durationMs}`).join(",")}|${gateLogs.length}`;

	switch (selectedStage) {
		case "scout":
			return json(artifacts.repoProfile);
		case "researcher":
			return artifacts.researchMd ?? "";
		case "planner":
		case "hitl":
			return `${artifacts.designMd ?? ""}|${json(artifacts.plan)}`;
		case "coder":
			return `${artifacts.summaryMd ?? ""}|${artifacts.diff ?? ""}`;
		case "gate":
			return gateRuns.length > 0 || gateLogs.length > 0 ? gateSig : "";
		case "reviewer":
			return `${artifacts.auditMd ?? ""}|${json(artifacts.review)}`;
		case "all":
			return [
				artifacts.diff ?? "",
				artifacts.researchMd ?? "",
				artifacts.designMd ?? "",
				artifacts.auditMd ?? "",
				artifacts.summaryMd ?? "",
				json(artifacts.plan),
				json(artifacts.review),
				json(artifacts.repoProfile),
				gateRuns.length > 0 ? gateSig : "",
			]
				.filter(Boolean)
				.join("\n---\n");
	}
}

export function ArtifactViewer({
	run,
	mode,
	artifacts,
	selectedStage,
	effectiveStatus,
	effectiveStage,
	events,
	stageRuns,
	pausedStage,
	nextStage,
	approveBusy = false,
	onApprovePayload,
	onHandoff,
	handoffBusy,
}: ArtifactViewerProps) {
	const gateRuns = useMemo(() => stageRuns.filter((sr) => sr.stage === "gate"), [stageRuns]);
	const gateLogs = useMemo<GateLogGroup[]>(() => {
		const groups: GateLogGroup[] = [];
		for (const ev of events) {
			if (ev.type !== "gate_output") continue;
			const last = groups.at(-1);
			if (last && last.command === ev.command) {
				last.chunks.push({ stream: ev.stream, chunk: ev.chunk });
			} else {
				groups.push({ command: ev.command, chunks: [{ stream: ev.stream, chunk: ev.chunk }] });
			}
		}
		return groups;
	}, [events]);

	const canEditPlan =
		effectiveStatus === "waiting_hitl" &&
		pausedStage === "planner" &&
		artifacts.plan?.status === "ready" &&
		Boolean(onApprovePayload);

	const availableTabs = useMemo(() => {
		const tabs: Array<{ id: ArtifactTabId; label: string }> = [];
		const add = (id: ArtifactTabId, label: string) => {
			if (!tabs.some((t) => t.id === id)) tabs.push({ id, label });
		};

		if (selectedStage === "scout") {
			if (artifacts.repoProfile) {
				add("profile_view", "Профиль репо");
				add("profile_json", "JSON");
			}
		} else if (selectedStage === "researcher") {
			if (artifacts.researchMd) add("research", "Отчёт (research.md)");
		} else if (selectedStage === "planner" || selectedStage === "hitl") {
			if (artifacts.designMd || artifacts.plan) add("design", "План");
			if (artifacts.plan) add("plan_json", "plan.json");
			if (canEditPlan) add("plan_edit", "Редактировать JSON");
		} else if (selectedStage === "coder") {
			if (artifacts.summaryMd) add("summary", "Итог (summary.md)");
			if (artifacts.diff) add("diff", "git diff");
		} else if (selectedStage === "gate") {
			if (gateRuns.length > 0 || gateLogs.length > 0) add("gate", "Quality Gate");
		} else if (selectedStage === "reviewer") {
			if (artifacts.auditMd) add("audit", "Аудит (audit.md)");
			if (artifacts.review) {
				add("review", "Ревью");
				add("review_json", "JSON");
			}
		} else {
			if (artifacts.diff) add("diff", "git diff");
			if (artifacts.researchMd) add("research", "Отчёт (research.md)");
			if (artifacts.designMd || artifacts.plan) add("design", "План");
			if (artifacts.auditMd) add("audit", "Аудит (audit.md)");
			if (artifacts.summaryMd) add("summary", "Итог (summary.md)");
			if (artifacts.review) add("review", "Ревью");
			if (artifacts.plan) add("plan_json", "plan.json");
			if (gateRuns.length > 0 || gateLogs.length > 0) add("gate", "Quality Gate");
			if (artifacts.repoProfile) add("profile_view", "Профиль репо");
			if (canEditPlan) add("plan_edit", "Редактировать JSON");
		}

		return tabs;
	}, [selectedStage, artifacts, gateRuns.length, gateLogs.length, canEditPlan]);

	const [activeTab, setActiveTab] = useState<ArtifactTabId | null>(null);
	const [copied, setCopied] = useState(false);
	const [planJsonDraft, setPlanJsonDraft] = useState("");
	const [planEditError, setPlanEditError] = useState<string | null>(null);

	useEffect(() => {
		if (artifacts.plan) {
			setPlanJsonDraft(JSON.stringify(artifacts.plan, null, 2));
			setPlanEditError(null);
		}
	}, [artifacts.plan]);

	const prevContextRef = useRef<{ runId: string; stage: StageName | "all"; topTab: ArtifactTabId | null }>({
		runId: run.id,
		stage: selectedStage,
		topTab: null,
	});

	useEffect(() => {
		const topTab = availableTabs[0]?.id ?? null;
		const contextChanged = prevContextRef.current.runId !== run.id || prevContextRef.current.stage !== selectedStage;

		if (contextChanged) {
			prevContextRef.current = { runId: run.id, stage: selectedStage, topTab };
			setActiveTab(topTab);
			return;
		}

		if (availableTabs.length === 0) {
			prevContextRef.current.topTab = null;
			setActiveTab(null);
			return;
		}

		const topTabChangedToPrimary =
			selectedStage === "all" && topTab !== null && topTab !== prevContextRef.current.topTab && topTab !== "profile_view";
		prevContextRef.current.topTab = topTab;

		if (!activeTab || !availableTabs.some((t) => t.id === activeTab) || topTabChangedToPrimary) {
			setActiveTab(topTab);
		}
	}, [availableTabs, activeTab, run.id, selectedStage]);

	// Overwrite completion animation: triggers ONLY when finalized stage artifacts change (never during streaming).
	const stageSignature = useMemo(
		() => buildStageSignature(selectedStage, artifacts, gateRuns, gateLogs),
		[selectedStage, artifacts, gateRuns, gateLogs],
	);

	const [overwriteVersion, setOverwriteVersion] = useState(0);
	const [justUpdated, setJustUpdated] = useState(false);
	const sigTrackerRef = useRef<{ runId: string; stage: StageName | "all"; sig: string }>({
		runId: run.id,
		stage: selectedStage,
		sig: stageSignature,
	});
	const badgeTimerRef = useRef<number | null>(null);

	useEffect(() => {
		const prev = sigTrackerRef.current;
		if (prev.runId !== run.id || prev.stage !== selectedStage) {
			sigTrackerRef.current = { runId: run.id, stage: selectedStage, sig: stageSignature };
			setOverwriteVersion(0);
			setJustUpdated(false);
			return;
		}

		if (stageSignature && stageSignature !== prev.sig) {
			sigTrackerRef.current = { runId: run.id, stage: selectedStage, sig: stageSignature };
			setOverwriteVersion((v) => v + 1);
			setJustUpdated(true);
			if (badgeTimerRef.current !== null) window.clearTimeout(badgeTimerRef.current);
			badgeTimerRef.current = window.setTimeout(() => {
				setJustUpdated(false);
				badgeTimerRef.current = null;
			}, 3600);
		} else {
			sigTrackerRef.current.sig = stageSignature;
		}
	}, [run.id, selectedStage, stageSignature]);

	useEffect(() => {
		return () => {
			if (badgeTimerRef.current !== null) window.clearTimeout(badgeTimerRef.current);
		};
	}, []);

	const isSelectedStageRunning =
		effectiveStatus === "running" &&
		effectiveStage !== null &&
		(selectedStage === "all" ||
			selectedStage === effectiveStage ||
			(selectedStage === "coder" && effectiveStage === "gate"));

	const activeCopyText = useMemo(() => {
		if (activeTab === "diff") return artifacts.diff ?? "";
		if (activeTab === "research") return artifacts.researchMd ?? "";
		if (activeTab === "design")
			return artifacts.designMd ?? (artifacts.plan ? JSON.stringify(artifacts.plan, null, 2) : "");
		if (activeTab === "audit") return artifacts.auditMd ?? "";
		if (activeTab === "summary") return artifacts.summaryMd ?? "";
		if (activeTab === "plan_json" && artifacts.plan) return JSON.stringify(artifacts.plan, null, 2);
		if ((activeTab === "review" || activeTab === "review_json") && artifacts.review) {
			return JSON.stringify(artifacts.review, null, 2);
		}
		if ((activeTab === "profile_view" || activeTab === "profile_json") && artifacts.repoProfile) {
			return JSON.stringify(artifacts.repoProfile, null, 2);
		}
		if (activeTab === "gate") {
			return gateLogs.map((g) => `$ ${g.command}\n${g.chunks.map((c) => c.chunk).join("")}`).join("\n\n");
		}
		return "";
	}, [activeTab, artifacts, gateLogs]);

	const handleCopy = async () => {
		if (!activeCopyText) return;
		try {
			await navigator.clipboard.writeText(activeCopyText);
			setCopied(true);
			window.setTimeout(() => setCopied(false), 1800);
		} catch {
			// ignore clipboard errors
		}
	};

	const handleApproveEditedPlan = async () => {
		if (!onApprovePayload) return;
		try {
			const parsed = JSON.parse(planJsonDraft) as Plan;
			setPlanEditError(null);
			await onApprovePayload({ action: "approve", stage: "planner", plan: parsed });
		} catch (err) {
			setPlanEditError(err instanceof Error ? `Некорректный JSON: ${err.message}` : "Некорректный JSON");
		}
	};

	const canHandoff =
		Boolean(mode?.handoff) &&
		(effectiveStatus === "ready" || effectiveStatus === "done") &&
		(run.mode !== "design" || artifacts.plan?.status === "ready");

	return (
		<div className="flex flex-col gap-4">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<div className="flex flex-wrap items-center gap-1.5">
					{availableTabs.map((t) => (
						<Button key={t.id} variant="pill" size="xs" data-active={activeTab === t.id} onClick={() => setActiveTab(t.id)}>
							{t.id === "diff" && <FileCode2 className="size-3" />}
							{t.id === "plan_edit" && <Edit3 className="size-3" />}
							{t.label}
						</Button>
					))}
				</div>

				<div className="inline-flex flex-wrap items-center gap-1.5">
					{justUpdated && !isSelectedStageRunning && (
						<Badge variant="status" tone="success" className="animate-in fade-in-0 zoom-in-95 duration-300">
							<Sparkles className="size-3" />
							Результат обновлён
						</Badge>
					)}

					{activeCopyText && (
						<Button variant="secondary" size="xs" onClick={() => void handleCopy()} title="Скопировать содержимое артефакта">
							{copied ? <Check className="size-3 text-emerald-500" /> : <Copy className="size-3" />}
							<span>{copied ? "Скопировано" : "Копировать"}</span>
						</Button>
					)}

					{canHandoff && mode?.handoff && (
						<Button size="xs" disabled={handoffBusy} onClick={() => void onHandoff()}>
							<span>{handoffBusy ? "Передача..." : mode.handoff.label}</span>
							<ArrowRight className="size-3.5" />
						</Button>
					)}
				</div>
			</div>

			{availableTabs.length === 0 ? (
				<div className="flex flex-col items-center gap-2.5 rounded-2xl bg-foreground/[0.025] p-8 text-center text-xs text-muted-foreground dark:bg-white/[0.03]">
					{isSelectedStageRunning ? (
						<Layers className="size-5 text-muted-foreground/70" />
					) : (
						<FileText className="size-5 opacity-50" />
					)}
					<div>
						{run.cleanedAt
							? "Временные артефакты очищены после завершения задачи («Готово»)."
							: isSelectedStageRunning
								? "Готовый результат появится здесь целиком после завершения этапа."
								: selectedStage === "all"
									? "Артефакты появятся по мере завершения этапов."
									: `Для этапа «${STAGE_LABELS[selectedStage]}» результат ещё не сформирован.`}
					</div>
				</div>
			) : (
				<div
					key={`${run.id}:${selectedStage}:${activeTab}:${overwriteVersion}`}
					className={cn(
						"relative overflow-hidden rounded-2xl transition-opacity duration-300",
						overwriteVersion > 0 && "animate-artifact-overwrite",
					)}
				>
					{justUpdated && !isSelectedStageRunning && (
						<div
							aria-hidden="true"
							className="pointer-events-none absolute inset-x-0 top-0 z-10 h-28 bg-gradient-to-b from-cyan-400/25 via-emerald-400/12 to-transparent animate-artifact-sweep"
						/>
					)}

					{activeTab === "diff" && artifacts.diff ? (
						renderDiff(artifacts.diff)
					) : activeTab === "research" && artifacts.researchMd ? (
						<div className="px-1 py-1">
							<MarkdownView content={artifacts.researchMd} />
						</div>
					) : activeTab === "design" ? (
						artifacts.designMd ? (
							<div className="px-1 py-1">
								<MarkdownView content={artifacts.designMd} />
							</div>
						) : artifacts.plan ? (
							<PlanFallbackView plan={artifacts.plan} />
						) : null
					) : activeTab === "audit" && artifacts.auditMd ? (
						<div className="px-1 py-1">
							<MarkdownView content={artifacts.auditMd} />
						</div>
					) : activeTab === "summary" && artifacts.summaryMd ? (
						<div className="px-1 py-1">
							<MarkdownView content={artifacts.summaryMd} />
						</div>
					) : activeTab === "plan_json" && artifacts.plan ? (
						<pre className="m-0 overflow-x-auto rounded-2xl bg-foreground/[0.035] p-4 font-mono text-[11.5px] leading-relaxed text-foreground dark:bg-black/30">
							{JSON.stringify(artifacts.plan, null, 2)}
						</pre>
					) : activeTab === "plan_edit" && canEditPlan ? (
						<div className="flex flex-col gap-3">
							<div className="text-xs text-muted-foreground">
								Вы можете вручную отредактировать JSON плана и сразу передать его дальше.
							</div>
							<Textarea
								rows={16}
								className="font-mono text-xs leading-relaxed"
								value={planJsonDraft}
								onChange={(e) => setPlanJsonDraft(e.target.value)}
							/>
							{planEditError && (
								<div className="rounded-xl bg-destructive/12 px-3 py-2 text-xs text-destructive dark:text-red-200">
									{planEditError}
								</div>
							)}
							<div className="flex justify-end">
								<Button variant="success" size="sm" disabled={approveBusy} onClick={() => void handleApproveEditedPlan()}>
									<CheckCircle2 className="size-3.5" />
									{approveBusy
										? "Сохранение..."
										: nextStage
											? `Сохранить и передать → ${STAGE_LABELS[nextStage]}`
											: "Сохранить и утвердить план"}
								</Button>
							</div>
						</div>
					) : activeTab === "profile_view" && artifacts.repoProfile ? (
						<RepoProfileView profile={artifacts.repoProfile} />
					) : activeTab === "profile_json" && artifacts.repoProfile ? (
						<pre className="m-0 overflow-x-auto rounded-2xl bg-foreground/[0.035] p-4 font-mono text-[11.5px] leading-relaxed text-foreground dark:bg-black/30">
							{JSON.stringify(artifacts.repoProfile, null, 2)}
						</pre>
					) : activeTab === "gate" ? (
						<GateResultsView gateRuns={gateRuns} gateLogs={gateLogs} />
					) : activeTab === "review" && artifacts.review ? (
						<div className="flex flex-col gap-3">
							<div className="flex flex-wrap items-center gap-2.5">
								<Badge variant="status" tone={artifacts.review.approved ? "success" : "danger"}>
									{artifacts.review.approved ? (
										<>
											<CheckCircle2 className="size-3" /> Approved
										</>
									) : (
										<>
											<XCircle className="size-3" /> Changes Requested
										</>
									)}
								</Badge>
								<span className="text-[13px] text-foreground">{artifacts.review.summary}</span>
							</div>

							{artifacts.review.issues.length === 0 ? (
								<div className="text-xs text-muted-foreground">Замечаний не найдено.</div>
							) : (
								artifacts.review.issues.map((issue, idx) => (
									<div key={idx} className="flex flex-col gap-1.5 rounded-2xl bg-foreground/[0.03] p-4 dark:bg-white/[0.04]">
										<div className="flex flex-wrap items-center gap-2">
											<Badge
												variant="status"
												tone={issue.severity === "blocker" ? "danger" : issue.severity === "major" ? "warning" : "neutral"}
											>
												{issue.severity}
											</Badge>
											{issue.file && (
												<span className="font-mono text-xs text-muted-foreground">
													{issue.file}
													{issue.line ? `:${issue.line}` : ""}
												</span>
											)}
										</div>
										<div className="text-[13px] text-foreground">{issue.message}</div>
										{issue.suggestion && <div className="text-xs text-muted-foreground">Рекомендация: {issue.suggestion}</div>}
									</div>
								))
							)}
						</div>
					) : activeTab === "review_json" && artifacts.review ? (
						<pre className="m-0 overflow-x-auto rounded-2xl bg-foreground/[0.035] p-4 font-mono text-[11.5px] leading-relaxed text-foreground dark:bg-black/30">
							{JSON.stringify(artifacts.review, null, 2)}
						</pre>
					) : null}
				</div>
			)}
		</div>
	);
}
