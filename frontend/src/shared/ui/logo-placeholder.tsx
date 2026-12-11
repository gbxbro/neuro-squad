import type { ReactNode } from "react";
import { cn } from "../lib/cn";

export interface LogoPlaceholderProps {
	brandName?: string;
	subtitle?: string;
	logoSlot?: ReactNode;
	className?: string;
}

export function LogoPlaceholder({
	brandName = "Orchestrator",
	subtitle = "Neural Squad Studio",
	logoSlot,
	className,
}: LogoPlaceholderProps) {
	return (
		<div data-slot="logo-placeholder" className={cn("inline-flex items-center gap-3 select-none", className)}>
			<div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-[13px] bg-primary text-primary-foreground shadow-[0_12px_26px_-12px_rgba(17,21,31,0.6)] dark:shadow-[0_12px_26px_-12px_rgba(0,0,0,0.85)]">
				{logoSlot ?? (
					<svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" xmlns="http://www.w3.org/2000/svg">
						<path d="M14.5 3.5 6 12l8.5 8.5" stroke="currentColor" strokeWidth="3.2" strokeLinejoin="round" />
						<path d="M11 20.5 19.5 12" stroke="var(--signal)" strokeWidth="3.2" strokeLinecap="round" />
					</svg>
				)}
			</div>

			<div className="flex flex-col gap-0.5 leading-none">
				<span className="text-[15px] font-semibold tracking-tight text-foreground">{brandName}</span>
				{subtitle && <span className="text-[10.5px] font-medium text-muted-foreground">{subtitle}</span>}
			</div>
		</div>
	);
}
