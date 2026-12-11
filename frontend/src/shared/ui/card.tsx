import type { ComponentProps } from "react";
import { cn } from "../lib/cn";

export interface CardProps extends ComponentProps<"div"> {
	glass?: boolean;
	techCode?: string;
	crosshairs?: boolean;
}

const CROSSHAIR_POSITIONS = ["top-3 left-3.5", "top-3 right-3.5", "bottom-3 left-3.5", "right-3.5 bottom-3"] as const;

export function Card({ className, glass = true, techCode, crosshairs = false, children, ...props }: CardProps) {
	return (
		<div
			data-slot="card"
			className={cn(
				"relative rounded-[26px] text-card-foreground transition-colors",
				glass
					? "surface-glass"
					: "bg-card shadow-[0_18px_42px_-24px_rgba(17,21,31,0.16)] dark:shadow-[0_22px_50px_-22px_rgba(0,0,0,0.72)]",
				className,
			)}
			{...props}
		>
			{crosshairs &&
				CROSSHAIR_POSITIONS.map((position) => (
					<span
						key={position}
						aria-hidden="true"
						className={cn(
							"pointer-events-none absolute font-mono text-[10px] leading-none text-muted-foreground/35 select-none",
							position,
						)}
					>
						+
					</span>
				))}

			{techCode && (
				<div
					aria-hidden="true"
					className={cn(
						"pointer-events-none absolute top-4 right-5 flex items-center gap-1.5 font-pixel text-[9px] tracking-[0.12em] text-muted-foreground/70 uppercase select-none",
						crosshairs && "right-8",
					)}
				>
					<span className="h-1.5 w-1.5 rounded-full bg-signal shadow-[0_0_8px_var(--signal-glow)]" />
					<span>{techCode}</span>
				</div>
			)}

			{children}
		</div>
	);
}

export function BentoCard({ glass = true, ...props }: CardProps) {
	return <Card data-slot="bento-card" glass={glass} {...props} />;
}

export function CardHeader({ className, ...props }: ComponentProps<"div">) {
	return <div data-slot="card-header" className={cn("flex flex-col gap-1.5 p-6 pb-3", className)} {...props} />;
}

export function CardTitle({ className, ...props }: ComponentProps<"div">) {
	return (
		<div
			data-slot="card-title"
			className={cn("text-[15px] leading-snug font-semibold tracking-tight text-foreground", className)}
			{...props}
		/>
	);
}

export function CardDescription({ className, ...props }: ComponentProps<"div">) {
	return (
		<div
			data-slot="card-description"
			className={cn("text-xs leading-relaxed text-muted-foreground", className)}
			{...props}
		/>
	);
}

export function CardAction({ className, ...props }: ComponentProps<"div">) {
	return <div data-slot="card-action" className={cn("flex items-center gap-2", className)} {...props} />;
}

export function CardContent({ className, ...props }: ComponentProps<"div">) {
	return <div data-slot="card-content" className={cn("p-6 pt-0", className)} {...props} />;
}

export function CardFooter({ className, ...props }: ComponentProps<"div">) {
	return (
		<div
			data-slot="card-footer"
			className={cn("flex items-center justify-between gap-2 p-6 pt-0", className)}
			{...props}
		/>
	);
}
