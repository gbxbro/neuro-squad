import { Output, stepCountIs, streamText, type ToolSet } from "ai";
import type {
  LlmRunner,
  ModelCatalogEntry,
  ProviderStatus,
  ResolvedModel,
  ResolveModelParams,
  RunAgentOptions,
  RunAgentResult,
} from "../../domain/types";
import { runClaudeCodeAgent } from "./claude-code-oauth";
import {
  classifyProviderError,
  formatStreamError,
  isBillingOrQuotaError,
  isTransientProviderError,
  sleepWithAbort,
} from "./error-classifier";
import {
  ANTIGRAVITY_SUPPORTED_MODELS,
  getGoogleAntigravityAuthStatus,
  runGoogleAntigravityAgent,
} from "./google-antigravity-oauth";
import { calculateCost, parseModelId, resolveModel } from "./model-catalog";
import { buildProviderOptions, createLanguageModel, getProviderStatuses } from "./provider-registry";

export interface VercelLlmRunnerOptions {
  getCatalog?: () => readonly ModelCatalogEntry[] | undefined;
  env?: Record<string, string | undefined>;
  transientRetryDelaysMs?: number[];
}

const DEFAULT_TRANSIENT_RETRY_DELAYS_MS = [3_000, 8_000, 15_000];

export class VercelLlmRunner implements LlmRunner {
  private readonly getCatalog?: () => readonly ModelCatalogEntry[] | undefined;
  private readonly env: Record<string, string | undefined>;
  private readonly transientRetryDelaysMs: number[];

  constructor(options: VercelLlmRunnerOptions = {}) {
    this.getCatalog = options.getCatalog;
    this.env = options.env ?? process.env;
    this.transientRetryDelaysMs = options.transientRetryDelaysMs ?? DEFAULT_TRANSIENT_RETRY_DELAYS_MS;
  }

  resolveModel(params: ResolveModelParams): ResolvedModel {
    const catalog = params.catalog ?? (this.getCatalog?.() as ModelCatalogEntry[] | undefined);
    return resolveModel({ ...params, catalog });
  }

  calculateCost(modelId: string, inputTokens: number, outputTokens: number, catalog?: ModelCatalogEntry[]): number {
    return calculateCost(modelId, inputTokens, outputTokens, catalog ?? this.getCatalog?.());
  }

  getProviderStatuses(): ProviderStatus[] {
    return getProviderStatuses(this.env);
  }

