import { Monitor, Moon, Sun } from "lucide-react";
import { cn } from "../lib/cn";
import { type Theme, useTheme } from "../lib/theme";

export interface ThemeToggleProps {
	variant?: "segmented" | "icon";
	className?: string;
}

const THEME_OPTIONS: ReadonlyArray<{ id: Theme; label: string; icon: typeof Sun }> = [
	{ id: "light", label: "Светлая тема", icon: Sun },
	{ id: "dark", label: "Тёмная тема", icon: Moon },
	{ id: "system", label: "Системная тема", icon: Monitor },
];

export function ThemeToggle({ variant = "segmented", className }: ThemeToggleProps) {
	const { theme, resolvedTheme, setTheme, toggleTheme } = useTheme();

	if (variant === "icon") {
		return (
			<button
				type="button"
				data-slot="theme-toggle"
				onClick={toggleTheme}
				aria-label={resolvedTheme === "dark" ? "Переключить на светлую тему" : "Переключить на тёмную тему"}
				title={resolvedTheme === "dark" ? "Светлая тема" : "Тёмная тема"}
				className={cn(
					"inline-flex h-10 w-10 items-center justify-center rounded-full surface-pill text-muted-foreground transition-all duration-150 outline-none",
					"hover:text-foreground focus-visible:ring-2 focus-visible:ring-[var(--model-accent)]/50",
					className,
				)}
			>
				{resolvedTheme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
			</button>
		);
	}

	return (
		<div
			data-slot="theme-toggle"
			role="group"
			aria-label="Переключение темы"
			className={cn("inline-flex h-10 items-center gap-0.5 rounded-full surface-pill p-[3px]", className)}
		>
			{THEME_OPTIONS.map((opt) => {
				const Icon = opt.icon;
				const active = theme === opt.id;
				return (
					<button
						key={opt.id}
						type="button"
						onClick={() => setTheme(opt.id)}
						aria-label={opt.label}
						aria-pressed={active}
						title={opt.label}
						className={cn(
							"inline-flex h-8 w-8 items-center justify-center rounded-full border-0 transition-all duration-150 outline-none",
							"focus-visible:ring-2 focus-visible:ring-[var(--model-accent)]/50",
							active ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
						)}
					>
						<Icon className="size-3.5" />
					</button>
				);
			})}
		</div>
	);
}
