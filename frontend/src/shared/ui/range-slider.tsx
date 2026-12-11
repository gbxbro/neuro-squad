import type { ComponentProps } from "react";
import { cn } from "../lib/cn";

export interface RangeSliderProps extends Omit<ComponentProps<"input">, "type" | "value" | "onChange" | "min" | "max"> {
	value: number;
	min?: number;
	max?: number;
	step?: number;
	onValueChange: (value: number) => void;
	/** Filled track color (hex / css color). */
	color?: string;
}

/** Glass range slider: milky track, neon fill, white puck. */
export function RangeSlider({
	value,
	min = 0,
	max = 1,
	step = 0.1,
	onValueChange,
	color = "var(--model-accent)",
	className,
	style,
	...props
}: RangeSliderProps) {
	const span = max - min || 1;
	const pct = Math.max(0, Math.min(100, ((value - min) / span) * 100));

	return (
		<input
			data-slot="range-slider"
			type="range"
			min={min}
			max={max}
			step={step}
			value={value}
			onChange={(e) => onValueChange(Number(e.target.value))}
			className={cn(
				"h-1.5 w-full cursor-pointer appearance-none rounded-full outline-none disabled:cursor-not-allowed disabled:opacity-50",
				"focus-visible:ring-[3px] focus-visible:ring-[var(--model-accent)]/25",
				"[&::-webkit-slider-thumb]:size-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-0 [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-[0_0_0_1px_rgba(15,23,42,0.08),0_4px_12px_rgba(15,23,42,0.25)] [&::-webkit-slider-thumb]:transition-transform [&::-webkit-slider-thumb]:hover:scale-110",
				"[&::-moz-range-thumb]:size-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:shadow-[0_0_0_1px_rgba(15,23,42,0.08),0_4px_12px_rgba(15,23,42,0.25)]",
				className,
			)}
			style={{
				background: `linear-gradient(90deg, ${color} 0%, ${color} ${pct}%, var(--field-bg) ${pct}%, var(--field-bg) 100%)`,
				boxShadow: "inset 0 0 0 1px var(--field-border)",
				...style,
			}}
			{...props}
		/>
	);
}
