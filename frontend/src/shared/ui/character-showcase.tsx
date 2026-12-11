import type { ReasoningEffort } from "../api/contracts";
import { TIER_STYLES } from "../lib/character-roster";
import { cn } from "../lib/cn";
import { getEffortGlow, normalizeTemperature } from "../lib/effort-neon";
import { getModelDisplayName, type ModelOption, resolveModelPower } from "../lib/model-options";
import { CharacterStage } from "./character-stage";
import { PixelMeter } from "./pixel-meter";

export interface CharacterShowcaseProps {
	model: ModelOption | null;
	/** Reasoning effort → neon platform color (max = intense red). */
	effort?: ReasoningEffort;
	/** Sampling temperature (0.0 – 2.0) → neon glow spread & blur. */
	temperature?: number;
	/** Role badge (Latin, e.g. "PLANNER") shown in the HUD. */
	roleTag?: string;
	className?: string;
}

/** Side showroom stage: the focused squad member on its neon underglow strip + frosted spec card. */
export function CharacterShowcase({
	model,
	effort = "medium",
	temperature = 0.7,
	roleTag,
	className,
}: CharacterShowcaseProps) {
	const glow = getEffortGlow(effort);
	const safeTemp = normalizeTemperature(temperature);
	const power = model ? resolveModelPower(model) : null;

	return (
		<aside
			aria-hidden="true"
			data-slot="character-showcase"
			className={cn(
				"pointer-events-none relative flex h-[86vh] max-h-[880px] min-h-[600px] w-[420px] shrink-0 flex-col select-none xl:w-[480px] 2xl:w-[540px]",
				className,
			)}
		>
			<div className="relative z-10 flex items-center justify-between gap-2 px-2 pt-1">
				<div className="flex items-center gap-2">
					{roleTag && (
						<span className="rounded-full bg-primary px-3 py-1 font-pixel text-[10px] tracking-[0.12em] text-primary-foreground uppercase">
							{roleTag}
						</span>
					)}
					{power && (
						<span
							className="rounded-full px-3 py-1 font-pixel text-[10.5px] tracking-[0.12em] text-white uppercase"
							style={{
								backgroundColor: TIER_STYLES[power.tier].hex,
								boxShadow: `0 0 12px rgba(${TIER_STYLES[power.tier].rgb}, 0.35)`,
							}}
						>
							{TIER_STYLES[power.tier].label}
						</span>
					)}
				</div>
				{model?.stats?.context && (
					<span className="rounded-full surface-pill px-3 py-1 font-mono text-[10.5px] text-muted-foreground tabular-nums">
						ctx {model.stats.context}
					</span>
				)}
			</div>

			<div className="relative min-h-0 flex-1">
				<CharacterStage model={model} effort={effort} temperature={safeTemp} size="showcase" />
			</div>

			{model && power && (
				<div className="relative z-10 mx-2 mt-1 flex flex-col gap-3 rounded-[24px] surface-glass p-4">
					<div className="flex items-start justify-between gap-3">
						<div className="min-w-0">
							<div className="truncate font-pixel text-[17px] leading-snug tracking-[0.02em] text-foreground uppercase">
								{getModelDisplayName(model)}
							</div>
							<div className="truncate text-[11.5px] text-muted-foreground">{model.role}</div>
						</div>
						<div className="flex shrink-0 flex-col items-end leading-none">
							<span className="font-pixel text-[20px] tracking-tight text-foreground tabular-nums">{power.power}</span>
							<span className="pt-1 font-pixel text-[9px] tracking-[0.14em] text-muted-foreground uppercase">PWR</span>
						</div>
					</div>

					{model.stats && (
						<div className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-hairline pt-3">
							<PixelMeter label="LOGIC" value={model.stats.reasoning} accentColor={glow.hex} className="justify-between" />
							<PixelMeter label="SPEED" value={model.stats.speed} accentColor={glow.hex} className="justify-between" />
							<div className="flex items-center justify-between font-pixel text-[9.5px] tracking-[0.1em] uppercase">
								<span className="text-muted-foreground">EFF</span>
								<span style={{ color: glow.hex, textShadow: `0 0 8px rgba(${glow.rgb}, 0.3)` }}>{glow.label}</span>
							</div>
							<div className="flex items-center justify-between font-pixel text-[9.5px] tracking-[0.1em] uppercase">
								<span className="text-muted-foreground">TEMP</span>
								<span className="font-mono text-[11px] font-semibold text-foreground tabular-nums">{safeTemp.toFixed(1)}</span>
							</div>
						</div>
					)}
				</div>
			)}
		</aside>
	);
}
