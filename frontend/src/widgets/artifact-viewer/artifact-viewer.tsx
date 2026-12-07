import { ArrowRight, Check, CheckCircle2, Copy, FileCode2, FileText, XCircle } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ModeConfig, RunArtifactsResponse, RunRecord } from "../../shared/api/contracts";
import { cn } from "../../shared/lib/cn";
import { Badge, Button, MarkdownView } from "../../shared/ui";

type ArtifactTabId = "diff" | "research" | "design" | "plan" | "review" | "audit" | "summary" | "profile";

export interface ArtifactViewerProps {
	run: RunRecord;
	mode?: ModeConfig;
	artifacts: RunArtifactsResponse;
	onHandoff: () => Promise<void>;
	handoffBusy: boolean;
}

function renderDiff(diff: string) {
	const lines = diff.split("\n");
	return (
		<div className="overflow-x-auto rounded-2xl border border-border/80 bg-secondary/40 font-mono text-[11.5px] leading-relaxed dark:bg-background/75">
			{lines.map((line, idx) => {
				const isMeta = line.startsWith("+++") || line.startsWith("---") || line.startsWith("diff --git");
				const isHunk = line.startsWith("@@");
				const isAdd = !isMeta && line.startsWith("+");
				const isDel = !isMeta && line.startsWith("-");

				return (
					<div
						key={idx}
						className={cn(
							"px-3 py-px whitespace-pre",
							isMeta && "bg-secondary/80 font-semibold text-muted-foreground",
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

export function ArtifactViewer({ run, mode, artifacts, onHandoff, handoffBusy }: ArtifactViewerProps) {
	const availableTabs = useMemo(() => {
		const tabs: Array<{ id: ArtifactTabId; label: string }> = [];
		if (artifacts.diff) tabs.push({ id: "diff", label: "git diff" });
		if (artifacts.researchMd) tabs.push({ id: "research", label: "Отчёт (research.md)" });
		if (artifacts.designMd) tabs.push({ id: "design", label: "Дизайн (design.md)" });
		if (artifacts.auditMd) tabs.push({ id: "audit", label: "Аудит (audit.md)" });
		if (artifacts.summaryMd) tabs.push({ id: "summary", label: "Итог (summary.md)" });
		if (artifacts.plan) tabs.push({ id: "plan", label: "План (plan.json)" });
		if (artifacts.review) tabs.push({ id: "review", label: "Ревью (review.json)" });
		if (artifacts.repoProfile) tabs.push({ id: "profile", label: "Профиль репо" });
		return tabs;
	}, [artifacts]);

	const [activeTab, setActiveTab] = useState<ArtifactTabId | null>(null);
	const [copied, setCopied] = useState(false);
	const prevTopTabRef = useRef<ArtifactTabId | null>(null);
	const prevRunIdRef = useRef<string>(run.id);

	useEffect(() => {
		const topTab = availableTabs[0]?.id ?? null;

		if (prevRunIdRef.current !== run.id) {
			prevRunIdRef.current = run.id;
			prevTopTabRef.current = topTab;
			setActiveTab(topTab);
			return;
		}

		if (availableTabs.length === 0) {
			prevTopTabRef.current = null;
			setActiveTab(null);
			return;
		}

		const topTabChangedToPrimary = topTab !== null && topTab !== prevTopTabRef.current && topTab !== "profile";
		prevTopTabRef.current = topTab;

		if (!activeTab || !availableTabs.some((t) => t.id === activeTab) || topTabChangedToPrimary) {
			setActiveTab(topTab);
		}
	}, [availableTabs, activeTab, run.id]);

	const activeCopyText = useMemo(() => {
		if (activeTab === "diff") return artifacts.diff ?? "";
		if (activeTab === "research") return artifacts.researchMd ?? "";
		if (activeTab === "design") return artifacts.designMd ?? "";
		if (activeTab === "audit") return artifacts.auditMd ?? "";
		if (activeTab === "summary") return artifacts.summaryMd ?? "";
		if (activeTab === "plan" && artifacts.plan) return JSON.stringify(artifacts.plan, null, 2);
		if (activeTab === "review" && artifacts.review) return JSON.stringify(artifacts.review, null, 2);
		if (activeTab === "profile" && artifacts.repoProfile) return JSON.stringify(artifacts.repoProfile, null, 2);
		return "";
	}, [activeTab, artifacts]);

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

	const canHandoff =
		Boolean(mode?.handoff) &&
		(run.status === "ready" || run.status === "done") &&
		(run.mode !== "design" || artifacts.plan?.status === "ready");

	return (
		<div className="flex flex-col gap-3">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<div className="flex flex-wrap items-center gap-1.5">
					{availableTabs.map((t) => (
						<Button key={t.id} variant="pill" size="xs" data-active={activeTab === t.id} onClick={() => setActiveTab(t.id)}>
							{t.id === "diff" && <FileCode2 className="size-3" />}
							{t.label}
						</Button>
					))}
				</div>

				<div className="inline-flex items-center gap-1.5">
					{activeCopyText && (
						<Button variant="glass" size="xs" onClick={() => void handleCopy()} title="Скопировать содержимое артефакта">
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
				<div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-border/80 p-6 text-center text-xs text-muted-foreground">
					<FileText className="size-5 opacity-55" />
					<div>
						{run.cleanedAt
							? "Временные артефакты очищены после завершения задачи («Готово»)."
							: "Артефакты появятся по мере завершения этапов."}
					</div>
				</div>
			) : activeTab === "diff" && artifacts.diff ? (
				renderDiff(artifacts.diff)
			) : activeTab === "research" && artifacts.researchMd ? (
				<div className="rounded-2xl border border-border/75 bg-card/80 p-4">
					<MarkdownView content={artifacts.researchMd} />
				</div>
			) : activeTab === "design" && artifacts.designMd ? (
				<div className="rounded-2xl border border-border/75 bg-card/80 p-4">
					<MarkdownView content={artifacts.designMd} />
				</div>
			) : activeTab === "audit" && artifacts.auditMd ? (
				<div className="rounded-2xl border border-border/75 bg-card/80 p-4">
					<MarkdownView content={artifacts.auditMd} />
				</div>
			) : activeTab === "summary" && artifacts.summaryMd ? (
				<div className="rounded-2xl border border-border/75 bg-card/80 p-4">
					<MarkdownView content={artifacts.summaryMd} />
				</div>
			) : activeTab === "plan" && artifacts.plan ? (
				<pre className="m-0 overflow-x-auto rounded-2xl border border-border/75 bg-secondary/45 p-3.5 font-mono text-[11.5px] leading-relaxed text-foreground dark:bg-background/75">
					{JSON.stringify(artifacts.plan, null, 2)}
				</pre>
			) : activeTab === "profile" && artifacts.repoProfile ? (
				<pre className="m-0 overflow-x-auto rounded-2xl border border-border/75 bg-secondary/45 p-3.5 font-mono text-[11.5px] leading-relaxed text-foreground dark:bg-background/75">
					{JSON.stringify(artifacts.repoProfile, null, 2)}
				</pre>
			) : activeTab === "review" && artifacts.review ? (
				<div className="flex flex-col gap-2.5">
					<div className="flex flex-wrap items-center gap-2">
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
							<div key={idx} className="flex flex-col gap-1.5 rounded-2xl border border-border/75 bg-card/80 p-3.5">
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
			) : null}
		</div>
	);
}
