import { Cpu } from "lucide-react";
import type { ReasoningEffort } from "../api/contracts";
import { cn } from "../lib/cn";
import { getEffortGlow, temperatureSpread } from "../lib/effort-neon";
import { getModelDisplayName, type ModelOption } from "../lib/model-options";
import { CharacterArt } from "./character-art";
import { NeonUnderglow } from "./neon-underglow";

/** Hotspot anchor in % of the stage box (approximate head / core / hand of a standing character). */
export interface StageHotspot {
	x: number;
	y: number;
}

export const DEFAULT_STAGE_HOTSPOTS: readonly StageHotspot[] = [
	{ x: 51, y: 17 },
	{ x: 47, y: 41 },
	{ x: 59, y: 57 },
];

export interface StageCallout {
	title: string;
	text: string;
}

export interface CharacterStageProps {
	/** `null` renders the "auto" mystery slot (model chosen by agent file). */
	model: ModelOption | null;
	effort: ReasoningEffort;
	temperature: number;
	/** `hero` — full character select screen; `showcase` — side stage next to a modal. */
	size?: "hero" | "showcase";
	hotspots?: readonly StageHotspot[] | false;
	callout?: StageCallout | null;
	/** Triggers the lock-in flash. */
	lockedIn?: boolean;
	mysteryLabel?: string;
	className?: string;
}

/** Height of the underglow box; its vertical center is the floor line the character stands on. */
const UNDERGLOW_BOX_PX = 40;

export function CharacterStage({
	model,
	effort,
	temperature,
	size = "hero",
	hotspots = DEFAULT_STAGE_HOTSPOTS,
	callout = null,
	lockedIn = false,
	mysteryLabel = "Авто",
	className,
}: CharacterStageProps) {
	const glow = getEffortGlow(effort);
	const spread = temperatureSpread(temperature);
	const isHero = size === "hero";
	const stripBottom = isHero ? "4%" : "2.5%";
	const feetLine = `calc(${stripBottom} + ${UNDERGLOW_BOX_PX / 2}px)`;
	// Tube length tracks the character's footprint: bounded by the stage width and proportional to its height.
	const stripWidth = isHero ? "min(80cqw, 52cqh)" : "min(86cqw, 62cqh)";
	const firstHotspot = hotspots ? (hotspots[1] ?? hotspots[0]) : undefined;

	return (
		<div
			data-slot="character-stage"
			className={cn("pointer-events-none relative isolate h-full w-full select-none [container-type:size]", className)}
		>
			<NeonUnderglow
				rgb={glow.rgb}
				spread={spread}
				baseWidth={stripWidth}
				className="absolute inset-x-0 z-[1]"
				style={{ bottom: stripBottom, height: UNDERGLOW_BOX_PX }}
			/>

			{/* Transparent 2D character cutout planted directly on the neon line */}
			<div className="absolute inset-x-0 top-[2%] z-[2] flex items-end justify-center px-3" style={{ bottom: feetLine }}>
				{model ? (
					<div
						key={model.id}
						className="flex h-full max-w-full items-end justify-center animate-in fade-in-0 slide-in-from-bottom-2 duration-300"
					>
						<CharacterArt
							src={model.characterImage}
							alt={getModelDisplayName(model)}
							variant="full"
							glowRgb={glow.rgb}
							glowIntensity={spread}
							className={cn("h-full w-auto max-w-full origin-bottom", isHero && "motion-safe:animate-idle-breathe")}
						/>
					</div>
				) : (
					<div className="mb-[10%] flex flex-col items-center gap-3 animate-in fade-in-0 zoom-in-95 duration-300">
						<div
							className="flex aspect-square w-[min(46%,220px)] items-center justify-center rounded-full surface-glass font-pixel text-[clamp(48px,7vw,96px)] leading-none text-foreground"
							style={{
								boxShadow: `0 0 ${Math.round(28 + spread * 34)}px rgba(${glow.rgb}, ${(0.22 + spread * 0.36).toFixed(2)}), inset 0 0 ${Math.round(22 + spread * 20)}px rgba(${glow.rgb}, ${(0.12 + spread * 0.24).toFixed(2)})`,
							}}
						>
							?
						</div>
						<span className="font-pixel text-[11px] tracking-[0.2em] text-muted-foreground uppercase">{mysteryLabel}</span>
					</div>
				)}
			</div>

			{/* Luxon-style hotspots with a leader-line callout */}
			{model && hotspots && (
				<div aria-hidden="true" className="absolute inset-0 z-10">
					{callout && isHero && firstHotspot && (
						<svg
							className="absolute inset-0 h-full w-full overflow-visible max-xl:hidden"
							viewBox="0 0 100 100"
							preserveAspectRatio="none"
						>
							<polyline
								points={`35,27 40,27 ${firstHotspot.x},${firstHotspot.y}`}
								fill="none"
								stroke="currentColor"
								strokeWidth="1.25"
								vectorEffect="non-scaling-stroke"
								className="text-foreground/30"
							/>
						</svg>
					)}

					{hotspots.map((spot) => (
						<span
							key={`${spot.x}-${spot.y}`}
							className="absolute flex size-3.5 -translate-x-1/2 -translate-y-1/2 items-center justify-center"
							style={{ left: `${spot.x}%`, top: `${spot.y}%` }}
						>
							<span className="absolute inline-flex size-full animate-ping rounded-full bg-signal/45" />
							<span className="relative inline-flex size-2.5 rounded-full bg-signal shadow-[0_0_0_3px_rgba(255,255,255,0.92),0_2px_6px_rgba(15,23,42,0.2)] dark:shadow-[0_0_0_3px_rgba(18,20,24,0.88),0_2px_6px_rgba(0,0,0,0.45)]" />
						</span>
					))}

					{callout && isHero && (
						<div className="absolute top-[27%] right-[65%] flex w-[230px] -translate-y-1/2 items-start gap-3 rounded-[18px] surface-glass p-3 pr-4 max-xl:hidden">
							<span className="flex size-9 shrink-0 items-center justify-center rounded-full surface-tile text-foreground">
								<Cpu className="size-4" />
							</span>
							<span className="flex min-w-0 flex-col gap-0.5">
								<span className="text-[12px] font-semibold text-foreground">{callout.title}</span>
								<span className="text-[11px] leading-snug text-muted-foreground">{callout.text}</span>
							</span>
						</div>
					)}
				</div>
			)}

			{/* Lock-in flash */}
			{lockedIn && (
				<div aria-hidden="true" className="absolute inset-0 z-20 flex items-center justify-center">
					<div
						className="absolute inset-[12%] rounded-full motion-safe:animate-lock-flash"
						style={{
							background: `radial-gradient(closest-side, rgba(255,255,255,0.85), rgba(${glow.rgb}, 0.3) 45%, transparent 75%)`,
						}}
					/>
					<span
						className="relative rounded-full bg-primary px-5 py-2 font-pixel text-sm tracking-[0.24em] text-primary-foreground uppercase animate-in zoom-in-75 fade-in-0 duration-200"
						style={{ boxShadow: `0 0 22px rgba(${glow.rgb}, 0.4)` }}
					>
						Locked in
					</span>
				</div>
			)}
		</div>
	);
}
