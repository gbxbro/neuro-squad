import { describe, expect, test } from "bun:test";
import {
  buildProviderOptions,
  calculateCost,
  createLlmRunner,
  DEFAULT_MODEL_PRESETS,
  maskSecret,
  parseModelId,
  isTransientProviderError,
  resolveEffort,
  resolveModel,
} from "../core/llm";
import type { ModelCatalogEntry } from "../core/types";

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

describe("core/llm transient provider error detection", () => {
  test("identifies high demand, 503, 429, and nested RetryError lastError as transient", () => {
    expect(
      isTransientProviderError(
        new Error("This model is currently experiencing high demand. Spikes in demand are usually temporary."),
      ),
    ).toBe(true);
    expect(isTransientProviderError({ statusCode: 503, message: "Unavailable" })).toBe(true);
    expect(isTransientProviderError({ statusCode: 429, message: "Rate limit" })).toBe(true);
    expect(
      isTransientProviderError({
        message: "Failed after 2 attempts",
        lastError: { statusCode: 503, message: "Service Unavailable" },
      }),
    ).toBe(true);
    expect(isTransientProviderError({ statusCode: 400, message: "Invalid schema" })).toBe(false);
    expect(isTransientProviderError({ statusCode: 401, message: "Invalid API key" })).toBe(false);
  });
});
