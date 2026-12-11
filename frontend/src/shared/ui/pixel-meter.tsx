import type { ComponentProps } from "react";
import { cn } from "../lib/cn";

export interface PixelMeterProps extends ComponentProps<"div"> {
	value: number;
	max?: number;
	label?: string;
	showValue?: boolean;
	/** Neon fill color (hex). Defaults to the interactive accent. */
	accentColor?: string;
	/** `sm` — compact HUD dots, `md` — wide power bar segments. */
	size?: "sm" | "md";
	/** Adds a neon halo to filled segments. */
	glow?: boolean;
}

export function PixelMeter({
	value,
	max = 10,
	label,
	showValue = false,
	accentColor,
	size = "sm",
	glow = true,
	className,
	...props
}: PixelMeterProps) {
	const safeMax = Math.max(1, Math.floor(max));
	const clamped = Math.max(0, Math.min(safeMax, Math.round(value)));
	const color = accentColor ?? "var(--model-accent)";

	return (
		<div
			data-slot="pixel-meter"
			role="meter"
			aria-label={label}
			aria-valuemin={0}
			aria-valuemax={safeMax}
			aria-valuenow={clamped}
			className={cn("inline-flex items-center gap-2", className)}
			{...props}
		>
			{label && (
				<span className="font-pixel text-[10px] tracking-[0.1em] text-muted-foreground uppercase select-none">
					{label}
				</span>
			)}
			<div className={cn("inline-flex items-center", size === "md" ? "flex-1 gap-1" : "gap-[3px]")} aria-hidden="true">
				{Array.from({ length: safeMax }, (_, index) => {
					const filled = index < clamped;
					return (
						<span
							key={index}
							className={cn(
								"transition-all duration-300",
								size === "md" ? "h-2 min-w-1.5 flex-1 rounded-full" : "h-1.5 w-1.5 rounded-[2px]",
								!filled && "bg-foreground/[0.09] dark:bg-white/[0.1]",
							)}
							style={
								filled
									? {
											backgroundColor: color,
											boxShadow: glow ? `0 0 ${size === "md" ? 5 : 3}px ${color}` : undefined,
										}
									: undefined
							}
						/>
					);
				})}
			</div>
			{showValue && (
				<span className="font-mono text-[11px] text-muted-foreground tabular-nums">
					{clamped}/{safeMax}
				</span>
			)}
		</div>
	);
}
