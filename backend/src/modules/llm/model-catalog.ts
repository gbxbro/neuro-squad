import {
  ProviderIdSchema,
  type AgentRole,
  type ModelCatalogEntry,
  type ModelPreset,
  type ProviderId,
  type ReasoningEffort,
  type ResolvedModel,
  type ResolveModelParams,
  type RoleEffortMap,
} from "../../domain/types";

// ---------------------------------------------------------------------------
// Default Model Catalog & Presets (USD per 1M tokens)
// ---------------------------------------------------------------------------

export const DEFAULT_MODEL_CATALOG: readonly ModelCatalogEntry[] = [
  // Claude Pro/Max Subscription via official Claude Code OAuth ($0 API cost)
  {
    id: "claude-code/sonnet",
    provider: "claude-code",
    model: "sonnet",
    label: "Claude Sonnet (Подписка OAuth)",
    inputCostPer1M: 0,
    outputCostPer1M: 0,
    contextWindow: 1_000_000,
  },
  {
    id: "claude-code/opus",
    provider: "claude-code",
    model: "opus",
    label: "Claude Opus (Подписка OAuth)",
    inputCostPer1M: 0,
    outputCostPer1M: 0,
    contextWindow: 1_000_000,
  },

  // ChatGPT Plus/Pro Subscription via official OpenAI Codex OAuth ($0 API cost)
  {
    id: "openai-codex/gpt-6-luna",
    provider: "openai-codex",
    model: "gpt-6-luna",
    label: "GPT-6 Luna (ChatGPT OAuth)",
    inputCostPer1M: 0,
    outputCostPer1M: 0,
    contextWindow: 1_050_000,
  },
  {
    id: "openai-codex/gpt-6.1-terra",
    provider: "openai-codex",
    model: "gpt-6.1-terra",
    label: "GPT-6.1 Terra (ChatGPT OAuth)",
    inputCostPer1M: 0,
    outputCostPer1M: 0,
    contextWindow: 1_050_000,
  },
  {
    id: "openai-codex/gpt-6.2-sol",
    provider: "openai-codex",
    model: "gpt-6.2-sol",
    label: "GPT-6.2 Sol (ChatGPT OAuth)",
    inputCostPer1M: 0,
    outputCostPer1M: 0,
    contextWindow: 1_050_000,
  },
  {
    id: "openai-codex/gpt-6.2-astra",
    provider: "openai-codex",
    model: "gpt-6.2-astra",
    label: "GPT-6.2 Astra (ChatGPT OAuth)",
    inputCostPer1M: 0,
    outputCostPer1M: 0,
    contextWindow: 1_050_000,
  },

  // Google AI Pro / Ultra Subscription via Google Antigravity OAuth ACP ($0 API cost)
  {
    id: "google-antigravity/gemini-4-hydrogen",
    provider: "google-antigravity",
    model: "gemini-4-hydrogen",
    label: "Gemini 4 Hydrogen (Google AI Pro OAuth)",
    inputCostPer1M: 0,
    outputCostPer1M: 0,
    contextWindow: 1_048_576,
  },
  {
    id: "google-antigravity/gemini-4-neon",
    provider: "google-antigravity",
    model: "gemini-4-neon",
    label: "Gemini 4 Neon (Google AI Pro OAuth)",
    inputCostPer1M: 0,
    outputCostPer1M: 0,
    contextWindow: 1_048_576,
  },
  {
    id: "google-antigravity/gemini-4-carbon",
    provider: "google-antigravity",
    model: "gemini-4-carbon",
    label: "Gemini 4 Carbon (Google AI Pro OAuth)",
    inputCostPer1M: 0,
    outputCostPer1M: 0,
    contextWindow: 1_048_576,
  },

    // Anthropic (Claude 5.5 / Fable 5.2 — API Console)
  {
    id: "anthropic/claude-haiku-5-5",
    provider: "anthropic",
    model: "claude-haiku-5-5",
    label: "Claude Haiku 5.5",
    inputCostPer1M: 0.1,
    outputCostPer1M: 0.5,
    contextWindow: 1_000_000,
  },
  {
    id: "anthropic/claude-sonnet-5-5",
    provider: "anthropic",
    model: "claude-sonnet-5-5",
    label: "Claude Sonnet 5.5",
    inputCostPer1M: 2.0,
    outputCostPer1M: 10.0,
    contextWindow: 1_000_000,
  },
  {
    id: "anthropic/claude-opus-5-5",
    provider: "anthropic",
    model: "claude-opus-5-5",
    label: "Claude Opus 5.5",
    inputCostPer1M: 4.0,
    outputCostPer1M: 20.0,
    contextWindow: 1_000_000,
  },
  {
    id: "anthropic/claude-fable-5-2",
    provider: "anthropic",
    model: "claude-fable-5-2",
    label: "Claude Fable 5.2",
    inputCostPer1M: 8.0,
    outputCostPer1M: 40.0,
    contextWindow: 1_000_000,
  },

  // OpenAI (GPT-6 / 6.1 / 6.2)
  {
    id: "openai/gpt-6-luna",
    provider: "openai",
    model: "gpt-6-luna",
    label: "GPT-6 Luna",
    inputCostPer1M: 0.1,
    outputCostPer1M: 0.5,
    contextWindow: 1_050_000,
  },
  {
    id: "openai/gpt-6.1-terra",
    provider: "openai",
    model: "gpt-6.1-terra",
    label: "GPT-6.1 Terra",
    inputCostPer1M: 1.0,
    outputCostPer1M: 5.0,
    contextWindow: 1_050_000,
  },
  {
    id: "openai/gpt-6.2-sol",
    provider: "openai",
    model: "gpt-6.2-sol",
    label: "GPT-6.2 Sol",
    inputCostPer1M: 2.0,
    outputCostPer1M: 10.0,
    contextWindow: 1_050_000,
  },
  {
    id: "openai/gpt-6.2-astra",
    provider: "openai",
    model: "gpt-6.2-astra",
    label: "GPT-6.2 Astra",
    inputCostPer1M: 8.0,
    outputCostPer1M: 40.0,
    contextWindow: 1_050_000,
  },

  // Google Gemini (Gemini 3.5 / 3.8 / 4)
  {
    id: "google/gemini-3.5-flash-lite",
    provider: "google",
    model: "gemini-3.5-flash-lite",
    label: "Gemini 3.5 Flash-Lite",
    inputCostPer1M: 0.3,
    outputCostPer1M: 2.5,
    contextWindow: 1_048_576,
  },
  {
    id: "google/gemini-3.8-flash",
    provider: "google",
    model: "gemini-3.8-flash",
    label: "Gemini 3.8 Flash",
    inputCostPer1M: 0.75,
    outputCostPer1M: 3.75,
    contextWindow: 1_048_576,
  },
  {
    id: "google/gemini-4-hydrogen",
    provider: "google",
    model: "gemini-4-hydrogen",
    label: "Gemini 4 Hydrogen",
    inputCostPer1M: 1.5,
    outputCostPer1M: 7.5,
    contextWindow: 1_048_576,
  },
  {
    id: "google/gemini-4-neon",
    provider: "google",
    model: "gemini-4-neon",
    label: "Gemini 4 Neon",
    inputCostPer1M: 3.0,
    outputCostPer1M: 15.0,
    contextWindow: 1_048_576,
  },
  {
    id: "google/gemini-4-carbon",
    provider: "google",
    model: "gemini-4-carbon",
    label: "Gemini 4 Carbon",
    inputCostPer1M: 4.0,
    outputCostPer1M: 20.0,
    contextWindow: 1_048_576,
  },
];

