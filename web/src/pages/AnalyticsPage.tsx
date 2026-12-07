import { BarChart3, CheckCircle2, Coins, Layers, RefreshCw, Zap } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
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
import type { ModeConfig, ModeId } from "../../../core/modes";
import type { AnalyticsSummary, RepoEntry } from "../../../core/types";
import { api, formatUsd, OUTCOME_LABELS, STAGE_LABELS } from "../api/client";

const CHART_COLORS = ["#6366f1", "#22c55e", "#38bdf8", "#f59e0b", "#ec4899", "#a78bfa"];

export function AnalyticsPage() {
	const [modes, setModes] = useState<ModeConfig[]>([]);
	const [repos, setRepos] = useState<RepoEntry[]>([]);
	const [modeFilter, setModeFilter] = useState<string>("");
	const [repoFilter, setRepoFilter] = useState<string>("");
	const [data, setData] = useState<AnalyticsSummary | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		Promise.all([api.getModes(), api.getSettings()])
			.then(([m, s]) => {
				setModes(m.modes);
				setRepos(s.repos);
			})
			.catch(() => {});
	}, []);

	const fetchAnalytics = useCallback(async () => {
		setLoading(true);
		setError(null);
		try {
			const res = await api.getAnalytics({
				mode: (modeFilter || undefined) as ModeId | undefined,
				repoPath: repoFilter || undefined,
			});
			setData(res);
		} catch (err) {
			setError(err instanceof Error ? err.message : "Ошибка загрузки аналитики");
		} finally {
			setLoading(false);
		}
	}, [modeFilter, repoFilter]);

	useEffect(() => {
		void fetchAnalytics();
	}, [fetchAnalytics]);

	const firstPassData = (data?.models ?? []).map((m) => ({
		name: m.modelId.split("/").pop() ?? m.modelId,
		fullName: m.modelId,
		rate: Math.round(m.firstPassRate * 100),
		runs: m.firstPassEligible,
	}));

	const totalFirstPassEligible = (data?.models ?? []).reduce((sum, m) => sum + m.firstPassEligible, 0);
	const totalFirstPassCount = (data?.models ?? []).reduce((sum, m) => sum + m.firstPassCount, 0);
	const overallFirstPassRate =
		totalFirstPassEligible > 0 ? Math.round((totalFirstPassCount / totalFirstPassEligible) * 100) : 0;

	const stageDurationData = (data?.stageDurations ?? []).map((s) => ({
		stage: STAGE_LABELS[s.stage] ?? s.stage,
		seconds: Number((s.avgDurationMs / 1000).toFixed(2)),
		count: s.count,
	}));

	const costVsAcceptedData = (data?.models ?? []).map((m) => ({
		name: m.modelId.split("/").pop() ?? m.modelId,
		avgCost: Number(m.avgCostUsd.toFixed(4)),
		acceptedPct: Math.round(m.acceptedAsIsRate * 100),
		runs: Math.max(1, m.totalStageRuns),
	}));

	const dailyClosedData = data?.dailyClosed ?? [];

	return (
		<div className="page-scroll">
			<div className="page-header">
				<div>
					<div style={{ display: "flex", alignItems: "center", gap: 10 }}>
						<BarChart3 size={20} color="#818cf8" />
						<h1 style={{ margin: 0, fontSize: 20 }}>Аналитика моделей и прогонов</h1>
					</div>
					<div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 4 }}>
						Постоянные метрики из SQLite (`runs` и `stage_runs`) — сохраняются после очистки worktree.
					</div>
				</div>

				<div className="filter-bar">
					<select
						className="select"
						style={{ width: 180 }}
						aria-label="Фильтр по режиму"
						value={modeFilter}
						onChange={(e) => setModeFilter(e.target.value)}
					>
						<option value="">Все режимы</option>
						{modes.map((m) => (
							<option key={m.id} value={m.id}>
								{m.name}
							</option>
						))}
					</select>

					<select
						className="select"
						style={{ width: 220 }}
						aria-label="Фильтр по проекту"
						value={repoFilter}
						onChange={(e) => setRepoFilter(e.target.value)}
					>
						<option value="">Все проекты</option>
						{repos.map((r) => (
							<option key={r.id} value={r.path}>
								{r.name}
							</option>
						))}
					</select>

					<button type="button" className="btn btn-sm" onClick={() => void fetchAnalytics()} disabled={loading}>
						<RefreshCw size={13} />
						Обновить
					</button>
				</div>
			</div>

			{error && <div className="error-banner">{error}</div>}

			<div className="kpi-grid">
				<div className="kpi-card">
					<div className="kpi-label">
						<Layers size={14} color="#818cf8" />
						Всего прогонов
					</div>
					<div className="kpi-value">{data?.totalRuns ?? 0}</div>
					<div className="kpi-sub">Завершено: {data?.completedRuns ?? 0}</div>
				</div>

				<div className="kpi-card">
					<div className="kpi-label">
						<Zap size={14} color="#38bdf8" />
						Общий First-Pass Rate
					</div>
					<div className="kpi-value">{overallFirstPassRate}%</div>
					<div className="kpi-sub">
						{totalFirstPassCount} из {totalFirstPassEligible} стадий с 1-й попытки
					</div>
				</div>

				<div className="kpi-card">
					<div className="kpi-label">
						<CheckCircle2 size={14} color="#22c55e" />
						Доля «Принято как есть»
					</div>
					<div className="kpi-value">{Math.round((data?.acceptedAsIsRate ?? 0) * 100)}%</div>
					<div className="kpi-sub">
						{data
							? `${data.outcomeCounts.accepted_as_is} как есть · ${data.outcomeCounts.edited} с правками · ${data.outcomeCounts.rejected} откл.`
							: "—"}
					</div>
				</div>

				<div className="kpi-card">
					<div className="kpi-label">
						<Coins size={14} color="#f59e0b" />
						Общий расход
					</div>
					<div className="kpi-value mono">{formatUsd(data?.totalCostUsd ?? 0)}</div>
					<div className="kpi-sub">Моделей в выборке: {data?.models.length ?? 0}</div>
				</div>
			</div>

			<div className="charts-grid">
				{/* Chart 1: Model First-Pass Rate */}
				<div className="chart-card">
					<div className="chart-title">First-Pass Rate моделей (%)</div>
					<div className="chart-subtitle">Доля стадий, пройденных с 1-й попытки без ретраев гейта/ревью</div>
					{firstPassData.length === 0 ? (
						<div className="chart-empty">Нет данных по моделям для выбранных фильтров</div>
					) : (
						<div style={{ width: "100%", height: 240 }}>
							<ResponsiveContainer>
								<BarChart data={firstPassData} margin={{ top: 10, right: 16, left: -12, bottom: 8 }}>
									<CartesianGrid strokeDasharray="3 3" stroke="#273049" />
									<XAxis dataKey="name" stroke="#9aa7c7" fontSize={11} />
									<YAxis domain={[0, 100]} unit="%" stroke="#9aa7c7" fontSize={11} />
									<Tooltip
										contentStyle={{
											background: "#161b28",
											border: "1px solid #374467",
											borderRadius: 8,
											fontSize: 12,
										}}
									/>
									<Bar dataKey="rate" name="First-Pass Rate (%)" radius={[4, 4, 0, 0]}>
										{firstPassData.map((_, idx) => (
											<Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
										))}
									</Bar>
								</BarChart>
							</ResponsiveContainer>
						</div>
					)}
				</div>

				{/* Chart 2: Average Stage Duration */}
				<div className="chart-card">
					<div className="chart-title">Среднее время по этапам (сек)</div>
					<div className="chart-subtitle">Длительность выполнения каждой стадии пайплайна</div>
					{stageDurationData.length === 0 ? (
						<div className="chart-empty">Нет завершённых этапов</div>
					) : (
						<div style={{ width: "100%", height: 240 }}>
							<ResponsiveContainer>
								<BarChart data={stageDurationData} margin={{ top: 10, right: 16, left: -12, bottom: 8 }}>
									<CartesianGrid strokeDasharray="3 3" stroke="#273049" />
									<XAxis dataKey="stage" stroke="#9aa7c7" fontSize={11} />
									<YAxis unit="с" stroke="#9aa7c7" fontSize={11} />
									<Tooltip
										contentStyle={{
											background: "#161b28",
											border: "1px solid #374467",
											borderRadius: 8,
											fontSize: 12,
										}}
									/>
									<Bar dataKey="seconds" name="Среднее время (сек)" fill="#38bdf8" radius={[4, 4, 0, 0]} />
								</BarChart>
							</ResponsiveContainer>
						</div>
					)}
				</div>

				{/* Chart 3: Cost vs Accepted-as-Is Rate */}
				<div className="chart-card">
					<div className="chart-title">Цена vs доля «Принято как есть»</div>
					<div className="chart-subtitle">Средняя стоимость запуска модели ($) относительно % задач принятых без правок</div>
					{costVsAcceptedData.length === 0 ? (
						<div className="chart-empty">Оцените завершённые задачи кнопкой «Готово»</div>
					) : (
						<div style={{ width: "100%", height: 240 }}>
							<ResponsiveContainer>
								<ScatterChart margin={{ top: 10, right: 16, left: -8, bottom: 8 }}>
									<CartesianGrid strokeDasharray="3 3" stroke="#273049" />
									<XAxis type="number" dataKey="avgCost" name="Ср. цена ($)" unit="$" stroke="#9aa7c7" fontSize={11} />
									<YAxis
										type="number"
										dataKey="acceptedPct"
										name="Принято как есть"
										domain={[0, 100]}
										unit="%"
										stroke="#9aa7c7"
										fontSize={11}
									/>
									<ZAxis type="number" dataKey="runs" range={[60, 260]} name="Стадий" />
									<Tooltip
										cursor={{ strokeDasharray: "3 3" }}
										contentStyle={{
											background: "#161b28",
											border: "1px solid #374467",
											borderRadius: 8,
											fontSize: 12,
										}}
									/>
									<Scatter name="Модели" data={costVsAcceptedData} fill="#22c55e" />
								</ScatterChart>
							</ResponsiveContainer>
						</div>
					)}
				</div>

				{/* Chart 4: Closed Tasks Dynamics */}
				<div className="chart-card">
					<div className="chart-title">Динамика закрытых задач</div>
					<div className="chart-subtitle">Количество завершённых задач (`ready`/`done`) по дням</div>
					{dailyClosedData.length === 0 ? (
						<div className="chart-empty">Пока нет закрытых задач</div>
					) : (
						<div style={{ width: "100%", height: 240 }}>
							<ResponsiveContainer>
								<LineChart data={dailyClosedData} margin={{ top: 10, right: 16, left: -12, bottom: 8 }}>
									<CartesianGrid strokeDasharray="3 3" stroke="#273049" />
									<XAxis dataKey="date" stroke="#9aa7c7" fontSize={11} />
									<YAxis allowDecimals={false} stroke="#9aa7c7" fontSize={11} />
									<Tooltip
										contentStyle={{
											background: "#161b28",
											border: "1px solid #374467",
											borderRadius: 8,
											fontSize: 12,
										}}
									/>
									<Line
										type="monotone"
										dataKey="closed"
										name="Закрыто задач"
										stroke="#6366f1"
										strokeWidth={2}
										dot={{ r: 4, fill: "#818cf8" }}
									/>
								</LineChart>
							</ResponsiveContainer>
						</div>
					)}
				</div>
			</div>

			{/* Outcome Cost Breakdown Table */}
			{data && data.costByOutcome.some((o) => o.count > 0) && (
				<div className="chart-card">
					<div className="chart-title">Разбивка стоимости по оценке результата</div>
					<table className="data-table">
						<thead>
							<tr>
								<th>Оценка</th>
								<th>Задач</th>
								<th>Средняя цена</th>
								<th>Суммарный расход</th>
							</tr>
						</thead>
						<tbody>
							{data.costByOutcome.map((row) => (
								<tr key={row.outcome}>
									<td>{OUTCOME_LABELS[row.outcome]}</td>
									<td className="mono">{row.count}</td>
									<td className="mono">{formatUsd(row.avgCostUsd)}</td>
									<td className="mono">{formatUsd(row.totalCostUsd)}</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
		</div>
	);
}
