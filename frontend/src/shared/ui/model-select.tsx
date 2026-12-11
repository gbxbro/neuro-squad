import { Slot } from "@radix-ui/react-slot";
import { ChevronDown, Cpu } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import type { ReasoningEffort } from "../api/contracts";
import { TIER_STYLES } from "../lib/character-roster";
import { cn } from "../lib/cn";
import { getEffortGlow } from "../lib/effort-neon";
import { getModelDisplayName, type ModelOption, resolveModelPower } from "../lib/model-options";
import { CharacterArt } from "./character-art";
import { CharacterSelect, type CharacterSelectEmptyOption, type ModelLoadout } from "./character-select";
import { FIELD_BASE_CLASS } from "./input";

export type { ModelOption } from "../lib/model-options";
export type { ModelLoadout } from "./character-select";
export type ModelSelectEmptyOption = CharacterSelectEmptyOption;

export interface ModelSelectProps {
	options: readonly ModelOption[];
	value?: string;
	/** Fired when a character is locked in. `loadout` carries the (possibly edited) effort & temperature. */
	onChange: (modelId: string, loadout: ModelLoadout) => void;
	placeholder?: string;
	searchPlaceholder?: string;
	emptyText?: string;
	emptyOption?: ModelSelectEmptyOption;
	/** Reasoning effort → neon color of the showroom platform. */
	effort?: ReasoningEffort;
	/** Sampling temperature (0.0 – 2.0) → neon glow spread. */
	temperature?: number;
	/** Lets the user tune effort / temperature on the character select screen. */
	editableLoadout?: { effort?: boolean; temperature?: boolean };
	/** Role the character is drafted for (Latin, e.g. "PLANNER"). */
	roleTag?: string;
	/** Character select screen title. */
	title?: string;
	confirmLabel?: string;
	/** Providers without credentials — their characters are shown as locked. */
	unavailableProviders?: ReadonlySet<string>;
	/** Custom trigger element (receives the open handler via Slot). */
	trigger?: ReactNode;
	disabled?: boolean;
	size?: "sm" | "default";
	id?: string;
	ariaLabel?: string;
	className?: string;
}

export function ModelSelect({
	options,
	value,
	onChange,
	placeholder = "Выберите персонажа...",
	searchPlaceholder = "Поиск персонажа",
	emptyText = "Никого не нашли",
	emptyOption,
	effort = "medium",
	temperature = 0.7,
	editableLoadout,
	roleTag,
	title,
	confirmLabel,
	unavailableProviders,
	trigger,
	disabled = false,
	size = "default",
	id,
	ariaLabel,
	className,
}: ModelSelectProps) {
	const [open, setOpen] = useState(false);

	const selectedModel = useMemo(
		() => (value ? (options.find((opt) => opt.id === value) ?? null) : null),
		[options, value],
	);
	const isEmptySelected = !selectedModel && Boolean(emptyOption) && value === emptyOption?.value;
	const glow = getEffortGlow(effort);
	const tier = selectedModel ? resolveModelPower(selectedModel).tier : null;

	const triggerLabel = selectedModel
		? getModelDisplayName(selectedModel)
		: isEmptySelected && emptyOption
			? emptyOption.label
			: placeholder;

	const avatarSize = size === "sm" ? 24 : 30;

	return (
		<>
			{trigger ? (
				<Slot
					aria-haspopup="dialog"
					aria-expanded={open}
					onClick={() => {
						if (!disabled) setOpen(true);
					}}
				>
					{trigger}
				</Slot>
			) : (
				<button
					id={id}
					type="button"
					aria-haspopup="dialog"
					aria-expanded={open}
					aria-label={ariaLabel}
					disabled={disabled}
					title={selectedModel?.name}
					data-slot="model-select-trigger"
					onClick={() => setOpen(true)}
					className={cn(
						FIELD_BASE_CLASS,
						"group flex w-full min-w-0 items-center justify-between gap-2 rounded-full text-left select-none",
						size === "sm" ? "h-8 pr-2.5 pl-1 text-xs" : "h-10 pr-3.5 pl-1.5 text-[13px]",
						className,
					)}
				>
					<span className="flex min-w-0 items-center gap-2">
						<span
							className="relative flex shrink-0 items-center justify-center overflow-hidden rounded-full surface-tile transition-shadow duration-300"
							style={{
								width: avatarSize,
								height: avatarSize,
								boxShadow: selectedModel ? `0 0 0 1.5px ${glow.hex}, 0 0 6px rgba(${glow.rgb}, 0.3)` : undefined,
							}}
						>
							{selectedModel ? (
								<CharacterArt src={selectedModel.characterImage} alt="" variant="portrait" className="h-full w-full" />
							) : isEmptySelected ? (
								<span className="font-pixel text-[11px] text-foreground">?</span>
							) : (
								<Cpu className="size-3.5 text-muted-foreground" />
							)}
						</span>
						<span
							className={cn(
								"truncate",
								selectedModel && "font-pixel text-[11px] tracking-[0.02em] uppercase",
								!selectedModel && !isEmptySelected && "text-muted-foreground",
							)}
						>
							{triggerLabel}
						</span>
					</span>
					<span className="flex shrink-0 items-center gap-1.5">
						{tier && (
							<span
								className="rounded-md px-1.5 py-0.5 font-pixel text-[9.5px] leading-none tracking-[0.06em] text-white"
								style={{ backgroundColor: TIER_STYLES[tier].hex }}
							>
								{size === "sm" ? tier : TIER_STYLES[tier].label}
							</span>
						)}
						<ChevronDown className="size-3.5 text-muted-foreground transition-transform duration-150 group-hover:translate-y-px" />
					</span>
				</button>
			)}

			<CharacterSelect
				open={open}
				onClose={() => setOpen(false)}
				options={options}
				value={value}
				emptyOption={emptyOption}
				effort={effort}
				temperature={temperature}
				editableLoadout={editableLoadout}
				roleTag={roleTag}
				title={title}
				searchPlaceholder={searchPlaceholder}
				emptyText={emptyText}
				confirmLabel={confirmLabel}
				unavailableProviders={unavailableProviders}
				onConfirm={onChange}
			/>
		</>
	);
}
