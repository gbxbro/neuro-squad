import type { ReasoningEffort } from "../api/contracts";

export interface EffortUnderglowStyle {
	hex: string;
	rgb: string;
	/** Short HUD label (Latin, pixel font). */
	label: string;
	/** Human-friendly loadout name shown in the character select. */
	name: string;
}

export const EFFORT_LEVELS: readonly ReasoningEffort[] = ["low", "medium", "high", "max"];

/** Reasoning effort → neon underglow color (max = intense red). */
export const EFFORT_UNDERGLOW: Record<ReasoningEffort, EffortUnderglowStyle> = {
	low: { hex: "#22d3ee", rgb: "34, 211, 238", label: "LOW", name: "Эконом" },
	medium: { hex: "#6366f1", rgb: "99, 102, 241", label: "MED", name: "Баланс" },
	high: { hex: "#f97316", rgb: "249, 115, 22", label: "HIGH", name: "Форсаж" },
	max: { hex: "#ff1e38", rgb: "255, 30, 56", label: "MAX", name: "Ярость" },
};

export function getEffortGlow(effort?: ReasoningEffort | null): EffortUnderglowStyle {
	return (effort && EFFORT_UNDERGLOW[effort]) || EFFORT_UNDERGLOW.medium;
}

export function stepEffort(effort: ReasoningEffort, delta: 1 | -1): ReasoningEffort {
	const idx = EFFORT_LEVELS.indexOf(effort);
	const next = Math.max(0, Math.min(EFFORT_LEVELS.length - 1, (idx === -1 ? 1 : idx) + delta));
	return EFFORT_LEVELS[next] ?? effort;
}

/** Clamps sampling temperature into the supported 0.0 – 2.0 range (fallback 0.7). */
export function normalizeTemperature(temperature?: number | null): number {
	if (typeof temperature !== "number" || !Number.isFinite(temperature)) return 0.7;
	return Math.max(0, Math.min(2, temperature));
}

/**
 * Temperature → neon spread factor (0 = laser-thin crisp tube, 1 = wide blurred sports-car underglow).
 * Saturates at 1.5, the UI slider maximum.
 */
export function temperatureSpread(temperature?: number | null): number {
	return Math.min(1, normalizeTemperature(temperature) / 1.5);
}
