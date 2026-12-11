import { CHARACTER_ART_DIR } from "./assets";

export type CharacterTier = "S" | "A" | "B" | "C";

export const TIER_ORDER: readonly CharacterTier[] = ["S", "A", "B", "C"];

export const TIER_RANK: Record<CharacterTier, number> = {
  S: 0,
  A: 1,
  B: 2,
  C: 3,
};

export interface CharacterStats {
  /** Reasoning depth, 1 – 10. */
  reasoning: number;
  /** Response speed, 1 – 10. */
  speed: number;
  /** Context window in tokens. */
  contextTokens?: number;
}

export interface TierStyle {
  label: string;
  hex: string;
  rgb: string;
}

export const TIER_STYLES: Record<CharacterTier, TierStyle> = {
  S: { label: "S-TIER", hex: "#ff3d8b", rgb: "255, 61, 139" },
  A: { label: "A-TIER", hex: "#8b5cf6", rgb: "139, 92, 246" },
  B: { label: "B-TIER", hex: "#0ea5e9", rgb: "14, 165, 233" },
  C: { label: "C-TIER", hex: "#64748b", rgb: "100, 116, 139" },
};

function contextScore(contextTokens?: number): number {
  if (!contextTokens || contextTokens <= 0) return 7;
  if (contextTokens >= 1_000_000) return 10;
  if (contextTokens >= 400_000) return 8.5;
  if (contextTokens >= 200_000) return 7;
  if (contextTokens >= 128_000) return 6;
  return 5;
}

/** Overall "power level" (0 – 100): reasoning dominates, speed and memory (context) add up. */
export function computePowerLevel(stats: CharacterStats): number {
  const reasoning = Math.max(0, Math.min(10, stats.reasoning));
  const speed = Math.max(0, Math.min(10, stats.speed));
  return Math.round(reasoning * 6 + speed * 2.5 + contextScore(stats.contextTokens) * 1.5);
}

export function getPowerTier(power: number): CharacterTier {
  if (power >= 88) return "S";
  if (power >= 80) return "A";
  if (power >= 70) return "B";
  return "C";
}

export interface FactionMeta {
  /** Faction (provider) display name. */
  label: string;
  /** How the squad gets access: subscription / API key / local. */
  access: string;
}

const FACTIONS: Record<string, FactionMeta> = {
  "claude-code": { label: "Claude Code", access: "OAuth-подписка" },
  "openai-codex": { label: "ChatGPT Codex", access: "OAuth-подписка" },
  "google-antigravity": { label: "Google AI Pro", access: "OAuth-подписка" },
  anthropic: { label: "Anthropic", access: "API-ключ" },
  openai: { label: "OpenAI", access: "API-ключ" },
  google: { label: "Google", access: "API-ключ" },
  "openai-compatible": { label: "Совместимый API", access: "Свой эндпоинт" },
};

export function getFactionMeta(provider: string): FactionMeta {
  const known = FACTIONS[provider];
  if (known) return known;
  const label = provider
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
  return { label: label || "Custom", access: "Свой эндпоинт" };
}

export const ARCHETYPE_DESCRIPTIONS: Record<string, string> = {
  "Deep Reasoning Core": "Глубокий анализ, архитектура и сложные многошаговые планы.",
  "Orchestrator Core": "Универсальный лидер отряда: код, ревью и планирование.",
  "Balanced Synth Unit": "Баланс скорости и качества для ежедневной разработки.",
  "Rapid Recon Unit": "Молниеносная разведка кода и дешёвые итерации.",
  "Autonomous Agent": "Самостоятельный агент общего назначения.",
  "Custom Endpoint": "Пользовательская модель вне каталога.",
};

export function getArchetypeDescription(archetype: string): string {
  return ARCHETYPE_DESCRIPTIONS[archetype] ?? "Нейроагент оркестратора.";
}

/** Drops the access suffix from catalog labels: "Claude Sonnet (Подписка OAuth)" → "Claude Sonnet". */
export function getShortModelName(label: string): string {
  const short = label.replace(/\s*\([^)]*\)\s*$/, "").trim();
  return short || label;
}

const CHARACTER_FAMILIES: ReadonlyArray<readonly [RegExp, string]> = [
  [/opus/, "claude-opus"],
  [/sonnet/, "claude-sonnet"],
  [/haiku/, "claude-haiku"],
  [/fable/, "claude-fable"],
  [/luna/, "gpt-luna"],
  [/terra/, "gpt-terra"],
  [/(^|[-./\s])sol($|[-./\s])/, "gpt-sol"],
  [/astra/, "gpt-astra"],
  [/flash-lite/, "gemini-flash-lite"],
  [/flash/, "gemini-flash"],
  [/hydrogen/, "gemini-hydrogen"],
  [/neon/, "gemini-neon"],
  [/carbon/, "gemini-carbon"],
];

/**
 * Character identity is shared across access channels: `claude-code/opus` and `anthropic/claude-opus-5-5`
 * are the same "hero", so both resolve to `claude-opus`.
 */
export function getCharacterKey(modelId: string, label = ""): string {
  const modelPart = modelId.split("/").slice(1).join("/") || modelId;
  const haystack = `${modelPart} ${label}`.toLowerCase();
  for (const [pattern, key] of CHARACTER_FAMILIES) {
    if (pattern.test(haystack)) return key;
  }
  return (
    modelId
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "unknown"
  );
}

/**
 * Drop-in character art convention: put a transparent PNG at
 * `public/assets/characters/<character-key>.png` (e.g. `claude-opus.png`, `gpt-sol.png`, `gemini-flash.png`)
 * and it appears automatically; missing files fall back to the placeholder.
 */
export function getCharacterArtPath(characterKey: string): string {
  return `${CHARACTER_ART_DIR}/${characterKey}.png`;
}
