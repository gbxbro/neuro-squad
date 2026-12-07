import type { ReactNode } from "react";
import { cn } from "../lib/cn";

export interface LogoPlaceholderProps {
  brandName?: string;
  subtitle?: string;
  logoSlot?: ReactNode;
  className?: string;
}

export function LogoPlaceholder({
  brandName = "ORCHESTRATOR",
  subtitle = "AI CORE // v0.1",
  logoSlot,
  className,
}: LogoPlaceholderProps) {
  return (
    <div data-slot="logo-placeholder" className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <div
        className={cn(
          "relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border/80 surface-glass",
          "text-foreground transition-colors",
        )}
      >
        {logoSlot ?? (
          <>
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              className="size-4 text-foreground/85"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                d="M10 3.5V16.5M3.5 10H16.5"
                stroke="currentColor"
                strokeWidth="1.2"
                strokeLinecap="square"
                opacity="0.35"
              />
              <rect x="7" y="7" width="2.5" height="2.5" fill="currentColor" />
              <rect x="10.5" y="10.5" width="2.5" height="2.5" fill="currentColor" />
              <rect x="10.5" y="7" width="2.5" height="2.5" fill="var(--model-accent)" />
            </svg>
            <span
              aria-hidden="true"
              className="absolute -top-0.5 -right-0.5 h-1.5 w-1.5 rounded-[1px] bg-[var(--model-accent)]"
            />
          </>
        )}
      </div>

      <div className="flex flex-col justify-center gap-0.5 leading-none">
        <span className="font-sans text-[13px] font-semibold tracking-tight text-foreground">{brandName}</span>
        <span className="font-pixel text-[10px] tracking-[0.12em] text-muted-foreground uppercase">{subtitle}</span>
      </div>
    </div>
  );
}
