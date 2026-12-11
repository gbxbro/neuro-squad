import { describe, expect, test } from "bun:test";
import {
  buildProviderOptions,
  calculateCost,
  createLlmRunner,
  DEFAULT_MODEL_PRESETS,
  maskSecret,
  parseModelId,
  classifyProviderError,
  formatStreamError,
  isBillingOrQuotaError,
  isTransientProviderError,
  resolveEffort,
  resolveModel,
} from "../backend/src/modules/llm";
import type { ModelCatalogEntry } from "../backend/src/domain/types";

describe("core/llm model resolution (3-level priority)", () => {
  test("Level 1 (fallback): uses agents/*.md defaultModel when no settings or override exist", () => {
    const resolved = resolveModel({
      role: "coder",
      agentDefaultModel: "anthropic/claude-sonnet-5-5",
    });

    expect(resolved.modelId).toBe("anthropic/claude-sonnet-5-5");
    expect(resolved.provider).toBe("anthropic");
    expect(resolved.model).toBe("claude-sonnet-5-5");
    expect(resolved.source).toBe("agent_default");
    expect(resolved.catalogEntry).not.toBeNull();
  });

  test("Level 2 (user settings): SQLite role_defaults and presets override agent defaultModel", () => {
    const fromRoleDefaults = resolveModel({
      role: "coder",
      agentDefaultModel: "anthropic/claude-sonnet-5-5",
      settingsRoleDefaults: {
        coder: "openai/gpt-6.2-sol",
      },
    });

    expect(fromRoleDefaults.modelId).toBe("openai/gpt-6.2-sol");
    expect(fromRoleDefaults.provider).toBe("openai");
    expect(fromRoleDefaults.source).toBe("user_settings");

    const economyPreset = DEFAULT_MODEL_PRESETS.find((p) => p.id === "economy")!;
    const fromPreset = resolveModel({
      role: "scout",
      agentDefaultModel: "anthropic/claude-haiku-5-5",
      settingsRoleDefaults: {
        scout: "openai/gpt-6.2-sol",
      },
      presetRoles: economyPreset.roles,
    });

    expect(fromPreset.modelId).toBe("google/gemini-3.5-flash-lite");
    expect(fromPreset.provider).toBe("google");
    expect(fromPreset.source).toBe("user_settings");
  });

  test("Level 3 (run override): launch modal per-run override beats settings and agent default", () => {
    const resolved = resolveModel({
      role: "planner",
      agentDefaultModel: "anthropic/claude-sonnet-5-5",
      settingsRoleDefaults: {
        planner: "openai/gpt-6.2-sol",
      },
      presetRoles: {
        planner: "google/gemini-4-hydrogen",
      },
      runOverrides: {
        planner: "anthropic/claude-opus-5-5",
      },
    });

    expect(resolved.modelId).toBe("anthropic/claude-opus-5-5");
    expect(resolved.provider).toBe("anthropic");
    expect(resolved.model).toBe("claude-opus-5-5");
    expect(resolved.source).toBe("run_override");
  });

  test("supports openai-codex ChatGPT OAuth subscription models with $0 API cost", () => {
    const resolved = resolveModel({
      role: "coder",
      agentDefaultModel: "anthropic/claude-sonnet-5-5",
      runOverrides: { coder: "openai-codex/gpt-6.1-terra" },
    });
    expect(resolved.provider).toBe("openai-codex");
    expect(resolved.model).toBe("gpt-6.1-terra");
    expect(resolved.source).toBe("run_override");
    expect(calculateCost("openai-codex/gpt-6.1-terra", 1_000_000, 500_000)).toBe(0);
  });

  test("supports claude-code OAuth subscription models with $0 API cost", () => {
    const sonnet = resolveModel({
      role: "coder",
      agentDefaultModel: "anthropic/claude-sonnet-5-5",
      runOverrides: { coder: "claude-code/sonnet" },
    });
    expect(sonnet.provider).toBe("claude-code");
    expect(sonnet.model).toBe("sonnet");
    expect(sonnet.catalogEntry?.inputCostPer1M).toBe(0);
    expect(sonnet.catalogEntry?.outputCostPer1M).toBe(0);
    expect(calculateCost("claude-code/sonnet", 500_000, 100_000)).toBe(0);

    const opus = parseModelId("claude-code/opus");
    expect(opus.provider).toBe("claude-code");
    expect(opus.model).toBe("opus");
    expect(calculateCost("claude-code/opus", 500_000, 100_000)).toBe(0);
  });

  test("supports openai-compatible custom models without failing catalog lookup", () => {
    const resolved = resolveModel({
      role: "coder",
      agentDefaultModel: "anthropic/claude-sonnet-5-5",
      runOverrides: {
        coder: "openai-compatible/qwen2.5-coder:32b",
      },
    });

    expect(resolved.provider).toBe("openai-compatible");
    expect(resolved.model).toBe("qwen2.5-coder:32b");
    expect(resolved.catalogEntry).toBeNull();
  });

  test("rejects invalid modelId or unsupported provider", () => {
    expect(() => parseModelId("no-slash-id")).toThrow(/Invalid modelId/);
    expect(() => parseModelId("bedrock/claude-3")).toThrow(/Unsupported LLM provider/);
  });
});

