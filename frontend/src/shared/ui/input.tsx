import type { ComponentProps } from "react";
import { cn } from "../lib/cn";

export function Input({ className, type, ...props }: ComponentProps<"input">) {
  return (
    <input
      data-slot="input"
      type={type}
      className={cn(
        "flex h-9 w-full min-w-0 rounded-xl surface-glass px-3 py-1.5 text-[13px] text-foreground transition-all duration-150 outline-none",
        "placeholder:text-muted-foreground/70",
        "focus-visible:border-[var(--model-accent)] focus-visible:ring-2 focus-visible:ring-[var(--model-accent)]/30",
        "disabled:cursor-not-allowed disabled:opacity-50",
        "file:border-0 file:bg-transparent file:text-xs file:font-medium file:text-foreground",
        className,
      )}
      {...props}
    />
  );
}
