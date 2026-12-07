import { BarChart3, Layers, Network, Plus, Settings } from "lucide-react";
import { lazy, Suspense } from "react";
import { AnalyticsPage } from "../pages/analytics/analytics-page";
import { ArchitecturePage } from "../pages/architecture/architecture-page";
import { SettingsPage } from "../pages/settings/settings-page";
import { WorkspacePage } from "../pages/workspace/workspace-page";
import { Badge, Button, LogoPlaceholder, ThemeToggle } from "../shared/ui";
import { LaunchTaskModal } from "../widgets/launch-task/launch-task-modal";
import { type NavTab, Sidebar } from "../widgets/sidebar/sidebar";
import { useOrchestratorApp } from "./hooks/use-orchestrator-app";

const DevUiKitPage = import.meta.env.DEV
	? lazy(() => import("../pages/ui-kit/ui-kit-page").then((mod) => ({ default: mod.UiKitPage })))
	: null;

const NAV_ITEMS: ReadonlyArray<{ id: NavTab; label: string; icon: typeof Layers }> = [
	{ id: "tasks", label: "Задачи", icon: Layers },
	{ id: "analytics", label: "Аналитика", icon: BarChart3 },
	{ id: "architecture", label: "Архитектура", icon: Network },
	{ id: "settings", label: "Настройки", icon: Settings },
];

export function App() {
	if (DevUiKitPage && typeof window !== "undefined" && window.location.pathname === "/ui-kit") {
		return (
			<Suspense fallback={<div className="h-screen bg-background bg-dot-matrix" />}>
				<DevUiKitPage />
			</Suspense>
		);
	}

	return <OrchestratorShell />;
}

function OrchestratorShell() {
	const app = useOrchestratorApp();

	return (
		<div className="flex h-screen flex-col overflow-hidden bg-background bg-dot-matrix text-foreground">
			{/* Floating Cyber-Atelier Header */}
			<header className="z-30 shrink-0 px-3 pt-3 pb-2 md:px-4">
				<div className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] surface-glass px-3.5 py-2 shadow-[0_10px_30px_-18px_rgba(17,19,23,0.2)] dark:shadow-[0_14px_36px_-18px_rgba(0,0,0,0.65)]">
					<LogoPlaceholder />

					<nav
						aria-label="Основная навигация"
						className="order-3 flex w-full items-center gap-1.5 overflow-x-auto pb-0.5 md:order-2 md:w-auto md:pb-0"
					>
						{NAV_ITEMS.map((item) => {
							const Icon = item.icon;
							const isActive = app.activeTab === item.id;
							return (
								<Button
									key={item.id}
									variant="pill"
									size="sm"
									data-active={isActive}
									onClick={() => app.setActiveTab(item.id)}
									className="h-8 px-3.5"
								>
									<Icon className="size-3.5" />
									<span>{item.label}</span>
									{item.id === "tasks" && app.runs.length > 0 && (
										<span
											className={
												isActive
													? "ml-0.5 rounded-full bg-primary-foreground/20 px-1.5 py-0.5 font-mono text-[10px] leading-none tabular-nums"
													: "ml-0.5 rounded-full bg-muted px-1.5 py-0.5 font-mono text-[10px] leading-none text-muted-foreground tabular-nums"
											}
										>
											{app.runs.length}
										</span>
									)}
								</Button>
							);
						})}
					</nav>

					<div className="order-2 flex items-center gap-2 md:order-3">
						<Badge
							variant="status"
							tone={app.sseConnected ? "success" : "neutral"}
							pulsing={app.sseConnected}
							dot={!app.sseConnected}
							title="Общий поток событий SSE"
							className="hidden sm:inline-flex"
						>
							{app.sseConnected ? "ONLINE" : "OFFLINE"}
						</Badge>

						<ThemeToggle />

						<Button size="sm" onClick={() => app.setLaunchOpen(true)}>
							<Plus className="size-3.5" />
							<span className="hidden sm:inline">Новая задача</span>
						</Button>
					</div>
				</div>
			</header>

			{/* Main Content Workspace */}
			<div className="flex min-h-0 flex-1 gap-3 overflow-hidden px-3 pb-3 md:px-4">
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
					) : app.activeTab === "architecture" ? (
						<ArchitecturePage />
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