describe("core/llm cost calculation & provider statuses", () => {
  test("calculates cost_usd accurately from default and custom catalogs", () => {
    // claude-sonnet-5-5: $2 / 1M input, $10 / 1M output
    expect(calculateCost("anthropic/claude-sonnet-5-5", 1_000_000, 500_000)).toBe(7);
    expect(calculateCost("anthropic/claude-sonnet-5-5", 10_000, 2_000)).toBe(0.04);

    // claude-opus-5-5: $4 / 1M input, $20 / 1M output
    expect(calculateCost("anthropic/claude-opus-5-5", 500_000, 250_000)).toBe(7);

    // Custom catalog override
    const customCatalog: ModelCatalogEntry[] = [
      {
        id: "openai-compatible/local-coder",
        provider: "openai-compatible",
        model: "local-coder",
        label: "Local Coder",
        inputCostPer1M: 0.5,
        outputCostPer1M: 1.5,
      },
    ];
    expect(calculateCost("openai-compatible/local-coder", 200_000, 100_000, customCatalog)).toBe(0.25);

    // Unknown model & non-positive tokens return 0
    expect(calculateCost("openai-compatible/free-local", 50_000, 10_000)).toBe(0);
    expect(calculateCost("anthropic/claude-sonnet-5-5", 0, 0)).toBe(0);
  });

  test("masks provider secrets to last 4 chars and never leaks full keys", () => {
    expect(maskSecret("sk-ant-api03-secretvalue9876")).toBe("****9876");
    expect(maskSecret("abc")).toBe("****");
    expect(maskSecret("")).toBeNull();
    expect(maskSecret(undefined)).toBeNull();

    const runner = createLlmRunner({
      env: {
        ANTHROPIC_API_KEY: "sk-ant-1234567890abcd",
        OPENAI_API_KEY: "",
        GOOGLE_GENERATIVE_AI_API_KEY: "AIzaSyTestKey1234",
        OPENAI_COMPATIBLE_BASE_URL: "http://localhost:11434/v1",
      },
    });

    const statuses = runner.getProviderStatuses();
    const byProvider = new Map(statuses.map((s) => [s.provider, s]));

    expect(byProvider.get("google-antigravity")).toEqual({
      provider: "google-antigravity",
      configured: false,
      maskedKey: null,
      baseUrl: null,
      authMethod: null,
      accountLabel: null,
    });
    expect(calculateCost("google-antigravity/gemini-4-neon", 1_000_000, 1_000_000)).toBe(0);
    expect(buildProviderOptions("google-antigravity", "high")).toBeUndefined();
    expect(byProvider.get("claude-code")).toEqual({
      provider: "claude-code",
      configured: false,
      maskedKey: null,
      baseUrl: null,
      authMethod: null,
      accountLabel: null,
    });
    expect(byProvider.get("anthropic")).toEqual({
      provider: "anthropic",
      configured: true,
      maskedKey: "****abcd",
    });
    expect(byProvider.get("openai")).toEqual({
      provider: "openai",
      configured: false,
      maskedKey: null,
    });
    expect(byProvider.get("google")).toEqual({
      provider: "google",
      configured: true,
      maskedKey: "****1234",
    });
    expect(byProvider.get("openai-compatible")).toEqual({
      provider: "openai-compatible",
      configured: true,
      maskedKey: null,
      baseUrl: "http://localhost:11434/v1",
    });
  });
});

