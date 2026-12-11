import type { LucideIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../lib/cn";

export interface StatTileProps extends Omit<ComponentProps<"div">, "children"> {
	label: ReactNode;
	value: ReactNode;
	unit?: ReactNode;
	icon?: LucideIcon;
	/** Neon tint for the icon bubble (hex). */
	accent?: string;
	/** Extra content under the value (meters, captions). */
	children?: ReactNode;
	/**
	 * - `default`: spec card — label + icon bubble on top, large value below
	 * - `compact`: horizontal pill matching standard 40px action buttons
	 */
	size?: "default" | "compact";
	/** `glass` floats on the backdrop, `tile` sits inside another glass panel. */
	surface?: "glass" | "tile";
}

export function StatTile({
	label,
	value,
	unit,
	icon: Icon,
	accent,
	children,
	size = "default",
	surface = "glass",
	className,
	...props
}: StatTileProps) {
	if (size === "compact") {
		const compactIconBubble = Icon ? (
			<span
				className="flex size-7 shrink-0 items-center justify-center rounded-full surface-field text-foreground transition-shadow duration-300"
				style={accent ? { boxShadow: `0 0 0 1px ${accent}33, 0 0 10px ${accent}33`, color: accent } : undefined}
			>
				<Icon className="size-3.5" />
			</span>
		) : null;

		return (
			<div
				data-slot="stat-tile"
				className={cn(
					"flex h-10 min-w-0 items-center gap-2.5 rounded-full pr-3.5 pl-1.5",
					surface === "glass" ? "surface-glass" : "surface-tile",
					className,
				)}
				{...props}
			>
				{compactIconBubble}
				<div className="flex min-w-0 flex-col leading-[1.15]">
					<span className="truncate text-[10px] font-medium text-muted-foreground">{label}</span>
					<span className="truncate text-[12px] font-semibold text-foreground tabular-nums">
						{value}
						{unit && <span className="ml-1 text-[10.5px] font-medium text-muted-foreground">{unit}</span>}
					</span>
				</div>
				{children}
			</div>
		);
	}

	const iconBubble = Icon ? (
		<span
			className="flex size-9 shrink-0 items-center justify-center rounded-full surface-field text-foreground transition-shadow duration-300"
			style={accent ? { boxShadow: `0 0 0 1px ${accent}33, 0 0 10px ${accent}33`, color: accent } : undefined}
		>
			<Icon className="size-4" />
		</span>
	) : null;

	return (
		<div
			data-slot="stat-tile"
			className={cn(
				"flex min-w-0 flex-col gap-2 rounded-[22px] p-4",
				surface === "glass" ? "surface-glass" : "surface-tile",
				className,
			)}
			{...props}
		>
			<div className="flex items-start justify-between gap-3">
				<span className="pt-0.5 text-[12px] font-medium text-muted-foreground">{label}</span>
				{iconBubble}
			</div>
			<div className="flex items-baseline gap-1.5 leading-none">
				<span className="text-[28px] font-medium tracking-tight text-foreground tabular-nums">{value}</span>
				{unit && <span className="text-[13px] font-medium text-muted-foreground">{unit}</span>}
			</div>
			{children}
		</div>
	);
}
