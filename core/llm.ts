import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createOpenAI } from '@ai-sdk/openai';
import { Output, stepCountIs, streamText, type LanguageModel, type ToolSet } from 'ai';
import {
  ProviderIdSchema,
  type LlmRunner,
  type ModelCatalogEntry,
  type ModelPreset,
  type ProviderId,
  type ProviderStatus,
  type ResolvedModel,
  type ResolveModelParams,
  type RunAgentOptions,
  type RunAgentResult,
} from './types';

// ---------------------------------------------------------------------------
// Default Model Catalog & Presets (USD per 1M tokens)
// ---------------------------------------------------------------------------

export const DEFAULT_MODEL_CATALOG: readonly ModelCatalogEntry[] = [
  {
    id: 'anthropic/claude-haiku-4-5',
    provider: 'anthropic',
    model: 'claude-haiku-4-5',
    label: 'Claude Haiku 4.5',
    inputCostPer1M: 1.0,
    outputCostPer1M: 5.0,
    contextWindow: 200_000,
  },
  {
    id: 'anthropic/claude-sonnet-4-5',
    provider: 'anthropic',
    model: 'claude-sonnet-4-5',
    label: 'Claude Sonnet 4.5',
    inputCostPer1M: 3.0,
    outputCostPer1M: 15.0,
    contextWindow: 200_000,
  },
  {
    id: 'anthropic/claude-opus-4-1',
    provider: 'anthropic',
    model: 'claude-opus-4-1',
    label: 'Claude Opus 4.1',
    inputCostPer1M: 15.0,
    outputCostPer1M: 75.0,
    contextWindow: 200_000,
  },
  {
    id: 'openai/gpt-4.1-mini',
    provider: 'openai',
    model: 'gpt-4.1-mini',
    label: 'GPT-4.1 Mini',
    inputCostPer1M: 0.4,
    outputCostPer1M: 1.6,
    contextWindow: 1_000_000,
  },
  {
    id: 'openai/gpt-4.1',
    provider: 'openai',
    model: 'gpt-4.1',
    label: 'GPT-4.1',
    inputCostPer1M: 2.0,
    outputCostPer1M: 8.0,
    contextWindow: 1_000_000,
  },
  {
    id: 'openai/o3',
    provider: 'openai',
    model: 'o3',
    label: 'OpenAI o3',
    inputCostPer1M: 2.0,
    outputCostPer1M: 8.0,
    contextWindow: 200_000,
  },
  {
    id: 'google/gemini-2.5-flash',
    provider: 'google',
    model: 'gemini-2.5-flash',
    label: 'Gemini 2.5 Flash',
    inputCostPer1M: 0.3,
    outputCostPer1M: 2.5,
    contextWindow: 1_000_000,
  },
  {
    id: 'google/gemini-2.5-pro',
    provider: 'google',
    model: 'gemini-2.5-pro',
    label: 'Gemini 2.5 Pro',
    inputCostPer1M: 1.25,
    outputCostPer1M: 10.0,
    contextWindow: 1_000_000,
  },
];

export const DEFAULT_MODEL_PRESETS: readonly ModelPreset[] = [
  {
    id: 'economy',
    label: 'Эконом',
    description: 'Быстрые и недорогие модели для повседневных задач и разведки.',
    roles: {
      scout: 'google/gemini-2.5-flash',
      researcher: 'openai/gpt-4.1-mini',
      planner: 'openai/gpt-4.1-mini',
      coder: 'anthropic/claude-haiku-4-5',
      reviewer: 'openai/gpt-4.1-mini',
    },
  },
  {
    id: 'balanced',
    label: 'Баланс',
    description: 'Оптимальное соотношение скорости, цены и качества кода.',
    roles: {
      scout: 'anthropic/claude-haiku-4-5',
      researcher: 'anthropic/claude-sonnet-4-5',
      planner: 'anthropic/claude-sonnet-4-5',
      coder: 'anthropic/claude-sonnet-4-5',
      reviewer: 'anthropic/claude-sonnet-4-5',
    },
  },
  {
    id: 'maximum',
    label: 'Максимум',
    description: 'Флагманские модели для сложной архитектуры и глубокого ревью.',
    roles: {
      scout: 'anthropic/claude-sonnet-4-5',
      researcher: 'google/gemini-2.5-pro',
      planner: 'anthropic/claude-opus-4-1',
      coder: 'anthropic/claude-sonnet-4-5',
      reviewer: 'anthropic/claude-opus-4-1',
    },
  },
];

