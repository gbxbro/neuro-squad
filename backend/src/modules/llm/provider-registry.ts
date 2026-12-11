import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";
import type { ModelCatalogEntry, ProviderId, ProviderStatus, ReasoningEffort } from "../../domain/types";
import { getClaudeCodeAuthStatus } from "./claude-code-oauth";
import { getGoogleAntigravityAuthStatus } from "./google-antigravity-oauth";
import { parseModelId } from "./model-catalog";
import { createCodexOAuthFetch, getOpenAiCodexAuthStatus, OPENAI_CODEX_BASE_URL } from "./openai-codex-oauth";

export function buildProviderOptions(
  provider: ProviderId,
  effort?: ReasoningEffort,
): Record<string, Record<string, unknown>> | undefined {
  switch (provider) {
    case "claude-code":
    case "google-antigravity":
      return undefined;
    case "openai-codex":
      return {
        openai: {
          store: false,
          strictJsonSchema: false,
          ...(effort ? { reasoningEffort: effort === "max" ? "high" : effort } : {}),
        },
      };
    case "anthropic":
      if (!effort) return undefined;
      return {
        anthropic: {
          effort,
        },
      };
    case "openai":
      // OpenAI strictJsonSchema rejects optional Zod properties & discriminated unions
      return {
        openai: {
          strictJsonSchema: false,
          ...(effort ? { reasoningEffort: effort } : {}),
        },
      };
    case "google": {
      if (!effort) return undefined;
      // Some Gemini 3/4 models cap thinkingLevel at "high" (rejecting "xhigh")
      const thinkingLevel = effort === "max" ? "high" : effort;
      return {
        google: {
          thinkingConfig: {
            thinkingLevel,
            includeThoughts: true,
          },
        },
      };
    }
    case "openai-compatible":
      return undefined;
  }
}

export function maskSecret(value: string | undefined): string | null {
  if (!value || value.trim().length === 0) return null;
  const trimmed = value.trim();
  if (trimmed.length <= 4) {
    return "****";
  }
  return `****${trimmed.slice(-4)}`;
}

export function getProviderStatuses(env: Record<string, string | undefined> = process.env): ProviderStatus[] {
  const claudeCodeAuth = getClaudeCodeAuthStatus(env);
  const openaiCodexAuth = getOpenAiCodexAuthStatus(env);
  const googleAntigravityAuth = getGoogleAntigravityAuthStatus(env);
  const anthropicKey = env.ANTHROPIC_API_KEY?.trim();
  const openaiKey = env.OPENAI_API_KEY?.trim();
  const googleKey = env.GOOGLE_GENERATIVE_AI_API_KEY?.trim();
  const compatBaseUrl = env.OPENAI_COMPATIBLE_BASE_URL?.trim();
  const compatKey = env.OPENAI_COMPATIBLE_API_KEY?.trim();

  return [
    {
      provider: "claude-code",
      configured: claudeCodeAuth.loggedIn,
      maskedKey: null,
      baseUrl: claudeCodeAuth.cliSource,
      authMethod: claudeCodeAuth.authMethod,
      accountLabel: claudeCodeAuth.accountLabel,
    },
    {
      provider: "openai-codex",
      configured: openaiCodexAuth.configured,
      maskedKey: null,
      baseUrl: openaiCodexAuth.authPath,
      authMethod: openaiCodexAuth.configured ? "chatgpt" : null,
      accountLabel: openaiCodexAuth.accountLabel,
    },
    {
      provider: "google-antigravity",
      configured: googleAntigravityAuth.configured,
      maskedKey: null,
      baseUrl: googleAntigravityAuth.cliSource,
      authMethod: googleAntigravityAuth.authMethod,
      accountLabel: googleAntigravityAuth.accountLabel,
    },
    {
      provider: "anthropic",
      configured: Boolean(anthropicKey),
      maskedKey: maskSecret(anthropicKey),
    },
    {
      provider: "openai",
      configured: Boolean(openaiKey),
      maskedKey: maskSecret(openaiKey),
    },
    {
      provider: "google",
      configured: Boolean(googleKey),
      maskedKey: maskSecret(googleKey),
    },
    {
      provider: "openai-compatible",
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
    case "claude-code":
      throw new Error(`Model "${modelId}" uses Claude Code OAuth CLI and must be executed via LlmRunner.runAgent().`);
    case "google-antigravity":
      throw new Error(
        `Model "${modelId}" uses Google Antigravity OAuth ACP and must be executed via LlmRunner.runAgent().`,
      );
    case "openai-codex": {
      const codex = createOpenAI({
        baseURL: OPENAI_CODEX_BASE_URL,
        apiKey: "chatgpt-oauth",
        fetch: createCodexOAuthFetch(env),
      });
      return codex(model);
    }
    case "anthropic": {
      const apiKey = env.ANTHROPIC_API_KEY?.trim();
      if (!apiKey) {
        throw new Error("ANTHROPIC_API_KEY is not configured in .env");
      }
      const anthropic = createAnthropic({ apiKey });
      return anthropic(model);
    }
    case "openai": {
      const apiKey = env.OPENAI_API_KEY?.trim();
      if (!apiKey) {
        throw new Error("OPENAI_API_KEY is not configured in .env");
      }
      const openai = createOpenAI({ apiKey });
      return openai(model);
    }
    case "google": {
      const apiKey = env.GOOGLE_GENERATIVE_AI_API_KEY?.trim();
      if (!apiKey) {
        throw new Error("GOOGLE_GENERATIVE_AI_API_KEY is not configured in .env");
      }
      const google = createGoogleGenerativeAI({ apiKey });
      return google(model);
    }
    case "openai-compatible": {
      const baseURL = env.OPENAI_COMPATIBLE_BASE_URL?.trim();
      if (!baseURL) {
        throw new Error("OPENAI_COMPATIBLE_BASE_URL is not configured in .env");
      }
      const apiKey = env.OPENAI_COMPATIBLE_API_KEY?.trim() || "not-required";
      const compatible = createOpenAI({ baseURL, apiKey });
      return compatible.chat(model);
    }
  }
}
