import type { ReasoningEffort } from "../api/contracts";
import { cn } from "../lib/cn";
import { EFFORT_LEVELS, EFFORT_UNDERGLOW } from "../lib/effort-neon";

export interface EffortPickerProps {
	value: ReasoningEffort;
	onChange: (effort: ReasoningEffort) => void;
	disabled?: boolean;
	size?: "sm" | "default";
	ariaLabel?: string;
	className?: string;
}

/** Segmented neon switch: LOW / MED / HIGH / MAX, each segment lit in its underglow color. */
export function EffortPicker({
	value,
	onChange,
	disabled = false,
	size = "default",
	ariaLabel = "Reasoning effort",
	className,
}: EffortPickerProps) {
	return (
		<div
			role="radiogroup"
			aria-label={ariaLabel}
			data-slot="effort-picker"
			className={cn("grid grid-cols-4 gap-1 rounded-full surface-field p-1", className)}
		>
			{EFFORT_LEVELS.map((level) => {
				const glow = EFFORT_UNDERGLOW[level];
				const active = level === value;
				return (
					<button
						key={level}
						type="button"
						role="radio"
						aria-checked={active}
						disabled={disabled}
						onClick={() => onChange(level)}
						title={`${glow.label} · ${glow.name}`}
						className={cn(
							"inline-flex items-center justify-center gap-1.5 rounded-full font-pixel tracking-[0.08em] uppercase transition-all duration-200 outline-none",
							"focus-visible:ring-2 focus-visible:ring-[var(--model-accent)]/45 disabled:pointer-events-none disabled:opacity-50",
							size === "sm" ? "h-7 text-[8.5px]" : "h-8 text-[9.5px]",
							active ? "text-white" : "text-muted-foreground hover:bg-[var(--tile-bg-hover)] hover:text-foreground",
						)}
						style={
							active
								? { backgroundColor: glow.hex, boxShadow: `0 0 12px rgba(${glow.rgb}, 0.38), inset 0 1px 0 rgba(255,255,255,0.35)` }
								: undefined
						}
					>
						{!active && (
							<span
								aria-hidden="true"
								className="size-1.5 rounded-full"
								style={{ backgroundColor: glow.hex, boxShadow: `0 0 4px rgba(${glow.rgb}, 0.5)` }}
							/>
						)}
						{glow.label}
					</button>
				);
			})}
		</div>
	);
}
