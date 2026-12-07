import type { ComponentProps } from "react";
import { cn } from "../lib/cn";

export interface CardProps extends ComponentProps<"div"> {
  glass?: boolean;
  techCode?: string;
  crosshairs?: boolean;
}

export function Card({
  className,
  glass = true,
  techCode,
  crosshairs = false,
  children,
  ...props
}: CardProps) {
  return (
    <div
      data-slot="card"
      className={cn(
        "relative rounded-[20px] text-card-foreground transition-colors",
        glass
          ? "surface-glass shadow-[0_10px_30px_-18px_rgba(17,19,23,0.22)] dark:shadow-[0_14px_36px_-18px_rgba(0,0,0,0.65)]"
          : "bg-card border border-border",
        className,
      )}
      {...props}
    >
      {crosshairs && (
        <>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-2.5 left-3 select-none font-mono text-[10px] leading-none text-muted-foreground/45"
          >
            +
          </span>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-2.5 right-3 select-none font-mono text-[10px] leading-none text-muted-foreground/45"
          >
            +
          </span>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-2.5 left-3 select-none font-mono text-[10px] leading-none text-muted-foreground/45"
          >
            +
          </span>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-3 bottom-2.5 select-none font-mono text-[10px] leading-none text-muted-foreground/45"
          >
            +
          </span>
        </>
      )}

      {techCode && (
        <div
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute top-3.5 right-4 flex items-center gap-1.5 font-pixel text-[10px] tracking-[0.12em] text-muted-foreground/75 uppercase select-none",
            crosshairs && "right-7",
          )}
        >
          <span className="h-1.5 w-1.5 rounded-[1px] bg-[var(--model-accent)]" />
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
  return (
    <div
      data-slot="card-header"
      className={cn("flex flex-col gap-1.5 p-5 pb-3", className)}
      {...props}
    />
  );
}

export function CardTitle({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="card-title"
      className={cn("text-sm leading-snug font-semibold tracking-tight text-foreground", className)}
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
  return (
    <div
      data-slot="card-action"
      className={cn("flex items-center gap-2", className)}
      {...props}
    />
  );
}

export function CardContent({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="card-content" className={cn("p-5 pt-0", className)} {...props} />;
}

export function CardFooter({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="card-footer"
      className={cn("flex items-center justify-between gap-2 p-5 pt-0", className)}
      {...props}
    />
  );
}
