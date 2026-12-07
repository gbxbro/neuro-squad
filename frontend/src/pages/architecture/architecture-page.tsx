import { Layers, Network, Server, ShieldCheck } from "lucide-react";
import { ArchitectureDiagram } from "../../widgets/architecture-diagram/architecture-diagram";

export function ArchitecturePage() {
  return (
    <div className="page-scroll">
      <div className="page-header">
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Network size={20} color="#818cf8" />
            <h1 style={{ margin: 0, fontSize: 20 }}>Интерактивная архитектура системы</h1>
          </div>
          <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 4 }}>
            Анимированные схемы потоков данных: разделение `frontend/` (FSD) и `backend/` (Layered Modular Monolith),
            SDLC-пайплайн и Dual-SSE + OAuth.
          </div>
        </div>
      </div>

      <div className="arch-entrypoints-grid">
        <div className="arch-mini-card">
          <div className="arch-mini-head">
            <Layers size={14} color="#818cf8" />
            <span>Точка входа Frontend (FSD)</span>
          </div>
          <code className="mono arch-mini-path">frontend/src/main.tsx</code>
          <p className="arch-mini-desc">
            Однонаправленно: <code>main → app → pages → widgets → features → shared</code>. Все хуки и state вынесены
            отдельно от JSX.
          </p>
        </div>

        <div className="arch-mini-card">
          <div className="arch-mini-head">
            <Server size={14} color="#34d399" />
            <span>Точка входа Backend (Layered)</span>
          </div>
          <code className="mono arch-mini-path">backend/src/index.ts</code>
          <p className="arch-mini-desc">
            Однонаправленно: <code>index → app → api → application → modules → domain/config</code>. Без перекрёстных
            импортов между модулями.
          </p>
        </div>

        <div className="arch-mini-card">
          <div className="arch-mini-head">
            <ShieldCheck size={14} color="#fbbf24" />
            <span>Контрактная граница (Zero Runtime Cross-Imports)</span>
          </div>
          <code className="mono arch-mini-path">frontend/src/shared/api/contracts.ts</code>
          <p className="arch-mini-desc">
            Единственный файл фронтенда, импортирующий типы из <code>backend/src/</code> — строго через{" "}
            <code>import type</code>.
          </p>
        </div>
      </div>

      <ArchitectureDiagram />
    </div>
  );
}
