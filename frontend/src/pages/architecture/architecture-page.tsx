import { Layers, Network, Server, ShieldCheck } from "lucide-react";
import { BentoCard } from "../../shared/ui";
import { ArchitectureDiagram } from "../../widgets/architecture-diagram/architecture-diagram";

export function ArchitecturePage() {
	return (
		<div className="h-full overflow-y-auto px-4 pt-2 pb-8 sm:px-6">
			<div className="mx-auto flex w-full max-w-[1380px] flex-col gap-5">
				<div>
					<div className="flex items-center gap-2.5">
						<span className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--model-accent)]/30 bg-[var(--model-accent)]/12 text-cyan-700 dark:text-[var(--model-accent)]">
							<Network className="size-4" />
						</span>
						<h1 className="m-0 text-xl font-semibold tracking-tight text-foreground">Интерактивная архитектура системы</h1>
					</div>
					<p className="mt-1.5 mb-0 text-xs leading-relaxed text-muted-foreground">
						Анимированные схемы потоков данных: разделение{" "}
						<code className="rounded bg-secondary/80 px-1.5 py-0.5 font-mono text-[11px] text-foreground">frontend/</code>{" "}
						(FSD) и{" "}
						<code className="rounded bg-secondary/80 px-1.5 py-0.5 font-mono text-[11px] text-foreground">backend/</code>{" "}
						(Layered Modular Monolith), SDLC-пайплайн и Dual-SSE + OAuth.
					</p>
				</div>

				<div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
					<BentoCard techCode="FE // 01" className="flex flex-col gap-2.5 p-4">
						<div className="flex items-center gap-2 pr-16 text-xs font-semibold text-foreground">
							<Layers className="size-4 shrink-0 text-cyan-600 dark:text-[var(--model-accent)]" />
							<span>Точка входа Frontend (FSD)</span>
						</div>
						<code className="w-fit rounded-lg border border-[var(--model-accent)]/30 bg-[var(--model-accent)]/10 px-2.5 py-1 font-mono text-[11.5px] font-medium text-cyan-800 dark:text-[var(--model-accent)]">
							frontend/src/main.tsx
						</code>
						<p className="m-0 text-xs leading-relaxed text-muted-foreground">
							Однонаправленно:{" "}
							<code className="rounded bg-secondary/75 px-1 py-0.5 font-mono text-[11px] text-foreground">
								main → app → pages → widgets → features → shared
							</code>
							. Все хуки и state вынесены отдельно от JSX.
						</p>
					</BentoCard>

					<BentoCard techCode="BE // 02" className="flex flex-col gap-2.5 p-4">
						<div className="flex items-center gap-2 pr-16 text-xs font-semibold text-foreground">
							<Server className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
							<span>Точка входа Backend (Layered)</span>
						</div>
						<code className="w-fit rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-[11.5px] font-medium text-emerald-800 dark:text-emerald-300">
							backend/src/index.ts
						</code>
						<p className="m-0 text-xs leading-relaxed text-muted-foreground">
							Однонаправленно:{" "}
							<code className="rounded bg-secondary/75 px-1 py-0.5 font-mono text-[11px] text-foreground">
								index → app → api → application → modules → domain/config
							</code>
							. Без перекрёстных импортов между модулями.
						</p>
					</BentoCard>

					<BentoCard techCode="CONTRACT // 03" className="flex flex-col gap-2.5 p-4">
						<div className="flex items-center gap-2 pr-20 text-xs font-semibold text-foreground">
							<ShieldCheck className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
							<span>Контрактная граница (Zero Runtime Cross-Imports)</span>
						</div>
						<code className="w-fit rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 font-mono text-[11.5px] font-medium text-amber-800 dark:text-amber-300">
							frontend/src/shared/api/contracts.ts
						</code>
						<p className="m-0 text-xs leading-relaxed text-muted-foreground">
							Единственный файл фронтенда, импортирующий типы из{" "}
							<code className="rounded bg-secondary/75 px-1 py-0.5 font-mono text-[11px] text-foreground">backend/src/</code> —
							строго через{" "}
							<code className="rounded bg-secondary/75 px-1 py-0.5 font-mono text-[11px] text-foreground">import type</code>.
						</p>
					</BentoCard>
				</div>

				<ArchitectureDiagram />
			</div>
		</div>
	);
}
