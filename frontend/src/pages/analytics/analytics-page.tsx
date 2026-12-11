import { CheckCircle2, Coins, Layers, RefreshCw, Zap } from "lucide-react";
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
import {
	BentoCard,
	Button,
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
	StatTile,
} from "../../shared/ui";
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
	const gridStroke = isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(17, 19, 23, 0.08)";
	const axisStroke = isDark ? "#8891A0" : "#6E7685";
	const accentColor = isDark ? "#5ce6f5" : "#06b6d4";
	const emeraldColor = isDark ? "#34d399" : "#10b981";
	const skyColor = isDark ? "#38bdf8" : "#0284c7";
	const tooltipStyle = {
		background: isDark ? "rgba(22, 24, 38, 0.86)" : "rgba(255, 255, 255, 0.82)",
		border: isDark ? "1px solid rgba(255, 255, 255, 0.1)" : "1px solid rgba(255, 255, 255, 0.9)",
		backdropFilter: "blur(24px) saturate(160%)",
		borderRadius: 16,
		fontSize: 12,
		color: isDark ? "#F2F5F8" : "#12151B",
		boxShadow: isDark ? "0 18px 40px -12px rgba(0, 0, 0, 0.75)" : "0 14px 32px -12px rgba(17, 21, 31, 0.18)",
	};

	return (
		<div className="h-full overflow-y-auto pt-2 pb-12">
			<div className="mx-auto flex w-full max-w-[1380px] flex-col gap-6">
				<div className="flex flex-wrap items-end justify-between gap-4">
					<div>
						<h1 className="m-0 text-[34px] leading-[1.05] font-normal tracking-[-0.035em] text-foreground">
							Аналитика моделей и прогонов
						</h1>
						<p className="mt-1.5 mb-0 text-xs text-muted-foreground">
							Постоянные метрики из SQLite (
							<code className="rounded-md bg-foreground/[0.06] px-1.5 py-0.5 font-mono text-[11px] text-foreground dark:bg-white/[0.08]">
								runs
							</code>{" "}
							и{" "}
							<code className="rounded-md bg-foreground/[0.06] px-1.5 py-0.5 font-mono text-[11px] text-foreground dark:bg-white/[0.08]">
								stage_runs
							</code>
							) — сохраняются после очистки worktree.
						</p>
					</div>

					<div className="flex flex-wrap items-center gap-2.5">
						<Select value={modeFilter || ALL_FILTER} onValueChange={(val) => setModeFilter(val === ALL_FILTER ? "" : val)}>
							<SelectTrigger size="sm" className="w-[184px]" aria-label="Фильтр по режиму">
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
							<SelectTrigger size="sm" className="w-[224px]" aria-label="Фильтр по проекту">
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
					<div className="rounded-2xl bg-destructive/12 px-4 py-3 text-xs text-destructive dark:text-red-300">{error}</div>
				)}

				<div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
					<StatTile className="p-5" label="Всего прогонов" value={data?.totalRuns ?? 0} icon={Layers}>
						<div className="text-xs text-muted-foreground">Завершено: {data?.completedRuns ?? 0}</div>
					</StatTile>

					<StatTile className="p-5" label="Общий First-Pass Rate" value={overallFirstPassRate} unit="%" icon={Zap}>
						<div className="text-xs text-muted-foreground">
							{totalFirstPassCount} из {totalFirstPassEligible} стадий с 1-й попытки
						</div>
					</StatTile>

					<StatTile
						className="p-5"
						label="Доля «Принято как есть»"
						value={Math.round((data?.acceptedAsIsRate ?? 0) * 100)}
						unit="%"
						icon={CheckCircle2}
					>
						<div className="text-xs text-muted-foreground">
							{data
								? `${data.outcomeCounts.accepted_as_is} как есть · ${data.outcomeCounts.edited} с правками · ${data.outcomeCounts.rejected} откл.`
								: "—"}
						</div>
					</StatTile>

					<StatTile className="p-5" label="Общий расход" value={formatUsd(data?.totalCostUsd ?? 0)} icon={Coins}>
						<div className="text-xs text-muted-foreground">Моделей в выборке: {data?.models.length ?? 0}</div>
					</StatTile>
				</div>

				<div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
					<BentoCard className="flex flex-col gap-4 p-6">
						<div>
							<h2 className="m-0 text-sm font-semibold tracking-tight text-foreground">First-Pass Rate моделей (%)</h2>
							<p className="mt-1 mb-0 text-xs text-muted-foreground">
								Доля стадий, пройденных с 1-й попытки без ретраев гейта/ревью
							</p>
						</div>
						{firstPassData.length === 0 ? (
							<div className="flex h-[240px] items-center justify-center rounded-2xl bg-foreground/[0.025] text-xs text-muted-foreground dark:bg-white/[0.03]">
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
										<Bar dataKey="rate" name="First-Pass Rate (%)" radius={[8, 8, 0, 0]}>
											{firstPassData.map((_, idx) => (
												<Cell key={idx} fill={chartColors[idx % chartColors.length]} />
											))}
										</Bar>
									</BarChart>
								</ResponsiveContainer>
							</div>
						)}
					</BentoCard>

					<BentoCard className="flex flex-col gap-4 p-6">
						<div>
							<h2 className="m-0 text-sm font-semibold tracking-tight text-foreground">Среднее время по этапам (сек)</h2>
							<p className="mt-1 mb-0 text-xs text-muted-foreground">Длительность выполнения каждой стадии пайплайна</p>
						</div>
						{stageDurationData.length === 0 ? (
							<div className="flex h-[240px] items-center justify-center rounded-2xl bg-foreground/[0.025] text-xs text-muted-foreground dark:bg-white/[0.03]">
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
										<Bar dataKey="seconds" name="Среднее время (сек)" fill={skyColor} radius={[8, 8, 0, 0]} />
									</BarChart>
								</ResponsiveContainer>
							</div>
						)}
					</BentoCard>

					<BentoCard className="flex flex-col gap-4 p-6">
						<div>
							<h2 className="m-0 text-sm font-semibold tracking-tight text-foreground">Цена vs доля «Принято как есть»</h2>
							<p className="mt-1 mb-0 text-xs text-muted-foreground">
								Средняя стоимость запуска модели ($) относительно % задач принятых без правок
							</p>
						</div>
						{costVsAcceptedData.length === 0 ? (
							<div className="flex h-[240px] items-center justify-center rounded-2xl bg-foreground/[0.025] text-xs text-muted-foreground dark:bg-white/[0.03]">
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

					<BentoCard className="flex flex-col gap-4 p-6">
						<div>
							<h2 className="m-0 text-sm font-semibold tracking-tight text-foreground">Динамика закрытых задач</h2>
							<p className="mt-1 mb-0 text-xs text-muted-foreground">
								Количество завершённых задач (
								<code className="rounded-md bg-foreground/[0.06] px-1.5 py-0.5 font-mono text-[11px] text-foreground dark:bg-white/[0.08]">
									ready
								</code>
								/
								<code className="rounded-md bg-foreground/[0.06] px-1.5 py-0.5 font-mono text-[11px] text-foreground dark:bg-white/[0.08]">
									done
								</code>
								) по дням
							</p>
						</div>
						{dailyClosedData.length === 0 ? (
							<div className="flex h-[240px] items-center justify-center rounded-2xl bg-foreground/[0.025] text-xs text-muted-foreground dark:bg-white/[0.03]">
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
					<BentoCard className="flex flex-col gap-4 p-6">
						<h2 className="m-0 text-sm font-semibold tracking-tight text-foreground">
							Разбивка стоимости по оценке результата
						</h2>
						<div className="overflow-x-auto">
							<table className="w-full border-collapse text-left text-xs">
								<thead>
									<tr className="border-b border-border/50 text-[11px] font-medium text-muted-foreground">
										<th className="py-2.5 pr-4">Оценка</th>
										<th className="px-4 py-2.5">Задач</th>
										<th className="px-4 py-2.5">Средняя цена</th>
										<th className="py-2.5 pl-4">Суммарный расход</th>
									</tr>
								</thead>
								<tbody className="divide-y divide-border/35">
									{data.costByOutcome.map((row) => (
										<tr key={row.outcome} className="transition-colors hover:bg-foreground/[0.025] dark:hover:bg-white/[0.03]">
											<td className="py-3 pr-4 font-medium text-foreground">{OUTCOME_LABELS[row.outcome]}</td>
											<td className="px-4 py-3 font-mono text-muted-foreground tabular-nums">{row.count}</td>
											<td className="px-4 py-3 font-mono text-foreground tabular-nums">{formatUsd(row.avgCostUsd)}</td>
											<td className="py-3 pl-4 font-mono font-medium text-foreground tabular-nums">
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