  async runAgent<TOutput = string>(options: RunAgentOptions<TOutput>): Promise<RunAgentResult<TOutput>> {
    const startedAt = Date.now();
    const catalog = this.getCatalog?.();
    const parsed = parseModelId(options.modelId, catalog);

    if (parsed.provider === "claude-code") {
      return runClaudeCodeAgent(options, parsed.model, startedAt, this.env);
    }

    if (parsed.provider === "google-antigravity") {
      return runGoogleAntigravityAgent(options, parsed.model, startedAt, this.env);
    }

    const canFallbackToGoogleAntigravity =
      parsed.provider === "google" &&
      ANTIGRAVITY_SUPPORTED_MODELS.has(parsed.model) &&
      getGoogleAntigravityAuthStatus(this.env).configured;

    // If user chose `google/gemini-4-{neon,carbon,hydrogen}` without an AI Studio key
    // (or AI Studio is Free Tier while Google AI Pro OAuth is active), route directly to OAuth.
    if (canFallbackToGoogleAntigravity && !this.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim()) {
      options.onStatus?.(
        `GOOGLE_GENERATIVE_AI_API_KEY не задан — запуск ${parsed.model} через подписку Google AI Pro (Antigravity OAuth)...`,
      );
      return runGoogleAntigravityAgent(options, parsed.model, startedAt, this.env);
    }

    const model = createLanguageModel(options.modelId, catalog, this.env);
    const maxSteps = options.maxSteps === null ? 1000 : (options.maxSteps ?? 25);
    const maxOutputTokens =
      typeof options.maxOutputTokens === "number" && options.maxOutputTokens > 0 ? options.maxOutputTokens : undefined;
    // OpenAI Codex OAuth (/codex/responses) reasoning models do not support temperature.
    const temperature =
      parsed.provider !== "openai-codex" &&
      typeof options.temperature === "number" &&
      Number.isFinite(options.temperature)
        ? Math.max(0, Math.min(2, options.temperature))
        : undefined;
    const tools = options.tools as ToolSet | undefined;
    const providerOptions = buildProviderOptions(parsed.provider, options.reasoningEffort);

    const metaParts: string[] = [];
    if (options.reasoningEffort) metaParts.push(`effort: ${options.reasoningEffort}`);
    if (temperature !== undefined) metaParts.push(`temp: ${temperature.toFixed(1)}`);
    const metaLabel = metaParts.length > 0 ? ` (${metaParts.join(", ")})` : "";
    options.onStatus?.(`Подключение к ${options.modelId}${metaLabel}...`);

    const consumeFullStream = async (
      fullStream: AsyncIterable<{
        type: string;
        text?: string;
        toolName?: string;
        input?: unknown;
        output?: unknown;
        toolCallId?: string;
        error?: unknown;
        usage?: { inputTokens?: number; outputTokens?: number };
      }>,
    ): Promise<{ streamError: unknown; emittedOutput: boolean }> => {
      let streamError: unknown = null;
      let emittedOutput = false;

      for await (const part of fullStream) {
        if (part.type === "error") {
          streamError = part.error;
        } else if (part.type === "text-delta" && typeof part.text === "string") {
          emittedOutput = true;
          options.onTextDelta?.(part.text);
        } else if (part.type === "reasoning-delta" && typeof part.text === "string") {
          options.onReasoningDelta?.(part.text);
        } else if (part.type === "tool-call" && part.toolName) {
          emittedOutput = true;
          options.onToolCall?.(part.toolName, part.input, part.toolCallId);
        } else if (part.type === "tool-result" && part.toolName) {
          emittedOutput = true;
          options.onToolResult?.(part.toolName, part.output, part.toolCallId);
        } else if (part.type === "tool-error" && part.toolName) {
          emittedOutput = true;
          options.onToolResult?.(
            part.toolName,
            { ok: false, error: part.error instanceof Error ? part.error.message : String(part.error) },
            part.toolCallId,
          );
        }
      }

      return { streamError, emittedOutput };
    };

    const shouldFallbackToAntigravity = (err: unknown, emittedOutput: boolean): boolean => {
      if (!canFallbackToGoogleAntigravity || emittedOutput || options.signal?.aborted) return false;
      const category = classifyProviderError(err).category;
      return isBillingOrQuotaError(err) || category === "auth_error";
    };

    const maxOuterAttempts = 1 + this.transientRetryDelaysMs.length;

    for (let outerAttempt = 1; outerAttempt <= maxOuterAttempts; outerAttempt++) {
      if (options.signal?.aborted) {
        const abortErr = new Error("Aborted");
        abortErr.name = "AbortError";
        throw abortErr;
      }

      const baseParams = {
        model,
        system: options.system,
        prompt: options.prompt,
        tools,
        maxRetries: 3,
        ...(maxOutputTokens ? { maxOutputTokens } : {}),
        ...(temperature !== undefined ? { temperature } : {}),
        stopWhen: stepCountIs(maxSteps),
        providerOptions: providerOptions as Parameters<typeof streamText>[0]["providerOptions"],
        abortSignal: options.signal,
        onError: () => {
          // Handled cleanly via fullStream error part + thrown error event
        },
      };

      if (options.outputSchema) {
        const result = streamText({
          ...baseParams,
          output: Output.object({ schema: options.outputSchema }),
        });

        const { streamError, emittedOutput } = await consumeFullStream(
          result.fullStream as unknown as AsyncIterable<{ type: string }>,
        );

        if (streamError) {
          if (shouldFallbackToAntigravity(streamError, emittedOutput)) {
            options.onStatus?.(
              `AI Studio отклонил ${parsed.model} (Free Tier / квота) — переключение на подписку Google AI Pro (Antigravity OAuth)...`,
            );
            return runGoogleAntigravityAgent(options, parsed.model, startedAt, this.env);
          }
          const canRetry =
            !emittedOutput &&
            outerAttempt < maxOuterAttempts &&
            !options.signal?.aborted &&
            isTransientProviderError(streamError);
          if (canRetry) {
            const delayMs = this.transientRetryDelaysMs[outerAttempt - 1] ?? 5_000;
            options.onStatus?.(
              `Провайдер ${options.modelId} временно перегружен — повтор через ${Math.round(delayMs / 1000)} сек (раунд ${outerAttempt + 1}/${maxOuterAttempts})...`,
            );
            await sleepWithAbort(delayMs, options.signal);
            continue;
          }
          throw formatStreamError(options.modelId, streamError);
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

      const result = streamText(baseParams);

      const { streamError, emittedOutput } = await consumeFullStream(
        result.fullStream as unknown as AsyncIterable<{ type: string }>,
      );

      if (streamError) {
        if (shouldFallbackToAntigravity(streamError, emittedOutput)) {
          options.onStatus?.(
            `AI Studio отклонил ${parsed.model} (Free Tier / квота) — переключение на подписку Google AI Pro (Antigravity OAuth)...`,
          );
          return runGoogleAntigravityAgent(options, parsed.model, startedAt, this.env);
        }
        const canRetry =
          !emittedOutput &&
          outerAttempt < maxOuterAttempts &&
          !options.signal?.aborted &&
          isTransientProviderError(streamError);
        if (canRetry) {
          const delayMs = this.transientRetryDelaysMs[outerAttempt - 1] ?? 5_000;
          options.onStatus?.(
            `Провайдер ${options.modelId} временно перегружен — повтор через ${Math.round(delayMs / 1000)} сек (раунд ${outerAttempt + 1}/${maxOuterAttempts})...`,
          );
          await sleepWithAbort(delayMs, options.signal);
          continue;
        }
        throw formatStreamError(options.modelId, streamError);
      }

      const [text, usage, steps] = await Promise.all([result.text, result.totalUsage, result.steps]);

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

    throw new Error(`[${options.modelId}] Превышено число попыток подключения к провайдеру.`);
  }
}

export function createLlmRunner(options?: VercelLlmRunnerOptions): LlmRunner {
  return new VercelLlmRunner(options);
}
