import type { ComponentProps } from "react";
import { cn } from "../lib/cn";

/** Milky pill field that sits on frosted glass. */
export const FIELD_BASE_CLASS = cn(
	"surface-field text-foreground transition-all duration-150 outline-none",
	"placeholder:text-muted-foreground/70",
	"hover:bg-[var(--field-bg-hover)]",
	"focus-visible:bg-[var(--field-bg-hover)] focus-visible:border-[var(--model-accent)]/60 focus-visible:ring-[3px] focus-visible:ring-[var(--model-accent)]/18",
	"disabled:cursor-not-allowed disabled:opacity-50",
);

export function Input({ className, type, ...props }: ComponentProps<"input">) {
	return (
		<input
			data-slot="input"
			type={type}
			className={cn(
				FIELD_BASE_CLASS,
				"flex h-10 w-full min-w-0 rounded-full px-4 py-1.5 text-[13px]",
				"file:border-0 file:bg-transparent file:text-xs file:font-medium file:text-foreground",
				className,
			)}
			{...props}
		/>
	);
}
