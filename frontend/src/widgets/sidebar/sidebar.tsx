import { Plus } from "lucide-react";
import type { ModeConfig, RunRecord, SummaryEvent } from "../../shared/api/contracts";
import { cn } from "../../shared/lib/cn";
import { getRunStageBadgeText } from "../../shared/lib/formatters";
import { Badge, type BadgeProps, Button } from "../../shared/ui";

export type NavTab = "tasks" | "analytics" | "architecture" | "settings";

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
	onOpenLaunch,
}: SidebarProps) {
	return (
		<aside
			aria-label="Список задач"
			className="flex h-full w-[264px] shrink-0 flex-col overflow-hidden rounded-[20px] surface-glass shadow-[0_10px_30px_-18px_rgba(17,19,23,0.18)] dark:shadow-[0_14px_36px_-18px_rgba(0,0,0,0.6)] lg:w-[288px]"
		>
			<div className="flex items-center justify-between gap-2 border-b border-border/60 px-4 py-3">
				<div className="flex items-center gap-2">
					<span className="h-1.5 w-1.5 rounded-[1px] bg-[var(--model-accent)]" />
					<span className="font-pixel text-[10px] tracking-[0.12em] text-muted-foreground uppercase">
						QUEUE // {String(runs.length).padStart(2, "0")}
					</span>
				</div>
				<Button variant="glass" size="xs" onClick={onOpenLaunch} title="Создать новую задачу">
					<Plus className="size-3" />
					Новая
				</Button>
			</div>

			<div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2.5">
				{runs.length === 0 ? (
					<div className="rounded-2xl border border-dashed border-border/75 p-4 text-xs leading-relaxed text-muted-foreground">
						Пока нет прогонов. Нажмите «Новая задача», чтобы запустить пайплайн.
					</div>
				) : (
					runs.map((run) => {
						const live = summaries[run.id];
						const status = live?.status ?? run.status;
						const stage = live ? live.currentStage : run.currentStage;
						const activeTool = live?.activeTool ?? null;
						const mode = modesById[run.mode];
						const isPulsing = status === "running" || status === "waiting_hitl";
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
									"group flex w-full shrink-0 flex-col gap-1.5 rounded-2xl border p-3 text-left transition-all duration-150 outline-none",
									"focus-visible:ring-2 focus-visible:ring-[var(--model-accent)]/45",
									isSelected
										? "border-[var(--model-accent)]/70 bg-card/95 shadow-sm dark:bg-card/90"
										: "border-transparent bg-background/55 hover:border-border/80 hover:bg-card/80 dark:bg-card/45 dark:hover:bg-card/75",
								)}
							>
								<div className="flex items-center justify-between gap-2">
									<span className="truncate font-mono text-xs font-semibold text-foreground">{run.taskKey}</span>
									<Badge variant="status" tone={getStatusBadgeTone(status)} pulsing={isPulsing} dot={!isPulsing}>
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
									) : mode ? (
										<Badge
											variant="pixel"
											tone={mode.badge === "read-only" ? "info" : "warning"}
											className="px-1.5 py-0 text-[9px]"
										>
											{mode.badge === "read-only" ? "Read-Only" : "Writes"}
										</Badge>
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
