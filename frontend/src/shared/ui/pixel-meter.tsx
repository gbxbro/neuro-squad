import type { ComponentProps } from "react";
import { cn } from "../lib/cn";

export interface PixelMeterProps extends ComponentProps<"div"> {
  value: number;
  max?: number;
  label?: string;
  showValue?: boolean;
  accentColor?: string;
}

export function PixelMeter({
  value,
  max = 10,
  label,
  showValue = false,
  accentColor,
  className,
  ...props
}: PixelMeterProps) {
  const safeMax = Math.max(1, Math.floor(max));
  const clamped = Math.max(0, Math.min(safeMax, Math.round(value)));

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
      <div className="inline-flex items-center gap-[3px]" aria-hidden="true">
        {Array.from({ length: safeMax }, (_, index) => {
          const filled = index < clamped;
          return (
            <span
              key={index}
              className={cn(
                "h-1.5 w-1.5 rounded-[1px] transition-colors duration-150",
                !filled && "bg-muted",
              )}
              style={filled ? { backgroundColor: accentColor ?? "var(--model-accent)" } : undefined}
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