// ---------------------------------------------------------------------------
// Helpers: Parsing, Priority Resolution, Cost, Provider Statuses
// ---------------------------------------------------------------------------

function findCatalogEntry(
  modelId: string,
  catalog?: readonly ModelCatalogEntry[],
): ModelCatalogEntry | null {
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

  const slashIndex = modelId.indexOf('/');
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
      `Unsupported LLM provider "${rawProvider}" in modelId "${modelId}". Supported: ${ProviderIdSchema.options.join(', ')}`,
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
  let source: ResolvedModel['source'];

  if (runOverride) {
    selectedId = runOverride;
    source = 'run_override';
  } else if (presetChoice || settingsDefault) {
    selectedId = presetChoice || settingsDefault!;
    source = 'user_settings';
  } else {
    selectedId = params.agentDefaultModel.trim();
    source = 'agent_default';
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

  const rawCost =
    (safeInput / 1_000_000) * entry.inputCostPer1M +
    (safeOutput / 1_000_000) * entry.outputCostPer1M;

  return Number(rawCost.toFixed(6));
}

export function maskSecret(value: string | undefined): string | null {
  if (!value || value.trim().length === 0) return null;
  const trimmed = value.trim();
  if (trimmed.length <= 4) {
    return '****';
  }
  return `****${trimmed.slice(-4)}`;
}

export function getProviderStatuses(
  env: Record<string, string | undefined> = process.env,
): ProviderStatus[] {
  const anthropicKey = env.ANTHROPIC_API_KEY?.trim();
  const openaiKey = env.OPENAI_API_KEY?.trim();
  const googleKey = env.GOOGLE_GENERATIVE_AI_API_KEY?.trim();
  const compatBaseUrl = env.OPENAI_COMPATIBLE_BASE_URL?.trim();
  const compatKey = env.OPENAI_COMPATIBLE_API_KEY?.trim();

  return [
    {
      provider: 'anthropic',
      configured: Boolean(anthropicKey),
      maskedKey: maskSecret(anthropicKey),
    },
    {
      provider: 'openai',
      configured: Boolean(openaiKey),
      maskedKey: maskSecret(openaiKey),
    },
    {
      provider: 'google',
      configured: Boolean(googleKey),
      maskedKey: maskSecret(googleKey),
    },
    {
      provider: 'openai-compatible',
      configured: Boolean(compatBaseUrl),
      maskedKey: maskSecret(compatKey),
      baseUrl: compatBaseUrl ?? null,
    },
  ];
}

// ---------------------------------------------------------------------------
// Vercel AI SDK Model Factory & LlmRunner Implementation
// ---------------------------------------------------------------------------

export function createLanguageModel(
  modelId: string,
  catalog?: readonly ModelCatalogEntry[],
  env: Record<string, string | undefined> = process.env,
): LanguageModel {
  const { provider, model } = parseModelId(modelId, catalog);

  switch (provider) {
    case 'anthropic': {
      const apiKey = env.ANTHROPIC_API_KEY?.trim();
      if (!apiKey) {
        throw new Error('ANTHROPIC_API_KEY is not configured in .env');
      }
      const anthropic = createAnthropic({ apiKey });
      return anthropic(model);
    }
    case 'openai': {
      const apiKey = env.OPENAI_API_KEY?.trim();
      if (!apiKey) {
        throw new Error('OPENAI_API_KEY is not configured in .env');
      }
      const openai = createOpenAI({ apiKey });
      return openai(model);
    }
    case 'google': {
      const apiKey = env.GOOGLE_GENERATIVE_AI_API_KEY?.trim();
      if (!apiKey) {
        throw new Error('GOOGLE_GENERATIVE_AI_API_KEY is not configured in .env');
      }
      const google = createGoogleGenerativeAI({ apiKey });
      return google(model);
    }
    case 'openai-compatible': {
      const baseURL = env.OPENAI_COMPATIBLE_BASE_URL?.trim();
      if (!baseURL) {
        throw new Error('OPENAI_COMPATIBLE_BASE_URL is not configured in .env');
      }
      const apiKey = env.OPENAI_COMPATIBLE_API_KEY?.trim() || 'not-required';
      const compatible = createOpenAI({ baseURL, apiKey });
      return compatible.chat(model);
    }
  }
}

export interface VercelLlmRunnerOptions {
  getCatalog?: () => readonly ModelCatalogEntry[] | undefined;
  env?: Record<string, string | undefined>;
}

export class VercelLlmRunner implements LlmRunner {
  private readonly getCatalog?: () => readonly ModelCatalogEntry[] | undefined;
  private readonly env: Record<string, string | undefined>;

  constructor(options: VercelLlmRunnerOptions = {}) {
    this.getCatalog = options.getCatalog;
    this.env = options.env ?? process.env;
  }

  resolveModel(params: ResolveModelParams): ResolvedModel {
    const catalog = params.catalog ?? (this.getCatalog?.() as ModelCatalogEntry[] | undefined);
    return resolveModel({ ...params, catalog });
  }

  calculateCost(
    modelId: string,
    inputTokens: number,
    outputTokens: number,
    catalog?: ModelCatalogEntry[],
  ): number {
    return calculateCost(modelId, inputTokens, outputTokens, catalog ?? this.getCatalog?.());
  }

  getProviderStatuses(): ProviderStatus[] {
    return getProviderStatuses(this.env);
  }

  async runAgent<TOutput = string>(
    options: RunAgentOptions<TOutput>,
  ): Promise<RunAgentResult<TOutput>> {
    const startedAt = Date.now();
    const catalog = this.getCatalog?.();
    const model = createLanguageModel(options.modelId, catalog, this.env);
    const maxSteps = options.maxSteps ?? 20;
    const tools = options.tools as ToolSet | undefined;

    if (options.outputSchema) {
      const result = streamText({
        model,
        system: options.system,
        prompt: options.prompt,
        tools,
        stopWhen: stepCountIs(maxSteps),
        output: Output.object({ schema: options.outputSchema }),
        abortSignal: options.signal,
      });

      for await (const part of result.fullStream) {
        if (part.type === 'text-delta') {
          options.onTextDelta?.(part.text);
        } else if (part.type === 'reasoning-delta') {
          options.onReasoningDelta?.(part.text);
        } else if (part.type === 'tool-call') {
          options.onToolCall?.(part.toolName, part.input, part.toolCallId);
        } else if (part.type === 'tool-result') {
          options.onToolResult?.(part.toolName, part.output, part.toolCallId);
        }
      }

      const [text, output, usage, steps] = await Promise.all([
        result.text,
        result.output,
        result.totalUsage,
        result.steps,
      ]);

      const inputTokens = usage.inputTokens ?? 0;
      const outputTokens = usage.outputTokens ?? 0;
      const costUsd = this.calculateCost(options.modelId, inputTokens, outputTokens);

      return {
        text,
        output: output as TOutput,
        modelId: options.modelId,
        inputTokens,
        outputTokens,
        costUsd,
        durationMs: Date.now() - startedAt,
        stepsCount: steps.length,
      };
    }

    const result = streamText({
      model,
      system: options.system,
      prompt: options.prompt,
      tools,
      stopWhen: stepCountIs(maxSteps),
      abortSignal: options.signal,
    });

    for await (const part of result.fullStream) {
      if (part.type === 'text-delta') {
        options.onTextDelta?.(part.text);
      } else if (part.type === 'reasoning-delta') {
        options.onReasoningDelta?.(part.text);
      } else if (part.type === 'tool-call') {
        options.onToolCall?.(part.toolName, part.input, part.toolCallId);
      } else if (part.type === 'tool-result') {
        options.onToolResult?.(part.toolName, part.output, part.toolCallId);
      }
    }

    const [text, usage, steps] = await Promise.all([
      result.text,
      result.totalUsage,
      result.steps,
    ]);

    const inputTokens = usage.inputTokens ?? 0;
    const outputTokens = usage.outputTokens ?? 0;
    const costUsd = this.calculateCost(options.modelId, inputTokens, outputTokens);

    return {
      text,
      output: text as TOutput,
      modelId: options.modelId,
      inputTokens,
      outputTokens,
      costUsd,
      durationMs: Date.now() - startedAt,
      stepsCount: steps.length,
    };
  }
}

export function createLlmRunner(options?: VercelLlmRunnerOptions): LlmRunner {
  return new VercelLlmRunner(options);
}