describe("core/llm reasoning effort & provider options", () => {
  test("resolves effort with priority: run override > preset > settings > default", () => {
    expect(resolveEffort({ role: "scout" })).toBe("low");
    expect(resolveEffort({ role: "planner" })).toBe("high");

    expect(
      resolveEffort({
        role: "coder",
        settingsRoleEfforts: { coder: "high" },
      }),
    ).toBe("high");

    expect(
      resolveEffort({
        role: "coder",
        settingsRoleEfforts: { coder: "high" },
        presetEfforts: { coder: "low" },
      }),
    ).toBe("low");

    expect(
      resolveEffort({
        role: "coder",
        settingsRoleEfforts: { coder: "low" },
        presetEfforts: { coder: "medium" },
        runEffortOverrides: { coder: "max" },
      }),
    ).toBe("max");
  });

  test("maps effort to provider-specific AI SDK providerOptions", () => {
    expect(buildProviderOptions("claude-code", "high")).toBeUndefined();
    expect(buildProviderOptions("openai-codex", "max")).toEqual({
      openai: { store: false, strictJsonSchema: false, reasoningEffort: "high" },
    });
    expect(buildProviderOptions("anthropic", "high")).toEqual({
      anthropic: { effort: "high" },
    });
    expect(buildProviderOptions("openai", "max")).toEqual({
      openai: { strictJsonSchema: false, reasoningEffort: "max" },
    });
    expect(buildProviderOptions("openai", undefined)).toEqual({
      openai: { strictJsonSchema: false },
    });
    expect(buildProviderOptions("google", "max")).toEqual({
      google: { thinkingConfig: { thinkingLevel: "high", includeThoughts: true } },
    });
    expect(buildProviderOptions("google", "low")).toEqual({
      google: { thinkingConfig: { thinkingLevel: "low", includeThoughts: true } },
    });
    expect(buildProviderOptions("openai-compatible", "high")).toBeUndefined();
    expect(buildProviderOptions("anthropic", undefined)).toBeUndefined();
  });
});

describe("core/llm provider error classification & formatting", () => {
  test("classifies real provider errors accurately without guessing", () => {
    // 1. Anthropic HTTP 400 low credit balance
    const anthropicLow = classifyProviderError({
      statusCode: 400,
      message: "Your credit balance is too low to access the Anthropic API.",
      responseBody: JSON.stringify({
        type: "error",
        error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API." },
      }),
    });
    expect(anthropicLow.category).toBe("no_credits");
    expect(anthropicLow.retryable).toBe(false);

    // 2. OpenAI HTTP 429 credit_balance_exhausted (NOT transient!)
    const openaiNoCreditsErr = {
      statusCode: 429,
      message: "You have no credits remaining. Add credits to continue using the API.",
      responseBody: JSON.stringify({
        error: {
          type: "insufficient_quota",
          code: "credit_balance_exhausted",
          message: "You have no credits remaining.",
        },
      }),
    };
    const openaiNoCredits = classifyProviderError(openaiNoCreditsErr);
    expect(openaiNoCredits.category).toBe("no_credits");
    expect(openaiNoCredits.retryable).toBe(false);
    expect(isBillingOrQuotaError(openaiNoCreditsErr)).toBe(true);
    expect(isTransientProviderError(openaiNoCreditsErr)).toBe(false);

    const formatted = formatStreamError("openai/gpt-6-luna", openaiNoCreditsErr).message;
    expect(formatted).toContain("[openai/gpt-6-luna] Нет баланса на API-аккаунте (HTTP 429 · credit_balance_exhausted)");
    expect(formatted).toContain("Ответ API: You have no credits remaining.");
    expect(formatted).not.toContain("перегрузка");

    // 3. Google Gemini HTTP 429 Free Tier limit: 0 (NOT transient!)
    const geminiFreeTier = classifyProviderError({
      statusCode: 429,
      message:
        "You exceeded your current quota, please check your plan and billing details. Quota exceeded for metric: generate_content_free_tier_requests, limit: 0",
    });
    expect(geminiFreeTier.category).toBe("free_tier_quota");
    expect(geminiFreeTier.retryable).toBe(false);

    // 4. Google Gemini HTTP 503 high demand wrapped in RetryError.lastError (transient!)
    const gemini503 = classifyProviderError({
      message: "Failed after 2 attempts",
      lastError: {
        statusCode: 503,
        message: "This model is currently experiencing high demand.",
        responseBody: JSON.stringify({
          error: { code: 503, status: "UNAVAILABLE", message: "This model is currently experiencing high demand." },
        }),
      },
    });
    expect(gemini503.category).toBe("high_demand");
    expect(gemini503.httpStatus).toBe(503);
    expect(gemini503.errorCode).toBe("UNAVAILABLE");
    expect(gemini503.retryable).toBe(true);

    // 5. Real HTTP 429 rate limit (transient!)
    const realRateLimit = classifyProviderError({ statusCode: 429, message: "Rate limit exceeded, retry in 5s" });
    expect(realRateLimit.category).toBe("rate_limit");
    expect(realRateLimit.retryable).toBe(true);

    // 5b. Subscription usage limit (e.g. Claude Pro "You've hit your limit")
    const subLimit = classifyProviderError("You've hit your 5-hour limit · resets 6:10pm (Asia/Manila)");
    expect(subLimit.category).toBe("rate_limit");
    expect(subLimit.title).toBe("Достигнут лимит подписки");
    expect(subLimit.retryable).toBe(false);

    // 6. Auth & 404 (NOT transient!)
    expect(classifyProviderError({ statusCode: 401, message: "Invalid API key" }).category).toBe("auth_error");
    expect(classifyProviderError({ statusCode: 404, message: "Model not found" }).category).toBe("model_not_found");
  });
});
