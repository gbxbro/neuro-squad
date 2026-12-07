import type { ComponentProps } from "react";
import { cn } from "../lib/cn";

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex min-h-[84px] w-full rounded-xl surface-glass px-3 py-2.5 text-[13px] leading-relaxed text-foreground transition-all duration-150 outline-none",
        "placeholder:text-muted-foreground/70",
        "focus-visible:border-[var(--model-accent)] focus-visible:ring-2 focus-visible:ring-[var(--model-accent)]/30",
        "disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}