export const DEFAULT_ROLE_EFFORTS: Record<AgentRole, ReasoningEffort> = {
  scout: "low",
  researcher: "medium",
  planner: "high",
  coder: "medium",
  reviewer: "high",
};

export const DEFAULT_MODEL_PRESETS: readonly ModelPreset[] = [
  {
    id: "economy",
    label: "Эконом",
    description: "Быстро и дёшево",
    roles: {
      scout: "google/gemini-3.5-flash-lite",
      researcher: "google/gemini-3.8-flash",
      planner: "google/gemini-4-hydrogen",
      coder: "google/gemini-3.8-flash",
      reviewer: "google/gemini-4-hydrogen",
    },
    efforts: {
      scout: "low",
      researcher: "low",
      planner: "medium",
      coder: "medium",
      reviewer: "medium",
    },
  },
  {
    id: "balanced",
    label: "Баланс",
    description: "Цена / качество",
    roles: {
      scout: "anthropic/claude-sonnet-5-5",
      researcher: "anthropic/claude-sonnet-5-5",
      planner: "anthropic/claude-opus-5-5",
      coder: "anthropic/claude-sonnet-5-5",
      reviewer: "anthropic/claude-opus-5-5",
    },
    efforts: {
      scout: "low",
      researcher: "medium",
      planner: "high",
      coder: "medium",
      reviewer: "high",
    },
  },
  {
    id: "maximum",
    label: "Максимум",
    description: "Топ-качество",
    roles: {
      scout: "google/gemini-3.8-flash",
      researcher: "google/gemini-4-carbon",
      planner: "anthropic/claude-fable-5-2",
      coder: "anthropic/claude-opus-5-5",
      reviewer: "openai/gpt-6.2-astra",
    },
    efforts: {
      scout: "low",
      researcher: "high",
      planner: "max",
      coder: "high",
      reviewer: "max",
    },
  },
];

