import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "../lib/cn";

export const badgeVariants = cva(
	"inline-flex items-center gap-1.5 whitespace-nowrap font-medium transition-colors select-none [&_svg]:size-3 [&_svg]:shrink-0",
	{
		variants: {
			variant: {
				default: "rounded-full bg-primary px-2.5 py-0.5 text-[11px] text-primary-foreground",
				secondary:
					"rounded-full bg-foreground/[0.06] dark:bg-white/[0.08] px-2.5 py-0.5 text-[11px] text-secondary-foreground",
				outline: "rounded-full border border-border/75 px-2.5 py-0.5 text-[11px] text-foreground",
				destructive: "rounded-full bg-destructive/12 px-2.5 py-0.5 text-[11px] text-destructive dark:text-red-300",
				glass: "rounded-full surface-pill px-2.5 py-0.5 text-[11px] text-foreground",
				pixel: "rounded-full surface-tile px-2.5 py-0.5 font-pixel text-[9px] tracking-[0.1em] text-foreground uppercase",
				status: "rounded-full px-2.5 py-0.5 font-sans text-[11px] font-medium",
			},
			tone: {
				neutral: "",
				accent:
					"border border-cyan-500/35 bg-cyan-500/18 text-cyan-800 dark:border-[#5ce6f5]/40 dark:bg-[#5ce6f5]/18 dark:text-[#7ef0ff]",
				info: "bg-sky-500/12 text-sky-700 dark:text-sky-300",
				success: "bg-emerald-500/14 text-emerald-700 dark:text-emerald-300",
				warning:
					"border border-amber-500/35 bg-amber-500/18 text-amber-800 dark:border-amber-400/40 dark:bg-amber-400/18 dark:text-amber-300",
				danger: "bg-destructive/12 text-destructive dark:text-red-300",
			},
		},
		compoundVariants: [
			{
				variant: "status",
				tone: "neutral",
				className: "bg-foreground/[0.06] text-muted-foreground dark:bg-white/[0.08]",
			},
		],
		defaultVariants: {
			variant: "default",
			tone: "neutral",
		},
	},
);

export interface BadgeProps extends ComponentProps<"span">, VariantProps<typeof badgeVariants> {
	dot?: boolean;
	pulsing?: boolean;
}

export function Badge({ className, variant, tone, dot = false, pulsing = false, children, ...props }: BadgeProps) {
	const showDot = dot || pulsing;
	return (
		<span data-slot="badge" className={cn(badgeVariants({ variant, tone }), className)} {...props}>
			{showDot && (
				<span className={cn("relative flex shrink-0", pulsing ? "size-2" : "size-1.5")}>
					{pulsing && (
						<span className="absolute inset-0 inline-flex size-full animate-live-beacon rounded-full bg-current" />
					)}
					<span
						className={cn(
							"relative inline-flex rounded-full bg-current",
							pulsing ? "size-2 animate-live-dot-breathe shadow-[0_0_10px_currentColor]" : "size-1.5",
						)}
					/>
				</span>
			)}
			{children}
		</span>
	);
}
