import type { ModeConfig, RunRecord, SummaryEvent } from "../../shared/api/contracts";
import { cn } from "../../shared/lib/cn";
import { getRunStageBadgeText } from "../../shared/lib/formatters";
import { Badge, type BadgeProps } from "../../shared/ui";

export type NavTab = "tasks" | "analytics" | "settings";

export interface SidebarProps {
	activeTab: NavTab;
	onSelectTab: (tab: NavTab) => void;
	runs: RunRecord[];
	modesById: Record<string, ModeConfig>;
	summaries: Record<string, SummaryEvent>;
	sseConnected: boolean;
	selectedRunId: string | null;
	onSelectRun: (runId: string) => void;
	onOpenLaunch: () => void;
}

function getStatusBadgeTone(status: RunRecord["status"]): BadgeProps["tone"] {
	switch (status) {
		case "running":
			return "accent";
		case "waiting_hitl":
			return "warning";
		case "ready":
		case "done":
			return "success";
		case "failed":
			return "danger";
		case "stopped":
			return "neutral";
	}
}

export function Sidebar({
	activeTab,
	onSelectTab,
	runs,
	modesById,
	summaries,
	selectedRunId,
	onSelectRun,
}: SidebarProps) {
	return (
		<aside
			aria-label="Список задач"
			className="flex h-full w-[276px] shrink-0 flex-col overflow-hidden rounded-[28px] surface-glass lg:w-[304px]"
		>
			<div className="flex items-center justify-between gap-2 px-5 pt-5 pb-3">
				<div className="flex flex-col gap-0.5">
					<span className="font-pixel text-[9px] tracking-[0.16em] text-muted-foreground uppercase">Run queue</span>
					<span className="flex items-center gap-2 text-[17px] font-semibold tracking-tight text-foreground">
						Очередь задач
						<span className="rounded-full surface-field px-2 py-0.5 font-mono text-[11px] font-medium text-muted-foreground tabular-nums">
							{runs.length}
						</span>
					</span>
				</div>
			</div>

			{/* Run tiles: selected one turns milky-solid with a neon edge */}
			<div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto px-2.5 pb-3">
				{runs.length === 0 ? (
					<div className="px-3 py-6 text-xs leading-relaxed text-muted-foreground">
						Пока нет прогонов. Нажмите «Новая задача», чтобы запустить пайплайн.
					</div>
				) : (
					runs.map((run) => {
						const live = summaries[run.id];
						const status = live?.status ?? run.status;
						const stage = live ? live.currentStage : run.currentStage;
						const activeTool = live?.activeTool ?? null;
						const mode = modesById[run.mode];
						const badgeText = getRunStageBadgeText(status, stage);
						const isSelected = selectedRunId === run.id && activeTab === "tasks";

						return (
							<button
								key={run.id}
								type="button"
								onClick={() => {
									onSelectRun(run.id);
									onSelectTab("tasks");
								}}
								className={cn(
									"group relative flex w-full shrink-0 flex-col gap-1.5 rounded-[20px] border px-4 py-3 text-left transition-all duration-200 outline-none",
									"focus-visible:ring-2 focus-visible:ring-[var(--model-accent)]/45",
									isSelected
										? "border-[var(--glass-border)] bg-white/78 shadow-[0_14px_30px_-18px_rgba(30,36,74,0.45)] dark:bg-white/[0.09] dark:shadow-[0_14px_30px_-16px_rgba(0,0,0,0.7)]"
										: "border-transparent bg-transparent hover:bg-[var(--tile-bg)]",
								)}
							>
								{/* Neon edge on the selected tile */}
								{isSelected && (
									<span
										aria-hidden="true"
										className="absolute top-3 bottom-3 left-0 w-[3px] rounded-r-full bg-[var(--model-accent)] shadow-[0_0_12px_var(--model-accent)]"
									/>
								)}

								<div className="flex items-center justify-between gap-2">
									<span
										className={cn(
											"truncate font-mono text-xs transition-colors",
											isSelected ? "font-semibold text-foreground" : "font-medium text-foreground/90",
										)}
									>
										{run.taskKey}
									</span>
									<Badge variant="status" tone={getStatusBadgeTone(status)} dot>
										{badgeText}
									</Badge>
								</div>

								<div className="truncate text-xs text-muted-foreground" title={run.prompt}>
									{run.prompt}
								</div>

								<div className="flex items-center justify-between gap-2 pt-0.5 text-[11px] text-muted-foreground">
									<span className="truncate">{mode?.name ?? run.mode}</span>
									{activeTool ? (
										<span className="truncate font-mono text-[11px] font-medium text-cyan-700 dark:text-[var(--model-accent)]">
											{activeTool}()
										</span>
									) : run.stageApprovalMode === "manual" ? (
										<span className="shrink-0 font-mono text-[10px] text-amber-700 dark:text-amber-300">вручную</span>
									) : mode ? (
										<span className="shrink-0 font-mono text-[10px] opacity-75">
											{mode.badge === "read-only" ? "read-only" : "writes"}
										</span>
									) : null}
								</div>
							</button>
						);
					})
				)}
			</div>
		</aside>
	);
}
