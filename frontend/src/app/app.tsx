import { BarChart3, Layers, Plus, Radio, Settings } from "lucide-react";
import { lazy, Suspense } from "react";
import { AnalyticsPage } from "../pages/analytics/analytics-page";
import { SettingsPage } from "../pages/settings/settings-page";
import { WorkspacePage } from "../pages/workspace/workspace-page";
import { cn } from "../shared/lib/cn";
import { Button, CtaButton, LogoPlaceholder, ThemeToggle } from "../shared/ui";
import { LaunchTaskModal } from "../widgets/launch-task/launch-task-modal";
import { type NavTab, Sidebar } from "../widgets/sidebar/sidebar";
import { useOrchestratorApp } from "./hooks/use-orchestrator-app";

const DevUiKitPage = import.meta.env.DEV
	? lazy(() => import("../pages/ui-kit/ui-kit-page").then((mod) => ({ default: mod.UiKitPage })))
	: null;

const NAV_ITEMS: ReadonlyArray<{ id: NavTab; label: string; icon: typeof Layers }> = [
	{ id: "tasks", label: "Задачи", icon: Layers },
	{ id: "analytics", label: "Аналитика", icon: BarChart3 },
	{ id: "settings", label: "Настройки", icon: Settings },
];

export function App() {
	if (DevUiKitPage && typeof window !== "undefined" && window.location.pathname === "/ui-kit") {
		return (
			<Suspense fallback={<div className="h-screen bg-aurora" />}>
				<DevUiKitPage />
			</Suspense>
		);
	}

	return <OrchestratorShell />;
}

function OrchestratorShell() {
	const app = useOrchestratorApp();

	return (
		<div className="flex h-screen flex-col overflow-hidden bg-aurora text-foreground">
			{/* Floating showroom header: brand · frosted nav tiles · status chip · CTA (uniform 40px rhythm) */}
			<header className="z-30 shrink-0 px-6 pt-5 pb-4 md:px-8">
				<div className="flex flex-wrap items-center justify-between gap-4">
					<LogoPlaceholder />

					<nav
						aria-label="Основная навигация"
						className="order-3 -mx-1 flex w-full items-center gap-2 overflow-x-auto px-1 py-1 scrollbar-none lg:order-2 lg:mx-0 lg:w-auto"
					>
						{NAV_ITEMS.map((item) => {
							const Icon = item.icon;
							const isActive = app.activeTab === item.id;
							return (
								<Button
									key={item.id}
									variant="tab"
									data-active={isActive}
									aria-current={isActive ? "page" : undefined}
									onClick={() => app.setActiveTab(item.id)}
									className="group h-10 shrink-0 px-5 text-[13px]"
								>
									<Icon className="size-3.5" />
									<span>{item.label}</span>
									{item.id === "tasks" && app.runs.length > 0 && (
										<span className="ml-0.5 rounded-full bg-foreground/[0.07] px-1.5 py-0.5 font-mono text-[10px] leading-none text-muted-foreground tabular-nums group-data-[active=true]:bg-white/20 group-data-[active=true]:text-primary-foreground dark:bg-white/10 dark:group-data-[active=true]:bg-black/15">
											{app.runs.length}
										</span>
									)}
								</Button>
							);
						})}
					</nav>

					<div className="order-2 flex items-center gap-2.5 lg:order-3">
						{/* Status chip: shared SSE event stream telemetry (40px height matching header controls) */}
						<div
							title="Общий поток событий SSE"
							className="hidden h-10 items-center gap-2.5 rounded-[14px] surface-pill pr-3.5 pl-1.5 select-none sm:flex"
						>
							<span className="relative flex size-7 shrink-0 items-center justify-center rounded-[10px] bg-primary text-primary-foreground">
								<Radio className="size-3.5" />
								<span
									className={cn(
										"absolute -top-0.5 -right-0.5 inline-flex size-2.5 rounded-full ring-2 ring-[var(--aurora-base)]",
										app.sseConnected ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]" : "bg-muted-foreground/60",
									)}
								/>
							</span>
							<span className="flex flex-col leading-[1.15]">
								<span className="text-[12px] font-semibold text-foreground">{app.sseConnected ? "Онлайн" : "Офлайн"}</span>
								<span className="text-[10px] text-muted-foreground">
									Поток · {app.runs.length} {pluralizeRuns(app.runs.length)}
								</span>
							</span>
						</div>

						<ThemeToggle />

						<CtaButton onClick={() => app.setLaunchOpen(true)} icon={<Plus />} aria-label="Новая задача">
							Новая задача
						</CtaButton>
					</div>
				</div>
			</header>

			{/* Main Content Workspace */}
			<div className="flex min-h-0 flex-1 gap-6 overflow-hidden px-6 pb-6 md:px-8">
				{app.activeTab === "tasks" && (
					<Sidebar
						activeTab={app.activeTab}
						onSelectTab={app.setActiveTab}
						runs={app.runs}
						modesById={app.modesById}
						summaries={app.summaries}
						sseConnected={app.sseConnected}
						selectedRunId={app.selectedRunId}
						onSelectRun={app.setSelectedRunId}
						onOpenLaunch={() => app.setLaunchOpen(true)}
					/>
				)}

				<main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
					{app.activeTab === "tasks" ? (
						<WorkspacePage
							runId={app.selectedRunId}
							modesById={app.modesById}
							liveSummary={app.selectedRunId ? app.summaries[app.selectedRunId] : undefined}
							onRefreshRuns={() => void app.refreshRuns()}
							onSelectRun={app.setSelectedRunId}
							onOpenLaunch={() => app.setLaunchOpen(true)}
						/>
					) : app.activeTab === "analytics" ? (
						<AnalyticsPage />
					) : (
						<SettingsPage />
					)}
				</main>
			</div>

			<LaunchTaskModal
				open={app.launchOpen}
				modes={app.modes}
				onClose={() => app.setLaunchOpen(false)}
				onLaunched={app.handleLaunched}
			/>
		</div>
	);
}

function pluralizeRuns(count: number): string {
	const mod10 = count % 10;
	const mod100 = count % 100;
	if (mod10 === 1 && mod100 !== 11) return "задача";
	if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "задачи";
	return "задач";
}
