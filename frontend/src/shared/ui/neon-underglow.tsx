import type { CSSProperties } from "react";
import { cn } from "../lib/cn";

export interface NeonUnderglowProps {
	/** Neon rgb triplet (effort color), e.g. "99, 102, 241". */
	rgb: string;
	/** 0 – 1: temperature spread (0 = laser-thin crisp tube, 1 = intense, wide, radiant underglow). */
	spread: number;
	/** CSS length of the tube at medium spread; temperature stretches it slightly. */
	baseWidth?: string;
	/** Gentle breathing of the floor light. */
	animated?: boolean;
	className?: string;
	style?: CSSProperties;
}

const CENTERED = "absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full";

/**
 * Flat neon tube under a 2D character (sports-car underglow): white-hot core, saturated halo,
 * floor pool, and atmospheric upward bloom that intensifies non-linearly at higher temperatures.
 * Color = reasoning effort, intensity/bloom = temperature.
 */
export function NeonUnderglow({
	rgb,
	spread,
	baseWidth = "100%",
	animated = true,
	className,
	style,
}: NeonUnderglowProps) {
	const s = Math.max(0, Math.min(1, spread));
	const boost = s * s;

	const tubeLength = 0.84 + s * 0.28;
	const coreHeight = 2 + s * 4 + boost * 1.5;
	const coreBlur = s * 1.35;

	const haloHeight = coreHeight + 5 + s * 12 + boost * 8;
	const haloBlur = 3 + s * 8 + boost * 5;
	const haloAlpha = Math.min(0.98, 0.56 + s * 0.28 + boost * 0.14);

	const spillLength = 1.06 + s * 0.42 + boost * 0.16;
	const spillHeight = 12 + s * 30 + boost * 24;
	const spillAlpha = Math.min(0.82, 0.18 + s * 0.34 + boost * 0.26);
	const spillBlur = 8 + s * 14 + boost * 8;

	const bloomLength = 1.15 + s * 0.6 + boost * 0.35;
	const bloomHeight = 22 + s * 46 + boost * 52;
	const bloomAlpha = Math.min(0.58, 0.08 + s * 0.24 + boost * 0.24);
	const bloomBlur = 16 + s * 22 + boost * 18;

	const coreShadowNear = Math.round(6 + s * 16 + boost * 14);
	const coreShadowFar = Math.round(14 + s * 34 + boost * 34);
	const coreShadowNearAlpha = Math.min(0.98, 0.45 + s * 0.35 + boost * 0.18).toFixed(2);
	const coreShadowFarAlpha = Math.min(0.82, 0.18 + s * 0.32 + boost * 0.28).toFixed(2);

	const fadeEnds = (alpha: number) =>
		`linear-gradient(90deg, transparent 0%, rgba(${rgb}, ${alpha.toFixed(2)}) 14%, rgba(${rgb}, ${alpha.toFixed(2)}) 86%, transparent 100%)`;

	return (
		<div aria-hidden="true" data-slot="neon-underglow" className={cn("pointer-events-none", className)} style={style}>
			{/* Wide atmospheric neon bloom (rises behind the feet and washes the stage at high temperatures) */}
			<div
				className={cn(CENTERED, animated && "motion-safe:animate-neon-breathe")}
				style={{
					width: `calc(${baseWidth} * ${bloomLength.toFixed(2)})`,
					height: bloomHeight,
					background: `radial-gradient(closest-side, rgba(${rgb}, ${bloomAlpha.toFixed(2)}) 0%, rgba(${rgb}, ${(bloomAlpha * 0.45).toFixed(2)}) 48%, transparent 100%)`,
					filter: `blur(${bloomBlur}px)`,
				}}
			/>
			{/* Rich floor light spill right around the neon strip */}
			<div
				className={cn(CENTERED, animated && "motion-safe:animate-neon-breathe")}
				style={{
					width: `calc(${baseWidth} * ${spillLength.toFixed(2)})`,
					height: spillHeight,
					background: `radial-gradient(closest-side, rgba(${rgb}, ${spillAlpha.toFixed(2)}) 0%, rgba(${rgb}, ${(spillAlpha * 0.35).toFixed(2)}) 58%, transparent 100%)`,
					filter: `blur(${spillBlur}px)`,
				}}
			/>
			{/* Colored halo hugging the tube (fades out toward the ends) */}
			<div
				className={CENTERED}
				style={{
					width: `calc(${baseWidth} * ${tubeLength.toFixed(2)})`,
					height: haloHeight,
					background: fadeEnds(haloAlpha),
					filter: `blur(${haloBlur}px)`,
				}}
			/>
			{/* Tube core: effort color at the ends, white-hot in the middle + radiant multi-stop shadow */}
			<div
				className={CENTERED}
				style={{
					width: `calc(${baseWidth} * ${tubeLength.toFixed(2)})`,
					height: coreHeight,
					background: `linear-gradient(90deg, transparent 0%, rgba(${rgb}, 0.94) 12%, rgba(255, 255, 255, 0.98) 50%, rgba(${rgb}, 0.94) 88%, transparent 100%)`,
					boxShadow: `0 0 ${coreShadowNear}px rgba(${rgb}, ${coreShadowNearAlpha}), 0 0 ${coreShadowFar}px rgba(${rgb}, ${coreShadowFarAlpha})`,
					filter: coreBlur > 0.15 ? `blur(${coreBlur.toFixed(2)}px)` : undefined,
				}}
			/>
		</div>
	);
}
