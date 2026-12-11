import {
	AlertTriangle,
	ArrowLeft,
	ArrowUpDown,
	Brain,
	Check,
	ChevronLeft,
	ChevronRight,
	Gauge,
	Layers,
	Lock,
	MapPin,
	Search,
	X,
	Zap,
} from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ReasoningEffort } from "../api/contracts";
import {
	type CharacterTier,
	getArchetypeDescription,
	getFactionMeta,
	TIER_ORDER,
	TIER_RANK,
	TIER_STYLES,
} from "../lib/character-roster";
import { cn } from "../lib/cn";
import { type EffortUnderglowStyle, getEffortGlow, normalizeTemperature, stepEffort } from "../lib/effort-neon";
import { getModelDisplayName, getModelPriceTag, type ModelOption, resolveModelPower } from "../lib/model-options";
import { Button, CtaButton } from "./button";
import { CharacterArt } from "./character-art";
import { CharacterStage } from "./character-stage";
import { EffortPicker } from "./effort-picker";
import { PixelMeter } from "./pixel-meter";
import { RangeSlider } from "./range-slider";
import { StatTile } from "./stat-tile";

export interface ModelLoadout {
	effort: ReasoningEffort;
	temperature: number;
}

export interface CharacterSelectEmptyOption {
	value: string;
	label: string;
	description?: string;
}

export interface CharacterSelectProps {
	open: boolean;
	onClose: () => void;
	options: readonly ModelOption[];
	value?: string;
	/** Extra "auto" slot (e.g. "use model from agents/*.md"), rendered as the mystery "?" card. */
	emptyOption?: CharacterSelectEmptyOption;
	effort?: ReasoningEffort;
	temperature?: number;
	/** Enables loadout editing; edits are drafts until the pick is locked in. */
	editableLoadout?: { effort?: boolean; temperature?: boolean };
	/** Role the character is being drafted for (Latin, e.g. "PLANNER"). */
	roleTag?: string;
	title?: string;
	searchPlaceholder?: string;
	emptyText?: string;
	confirmLabel?: string;
	/** Providers without credentials: their characters are shown as locked (still selectable). */
	unavailableProviders?: ReadonlySet<string>;
	onConfirm: (modelId: string, loadout: ModelLoadout) => void;
}

type RosterSortKey = "tier_desc" | "tier_asc" | "power" | "reasoning" | "speed" | "price_asc" | "default";

const ROSTER_SORT_OPTIONS: ReadonlyArray<{ id: RosterSortKey; label: string }> = [
	{ id: "tier_desc", label: "Тир S→C" },
	{ id: "tier_asc", label: "Тир C→S" },
	{ id: "power", label: "Сила" },
	{ id: "reasoning", label: "Логика" },
	{ id: "speed", label: "Скорость" },
	{ id: "price_asc", label: "Цена ↑" },
	{ id: "default", label: "Каталог" },
];

const AUTO_ID = "__character_select_auto__";
const LOCK_IN_MS = 380;

function parseModelPrice(opt: ModelOption): number {
	const pricing = opt.pricing?.trim();
	if (!pricing) return Number.POSITIVE_INFINITY;
	if (pricing.startsWith("OAuth") || pricing.startsWith("Free")) return 0;
	const match = /\$([\d.]+)/.exec(pricing);
	if (!match) return Number.POSITIVE_INFINITY;
	const parsed = Number(match[1]);
	return Number.isFinite(parsed) ? parsed : Number.POSITIVE_INFINITY;
}

export function CharacterSelect(props: CharacterSelectProps) {
	if (!props.open || typeof document === "undefined") return null;
	return createPortal(<CharacterSelectScreen {...props} />, document.body);
}

function isTextEntry(target: EventTarget | null): boolean {
	if (!(target instanceof HTMLElement)) return false;
	if (target instanceof HTMLTextAreaElement || target.isContentEditable) return true;
	return target instanceof HTMLInputElement && target.type !== "range" && target.type !== "checkbox";
}

