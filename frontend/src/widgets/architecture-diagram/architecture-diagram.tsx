import { ArrowRight, CheckCircle2, FileCode2, Pause, Play, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";
import { useTheme } from "../../shared/lib/theme";
import { Badge, BentoCard, Button } from "../../shared/ui";
import { ARCH_DIAGRAMS, type ArchNode, DIAGRAM_ORDER, type DiagramId, type NodeTone } from "./architecture-data";

interface TonePalette {
	stroke: string;
	fill: string;
	badgeBg: string;
	badgeText: string;
	dot: string;
}

const DARK_TONE_COLORS: Record<NodeTone, TonePalette> = {
	indigo: {
		stroke: "#6366f1",
		fill: "rgba(99, 102, 241, 0.16)",
		badgeBg: "rgba(99, 102, 241, 0.24)",
		badgeText: "#c7d2fe",
		dot: "#818cf8",
	},
	emerald: {
		stroke: "#10b981",
		fill: "rgba(16, 185, 129, 0.14)",
		badgeBg: "rgba(16, 185, 129, 0.22)",
		badgeText: "#a7f3d0",
		dot: "#34d399",
	},
	amber: {
		stroke: "#f59e0b",
		fill: "rgba(245, 158, 11, 0.14)",
		badgeBg: "rgba(245, 158, 11, 0.22)",
		badgeText: "#fde68a",
		dot: "#fbbf24",
	},
	sky: {
		stroke: "#38bdf8",
		fill: "rgba(56, 189, 248, 0.14)",
		badgeBg: "rgba(56, 189, 248, 0.22)",
		badgeText: "#bae6fd",
		dot: "#5ce6f5",
	},
	violet: {
		stroke: "#a855f7",
		fill: "rgba(168, 85, 247, 0.14)",
		badgeBg: "rgba(168, 85, 247, 0.22)",
		badgeText: "#e9d5ff",
		dot: "#c084fc",
	},
	rose: {
		stroke: "#f43f5e",
		fill: "rgba(244, 63, 94, 0.14)",
		badgeBg: "rgba(244, 63, 94, 0.22)",
		badgeText: "#fecdd3",
		dot: "#fb7185",
	},
};

const LIGHT_TONE_COLORS: Record<NodeTone, TonePalette> = {
	indigo: {
		stroke: "#4f46e5",
		fill: "rgba(79, 70, 229, 0.09)",
		badgeBg: "rgba(79, 70, 229, 0.13)",
		badgeText: "#3730a3",
		dot: "#4f46e5",
	},
	emerald: {
		stroke: "#059669",
		fill: "rgba(5, 150, 105, 0.09)",
		badgeBg: "rgba(5, 150, 105, 0.13)",
		badgeText: "#065f46",
		dot: "#059669",
	},
	amber: {
		stroke: "#d97706",
		fill: "rgba(217, 119, 6, 0.1)",
		badgeBg: "rgba(217, 119, 6, 0.14)",
		badgeText: "#92400e",
		dot: "#d97706",
	},
	sky: {
		stroke: "#0891b2",
		fill: "rgba(6, 182, 212, 0.1)",
		badgeBg: "rgba(6, 182, 212, 0.14)",
		badgeText: "#155e75",
		dot: "#06b6d4",
	},
	violet: {
		stroke: "#7c3aed",
		fill: "rgba(124, 58, 237, 0.09)",
		badgeBg: "rgba(124, 58, 237, 0.13)",
		badgeText: "#5b21b6",
		dot: "#7c3aed",
	},
	rose: {
		stroke: "#e11d48",
		fill: "rgba(225, 29, 72, 0.09)",
		badgeBg: "rgba(225, 29, 72, 0.13)",
		badgeText: "#9f1239",
		dot: "#e11d48",
	},
};

const SVG_ANIMATION_STYLES = `
@keyframes arch-dash-flow {
  from { stroke-dashoffset: 40; }
  to { stroke-dashoffset: 0; }
}
@keyframes arch-node-pulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.45; transform: scale(1.25); }
}
.arch-svg-root.is-animating .arch-flow-stroke {
  animation: arch-dash-flow 1.3s linear infinite;
}
.arch-svg-root.is-paused .arch-flow-stroke {
  animation-play-state: paused;
}
.arch-node-pulse {
  transform-box: fill-box;
  transform-origin: center;
  animation: arch-node-pulse 2s ease-in-out infinite;
}
.arch-svg-root.is-paused .arch-node-pulse {
  animation-play-state: paused;
}
.arch-node-item {
  cursor: pointer;
  outline: none;
}
.arch-node-item rect {
  transition: stroke-width 0.16s ease, stroke-opacity 0.16s ease, fill 0.16s ease;
}
.arch-node-item:hover rect,
.arch-node-item:focus-visible rect {
  stroke-opacity: 1;
  stroke-width: 2;
}
`;

export function ArchitectureDiagram() {
	const [diagramId, setDiagramId] = useState<DiagramId>("layers");
	const [selectedNodeId, setSelectedNodeId] = useState<string>("fe-main");
	const [animating, setAnimating] = useState(true);

	const { resolvedTheme } = useTheme();
	const isDark = resolvedTheme === "dark";
	const toneColors = isDark ? DARK_TONE_COLORS : LIGHT_TONE_COLORS;

	const gridDotColor = isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(17, 19, 23, 0.11)";
	const swimlaneFill = isDark ? "rgba(20, 24, 34, 0.62)" : "rgba(236, 239, 244, 0.72)";
	const nodeBaseFill = isDark ? "#141822" : "#ffffff";
	const nodeTitleFill = isDark ? "#f2f5f8" : "#111317";
	const nodeSubtitleFill = isDark ? "#94a3b8" : "#5a6270";
	const edgePillFill = isDark ? "#0f141e" : "#ffffff";

	const spec = ARCH_DIAGRAMS[diagramId];

	const selectedNode: ArchNode | undefined = useMemo(() => {
		return spec.nodes.find((n) => n.id === selectedNodeId) ?? spec.nodes[0];
	}, [spec, selectedNodeId]);

	const connectedEdgeIds = useMemo(() => {
		if (!selectedNode) return new Set<string>();
		return new Set(spec.edges.filter((e) => e.from === selectedNode.id || e.to === selectedNode.id).map((e) => e.id));
	}, [spec, selectedNode]);

	const handleSelectDiagram = (nextId: DiagramId) => {
		setDiagramId(nextId);
		const first = ARCH_DIAGRAMS[nextId].nodes[0];
		if (first) setSelectedNodeId(first.id);
	};

	return (
		<div className="flex flex-col gap-3.5">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div
					className="surface-glass inline-flex flex-wrap items-center gap-1.5 rounded-full p-1"
					role="tablist"
					aria-label="Архитектурные схемы"
				>
					{DIAGRAM_ORDER.map((id) => {
						const d = ARCH_DIAGRAMS[id];
						const active = diagramId === id;
						return (
							<Button
								key={id}
								variant="pill"
								size="sm"
								role="tab"
								aria-selected={active}
								data-active={active}
								className="border-0 shadow-none"
								onClick={() => handleSelectDiagram(id)}
							>
								{d.shortTitle}
							</Button>
						);
					})}
				</div>

				<Button
					variant="glass"
					size="sm"
					onClick={() => setAnimating((v) => !v)}
					title={animating ? "Остановить анимацию потоков" : "Запустить анимацию потоков"}
				>
					{animating ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
					{animating ? "Пауза потоков" : "Запустить потоки"}
				</Button>
			</div>

			<div className="surface-glass flex flex-wrap items-baseline gap-2.5 rounded-2xl px-4 py-2.5 text-xs">
				<strong className="font-semibold text-foreground">{spec.title}</strong>
				<span className="text-muted-foreground">{spec.summary}</span>
			</div>

			<BentoCard techCode="TOPOLOGY // SVG" crosshairs className="overflow-x-auto p-3.5">
				<div className="rounded-2xl border border-border/60 bg-card/85 p-2 dark:bg-[#0b0e14]">
					<svg
						className={`arch-svg-root block h-auto w-full min-w-[780px] ${animating ? "is-animating" : "is-paused"}`}
						viewBox={spec.viewBox}
						role="img"
						aria-label={spec.title}
					>
						<defs>
							<style>{SVG_ANIMATION_STYLES}</style>
							<pattern id="arch-grid" width="24" height="24" patternUnits="userSpaceOnUse">
								<circle cx="1" cy="1" r="0.95" fill={gridDotColor} />
							</pattern>
							<filter id="arch-glow" x="-40%" y="-40%" width="180%" height="180%">
								<feGaussianBlur stdDeviation="3.2" result="blur" />
								<feMerge>
									<feMergeNode in="blur" />
									<feMergeNode in="SourceGraphic" />
								</feMerge>
							</filter>
							{(Object.keys(toneColors) as NodeTone[]).map((tone) => (
								<marker
									key={tone}
									id={`arrow-${tone}`}
									viewBox="0 0 10 10"
									refX="8.5"
									refY="5"
									markerWidth="6"
									markerHeight="6"
									orient="auto-start-reverse"
								>
									<path d="M 0 1.5 L 9 5 L 0 8.5 z" fill={toneColors[tone].dot} />
								</marker>
							))}
						</defs>

						<rect x="0" y="0" width="980" height="540" fill="url(#arch-grid)" rx="12" />

						{/* Swimlane groups */}
						{spec.groups.map((grp) => {
							const palette = toneColors[grp.tone];
							return (
								<g key={grp.id}>
									<rect
										x={grp.x}
										y={grp.y}
										width={grp.w}
										height={grp.h}
										rx="14"
										fill={swimlaneFill}
										stroke={palette.stroke}
										strokeOpacity={isDark ? 0.34 : 0.42}
										strokeWidth="1.2"
										strokeDasharray="5 4"
									/>
									<text
										x={grp.x + 14}
										y={grp.y + 20}
										fill={palette.badgeText}
										style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.03em", textTransform: "uppercase" }}
									>
										{grp.label}
									</text>
								</g>
							);
						})}

						{/* Animated edges */}
						{spec.edges.map((edge) => {
							const tone = edge.tone ?? "sky";
							const palette = toneColors[tone];
							const isHighlighted = connectedEdgeIds.has(edge.id);
							const dur = `${edge.durationSec ?? 2.4}s`;

							return (
								<g key={edge.id}>
									<path
										d={edge.path}
										fill="none"
										stroke={palette.stroke}
										strokeOpacity={isHighlighted ? 0.65 : isDark ? 0.28 : 0.36}
										strokeWidth={isHighlighted ? 2.6 : 1.7}
										strokeDasharray={edge.dashed ? "6 5" : undefined}
										markerEnd={`url(#arrow-${tone})`}
									/>

									{animating && (
										<>
											<path
												d={edge.path}
												fill="none"
												stroke={palette.dot}
												strokeOpacity={isHighlighted ? 0.95 : 0.65}
												strokeWidth={isHighlighted ? 2.4 : 1.6}
												strokeDasharray="6 14"
												className="arch-flow-stroke"
											/>
											<circle r={isHighlighted ? 4.2 : 3.2} fill={palette.dot} filter="url(#arch-glow)">
												<animateMotion dur={dur} repeatCount="indefinite" path={edge.path} />
											</circle>
										</>
									)}

									{edge.label && edge.labelX !== undefined && edge.labelY !== undefined && (
										<g transform={`translate(${edge.labelX}, ${edge.labelY})`}>
											<rect
												x={-(edge.label.length * 3.4 + 8)}
												y={-10}
												width={edge.label.length * 6.8 + 16}
												height={18}
												rx="9"
												fill={edgePillFill}
												stroke={palette.stroke}
												strokeOpacity={isDark ? 0.55 : 0.5}
												strokeWidth="1"
											/>
											<text
												textAnchor="middle"
												y="2.5"
												fill={palette.badgeText}
												style={{ fontSize: 9.5, fontWeight: 600, pointerEvents: "none" }}
											>
												{edge.label}
											</text>
										</g>
									)}
								</g>
							);
						})}

						{/* Interactive nodes */}
						{spec.nodes.map((node) => {
							const palette = toneColors[node.tone];
							const isSelected = selectedNode?.id === node.id;

							return (
								<g
									key={node.id}
									className="arch-node-item"
									onClick={() => setSelectedNodeId(node.id)}
									role="button"
									tabIndex={0}
									onKeyDown={(e) => {
										if (e.key === "Enter" || e.key === " ") {
											e.preventDefault();
											setSelectedNodeId(node.id);
										}
									}}
								>
									<rect
										x={node.x}
										y={node.y}
										width={node.w}
										height={node.h}
										rx="12"
										fill={isSelected ? palette.fill : nodeBaseFill}
										stroke={palette.stroke}
										strokeWidth={isSelected ? 2.2 : 1.25}
										strokeOpacity={isSelected ? 1 : isDark ? 0.62 : 0.55}
									/>

									{node.entrypoint && (
										<circle cx={node.x + 14} cy={node.y + 22} r="4" fill={palette.dot} className="arch-node-pulse" />
									)}

									<text
										x={node.x + (node.entrypoint ? 26 : 14)}
										y={node.y + 26}
										fill={nodeTitleFill}
										style={{ fontSize: 13, fontWeight: 600, pointerEvents: "none" }}
									>
										{node.label}
									</text>

									{node.badge && (
										<g transform={`translate(${node.x + node.w - 12}, ${node.y + 12})`}>
											<rect
												x={-(node.badge.length * 5.6 + 12)}
												y={0}
												width={node.badge.length * 5.6 + 12}
												height={17}
												rx="8.5"
												fill={palette.badgeBg}
											/>
											<text
												x={-(node.badge.length * 5.6 + 12) / 2}
												y={11.5}
												textAnchor="middle"
												fill={palette.badgeText}
												style={{ fontSize: 9.5, fontWeight: 600, pointerEvents: "none" }}
											>
												{node.badge}
											</text>
										</g>
									)}

									<text
										x={node.x + 14}
										y={node.y + 48}
										fill={nodeSubtitleFill}
										style={{ fontSize: 10.5, pointerEvents: "none" }}
									>
										{node.subtitle}
									</text>
								</g>
							);
						})}
					</svg>
				</div>
			</BentoCard>

			{/* Node inspector panel */}
			{selectedNode && (
				<BentoCard techCode="INSPECTOR" className="flex flex-col gap-3.5 p-5">
					<div className="flex flex-wrap items-center justify-between gap-3 pr-24">
						<div className="flex flex-wrap items-center gap-2">
							<span
								className="h-2.5 w-2.5 shrink-0 rounded-full"
								style={{ backgroundColor: toneColors[selectedNode.tone].dot }}
							/>
							<h3 className="m-0 text-sm font-semibold tracking-tight text-foreground">{selectedNode.label}</h3>
							{selectedNode.badge && (
								<Badge variant="pixel" className="text-[10px]">
									{selectedNode.badge}
								</Badge>
							)}
						</div>
						<span className="text-[11px] text-muted-foreground">
							Нажмите на любой блок на схеме, чтобы изучить файлы и правила слоя
						</span>
					</div>

					<p className="m-0 text-[13px] leading-relaxed text-foreground/90">{selectedNode.responsibility}</p>

					<div className="grid grid-cols-1 gap-3 md:grid-cols-2">
						<div className="flex flex-col gap-2.5 rounded-2xl border border-border/75 bg-background/55 p-3.5 dark:bg-background/35">
							<div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
								<FileCode2 className="size-3.5 text-cyan-600 dark:text-[var(--model-accent)]" />
								<span>Ключевые файлы (kebab-case)</span>
							</div>
							<div className="flex flex-wrap gap-1.5">
								{selectedNode.files.map((f) => (
									<code
										key={f}
										className="rounded-lg border border-[var(--model-accent)]/30 bg-[var(--model-accent)]/10 px-2 py-0.5 font-mono text-[11px] text-cyan-800 dark:text-[var(--model-accent)]"
									>
										{f}
									</code>
								))}
							</div>
						</div>

						<div className="flex flex-col gap-2.5 rounded-2xl border border-border/75 bg-background/55 p-3.5 dark:bg-background/35">
							<div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
								<ArrowRight className="size-3.5 text-emerald-600 dark:text-emerald-400" />
								<span>Разрешённые зависимости (вниз по графу)</span>
							</div>
							<div className="flex flex-wrap gap-1.5">
								{selectedNode.dependsOn.map((dep) => (
									<span
										key={dep}
										className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] text-emerald-800 dark:text-emerald-300"
									>
										→ {dep}
									</span>
								))}
							</div>
							<div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs leading-relaxed text-amber-800 dark:text-amber-200">
								<ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
								<span>{selectedNode.rule}</span>
							</div>
						</div>
					</div>

					<div className="flex flex-wrap items-center gap-4 border-t border-border/70 pt-3 text-[11.5px] text-muted-foreground">
						<span className="inline-flex items-center gap-1.5">
							<CheckCircle2 className="size-3.5 text-emerald-600 dark:text-emerald-400" />0 циклических зависимостей
						</span>
						<span className="inline-flex items-center gap-1.5">
							<CheckCircle2 className="size-3.5 text-emerald-600 dark:text-emerald-400" />
							100% kebab-case нейминг
						</span>
						<span className="inline-flex items-center gap-1.5">
							<CheckCircle2 className="size-3.5 text-emerald-600 dark:text-emerald-400" />
							Однонаправленный поток (FSD + Layered Backend)
						</span>
					</div>
				</BentoCard>
			)}
		</div>
	);
}
