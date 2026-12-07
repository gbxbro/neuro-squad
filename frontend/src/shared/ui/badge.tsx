import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "../lib/cn";

export const badgeVariants = cva(
  "inline-flex items-center gap-1.5 whitespace-nowrap font-medium transition-colors select-none [&_svg]:size-3 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "rounded-full bg-primary px-2.5 py-0.5 text-[11px] text-primary-foreground",
        secondary: "rounded-full bg-secondary px-2.5 py-0.5 text-[11px] text-secondary-foreground",
        outline: "rounded-full border border-border px-2.5 py-0.5 text-[11px] text-foreground",
        destructive:
          "rounded-full border border-destructive/30 bg-destructive/12 px-2.5 py-0.5 text-[11px] text-destructive dark:text-red-300",
        glass:
          "rounded-full surface-glass px-2.5 py-0.5 text-[11px] text-foreground",
        pixel:
          "rounded-md border border-border/80 bg-secondary/75 px-2 py-0.5 font-pixel text-[10px] tracking-[0.1em] text-foreground uppercase",
        status:
          "rounded-full border px-2.5 py-0.5 font-pixel text-[10px] tracking-[0.08em] uppercase",
      },
      tone: {
        neutral: "",
        accent:
          "border-[var(--model-accent)]/35 bg-[var(--model-accent)]/12 text-cyan-700 dark:text-[var(--model-accent)]",
        info:
          "border-sky-500/30 bg-sky-500/12 text-sky-700 dark:text-sky-300",
        success:
          "border-emerald-500/30 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
        warning:
          "border-amber-500/35 bg-amber-500/14 text-amber-700 dark:text-amber-300",
        danger:
          "border-destructive/35 bg-destructive/12 text-destructive dark:text-red-300",
      },
    },
    compoundVariants: [
      {
        variant: "status",
        tone: "neutral",
        className: "border-border bg-secondary/70 text-muted-foreground",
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

export function Badge({
  className,
  variant,
  tone,
  dot = false,
  pulsing = false,
  children,
  ...props
}: BadgeProps) {
  const showDot = dot || pulsing;
  return (
    <span
      data-slot="badge"
      className={cn(badgeVariants({ variant, tone }), className)}
      {...props}
    >
      {showDot && (
        <span className="relative flex h-1.5 w-1.5 shrink-0">
          {pulsing && (
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-65" />
          )}
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-current" />
        </span>
      )}
      {children}
    </span>
  );
}
