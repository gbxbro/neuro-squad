import { AlertTriangle } from "lucide-react";
import type { ComponentProps } from "react";
import type { ReasoningEffort } from "../../shared/api/contracts";
import { TIER_STYLES } from "../../shared/lib/character-roster";
import { cn } from "../../shared/lib/cn";
import { getEffortGlow, temperatureSpread } from "../../shared/lib/effort-neon";
import { getModelDisplayName, type ModelOption, resolveModelPower } from "../../shared/lib/model-options";
import { CharacterArt } from "../../shared/ui";

export interface SquadSlotProps extends ComponentProps<"button"> {
	/** Role tag (Latin, e.g. "Planner"). */
	roleLabel: string;
	model: ModelOption | null;
	effort: ReasoningEffort;
	temperature: number;
	/** Currently shown on the side showroom stage. */
	focused?: boolean;
	/** Role is not part of the selected mode. */
	dimmed?: boolean;
	missingProvider?: boolean;
}

/** Party slot card: the character drafted for one pipeline role, lit by its effort neon. */
export function SquadSlot({
	roleLabel,
	model,
	effort,
	temperature,
	focused = false,
	dimmed = false,
	missingProvider = false,
	className,
	style,
	...props
}: SquadSlotProps) {
	const glow = getEffortGlow(effort);
	const spread = temperatureSpread(temperature);
	const boost = spread * spread;
	const power = model ? resolveModelPower(model) : null;

	return (
		<button
			type="button"
			data-slot="squad-slot"
			data-focused={focused}
			className={cn(
				"group/slot relative flex min-w-0 flex-col overflow-hidden rounded-[24px] surface-tile text-left transition-all duration-200 outline-none",
				"hover:-translate-y-0.5 hover:bg-[var(--tile-bg-hover)] focus-visible:ring-2 focus-visible:ring-[var(--model-accent)]/55",
				dimmed && "opacity-55 hover:opacity-90",
				className,
			)}
			style={{
				...(focused
					? {
							boxShadow: `0 0 0 2px ${glow.hex}, 0 14px ${Math.round(28 + spread * 14)}px -16px rgba(${glow.rgb}, ${(0.5 + boost * 0.32).toFixed(2)})`,
						}
					: {}),
				...style,
			}}
			{...props}
		>
			<span className="relative block h-[166px] overflow-hidden">
				{model ? (
					<CharacterArt
						src={model.characterImage}
						alt=""
						variant="portrait"
						className="h-full w-full transition-transform duration-300 group-hover/slot:scale-105"
					/>
				) : (
					<span className="flex h-full w-full items-center justify-center font-pixel text-4xl text-muted-foreground">?</span>
				)}

				<span className="absolute inset-x-2.5 top-2.5 flex items-center justify-between gap-1.5">
					<span className="truncate rounded-full border border-hairline bg-background/85 px-2.5 py-1 font-pixel text-[9.5px] leading-none tracking-[0.1em] text-foreground uppercase backdrop-blur-sm">
						{roleLabel}
					</span>
					{power && (
						<span
							className="shrink-0 rounded-lg px-2 py-1 font-pixel text-[10px] leading-none tracking-[0.06em] text-white uppercase shadow-[0_2px_10px_rgba(0,0,0,0.3)]"
							style={{ backgroundColor: TIER_STYLES[power.tier].hex }}
						>
							{TIER_STYLES[power.tier].label}
						</span>
					)}
				</span>

				{missingProvider && (
					<span
						title="Провайдер не подключён"
						className="absolute top-10 right-2.5 flex size-6 items-center justify-center rounded-full bg-amber-500 text-white shadow-[0_2px_8px_rgba(245,158,11,0.4)]"
					>
						<AlertTriangle className="size-3.5" />
					</span>
				)}

				{/* Upward neon wash that grows stronger with temperature */}
				<span
					aria-hidden="true"
					className="pointer-events-none absolute inset-x-0 bottom-0 transition-all duration-300"
					style={{
						height: `${Math.round(22 + spread * 34 + boost * 24)}px`,
						background: `radial-gradient(ellipse 85% 100% at 50% 100%, rgba(${glow.rgb}, ${(0.14 + spread * 0.28 + boost * 0.24).toFixed(2)}), transparent 76%)`,
					}}
				/>

				{/* Neon underglow strip: color = effort, intensity & bloom = temperature */}
				<span
					aria-hidden="true"
					className="absolute inset-x-2.5 bottom-0 rounded-full transition-all duration-300"
					style={{
						height: `${Math.round(2 + spread * 3.5 + boost * 1.5)}px`,
						background: `linear-gradient(90deg, transparent, ${glow.hex} 16%, #ffffff 50%, ${glow.hex} 84%, transparent)`,
						boxShadow: `0 0 ${Math.round(7 + spread * 14 + boost * 12)}px rgba(${glow.rgb}, ${(0.6 + spread * 0.35).toFixed(2)}), 0 0 ${Math.round(16 + spread * 26 + boost * 22)}px rgba(${glow.rgb}, ${(0.28 + spread * 0.34 + boost * 0.22).toFixed(2)})`,
					}}
				/>
			</span>

			<span className="flex min-w-0 flex-col gap-1.5 px-3.5 pt-3 pb-3.5">
				<span className="line-clamp-2 min-h-[2.6em] font-pixel text-[12px] leading-[1.3] tracking-[0.02em] text-foreground uppercase">
					{model ? getModelDisplayName(model) : "Не выбран"}
				</span>
				<span className="flex items-center justify-between gap-1 font-pixel text-[10px] tracking-[0.06em] uppercase">
					<span style={{ color: glow.hex }}>{glow.label}</span>
					<span className="text-muted-foreground">T {temperature.toFixed(1)}</span>
					{power && <span className="text-muted-foreground">{power.power}</span>}
				</span>
			</span>
		</button>
	);
}