function CharacterSelectScreen({
	onClose,
	options,
	value,
	emptyOption,
	effort = "medium",
	temperature = 0.7,
	editableLoadout,
	roleTag,
	title = "Выбор персонажа",
	searchPlaceholder = "Поиск персонажа или тира (S-TIER...)",
	emptyText = "Никого не нашли",
	confirmLabel = "Выбрать",
	unavailableProviders,
	onConfirm,
}: CharacterSelectProps) {
	const initialCursor =
		value && options.some((o) => o.id === value)
			? value
			: emptyOption && value === emptyOption.value
				? AUTO_ID
				: (options[0]?.id ?? (emptyOption ? AUTO_ID : null));

	const [cursorId, setCursorId] = useState<string | null>(initialCursor);
	const [hoverId, setHoverId] = useState<string | null>(null);
	const [query, setQuery] = useState("");
	const [faction, setFaction] = useState("all");
	const [tierFilter, setTierFilter] = useState<CharacterTier | "all">("all");
	const [sortBy, setSortBy] = useState<RosterSortKey>("tier_desc");
	const [draftEffort, setDraftEffort] = useState<ReasoningEffort>(effort);
	const [draftTemp, setDraftTemp] = useState(() => Math.round(normalizeTemperature(temperature) * 10) / 10);
	const [lockedIn, setLockedIn] = useState(false);

	const rootRef = useRef<HTMLDivElement>(null);
	const rosterRef = useRef<HTMLDivElement>(null);
	const lockTimerRef = useRef<number | null>(null);

	const editEffort = Boolean(editableLoadout?.effort);
	const editTemp = Boolean(editableLoadout?.temperature);
	const glow = getEffortGlow(draftEffort);

	const factions = useMemo(() => {
		const counts = new Map<string, number>();
		for (const opt of options) counts.set(opt.provider, (counts.get(opt.provider) ?? 0) + 1);
		return [...counts.entries()].map(([provider, count]) => ({
			provider,
			count,
			label: getFactionMeta(provider).label,
		}));
	}, [options]);

	const tierCounts = useMemo(() => {
		const counts: Record<CharacterTier, number> = { S: 0, A: 0, B: 0, C: 0 };
		for (const opt of options) {
			if (faction !== "all" && opt.provider !== faction) continue;
			const { tier } = resolveModelPower(opt);
			counts[tier] += 1;
		}
		return counts;
	}, [options, faction]);

	const roster = useMemo(() => {
		const q = query.trim().toLowerCase();
		const filtered = options.filter((opt) => {
			if (faction !== "all" && opt.provider !== faction) return false;
			const { tier } = resolveModelPower(opt);
			if (tierFilter !== "all" && tier !== tierFilter) return false;
			if (!q) return true;
			const haystack = [
				opt.name,
				opt.shortName,
				opt.code,
				opt.role,
				opt.provider,
				getFactionMeta(opt.provider).label,
				TIER_STYLES[tier].label,
				`${tier} tier`,
			]
				.filter(Boolean)
				.join(" ")
				.toLowerCase();
			return haystack.includes(q);
		});

		const items =
			sortBy === "default"
				? filtered
				: [...filtered].sort((a, b) => {
						const pa = resolveModelPower(a);
						const pb = resolveModelPower(b);
						switch (sortBy) {
							case "tier_desc":
								return (
									TIER_RANK[pa.tier] - TIER_RANK[pb.tier] ||
									pb.power - pa.power ||
									getModelDisplayName(a).localeCompare(getModelDisplayName(b))
								);
							case "tier_asc":
								return (
									TIER_RANK[pb.tier] - TIER_RANK[pa.tier] ||
									pa.power - pb.power ||
									getModelDisplayName(a).localeCompare(getModelDisplayName(b))
								);
							case "power":
								return pb.power - pa.power || getModelDisplayName(a).localeCompare(getModelDisplayName(b));
							case "reasoning":
								return (
									(b.stats?.reasoning ?? 0) - (a.stats?.reasoning ?? 0) ||
									pb.power - pa.power ||
									getModelDisplayName(a).localeCompare(getModelDisplayName(b))
								);
							case "speed":
								return (
									(b.stats?.speed ?? 0) - (a.stats?.speed ?? 0) ||
									pb.power - pa.power ||
									getModelDisplayName(a).localeCompare(getModelDisplayName(b))
								);
							case "price_asc":
								return (
									parseModelPrice(a) - parseModelPrice(b) || TIER_RANK[pa.tier] - TIER_RANK[pb.tier] || pb.power - pa.power
								);
						}
					});

		const showAuto =
			Boolean(emptyOption) &&
			faction === "all" &&
			tierFilter === "all" &&
			(!q || `${emptyOption?.label ?? ""} ${emptyOption?.description ?? ""} авто auto`.toLowerCase().includes(q));
		return { items, showAuto };
	}, [options, faction, tierFilter, sortBy, query, emptyOption]);

	const rosterIds = useMemo(
		() => [...(roster.showAuto ? [AUTO_ID] : []), ...roster.items.map((opt) => opt.id)],
		[roster],
	);

	// Keep the P1 cursor inside the filtered roster.
	useEffect(() => {
		const first = rosterIds[0];
		if (first && (!cursorId || !rosterIds.includes(cursorId))) {
			setCursorId(first);
		}
	}, [rosterIds, cursorId]);

	// Focus the screen on open, restore focus to the trigger on close.
	useLayoutEffect(() => {
		const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
		rootRef.current?.focus({ preventScroll: true });
		return () => {
			if (lockTimerRef.current) window.clearTimeout(lockTimerRef.current);
			previouslyFocused?.focus({ preventScroll: true });
		};
	}, []);

	useEffect(() => {
		if (!cursorId) return;
		const card = rosterRef.current?.querySelector<HTMLElement>(`[data-roster-id="${CSS.escape(cursorId)}"]`);
		card?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
	}, [cursorId]);

	const displayedId = hoverId ?? cursorId;
	const displayedModel =
		displayedId && displayedId !== AUTO_ID ? (options.find((opt) => opt.id === displayedId) ?? null) : null;
	const cursorModel = cursorId && cursorId !== AUTO_ID ? (options.find((opt) => opt.id === cursorId) ?? null) : null;
	const cursorIndex = cursorId ? rosterIds.indexOf(cursorId) : -1;
	const cursorLocked = Boolean(cursorModel && unavailableProviders?.has(cursorModel.provider));
	const canConfirm = !lockedIn && cursorId !== null && rosterIds.includes(cursorId);

	const moveCursor = useCallback(
		(delta: 1 | -1) => {
			if (rosterIds.length === 0) return;
			setHoverId(null);
			setCursorId((current) => {
				const idx = current ? rosterIds.indexOf(current) : -1;
				const next = idx === -1 ? 0 : (idx + delta + rosterIds.length) % rosterIds.length;
				return rosterIds[next] ?? current;
			});
		},
		[rosterIds],
	);

	const confirm = useCallback(
		(id: string | null = cursorId) => {
			if (lockedIn || !id || !rosterIds.includes(id)) return;
			const modelId = id === AUTO_ID ? (emptyOption?.value ?? "") : id;
			setCursorId(id);
			setHoverId(null);
			setLockedIn(true);
			onConfirm(modelId, { effort: draftEffort, temperature: draftTemp });
			lockTimerRef.current = window.setTimeout(onClose, LOCK_IN_MS);
		},
		[cursorId, lockedIn, rosterIds, emptyOption, onConfirm, draftEffort, draftTemp, onClose],
	);

	const handleKeyDown = useCallback(
		(event: KeyboardEvent) => {
			if (event.key === "Escape") {
				event.preventDefault();
				event.stopPropagation();
				if (query && isTextEntry(event.target)) {
					setQuery("");
				} else if (!lockedIn) {
					onClose();
				}
				return;
			}
			if (lockedIn || event.defaultPrevented) return;

			const target = event.target instanceof HTMLElement ? event.target : null;
			if (event.key === "Enter") {
				const rosterCard = target?.closest<HTMLElement>("[data-roster-id]");
				if (rosterCard?.dataset.rosterId) {
					event.preventDefault();
					confirm(rosterCard.dataset.rosterId);
					return;
				}
				if (target instanceof HTMLButtonElement) return;
				event.preventDefault();
				confirm();
				return;
			}

			if (isTextEntry(target) || (target instanceof HTMLInputElement && target.type === "range")) return;

			if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
				event.preventDefault();
				moveCursor(event.key === "ArrowRight" ? 1 : -1);
			} else if ((event.key === "ArrowUp" || event.key === "ArrowDown") && editEffort) {
				event.preventDefault();
				setDraftEffort((prev) => stepEffort(prev, event.key === "ArrowUp" ? 1 : -1));
			}
		},
		[query, lockedIn, onClose, confirm, moveCursor, editEffort],
	);

	useEffect(() => {
		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [handleKeyDown]);

	const displayedPower = displayedModel ? resolveModelPower(displayedModel) : null;
	const displayedFaction = displayedModel ? getFactionMeta(displayedModel.provider) : null;
	const price = displayedModel ? getModelPriceTag(displayedModel) : null;
	const reasoning = displayedModel?.stats?.reasoning ?? 0;
	const speed = displayedModel?.stats?.speed ?? 0;

	return (
		<div
			ref={rootRef}
			role="dialog"
			aria-modal="true"
			aria-label={roleTag ? `${title} · ${roleTag}` : title}
			tabIndex={-1}
			data-slot="character-select"
			className="fixed inset-0 z-[160] flex flex-col overflow-hidden bg-aurora text-foreground outline-none animate-in fade-in-0 duration-200"
		>
			{/* Studio room: milky floor fading in toward the roster */}
			<div
				aria-hidden="true"
				className="pointer-events-none absolute inset-x-0 bottom-0 h-[46%] bg-gradient-to-b from-transparent via-white/30 to-white/55 dark:via-white/[0.015] dark:to-white/[0.04]"
			/>

			<header className="relative z-10 flex flex-wrap items-center gap-3 px-5 pt-4 pb-2 lg:px-8 2xl:px-10">
				<Button variant="tab" className="h-10 gap-2 px-4" onClick={onClose} disabled={lockedIn}>
					<ArrowLeft className="size-4" />
					Назад
				</Button>
				<div className="flex min-w-0 flex-col leading-tight">
					<span className="font-pixel text-[9.5px] tracking-[0.22em] text-muted-foreground uppercase">
						Select your agent
					</span>
					<span className="truncate text-[15px] font-semibold tracking-tight text-foreground">
						{title}
						{roleTag && (
							<span className="ml-2 inline-flex translate-y-[-1px] items-center rounded-full bg-primary px-2.5 py-0.5 font-pixel text-[9.5px] tracking-[0.12em] text-primary-foreground uppercase">
								{roleTag}
							</span>
						)}
					</span>
				</div>

				<nav
					aria-label="Фракции"
					className="order-3 -mx-1 flex w-full items-center gap-2 overflow-x-auto px-1 py-1 scrollbar-none xl:order-none xl:mx-auto xl:w-auto"
				>
					{[{ provider: "all", label: "Все", count: options.length }, ...factions].map((item) => (
						<Button
							key={item.provider}
							variant="tab"
							data-active={faction === item.provider}
							onClick={() => setFaction(item.provider)}
							className="group h-10 shrink-0 px-3.5 text-[13px]"
						>
							{item.label}
							<span className="rounded-full bg-foreground/[0.07] px-1.5 py-0.5 font-mono text-[10px] leading-none tabular-nums group-data-[active=true]:bg-white/20 max-2xl:hidden dark:bg-white/10 dark:group-data-[active=true]:bg-black/15">
								{item.count}
							</span>
						</Button>
					))}
				</nav>

				<div className="ml-auto flex items-center gap-2">
					<label className="relative flex h-10 w-[min(220px,46vw)] items-center rounded-full surface-pill 2xl:w-[250px]">
						<Search aria-hidden="true" className="pointer-events-none absolute left-3.5 size-4 text-muted-foreground" />
						<input
							type="text"
							value={query}
							onChange={(e) => setQuery(e.target.value)}
							placeholder={searchPlaceholder}
							aria-label="Поиск персонажа"
							className="h-full w-full rounded-full bg-transparent pr-4 pl-10 text-[13px] text-foreground outline-none placeholder:text-muted-foreground/75"
						/>
					</label>
					<button
						type="button"
						onClick={onClose}
						disabled={lockedIn}
						aria-label="Закрыть выбор персонажа"
						className="flex size-10 items-center justify-center rounded-full surface-pill text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-[var(--model-accent)]/50"
					>
						<X className="size-4" />
					</button>
				</div>
			</header>

			<main className="relative z-[1] grid min-h-0 flex-1 grid-cols-1 gap-5 overflow-y-auto px-5 py-1 lg:grid-cols-[minmax(240px,290px)_minmax(0,1fr)_minmax(240px,290px)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden lg:px-8 2xl:px-10">
				{/* Left: identity, price tag, power */}
				<section
					aria-live="polite"
					className="flex min-h-0 flex-col gap-4 lg:overflow-y-auto lg:py-2 lg:scrollbar-none [@media(max-height:820px)]:gap-3"
				>
					{displayedModel && displayedPower && displayedFaction && price ? (
						<>
							<div
								key={displayedModel.id}
								className="flex flex-col gap-2.5 pt-1 animate-in fade-in-0 slide-in-from-left-2 duration-300"
							>
								<div className="flex items-center gap-2">
									<span className="font-pixel text-[10px] tracking-[0.16em] text-muted-foreground uppercase">
										{displayedModel.code}
									</span>
									<TierBadge tier={displayedPower.tier} />
								</div>
								<h2 className="m-0 font-pixel text-[clamp(22px,2.2vw,32px)] leading-[1.12] tracking-[0.01em] text-foreground uppercase">
									{getModelDisplayName(displayedModel)}
								</h2>
								<p className="m-0 text-[13px] text-muted-foreground">{displayedModel.role}</p>
								<div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 pt-2">
									<span className="text-[26px] font-medium tracking-tight text-foreground tabular-nums">{price.value}</span>
									<span className="text-[11px] text-muted-foreground">{price.caption}</span>
								</div>
								<div className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
									<MapPin className="size-3.5 text-foreground" />
									<span className="font-medium text-foreground">{displayedFaction.label}</span>
									<span aria-hidden="true">·</span>
									<span>{displayedFaction.access}</span>
								</div>
							</div>

							<StatTile label="Уровень силы" value={displayedPower.power} unit="pwr" icon={Zap} accent={glow.hex}>
								<PixelMeter value={displayedPower.power / 10} size="md" accentColor={glow.hex} className="w-full pt-1" />
							</StatTile>

							<StatTile label="Контекст · память" value={displayedModel.stats?.context ?? "—"} unit="токенов" icon={Layers} />
						</>
					) : (
						<div className="flex flex-col gap-2.5 pt-1 animate-in fade-in-0 duration-300">
							<span className="font-pixel text-[10px] tracking-[0.16em] text-muted-foreground uppercase">Random select</span>
							<h2 className="m-0 text-[clamp(26px,2.5vw,38px)] leading-[1.05] font-normal tracking-[-0.03em] text-foreground">
								{emptyOption?.label ?? "Авто"}
							</h2>
							{emptyOption?.description && (
								<p className="m-0 font-mono text-[12px] text-muted-foreground">{emptyOption.description}</p>
							)}
							<p className="m-0 pt-2 text-[12.5px] leading-relaxed text-muted-foreground">
								Персонаж не закрепляется: модель берётся из файла агента в момент запуска.
							</p>
						</div>
					)}
				</section>

				{/* Center: 2D hero standing on the neon underglow strip */}
				<section className="relative flex min-h-[380px] flex-col lg:min-h-0">
					<div className="relative min-h-0 flex-1">
						<CharacterStage
							model={displayedModel}
							effort={draftEffort}
							temperature={draftTemp}
							size="hero"
							callout={displayedModel ? { title: "Нейроядро", text: getArchetypeDescription(displayedModel.role) } : null}
							lockedIn={lockedIn}
							mysteryLabel={emptyOption?.label}
						/>
					</div>
					<div className="relative z-10 flex items-center justify-center gap-3 pt-1 pb-1">
						<button
							type="button"
							aria-label="Предыдущий персонаж"
							onClick={() => moveCursor(-1)}
							className="flex size-8 items-center justify-center rounded-full surface-pill text-foreground transition-transform outline-none hover:-translate-x-0.5 focus-visible:ring-2 focus-visible:ring-[var(--model-accent)]/50"
						>
							<ChevronLeft className="size-4" />
						</button>
						<span className="min-w-14 text-center font-mono text-[11px] text-muted-foreground tabular-nums">
							{cursorIndex === -1
								? "—"
								: `${String(cursorIndex + 1).padStart(2, "0")} / ${String(rosterIds.length).padStart(2, "0")}`}
						</span>
						<button
							type="button"
							aria-label="Следующий персонаж"
							onClick={() => moveCursor(1)}
							className="flex size-8 items-center justify-center rounded-full surface-pill text-foreground transition-transform outline-none hover:translate-x-0.5 focus-visible:ring-2 focus-visible:ring-[var(--model-accent)]/50"
						>
							<ChevronRight className="size-4" />
						</button>
					</div>
				</section>

				{/* Right: specs, loadout, lock-in (CTA stays pinned when the column scrolls on short screens) */}
				<section className="flex min-h-0 flex-col gap-4 lg:overflow-y-auto lg:py-2 lg:scrollbar-none [@media(max-height:820px)]:gap-3">
					{displayedModel && (
						<>
							<StatTile label="Логика" value={reasoning} unit="/ 10" icon={Brain}>
								<PixelMeter value={reasoning} size="md" accentColor={glow.hex} className="w-full pt-1" />
							</StatTile>
							<StatTile label="Скорость" value={speed} unit="/ 10" icon={Gauge}>
								<PixelMeter value={speed} size="md" accentColor={glow.hex} className="w-full pt-1" />
							</StatTile>
						</>
					)}

					{(editEffort || editTemp) && (
						<LoadoutCard
							glow={glow}
							effort={draftEffort}
							temperature={draftTemp}
							editEffort={editEffort}
							editTemp={editTemp}
							onEffortChange={setDraftEffort}
							onTemperatureChange={(next) => setDraftTemp(Math.round(next * 10) / 10)}
						/>
					)}

					<div className="z-10 mt-auto flex flex-col gap-3 rounded-[24px] surface-glass p-4 lg:sticky lg:bottom-0">
						<div className="flex items-start justify-between gap-3">
							<div className="min-w-0">
								<div className="text-[14px] font-semibold tracking-tight text-foreground">
									{roleTag ? `Закрепить за ${roleTag}` : "Подтвердите выбор"}
								</div>
								<p className="m-0 mt-1 text-[11.5px] leading-snug text-muted-foreground">
									{cursorModel
										? `${getModelDisplayName(cursorModel)} · ${getEffortGlow(draftEffort).label} · T ${draftTemp.toFixed(1)}`
										: (emptyOption?.label ?? "Выберите персонажа в ростере")}
								</p>
							</div>
							<span className="relative size-11 shrink-0 overflow-hidden rounded-full surface-tile">
								{cursorModel ? (
									<CharacterArt src={cursorModel.characterImage} alt="" variant="portrait" className="h-full w-full" />
								) : (
									<span className="flex h-full w-full items-center justify-center font-pixel text-base text-foreground">?</span>
								)}
							</span>
						</div>

						{cursorLocked && (
							<div className="flex items-start gap-2 rounded-2xl bg-amber-500/14 px-3 py-2 text-[11px] leading-snug text-amber-800 dark:text-amber-200">
								<AlertTriangle className="mt-px size-3.5 shrink-0" />
								<span>Провайдер не подключён — войдите через OAuth или добавьте ключ перед запуском.</span>
							</div>
						)}

						<CtaButton block onClick={() => confirm()} disabled={!canConfirm}>
							{lockedIn ? "Закреплено" : confirmLabel}
						</CtaButton>
					</div>
				</section>
			</main>

			{/* Roster */}
			<footer className="relative z-10 px-5 pt-1 pb-3.5 lg:px-8 2xl:px-10">
				<div className="rounded-[28px] surface-glass px-4 pt-3 pb-3.5">
					{/* Tier filter & sorting bar */}
					<div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-2.5">
						<div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Фильтр по тиру">
							<button
								type="button"
								onClick={() => setTierFilter("all")}
								className={cn(
									"inline-flex h-7 items-center gap-1.5 rounded-full px-3 font-pixel text-[10px] leading-none tracking-[0.08em] uppercase transition-all",
									tierFilter === "all"
										? "bg-primary text-primary-foreground shadow-sm"
										: "surface-tile text-muted-foreground hover:text-foreground",
								)}
							>
								Все тиры
							</button>
							{TIER_ORDER.map((tier) => {
								const style = TIER_STYLES[tier];
								const active = tierFilter === tier;
								const count = tierCounts[tier];
								return (
									<button
										key={tier}
										type="button"
										onClick={() => setTierFilter(active ? "all" : tier)}
										className={cn(
											"inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 font-pixel text-[10px] leading-none tracking-[0.08em] uppercase transition-all",
											active
												? "text-white shadow-sm"
												: count === 0
													? "surface-tile text-muted-foreground/50 hover:text-muted-foreground"
													: "surface-tile text-muted-foreground hover:text-foreground",
										)}
										style={active ? { backgroundColor: style.hex, boxShadow: `0 0 12px rgba(${style.rgb}, 0.45)` } : undefined}
									>
										<span className="size-1.5 rounded-full" style={{ backgroundColor: active ? "#ffffff" : style.hex }} />
										{style.label}
										<span className="font-mono text-[10px] opacity-80">{count}</span>
									</button>
								);
							})}
						</div>

						<div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none" role="group" aria-label="Сортировка">
							<span className="hidden items-center gap-1 text-[11px] font-medium text-muted-foreground sm:inline-flex">
								<ArrowUpDown className="size-3" />
								Сортировка:
							</span>
							{ROSTER_SORT_OPTIONS.map((opt) => {
								const active = sortBy === opt.id;
								return (
									<button
										key={opt.id}
										type="button"
										onClick={() => setSortBy(opt.id)}
										className={cn(
											"h-7 shrink-0 rounded-full px-2.5 text-[11px] font-medium transition-all",
											active
												? "bg-primary text-primary-foreground shadow-sm"
												: "surface-tile text-muted-foreground hover:text-foreground",
										)}
									>
										{opt.label}
									</button>
								);
							})}
						</div>
					</div>

					<div
						ref={rosterRef}
						role="listbox"
						aria-label="Ростер персонажей"
						onMouseLeave={() => setHoverId(null)}
						className="flex gap-3 overflow-x-auto px-1 pt-7 pb-1 scrollbar-none"
					>
						{roster.showAuto && emptyOption && (
							<RosterCard
								id={AUTO_ID}
								label={emptyOption.label}
								model={null}
								glow={glow}
								isCursor={cursorId === AUTO_ID}
								isCurrent={value === emptyOption.value}
								locked={false}
								onHover={() => setHoverId(AUTO_ID)}
								onSelect={() => setCursorId(AUTO_ID)}
								onConfirm={() => confirm(AUTO_ID)}
							/>
						)}
						{roster.items.map((opt) => (
							<RosterCard
								key={opt.id}
								id={opt.id}
								label={getModelDisplayName(opt)}
								model={opt}
								glow={glow}
								isCursor={cursorId === opt.id}
								isCurrent={value === opt.id}
								locked={Boolean(unavailableProviders?.has(opt.provider))}
								onHover={() => setHoverId(opt.id)}
								onSelect={() => setCursorId(opt.id)}
								onConfirm={() => confirm(opt.id)}
							/>
						))}
						{rosterIds.length === 0 && (
							<div className="flex h-[158px] w-full items-center justify-center text-xs text-muted-foreground [@media(max-height:820px)]:h-[138px]">
								{emptyText}
							</div>
						)}
					</div>
				</div>
				<div className="mt-2 hidden items-center justify-center gap-4 font-mono text-[10.5px] text-muted-foreground sm:[@media(min-height:860px)]:flex">
					<span>← → персонаж</span>
					{editEffort && <span>↑ ↓ неон (effort)</span>}
					<span>Enter — выбрать</span>
					<span>Двойной клик — сразу в бой</span>
					<span>Esc — назад</span>
				</div>
			</footer>
		</div>
	);
}

