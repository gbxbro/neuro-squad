import type { ModelCatalogEntry } from "../api/contracts";
import { CHARACTER_PLACEHOLDER_IMAGE } from "./assets";
import {
	type CharacterTier,
	computePowerLevel,
	getCharacterArtPath,
	getCharacterKey,
	getPowerTier,
	getShortModelName,
} from "./character-roster";

export interface ModelOption {
	id: string;
	/** Full catalog label, e.g. "Claude Sonnet (Подписка OAuth)". */
	name: string;
	/** Label without access suffix, used on roster cards and big titles. */
	shortName?: string;
	code: string;
	/** Character archetype / class, e.g. "Deep Reasoning Core". */
	role: string;
	provider: string;
	pricing?: string;
	characterImage: string;
	characterKey?: string;
	accentColor?: string;
	/** Power level 0 – 100 (derived from stats when omitted). */
	power?: number;
	tier?: CharacterTier;
	stats?: {
		reasoning: number;
		speed: number;
		context: string;
		contextTokens?: number;
	};
}

export interface ModelVisualOverride {
	characterImage?: string;
	accentColor?: string;
	role?: string;
	reasoning?: number;
	speed?: number;
}

/**
 * Per-model visual override registry (keyed by `model.id`).
 * Usually not needed: character art is picked up automatically from
 * `public/assets/characters/<character-key>.png` (see `getCharacterArtPath`).
 */
export const MODEL_VISUAL_OVERRIDES: Record<string, ModelVisualOverride> = {};

function formatContextWindow(contextWindow?: number): string {
	if (!contextWindow || contextWindow <= 0) return "200K";
	if (contextWindow >= 1_000_000) {
		const millions = contextWindow / 1_000_000;
		return `${Number.isInteger(millions) ? millions : millions.toFixed(1)}M`;
	}
	return `${Math.round(contextWindow / 1_000)}K`;
}

function parseContextLabel(label?: string): number | undefined {
	if (!label) return undefined;
	const match = /^([\d.]+)\s*([KM])$/i.exec(label.trim());
	if (!match) return undefined;
	const value = Number(match[1]);
	if (!Number.isFinite(value)) return undefined;
	return Math.round(value * (match[2]?.toUpperCase() === "M" ? 1_000_000 : 1_000));
}

function formatPricing(entry: ModelCatalogEntry): string {
	if (entry.provider === "claude-code" || entry.provider === "openai-codex" || entry.provider === "google-antigravity") {
		return "OAuth · $0";
	}
	if (entry.inputCostPer1M === 0 && entry.outputCostPer1M === 0) {
		return "Free / Local";
	}
	return `$${entry.inputCostPer1M}/$${entry.outputCostPer1M}`;
}

function inferModelProfile(entry: ModelCatalogEntry): { role: string; reasoning: number; speed: number } {
	const key = `${entry.id} ${entry.label}`.toLowerCase();

	if (key.includes("opus") || key.includes("astra") || key.includes("fable") || key.includes("carbon")) {
		return { role: "Deep Reasoning Core", reasoning: 10, speed: 6 };
	}
	if (key.includes("sonnet") || key.includes("sol") || key.includes("neon") || key.includes("pro")) {
		return { role: "Orchestrator Core", reasoning: 9, speed: 8 };
	}
	if (key.includes("terra") || key.includes("hydrogen")) {
		return { role: "Balanced Synth Unit", reasoning: 8, speed: 9 };
	}
	if (key.includes("haiku") || key.includes("luna") || key.includes("flash") || key.includes("mini")) {
		return { role: "Rapid Recon Unit", reasoning: 7, speed: 10 };
	}
	return { role: "Autonomous Agent", reasoning: 8, speed: 8 };
}

export function mapCatalogEntryToModelOption(entry: ModelCatalogEntry, index: number): ModelOption {
	const override = MODEL_VISUAL_OVERRIDES[entry.id];
	const inferred = inferModelProfile(entry);
	const unitNumber = String(index + 1).padStart(2, "0");
	const characterKey = getCharacterKey(entry.id, entry.label);
	const reasoning = override?.reasoning ?? inferred.reasoning;
	const speed = override?.speed ?? inferred.speed;
	const power = computePowerLevel({ reasoning, speed, contextTokens: entry.contextWindow });

	return {
		id: entry.id,
		name: entry.label,
		shortName: getShortModelName(entry.label),
		code: `UNIT // ${unitNumber}`,
		role: override?.role ?? inferred.role,
		provider: entry.provider,
		pricing: formatPricing(entry),
		characterImage: override?.characterImage ?? getCharacterArtPath(characterKey),
		characterKey,
		accentColor: override?.accentColor,
		power,
		tier: getPowerTier(power),
		stats: {
			reasoning,
			speed,
			context: formatContextWindow(entry.contextWindow),
			contextTokens: entry.contextWindow,
		},
	};
}

export function mapCatalogToModelOptions(catalog: readonly ModelCatalogEntry[]): ModelOption[] {
	return catalog.map((entry, idx) => mapCatalogEntryToModelOption(entry, idx));
}

export function ensureModelOption(options: readonly ModelOption[], modelId?: string | null): ModelOption[] {
	if (!modelId || options.some((opt) => opt.id === modelId)) {
		return [...options];
	}
	const [providerPart, ...rest] = modelId.split("/");
	const name = rest.length > 0 ? rest.join("/") : modelId;
	const power = computePowerLevel({ reasoning: 8, speed: 8, contextTokens: 200_000 });
	const fallbackOption: ModelOption = {
		id: modelId,
		name,
		shortName: name,
		code: `UNIT // ${String(options.length + 1).padStart(2, "0")}`,
		role: "Custom Endpoint",
		provider: providerPart || "custom",
		characterImage: CHARACTER_PLACEHOLDER_IMAGE,
		characterKey: getCharacterKey(modelId),
		power,
		tier: getPowerTier(power),
		stats: {
			reasoning: 8,
			speed: 8,
			context: "200K",
			contextTokens: 200_000,
		},
	};
	return [fallbackOption, ...options];
}

/** Power level + tier, derived from stats when the option was built by hand (e.g. UI kit demo data). */
export function resolveModelPower(option: ModelOption): { power: number; tier: CharacterTier } {
	const power =
		option.power ??
		computePowerLevel({
			reasoning: option.stats?.reasoning ?? 8,
			speed: option.stats?.speed ?? 8,
			contextTokens: option.stats?.contextTokens ?? parseContextLabel(option.stats?.context),
		});
	return { power, tier: option.tier ?? getPowerTier(power) };
}

export function getModelDisplayName(option: ModelOption): string {
	return option.shortName ?? getShortModelName(option.name);
}

/** Big "price tag" for the showroom: value + caption. */
export function getModelPriceTag(option: ModelOption): { value: string; caption: string } {
	const pricing = option.pricing?.trim();
	if (!pricing) return { value: "—", caption: "цена не указана" };
	if (pricing.startsWith("OAuth")) return { value: "$0", caption: "входит в подписку" };
	if (pricing === "Free / Local") return { value: "$0", caption: "локальная модель" };
	return { value: pricing.replace("/", " / "), caption: "за 1M токенов · вход / выход" };
}
