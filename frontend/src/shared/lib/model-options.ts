import type { ModelCatalogEntry } from "../api/contracts";
import type { ModelOption } from "../ui/model-select";
import { CHARACTER_PLACEHOLDER_IMAGE } from "./assets";

export interface ModelVisualOverride {
  characterImage?: string;
  accentColor?: string;
  role?: string;
  reasoning?: number;
  speed?: number;
}

/**
 * Per-model visual override registry.
 * Populate entries by `model.id` once unique character art is ready;
 * all unlisted models fall back to `CHARACTER_PLACEHOLDER_IMAGE`.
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

function formatPricing(entry: ModelCatalogEntry): string {
  if (entry.provider === "claude-code" || entry.provider === "openai-codex") {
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

  return {
    id: entry.id,
    name: entry.label,
    code: `UNIT // ${unitNumber}`,
    role: override?.role ?? inferred.role,
    provider: entry.provider,
    pricing: formatPricing(entry),
    characterImage: override?.characterImage ?? CHARACTER_PLACEHOLDER_IMAGE,
    accentColor: override?.accentColor,
    stats: {
      reasoning: override?.reasoning ?? inferred.reasoning,
      speed: override?.speed ?? inferred.speed,
      context: formatContextWindow(entry.contextWindow),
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
  const fallbackOption: ModelOption = {
    id: modelId,
    name: rest.length > 0 ? rest.join("/") : modelId,
    code: `UNIT // ${String(options.length + 1).padStart(2, "0")}`,
    role: "Custom Endpoint",
    provider: providerPart || "custom",
    characterImage: CHARACTER_PLACEHOLDER_IMAGE,
    stats: {
      reasoning: 8,
      speed: 8,
      context: "200K",
    },
  };
  return [fallbackOption, ...options];
}
