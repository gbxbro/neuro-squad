import type { ComponentProps } from "react";
import { cn } from "../lib/cn";
import { FIELD_BASE_CLASS } from "./input";

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
	return (
		<textarea
			data-slot="textarea"
			className={cn(
				FIELD_BASE_CLASS,
				"flex min-h-[96px] w-full rounded-[22px] px-4 py-3 text-[13px] leading-relaxed",
				className,
			)}
			{...props}
		/>
	);
}