function TierBadge({ tier }: { tier: CharacterTier }) {
	const style = TIER_STYLES[tier];
	return (
		<span
			className="inline-flex items-center rounded-full px-3 py-1 font-pixel text-[11px] leading-none tracking-[0.12em] text-white uppercase"
			style={{ backgroundColor: style.hex, boxShadow: `0 0 12px rgba(${style.rgb}, 0.38)` }}
		>
			{style.label}
		</span>
	);
}

interface LoadoutCardProps {
	glow: EffortUnderglowStyle;
	effort: ReasoningEffort;
	temperature: number;
	editEffort: boolean;
	editTemp: boolean;
	onEffortChange: (effort: ReasoningEffort) => void;
	onTemperatureChange: (temperature: number) => void;
}

function LoadoutCard({
	glow,
	effort,
	temperature,
	editEffort,
	editTemp,
	onEffortChange,
	onTemperatureChange,
}: LoadoutCardProps) {
	return (
		<div className="flex flex-col gap-3 rounded-[22px] surface-glass p-4">
			<div className="flex items-center justify-between gap-2">
				<span className="text-[12px] font-medium text-muted-foreground">Неон · reasoning effort</span>
				<span
					className="font-pixel text-[9.5px] tracking-[0.12em] uppercase transition-colors duration-300"
					style={{ color: glow.hex, textShadow: `0 0 8px rgba(${glow.rgb}, 0.3)` }}
				>
					{glow.name}
				</span>
			</div>
			{editEffort ? (
				<EffortPicker value={effort} onChange={onEffortChange} ariaLabel="Reasoning effort персонажа" />
			) : (
				<span className="font-pixel text-[10px] tracking-[0.12em] uppercase" style={{ color: glow.hex }}>
					{glow.label}
				</span>
			)}

			<div className="flex items-center justify-between gap-2 pt-1">
				<span className="text-[12px] font-medium text-muted-foreground">Температура · мягкость полосы</span>
				<span className="font-mono text-[12px] font-semibold text-foreground tabular-nums">{temperature.toFixed(1)}</span>
			</div>
			{editTemp ? (
				<RangeSlider
					value={temperature}
					min={0}
					max={1.5}
					step={0.1}
					onValueChange={onTemperatureChange}
					color={glow.hex}
					aria-label="Температура персонажа"
				/>
			) : (
				<div className="h-1.5 w-full overflow-hidden rounded-full surface-field">
					<div
						className="h-full rounded-full"
						style={{ width: `${Math.min(100, (temperature / 1.5) * 100)}%`, backgroundColor: glow.hex }}
					/>
				</div>
			)}
		</div>
	);
}