export function resolveEffort(params: {
  role: AgentRole;
  settingsRoleEfforts?: RoleEffortMap | null;
  presetEfforts?: RoleEffortMap | null;
  runEffortOverrides?: RoleEffortMap | null;
}): ReasoningEffort {
  return (
    params.runEffortOverrides?.[params.role] ??
    params.presetEfforts?.[params.role] ??
    params.settingsRoleEfforts?.[params.role] ??
    DEFAULT_ROLE_EFFORTS[params.role]
  );
}

function findCatalogEntry(modelId: string, catalog?: readonly ModelCatalogEntry[]): ModelCatalogEntry | null {
  if (catalog) {
    const customMatch = catalog.find((entry) => entry.id === modelId);
    if (customMatch) return customMatch;
  }
  return DEFAULT_MODEL_CATALOG.find((entry) => entry.id === modelId) ?? null;
}

export function parseModelId(
  modelId: string,
  catalog?: readonly ModelCatalogEntry[],
): { provider: ProviderId; model: string; catalogEntry: ModelCatalogEntry | null } {
  const catalogEntry = findCatalogEntry(modelId, catalog);
  if (catalogEntry) {
    return {
      provider: catalogEntry.provider,
      model: catalogEntry.model,
      catalogEntry,
    };
  }

  const slashIndex = modelId.indexOf("/");
  if (slashIndex <= 0 || slashIndex === modelId.length - 1) {
    throw new Error(
      `Invalid modelId "${modelId}". Expected "<provider>/<model>" (e.g. "anthropic/claude-sonnet-4-5").`,
    );
  }

  const rawProvider = modelId.slice(0, slashIndex);
  const model = modelId.slice(slashIndex + 1);
  const parsedProvider = ProviderIdSchema.safeParse(rawProvider);

  if (!parsedProvider.success) {
    throw new Error(
      `Unsupported LLM provider "${rawProvider}" in modelId "${modelId}". Supported: ${ProviderIdSchema.options.join(", ")}`,
    );
  }

  return {
    provider: parsedProvider.data,
    model,
    catalogEntry: null,
  };
}

/**
 * Resolves the model for a role using the 3-level priority chain:
 * 1. (Lowest)  `agents/*.md` defaultModel
 * 2. (Middle)  SQLite user settings (`role_defaults` / selected preset roles)
 * 3. (Highest) Per-run launch modal override (`runOverrides`)
 */
export function resolveModel(params: ResolveModelParams): ResolvedModel {
  const runOverride = params.runOverrides?.[params.role]?.trim();
  const presetChoice = params.presetRoles?.[params.role]?.trim();
  const settingsDefault = params.settingsRoleDefaults?.[params.role]?.trim();

  let selectedId: string;
  let source: ResolvedModel["source"];

  if (runOverride) {
    selectedId = runOverride;
    source = "run_override";
  } else if (presetChoice || settingsDefault) {
    selectedId = presetChoice || settingsDefault!;
    source = "user_settings";
  } else {
    selectedId = params.agentDefaultModel.trim();
    source = "agent_default";
  }

  const { provider, model, catalogEntry } = parseModelId(selectedId, params.catalog);

  return {
    modelId: selectedId,
    provider,
    model,
    source,
    catalogEntry,
  };
}

/**
 * Computes USD cost from token counts and model pricing (per 1M tokens).
 */
export function calculateCost(
  modelId: string,
  inputTokens: number,
  outputTokens: number,
  catalog?: readonly ModelCatalogEntry[],
): number {
  const entry = findCatalogEntry(modelId, catalog);
  if (!entry) return 0;

  const safeInput = Math.max(0, inputTokens);
  const safeOutput = Math.max(0, outputTokens);

  const rawCost = (safeInput / 1_000_000) * entry.inputCostPer1M + (safeOutput / 1_000_000) * entry.outputCostPer1M;

  return Number(rawCost.toFixed(6));
}
