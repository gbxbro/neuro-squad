import { BarChart3, CheckCircle2, Coins, Layers, RefreshCw, Zap } from "lucide-react";
import {
	Bar,
	BarChart,
	CartesianGrid,
	Cell,
	Line,
	LineChart,
	ResponsiveContainer,
	Scatter,
	ScatterChart,
	Tooltip,
	XAxis,
	YAxis,
	ZAxis,
} from "recharts";
import { formatUsd, OUTCOME_LABELS } from "../../shared/lib/formatters";
import { useTheme } from "../../shared/lib/theme";
import { BentoCard, Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../shared/ui";
import { useAnalytics } from "./use-analytics";

const ALL_FILTER = "__all__";

const LIGHT_CHART_COLORS = ["#06b6d4", "#10b981", "#ec4899", "#f59e0b", "#6366f1", "#0284c7"];
const DARK_CHART_COLORS = ["#5ce6f5", "#34d399", "#f4a6b8", "#fbbf24", "#a78bfa", "#38bdf8"];

export function AnalyticsPage() {
	const {
		modes,
		repos,
		modeFilter,
		setModeFilter,
		repoFilter,
		setRepoFilter,
		data,
		loading,
		error,
		fetchAnalytics,
		firstPassData,
		totalFirstPassEligible,
		totalFirstPassCount,
		overallFirstPassRate,
		stageDurationData,
		costVsAcceptedData,
		dailyClosedData,
	} = useAnalytics();

	const { resolvedTheme } = useTheme();
	const isDark = resolvedTheme === "dark";

	const chartColors = isDark ? DARK_CHART_COLORS : LIGHT_CHART_COLORS;
	const gridStroke = isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(17, 19, 23, 0.09)";
	const axisStroke = isDark ? "#8891A0" : "#6E7685";
	const accentColor = isDark ? "#5ce6f5" : "#06b6d4";
	const emeraldColor = isDark ? "#34d399" : "#10b981";
	const skyColor = isDark ? "#38bdf8" : "#0284c7";
	const tooltipStyle = {
		background: isDark ? "rgba(20, 23, 29, 0.94)" : "rgba(255, 255, 255, 0.96)",
		border: isDark ? "1px solid rgba(255, 255, 255, 0.14)" : "1px solid rgba(17, 19, 23, 0.12)",
		borderRadius: 12,
		fontSize: 12,
		color: isDark ? "#F2F5F8" : "#111317",
		boxShadow: isDark ? "0 16px 36px -12px rgba(0, 0, 0, 0.7)" : "0 12px 28px -12px rgba(17, 19, 23, 0.2)",
	};

	return (
		<div className="h-full overflow-y-auto px-4 pt-2 pb-8 sm:px-6">
			<div className="mx-auto flex w-full max-w-[1380px] flex-col gap-5">
				<div className="flex flex-wrap items-start justify-between gap-4">
					<div>
						<div className="flex items-center gap-2.5">
							<span className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--model-accent)]/30 bg-[var(--model-accent)]/12 text-cyan-700 dark:text-[var(--model-accent)]">
								<BarChart3 className="size-4" />
							</span>
							<h1 className="m-0 text-xl font-semibold tracking-tight text-foreground">Аналитика моделей и прогонов</h1>
						</div>
						<p className="mt-1.5 mb-0 text-xs text-muted-foreground">
							Постоянные метрики из SQLite (
							<code className="rounded bg-secondary/80 px-1.5 py-0.5 font-mono text-[11px] text-foreground">runs</code> и{" "}
							<code className="rounded bg-secondary/80 px-1.5 py-0.5 font-mono text-[11px] text-foreground">stage_runs</code>)
							— сохраняются после очистки worktree.
						</p>
					</div>

					<div className="flex flex-wrap items-center gap-2">
						<Select value={modeFilter || ALL_FILTER} onValueChange={(val) => setModeFilter(val === ALL_FILTER ? "" : val)}>
							<SelectTrigger size="sm" className="w-[180px]" aria-label="Фильтр по режиму">
								<SelectValue placeholder="Все режимы" />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value={ALL_FILTER}>Все режимы</SelectItem>
								{modes.map((m) => (
									<SelectItem key={m.id} value={m.id}>
										{m.name}
									</SelectItem>
								))}
							</SelectContent>
						</Select>

						<Select value={repoFilter || ALL_FILTER} onValueChange={(val) => setRepoFilter(val === ALL_FILTER ? "" : val)}>
							<SelectTrigger size="sm" className="w-[220px]" aria-label="Фильтр по проекту">
								<SelectValue placeholder="Все проекты" />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value={ALL_FILTER}>Все проекты</SelectItem>
								{repos.map((r) => (
									<SelectItem key={r.id} value={r.path}>
										{r.name}
									</SelectItem>
								))}
							</SelectContent>
						</Select>

						<Button variant="glass" size="sm" onClick={() => void fetchAnalytics()} disabled={loading}>
							<RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
							Обновить
						</Button>
					</div>
				</div>

				{error && (
					<div className="rounded-2xl border border-destructive/35 bg-destructive/10 px-4 py-2.5 text-xs text-destructive dark:text-red-300">
						{error}
					</div>
				)}

				<div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
					<BentoCard techCode="KPI // 01" className="flex flex-col gap-1.5 p-5">
						<div className="flex items-center gap-2 pr-16 text-xs font-medium text-muted-foreground">
							<Layers className="size-3.5 text-cyan-600 dark:text-[var(--model-accent)]" />
							<span>Всего прогонов</span>
						</div>
						<div className="text-3xl font-semibold tracking-tight text-foreground tabular-nums">{data?.totalRuns ?? 0}</div>
						<div className="text-xs text-muted-foreground">Завершено: {data?.completedRuns ?? 0}</div>
					</BentoCard>

					<BentoCard techCode="KPI // 02" className="flex flex-col gap-1.5 p-5">
						<div className="flex items-center gap-2 pr-16 text-xs font-medium text-muted-foreground">
							<Zap className="size-3.5 text-sky-600 dark:text-sky-400" />
							<span>Общий First-Pass Rate</span>
						</div>
						<div className="text-3xl font-semibold tracking-tight text-foreground tabular-nums">{overallFirstPassRate}%</div>
						<div className="text-xs text-muted-foreground">
							{totalFirstPassCount} из {totalFirstPassEligible} стадий с 1-й попытки
						</div>
					</BentoCard>

					<BentoCard techCode="KPI // 03" className="flex flex-col gap-1.5 p-5">
						<div className="flex items-center gap-2 pr-16 text-xs font-medium text-muted-foreground">
							<CheckCircle2 className="size-3.5 text-emerald-600 dark:text-emerald-400" />
							<span>Доля «Принято как есть»</span>
						</div>
						<div className="text-3xl font-semibold tracking-tight text-foreground tabular-nums">
							{Math.round((data?.acceptedAsIsRate ?? 0) * 100)}%
						</div>
						<div className="text-xs text-muted-foreground">
							{data
								? `${data.outcomeCounts.accepted_as_is} как есть · ${data.outcomeCounts.edited} с правками · ${data.outcomeCounts.rejected} откл.`
								: "—"}
						</div>
					</BentoCard>

					<BentoCard techCode="KPI // 04" className="flex flex-col gap-1.5 p-5">
						<div className="flex items-center gap-2 pr-16 text-xs font-medium text-muted-foreground">
							<Coins className="size-3.5 text-amber-600 dark:text-amber-400" />
							<span>Общий расход</span>
						</div>
						<div className="font-mono text-3xl font-semibold tracking-tight text-foreground tabular-nums">
							{formatUsd(data?.totalCostUsd ?? 0)}
						</div>
						<div className="text-xs text-muted-foreground">Моделей в выборке: {data?.models.length ?? 0}</div>
					</BentoCard>
				</div>

				<div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
					<BentoCard techCode="CHART // 01" className="flex flex-col gap-3 p-5">
						<div className="pr-24">
							<h2 className="m-0 text-sm font-semibold tracking-tight text-foreground">First-Pass Rate моделей (%)</h2>
							<p className="mt-0.5 mb-0 text-xs text-muted-foreground">
								Доля стадий, пройденных с 1-й попытки без ретраев гейта/ревью
							</p>
						</div>
						{firstPassData.length === 0 ? (
							<div className="flex h-[240px] items-center justify-center rounded-2xl border border-dashed border-border/75 bg-background/40 text-xs text-muted-foreground">
								Нет данных по моделям для выбранных фильтров
							</div>
						) : (
							<div className="h-[240px] w-full">
								<ResponsiveContainer>
									<BarChart data={firstPassData} margin={{ top: 10, right: 16, left: -12, bottom: 8 }}>
										<CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
										<XAxis dataKey="name" stroke={axisStroke} fontSize={11} tickLine={false} />
										<YAxis domain={[0, 100]} unit="%" stroke={axisStroke} fontSize={11} tickLine={false} />
										<Tooltip contentStyle={tooltipStyle} />
										<Bar dataKey="rate" name="First-Pass Rate (%)" radius={[6, 6, 0, 0]}>
											{firstPassData.map((_, idx) => (
												<Cell key={idx} fill={chartColors[idx % chartColors.length]} />
											))}
										</Bar>
									</BarChart>
								</ResponsiveContainer>
							</div>
						)}
					</BentoCard>

					<BentoCard techCode="CHART // 02" className="flex flex-col gap-3 p-5">
						<div className="pr-24">
							<h2 className="m-0 text-sm font-semibold tracking-tight text-foreground">Среднее время по этапам (сек)</h2>
							<p className="mt-0.5 mb-0 text-xs text-muted-foreground">Длительность выполнения каждой стадии пайплайна</p>
						</div>
						{stageDurationData.length === 0 ? (
							<div className="flex h-[240px] items-center justify-center rounded-2xl border border-dashed border-border/75 bg-background/40 text-xs text-muted-foreground">
								Нет завершённых этапов
							</div>
						) : (
							<div className="h-[240px] w-full">
								<ResponsiveContainer>
									<BarChart data={stageDurationData} margin={{ top: 10, right: 16, left: -12, bottom: 8 }}>
										<CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
										<XAxis dataKey="stage" stroke={axisStroke} fontSize={11} tickLine={false} />
										<YAxis unit="с" stroke={axisStroke} fontSize={11} tickLine={false} />
										<Tooltip contentStyle={tooltipStyle} />
										<Bar dataKey="seconds" name="Среднее время (сек)" fill={skyColor} radius={[6, 6, 0, 0]} />
									</BarChart>
								</ResponsiveContainer>
							</div>
						)}
					</BentoCard>

					<BentoCard techCode="CHART // 03" className="flex flex-col gap-3 p-5">
						<div className="pr-24">
							<h2 className="m-0 text-sm font-semibold tracking-tight text-foreground">Цена vs доля «Принято как есть»</h2>
							<p className="mt-0.5 mb-0 text-xs text-muted-foreground">
								Средняя стоимость запуска модели ($) относительно % задач принятых без правок
							</p>
						</div>
						{costVsAcceptedData.length === 0 ? (
							<div className="flex h-[240px] items-center justify-center rounded-2xl border border-dashed border-border/75 bg-background/40 text-xs text-muted-foreground">
								Оцените завершённые задачи кнопкой «Готово»
							</div>
						) : (
							<div className="h-[240px] w-full">
								<ResponsiveContainer>
									<ScatterChart margin={{ top: 10, right: 16, left: -8, bottom: 8 }}>
										<CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
										<XAxis
											type="number"
											dataKey="avgCost"
											name="Ср. цена ($)"
											unit="$"
											stroke={axisStroke}
											fontSize={11}
											tickLine={false}
										/>
										<YAxis
											type="number"
											dataKey="acceptedPct"
											name="Принято как есть"
											domain={[0, 100]}
											unit="%"
											stroke={axisStroke}
											fontSize={11}
											tickLine={false}
										/>
										<ZAxis type="number" dataKey="runs" range={[60, 260]} name="Стадий" />
										<Tooltip cursor={{ strokeDasharray: "3 3" }} contentStyle={tooltipStyle} />
										<Scatter name="Модели" data={costVsAcceptedData} fill={emeraldColor} />
									</ScatterChart>
								</ResponsiveContainer>
							</div>
						)}
					</BentoCard>

					<BentoCard techCode="CHART // 04" className="flex flex-col gap-3 p-5">
						<div className="pr-24">
							<h2 className="m-0 text-sm font-semibold tracking-tight text-foreground">Динамика закрытых задач</h2>
							<p className="mt-0.5 mb-0 text-xs text-muted-foreground">
								Количество завершённых задач (
								<code className="rounded bg-secondary/80 px-1 py-0.5 font-mono text-[11px] text-foreground">ready</code>/
								<code className="rounded bg-secondary/80 px-1 py-0.5 font-mono text-[11px] text-foreground">done</code>) по дням
							</p>
						</div>
						{dailyClosedData.length === 0 ? (
							<div className="flex h-[240px] items-center justify-center rounded-2xl border border-dashed border-border/75 bg-background/40 text-xs text-muted-foreground">
								Пока нет закрытых задач
							</div>
						) : (
							<div className="h-[240px] w-full">
								<ResponsiveContainer>
									<LineChart data={dailyClosedData} margin={{ top: 10, right: 16, left: -12, bottom: 8 }}>
										<CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
										<XAxis dataKey="date" stroke={axisStroke} fontSize={11} tickLine={false} />
										<YAxis allowDecimals={false} stroke={axisStroke} fontSize={11} tickLine={false} />
										<Tooltip contentStyle={tooltipStyle} />
										<Line
											type="monotone"
											dataKey="closed"
											name="Закрыто задач"
											stroke={accentColor}
											strokeWidth={2.25}
											dot={{ r: 4, fill: accentColor }}
											activeDot={{ r: 5.5, fill: accentColor }}
										/>
									</LineChart>
								</ResponsiveContainer>
							</div>
						)}
					</BentoCard>
				</div>

				{data && data.costByOutcome.some((o) => o.count > 0) && (
					<BentoCard techCode="BREAKDOWN // 05" className="flex flex-col gap-3.5 p-5">
						<h2 className="m-0 pr-28 text-sm font-semibold tracking-tight text-foreground">
							Разбивка стоимости по оценке результата
						</h2>
						<div className="overflow-x-auto rounded-2xl border border-border/75 bg-background/50 dark:bg-background/30">
							<table className="w-full border-collapse text-left text-xs">
								<thead>
									<tr className="border-b border-border/75 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
										<th className="px-3.5 py-2.5">Оценка</th>
										<th className="px-3.5 py-2.5">Задач</th>
										<th className="px-3.5 py-2.5">Средняя цена</th>
										<th className="px-3.5 py-2.5">Суммарный расход</th>
									</tr>
								</thead>
								<tbody className="divide-y divide-border/50">
									{data.costByOutcome.map((row) => (
										<tr key={row.outcome} className="transition-colors hover:bg-accent/40">
											<td className="px-3.5 py-2.5 font-medium text-foreground">{OUTCOME_LABELS[row.outcome]}</td>
											<td className="px-3.5 py-2.5 font-mono text-muted-foreground tabular-nums">{row.count}</td>
											<td className="px-3.5 py-2.5 font-mono text-foreground tabular-nums">{formatUsd(row.avgCostUsd)}</td>
											<td className="px-3.5 py-2.5 font-mono font-medium text-foreground tabular-nums">
												{formatUsd(row.totalCostUsd)}
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</BentoCard>
				)}
			</div>
		</div>
	);
}
