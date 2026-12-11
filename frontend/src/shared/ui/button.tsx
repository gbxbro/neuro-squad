import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { ArrowRight } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../lib/cn";

const PRIMARY_SHADOW =
	"shadow-[0_14px_30px_-14px_rgba(17,21,31,0.55)] dark:shadow-[0_14px_30px_-14px_rgba(0,0,0,0.85)]";

export const buttonVariants = cva(
	"inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium transition-all duration-200 outline-none select-none disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:shrink-0 focus-visible:ring-2 focus-visible:ring-[var(--model-accent)]/45 focus-visible:ring-offset-0",
	{
		variants: {
			variant: {
				default: cn(
					"rounded-full bg-primary text-primary-foreground hover:-translate-y-px hover:bg-primary/88 active:translate-y-0 active:scale-[0.98]",
					PRIMARY_SHADOW,
				),
				glass: "rounded-full surface-pill text-foreground hover:bg-white/76 dark:hover:bg-white/[0.11] active:scale-[0.98]",
				/** Floating nav tile: frosted when idle, solid ink when active. */
				tab: cn(
					"rounded-[14px] surface-pill text-foreground/75 not-data-[active=true]:hover:bg-white/76 not-data-[active=true]:hover:text-foreground dark:not-data-[active=true]:hover:bg-white/[0.11]",
					"data-[active=true]:border-transparent data-[active=true]:bg-primary data-[active=true]:text-primary-foreground data-[active=true]:shadow-[0_14px_30px_-14px_rgba(17,21,31,0.55)] data-[active=true]:hover:bg-primary/92 dark:data-[active=true]:shadow-[0_14px_30px_-14px_rgba(0,0,0,0.85)]",
				),
				/** Compact chip inside glass panels (no extra blur pass). */
				pill: cn(
					"rounded-full surface-tile text-muted-foreground not-data-[active=true]:hover:bg-[var(--tile-bg-hover)] not-data-[active=true]:hover:text-foreground",
					"data-[active=true]:border-transparent data-[active=true]:bg-primary data-[active=true]:text-primary-foreground data-[active=true]:shadow-[0_12px_26px_-14px_rgba(17,21,31,0.5)] data-[active=true]:hover:bg-primary/92 dark:data-[active=true]:shadow-[0_12px_26px_-14px_rgba(0,0,0,0.8)]",
				),
				secondary: "rounded-full surface-field text-foreground hover:bg-[var(--field-bg-hover)]",
				outline:
					"rounded-full border border-foreground/15 bg-transparent text-foreground hover:bg-foreground/[0.04] dark:border-white/15 dark:hover:bg-white/[0.06]",
				ghost:
					"rounded-full bg-transparent text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground dark:hover:bg-white/[0.07]",
				destructive:
					"rounded-full border border-destructive/20 bg-destructive/12 text-destructive hover:bg-destructive/20 dark:border-red-400/20 dark:bg-destructive/18 dark:text-red-300",
				success:
					"rounded-full border border-emerald-500/25 bg-emerald-500/14 text-emerald-700 hover:bg-emerald-500/22 dark:border-emerald-400/25 dark:bg-emerald-500/18 dark:text-emerald-300",
			},
			size: {
				default: "h-9 px-4 py-2 text-[13px]",
				md: "h-10 px-4 py-2 text-[13px]",
				sm: "h-8 px-3.5 py-1.5 text-xs",
				xs: "h-7 px-2.5 py-1 text-[11px]",
				lg: "h-11 px-6 py-2.5 text-sm",
				icon: "h-9 w-9 p-0",
				"icon-sm": "h-8 w-8 p-0",
			},
		},
		defaultVariants: {
			variant: "default",
			size: "default",
		},
	},
);

export interface ButtonProps extends ComponentProps<"button">, VariantProps<typeof buttonVariants> {
	asChild?: boolean;
}

export function Button({ className, variant, size, asChild = false, type = "button", ...props }: ButtonProps) {
	const Comp = asChild ? Slot : "button";
	return (
		<Comp
			data-slot="button"
			type={asChild ? undefined : type}
			className={cn(buttonVariants({ variant, size }), className)}
			{...props}
		/>
	);
}

const CTA_SIZES = {
	sm: "h-8 px-4 text-xs [&_svg]:size-3.5",
	default: "h-10 px-5 text-[13px] [&_svg]:size-4",
	lg: "h-12 px-6 text-sm [&_svg]:size-[18px]",
} as const;

export interface CtaButtonProps extends ComponentProps<"button"> {
	/** Leading icon inside the single unified pill button (defaults to a trailing arrow). */
	icon?: ReactNode;
	size?: keyof typeof CTA_SIZES;
	/** Stretch the pill so the whole control fills its container. */
	block?: boolean;
}

/** Single unified primary CTA pill button with integrated icon. */
export function CtaButton({
	children,
	icon,
	size = "default",
	block = false,
	className,
	type = "button",
	...props
}: CtaButtonProps) {
	return (
		<button
			data-slot="cta-button"
			type={type}
			className={cn(
				"group/cta inline-flex items-center justify-center gap-2 rounded-full bg-primary font-medium whitespace-nowrap text-primary-foreground transition-all duration-200 outline-none select-none",
				"hover:-translate-y-px hover:bg-primary/90 active:translate-y-0 active:scale-[0.98]",
				"focus-visible:ring-2 focus-visible:ring-[var(--model-accent)]/50 disabled:pointer-events-none disabled:opacity-45 [&_svg]:shrink-0",
				PRIMARY_SHADOW,
				CTA_SIZES[size],
				block && "w-full",
				className,
			)}
			{...props}
		>
			{icon !== undefined && (
				<span aria-hidden="true" className="inline-flex shrink-0 items-center">
					{icon}
				</span>
			)}
			<span>{children}</span>
			{icon === undefined && (
				<span
					aria-hidden="true"
					className="inline-flex shrink-0 items-center transition-transform duration-200 group-hover/cta:translate-x-0.5"
				>
					<ArrowRight />
				</span>
			)}
		</button>
	);
}
