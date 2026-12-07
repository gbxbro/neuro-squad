import { ArrowRight, CheckCircle2, FileCode2, Pause, Play, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";
import {
  ARCH_DIAGRAMS,
  type ArchNode,
  DIAGRAM_ORDER,
  type DiagramId,
  type NodeTone,
} from "./architecture-data";

const TONE_COLORS: Record<NodeTone, { stroke: string; fill: string; badgeBg: string; badgeText: string; dot: string }> = {
  indigo: {
    stroke: "#6366f1",
    fill: "rgba(99, 102, 241, 0.12)",
    badgeBg: "rgba(99, 102, 241, 0.25)",
    badgeText: "#c7d2fe",
    dot: "#818cf8",
  },
  emerald: {
    stroke: "#10b981",
    fill: "rgba(16, 185, 129, 0.11)",
    badgeBg: "rgba(16, 185, 129, 0.22)",
    badgeText: "#a7f3d0",
    dot: "#34d399",
  },
  amber: {
    stroke: "#f59e0b",
    fill: "rgba(245, 158, 11, 0.11)",
    badgeBg: "rgba(245, 158, 11, 0.22)",
    badgeText: "#fde68a",
    dot: "#fbbf24",
  },
  sky: {
    stroke: "#38bdf8",
    fill: "rgba(56, 189, 248, 0.11)",
    badgeBg: "rgba(56, 189, 248, 0.22)",
    badgeText: "#bae6fd",
    dot: "#38bdf8",
  },
  violet: {
    stroke: "#a855f7",
    fill: "rgba(168, 85, 247, 0.11)",
    badgeBg: "rgba(168, 85, 247, 0.22)",
    badgeText: "#e9d5ff",
    dot: "#c084fc",
  },
  rose: {
    stroke: "#f43f5e",
    fill: "rgba(244, 63, 94, 0.11)",
    badgeBg: "rgba(244, 63, 94, 0.22)",
    badgeText: "#fecdd3",
    dot: "#fb7185",
  },
};

export function ArchitectureDiagram() {
  const [diagramId, setDiagramId] = useState<DiagramId>("layers");
  const [selectedNodeId, setSelectedNodeId] = useState<string>("fe-main");
  const [animating, setAnimating] = useState(true);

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
    <div className="arch-shell">
      <div className="arch-toolbar">
        <div className="arch-tabs" role="tablist" aria-label="Архитектурные схемы">
          {DIAGRAM_ORDER.map((id) => {
            const d = ARCH_DIAGRAMS[id];
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={diagramId === id}
                className={`arch-tab-btn ${diagramId === id ? "active" : ""}`}
                onClick={() => handleSelectDiagram(id)}
              >
                {d.shortTitle}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className="btn btn-sm"
          onClick={() => setAnimating((v) => !v)}
          title={animating ? "Остановить анимацию потоков" : "Запустить анимацию потоков"}
        >
          {animating ? <Pause size={12} /> : <Play size={12} />}
          {animating ? "Пауза потоков" : "Запустить потоки"}
        </button>
      </div>

      <div className="arch-summary-bar">
        <strong>{spec.title}</strong>
        <span>{spec.summary}</span>
      </div>

      <div className="arch-canvas-card">
        <svg
          className={`arch-svg ${animating ? "is-animating" : "is-paused"}`}
          viewBox={spec.viewBox}
          role="img"
          aria-label={spec.title}
        >
          <defs>
            <pattern id="arch-grid" width="24" height="24" patternUnits="userSpaceOnUse">
              <circle cx="1" cy="1" r="0.9" fill="rgba(148, 163, 184, 0.14)" />
            </pattern>
            <filter id="arch-glow" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="3.2" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            {(Object.keys(TONE_COLORS) as NodeTone[]).map((tone) => (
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
                <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill={TONE_COLORS[tone].dot} />
              </marker>
            ))}
          </defs>

          <rect x="0" y="0" width="980" height="540" fill="url(#arch-grid)" rx="12" />

          {/* Swimlane groups */}
          {spec.groups.map((grp) => {
            const palette = TONE_COLORS[grp.tone];
            return (
              <g key={grp.id}>
                <rect
                  x={grp.x}
                  y={grp.y}
                  width={grp.w}
                  height={grp.h}
                  rx="14"
                  fill="rgba(15, 23, 42, 0.55)"
                  stroke={palette.stroke}
                  strokeOpacity="0.32"
                  strokeWidth="1.2"
                  strokeDasharray="5 4"
                />
                <text x={grp.x + 14} y={grp.y + 20} className="arch-group-label" fill={palette.badgeText}>
                  {grp.label}
                </text>
              </g>
            );
          })}

          {/* Animated edges */}
          {spec.edges.map((edge) => {
            const tone = edge.tone ?? "sky";
            const palette = TONE_COLORS[tone];
            const isHighlighted = connectedEdgeIds.has(edge.id);
            const dur = `${edge.durationSec ?? 2.4}s`;

            return (
              <g key={edge.id} className={`arch-edge ${isHighlighted ? "highlighted" : ""}`}>
                <path
                  d={edge.path}
                  fill="none"
                  stroke={palette.stroke}
                  strokeOpacity={isHighlighted ? 0.55 : 0.25}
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
                      strokeOpacity={isHighlighted ? 0.95 : 0.6}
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
                      fill="#0f172a"
                      stroke={palette.stroke}
                      strokeOpacity="0.55"
                      strokeWidth="1"
                    />
                    <text textAnchor="middle" y="2.5" className="arch-edge-label" fill={palette.badgeText}>
                      {edge.label}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* Interactive nodes */}
          {spec.nodes.map((node) => {
            const palette = TONE_COLORS[node.tone];
            const isSelected = selectedNode?.id === node.id;

            return (
              <g
                key={node.id}
                className={`arch-node ${isSelected ? "selected" : ""}`}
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
                  rx="11"
                  fill={isSelected ? palette.fill : "#141827"}
                  stroke={palette.stroke}
                  strokeWidth={isSelected ? 2.2 : 1.2}
                  strokeOpacity={isSelected ? 1 : 0.62}
                />

                {node.entrypoint && (
                  <circle cx={node.x + 14} cy={node.y + 22} r="4" fill={palette.dot} className="arch-node-pulse" />
                )}

                <text
                  x={node.x + (node.entrypoint ? 26 : 14)}
                  y={node.y + 26}
                  className="arch-node-title"
                  fill="#f8fafc"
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
                      className="arch-node-badge"
                      fill={palette.badgeText}
                    >
                      {node.badge}
                    </text>
                  </g>
                )}

                <text x={node.x + 14} y={node.y + 48} className="arch-node-sub" fill="#94a3b8">
                  {node.subtitle}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Node inspector panel */}
      {selectedNode && (
        <div className="arch-inspector-card">
          <div className="arch-inspector-head">
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span
                className="arch-inspector-dot"
                style={{ backgroundColor: TONE_COLORS[selectedNode.tone].dot }}
              />
              <h3 style={{ margin: 0, fontSize: 15 }}>{selectedNode.label}</h3>
              {selectedNode.badge && (
                <span className="badge badge-readonly" style={{ fontSize: 10 }}>
                  {selectedNode.badge}
                </span>
              )}
            </div>
            <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
              Нажмите на любой блок на схеме, чтобы изучить файлы и правила слоя
            </span>
          </div>

          <p style={{ margin: 0, fontSize: 13, color: "var(--text-primary)", lineHeight: 1.5 }}>
            {selectedNode.responsibility}
          </p>

          <div className="arch-inspector-grid">
            <div className="arch-inspector-box">
              <div className="arch-inspector-box-title">
                <FileCode2 size={13} color="#818cf8" />
                <span>Ключевые файлы (kebab-case)</span>
              </div>
              <div className="arch-file-list">
                {selectedNode.files.map((f) => (
                  <code key={f} className="arch-file-pill mono">
                    {f}
                  </code>
                ))}
              </div>
            </div>

            <div className="arch-inspector-box">
              <div className="arch-inspector-box-title">
                <ArrowRight size={13} color="#34d399" />
                <span>Разрешённые зависимости (вниз по графу)</span>
              </div>
              <div className="arch-file-list">
                {selectedNode.dependsOn.map((dep) => (
                  <span key={dep} className="arch-dep-pill mono">
                    → {dep}
                  </span>
                ))}
              </div>
              <div className="arch-rule-callout">
                <ShieldCheck size={14} color="#fbbf24" style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{selectedNode.rule}</span>
              </div>
            </div>
          </div>

          <div className="arch-invariants-strip">
            <span>
              <CheckCircle2 size={12} color="#34d399" /> 0 циклических зависимостей
            </span>
            <span>
              <CheckCircle2 size={12} color="#34d399" /> 100% kebab-case нейминг
            </span>
            <span>
              <CheckCircle2 size={12} color="#34d399" /> Однонаправленный поток (FSD + Layered Backend)
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
