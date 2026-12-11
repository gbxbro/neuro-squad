import { type CSSProperties, useReducer } from "react";
import { CHARACTER_PLACEHOLDER_IMAGE } from "../lib/assets";
import { cn } from "../lib/cn";

/** Art URLs that already failed to load — skip straight to the placeholder next time (no repeated 404s). */
const failedSources = new Set<string>();

export interface CharacterArtProps {
	src?: string;
	alt: string;
	fallbackSrc?: string;
	/**
	 * - `full`: full-body cutout standing on the showroom platform (bottom-anchored, contain)
	 * - `portrait`: roster / avatar crop (cover, focused on the head)
	 */
	variant?: "full" | "portrait";
	/** Effort neon rgb (`"r, g, b"`) for subtle rim/ambient drop-shadow on full-body cutouts. */
	glowRgb?: string;
	/** Temperature glow intensity (`0..1`) scaling the ambient rim drop-shadow. */
	glowIntensity?: number;
	className?: string;
	style?: CSSProperties;
	draggable?: boolean;
}

/**
 * Transparent PNG character cutout with graceful placeholder fallback and optional effort-neon rim shadow.
 */
export function CharacterArt({
	src,
	alt,
	fallbackSrc = CHARACTER_PLACEHOLDER_IMAGE,
	variant = "full",
	glowRgb,
	glowIntensity = 0.5,
	className,
	style,
	draggable = false,
}: CharacterArtProps) {
	const [, rerender] = useReducer((tick: number) => tick + 1, 0);
	const resolved = src && !failedSources.has(src) ? src : fallbackSrc;
	const isPlaceholder = resolved === fallbackSrc;

	const filter =
		variant === "full" && glowRgb
			? `drop-shadow(0 18px 24px rgba(15, 23, 42, 0.22)) drop-shadow(0 0 ${Math.round(14 + glowIntensity * 18)}px rgba(${glowRgb}, ${(0.18 + glowIntensity * 0.22).toFixed(2)}))`
			: undefined;

	return (
		<img
			key={resolved}
			src={resolved}
			alt={alt}
			draggable={draggable}
			data-placeholder={isPlaceholder ? "true" : undefined}
			onError={() => {
				if (resolved === fallbackSrc) return;
				failedSources.add(resolved);
				rerender();
			}}
			className={cn(
				"select-none",
				variant === "full" ? "object-contain object-bottom" : "object-cover [object-position:50%_4%]",
				className,
			)}
			style={filter ? { filter, ...style } : style}
		/>
	);
}