interface RosterCardProps {
	id: string;
	label: string;
	model: ModelOption | null;
	glow: EffortUnderglowStyle;
	isCursor: boolean;
	isCurrent: boolean;
	locked: boolean;
	onHover: () => void;
	onSelect: () => void;
	onConfirm: () => void;
}

function RosterCard({
	id,
	label,
	model,
	glow,
	isCursor,
	isCurrent,
	locked,
	onHover,
	onSelect,
	onConfirm,
}: RosterCardProps) {
	const tier = model ? resolveModelPower(model).tier : null;

	return (
		<button
			type="button"
			role="option"
			id={`roster-${id}`}
			aria-selected={isCursor}
			aria-label={`${label}${locked ? " (провайдер не подключён)" : ""}${isCurrent ? " — текущий" : ""}`}
			data-roster-id={id}
			onMouseEnter={onHover}
			onFocus={onSelect}
			onClick={onSelect}
			onDoubleClick={onConfirm}
			className={cn(
				"group/card relative h-[158px] w-[132px] shrink-0 rounded-[20px] transition-all duration-200 outline-none [@media(max-height:820px)]:h-[138px] [@media(max-height:820px)]:w-[118px]",
				isCursor
					? "-translate-y-1.5"
					: "hover:-translate-y-1 hover:shadow-[0_0_0_2px_rgba(255,255,255,0.9),0_10px_24px_-10px_rgba(15,23,42,0.35)] dark:hover:shadow-[0_0_0_2px_rgba(255,255,255,0.35)]",
				"focus-visible:ring-2 focus-visible:ring-[var(--model-accent)]/60",
			)}
			style={
				isCursor
					? { boxShadow: `0 0 0 2px ${glow.hex}, 0 0 0 4px rgba(255,255,255,0.5), 0 12px 26px -12px rgba(${glow.rgb}, 0.5)` }
					: undefined
			}
		>
			<span className="absolute inset-0 overflow-hidden rounded-[20px] surface-tile">
				{model ? (
					<CharacterArt
						src={model.characterImage}
						alt=""
						variant="portrait"
						className={cn(
							"h-full w-full transition-transform duration-300 group-hover/card:scale-[1.06]",
							locked && "opacity-55 grayscale",
						)}
					/>
				) : (
					<span
						className="flex h-full w-full items-center justify-center font-pixel text-[40px] text-white"
						style={{ background: `radial-gradient(circle at 50% 35%, rgba(${glow.rgb}, 0.95), rgba(17, 19, 28, 0.92) 75%)` }}
					>
						?
					</span>
				)}
				<span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-2.5 pt-9 pb-2.5 text-left font-pixel text-[11.5px] leading-[1.32] tracking-[0.02em] text-white uppercase drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
					<span className="line-clamp-2">{label}</span>
				</span>
				{isCursor && (
					<span
						aria-hidden="true"
						className="pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/45 to-transparent motion-safe:animate-roster-shine"
					/>
				)}
			</span>

			{tier && (
				<span
					className="absolute top-2 left-2 rounded-lg px-2 py-1 font-pixel text-[10px] leading-none tracking-[0.06em] text-white uppercase shadow-[0_2px_10px_rgba(0,0,0,0.4)]"
					style={{ backgroundColor: TIER_STYLES[tier].hex }}
				>
					{TIER_STYLES[tier].label}
				</span>
			)}
			{isCurrent && (
				<span className="absolute top-2 right-2 flex size-5 items-center justify-center rounded-full bg-signal text-black shadow-[0_0_0_2px_rgba(255,255,255,0.75)]">
					<Check className="size-3" strokeWidth={3} />
				</span>
			)}
			{locked && (
				<span className="absolute inset-x-0 top-[34%] flex justify-center">
					<span className="flex size-8 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm">
						<Lock className="size-4" />
					</span>
				</span>
			)}
			{isCursor && (
				<span
					className="absolute -top-5.5 left-1/2 -translate-x-1/2 rounded-md px-2 py-0.5 font-pixel text-[9.5px] leading-none text-white"
					style={{ backgroundColor: glow.hex, boxShadow: `0 0 10px rgba(${glow.rgb}, 0.45)` }}
				>
					P1
				</span>
			)}
		</button>
	);
}
