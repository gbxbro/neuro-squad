import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { Output, stepCountIs, streamText, type LanguageModel, type ToolSet } from "ai";
import { z } from "zod";
import {
  ProviderIdSchema,
  type AgentRole,
  type LlmRunner,
  type ModelCatalogEntry,
  type ModelPreset,
  type ProviderId,
  type ProviderStatus,
  type ReasoningEffort,
  type ResolvedModel,
  type ResolveModelParams,
  type RoleEffortMap,
  type RunAgentOptions,
  type RunAgentResult,
} from "./types";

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

// ---------------------------------------------------------------------------
// Claude Code CLI (Official Anthropic OAuth Subscription Provider)
// ---------------------------------------------------------------------------

export interface ClaudeCliCommand {
  cmd: string[];
  source: string;
}

export interface ClaudeCodeAuthStatus {
  installed: boolean;
  loggedIn: boolean;
  authMethod: string | null;
  accountLabel: string | null;
  cliSource: string | null;
}

function findNodeBinary(): string {
  return Bun.which("node") ?? process.execPath;
}

function buildClaudeCodeEnv(env: Record<string, string | undefined>): Record<string, string> {
  const clean: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) continue;
    // Strip ANTHROPIC_API_KEY so Claude Code bills the Claude Pro/Max OAuth subscription
    // instead of attempting to charge an empty/separate API Console key.
    // Also strip nested-session env vars in case the server was launched from inside Claude Code.
    if (key === "ANTHROPIC_API_KEY" || key === "CLAUDECODE" || key === "CLAUDE_CODE_ENTRYPOINT") {
      continue;
    }
    clean[key] = value;
  }
  return clean;
}

export function findClaudeCliCommand(env: Record<string, string | undefined> = process.env): ClaudeCliCommand | null {
  const explicitPath = env.CLAUDE_CLI_PATH?.trim();
  if (explicitPath) {
    if (!existsSync(explicitPath)) return null;
    const isJsScript = /\.(?:m?js|cjs)$/i.test(explicitPath);
    return {
      cmd: isJsScript ? [findNodeBinary(), explicitPath] : [explicitPath],
      source: "CLAUDE_CLI_PATH",
    };
  }

  // Keep custom-env unit tests hermetic & fast (do not probe host filesystem/PATH)
  if (env !== process.env) {
    return null;
  }

  const onPath = Bun.which("claude");
  if (onPath) {
    return {
      cmd: [onPath],
      source: "Claude Code CLI",
    };
  }

  // Auto-discover the official Claude Code CLI bundled by Zed
  const zedAgentDirs = [
    join(homedir(), "Library", "Application Support", "Zed", "external_agents", "claude-agent-acp"),
    join(homedir(), ".local", "share", "zed", "external_agents", "claude-agent-acp"),
  ];

  for (const baseDir of zedAgentDirs) {
    if (!existsSync(baseDir)) continue;
    try {
      const versions = readdirSync(baseDir).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
      for (const ver of versions) {
        const cliJs = join(baseDir, ver, "node_modules", "@anthropic-ai", "claude-agent-sdk", "cli.js");
        if (existsSync(cliJs)) {
          return {
            cmd: [findNodeBinary(), cliJs],
            source: `Zed Claude Code (${ver})`,
          };
        }
      }
    } catch {
      // Ignore unreadable directory
    }
  }

  return null;
}

export function getClaudeCodeAuthStatus(env: Record<string, string | undefined> = process.env): ClaudeCodeAuthStatus {
  const cli = findClaudeCliCommand(env);
  if (!cli) {
    return {
      installed: false,
      loggedIn: false,
      authMethod: null,
      accountLabel: null,
      cliSource: null,
    };
  }

  try {
    const proc = Bun.spawnSync([...cli.cmd, "auth", "status"], {
      env: buildClaudeCodeEnv(env),
      stdout: "pipe",
      stderr: "pipe",
      timeout: 5_000,
    });
    const raw = Buffer.from(proc.stdout).toString("utf8").trim();
    const jsonStart = raw.indexOf("{");
    const jsonEnd = raw.lastIndexOf("}");
    if (jsonStart >= 0 && jsonEnd > jsonStart) {
      const parsed = JSON.parse(raw.slice(jsonStart, jsonEnd + 1)) as {
        loggedIn?: boolean;
        authMethod?: string;
        email?: string;
        subscriptionType?: string;
        orgName?: string;
      };
      const loggedIn = Boolean(parsed.loggedIn);
      const authMethod =
        typeof parsed.authMethod === "string" && parsed.authMethod !== "none" ? parsed.authMethod : null;
      const parts: string[] = [];
      if (typeof parsed.email === "string" && parsed.email.trim()) {
        parts.push(parsed.email.trim());
      }
      if (typeof parsed.subscriptionType === "string" && parsed.subscriptionType.trim()) {
        parts.push(parsed.subscriptionType.trim());
      } else if (typeof parsed.orgName === "string" && parsed.orgName.trim()) {
        parts.push(parsed.orgName.trim());
      }
      const accountLabel = loggedIn ? (parts.length > 0 ? parts.join(" · ") : "Claude Pro/Max OAuth") : null;

      return {
        installed: true,
        loggedIn,
        authMethod,
        accountLabel,
        cliSource: cli.source,
      };
    }
  } catch {
    // Fall through to not-logged-in state
  }

  return {
    installed: true,
    loggedIn: false,
    authMethod: null,
    accountLabel: null,
    cliSource: cli.source,
  };
}

export async function startClaudeCodeOAuthLogin(
  env: Record<string, string | undefined> = process.env,
): Promise<{ started: boolean; message: string; authUrl?: string }> {
  const cli = findClaudeCliCommand(env);
  if (!cli) {
    return {
      started: false,
      message:
        "Официальный Claude Code CLI не найден. Установите его (`npm install -g @anthropic-ai/claude-code`) или укажите CLAUDE_CLI_PATH в .env.",
    };
  }

  const proc = Bun.spawn([...cli.cmd, "auth", "login"], {
    env: buildClaudeCodeEnv(env),
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });

  // Collect initial output briefly (up to 700ms) to catch an immediate failure or an OAuth URL
  let initialOut = "";
  const collectChunk = async (stream: ReadableStream<Uint8Array> | null) => {
    if (!stream) return;
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        initialOut += decoder.decode(value, { stream: true });
      }
    } catch {
      // ignore stream close
    } finally {
      reader.releaseLock();
    }
  };

  void collectChunk(proc.stdout);
  void collectChunk(proc.stderr);

  const earlyExit = await Promise.race([
    proc.exited.then((code) => ({ exited: true as const, code })),
    Bun.sleep(700).then(() => ({ exited: false as const, code: null })),
  ]);

  const urlMatch = initialOut.match(/https:\/\/[^\s"'<>]+/);
  const authUrl = urlMatch?.[0];

  if (earlyExit.exited && earlyExit.code !== 0) {
    const detail = initialOut.trim().slice(0, 300) || `exit code ${earlyExit.code}`;
    return {
      started: false,
      message: `Не удалось запустить вход Claude OAuth: ${detail}`,
    };
  }

  return {
    started: true,
    authUrl,
    message:
      "Открыт браузер для входа в Claude Pro/Max (OAuth). Завершите авторизацию в браузере — статус обновится автоматически.",
  };
}

function extractJsonFromText(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1]?.trim() || trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error("Модель вернула ответ без валидного JSON");
  }
}

function stripSystemReminders(text: string): string {
  return text.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/gi, "").trim();
}

function normalizeClaudeToolResultContent(content: unknown): string {
  let raw: string;
  if (typeof content === "string") {
    raw = content;
  } else if (Array.isArray(content)) {
    raw = content
      .map((item) => {
        if (typeof item === "string") return item;
        if (item && typeof item === "object" && "text" in item && typeof item.text === "string") {
          return item.text;
        }
        return JSON.stringify(item);
      })
      .join("\n");
  } else if (content === null || content === undefined) {
    return "";
  } else {
    raw = JSON.stringify(content);
  }
  const cleaned = stripSystemReminders(raw);
  return cleaned.length > 4000 ? `${cleaned.slice(0, 4000)}... [truncated]` : cleaned;
}

function formatSchemaValidationError(modelId: string, err: unknown): Error {
  if (err instanceof z.ZodError) {
    const summary = err.issues.map((i) => `${i.path.length > 0 ? i.path.join(".") : "root"}: ${i.message}`).join("; ");
    return new Error(`[${modelId}] Ответ модели не соответствует ожидаемой схеме: ${summary}`);
  }
  return err instanceof Error ? new Error(`[${modelId}] ${err.message}`) : new Error(`[${modelId}] ${String(err)}`);
}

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

export function buildProviderOptions(
  provider: ProviderId,
  effort?: ReasoningEffort,
): Record<string, Record<string, unknown>> | undefined {
  switch (provider) {
    case "claude-code":
      return undefined;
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

const TRANSIENT_HTTP_STATUSES = new Set([429, 500, 502, 503, 504, 529]);
const TRANSIENT_ERROR_PATTERN =
  /high demand|overloaded|temporarily unavailable|try again later|rate[-\s]?limit|too many requests|resource[-\s]?exhausted|service unavailable|capacity|ECONNRESET|ETIMEDOUT|socket hang up|fetch failed/i;

export function isTransientProviderError(err: unknown, depth = 0): boolean {
  if (!err || depth > 4) return false;
  if (typeof err === "string") {
    return TRANSIENT_ERROR_PATTERN.test(err);
  }
  if (typeof err === "object") {
    const anyErr = err as {
      statusCode?: unknown;
      message?: unknown;
      responseBody?: unknown;
      lastError?: unknown;
      cause?: unknown;
      errors?: unknown[];
    };
    if (typeof anyErr.statusCode === "number" && TRANSIENT_HTTP_STATUSES.has(anyErr.statusCode)) {
      return true;
    }
    if (typeof anyErr.message === "string" && TRANSIENT_ERROR_PATTERN.test(anyErr.message)) {
      return true;
    }
    if (typeof anyErr.responseBody === "string" && TRANSIENT_ERROR_PATTERN.test(anyErr.responseBody)) {
      return true;
    }
    if (anyErr.lastError && isTransientProviderError(anyErr.lastError, depth + 1)) {
      return true;
    }
    if (anyErr.cause && isTransientProviderError(anyErr.cause, depth + 1)) {
      return true;
    }
    if (Array.isArray(anyErr.errors) && anyErr.errors.some((e) => isTransientProviderError(e, depth + 1))) {
      return true;
    }
  }
  return false;
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  if (signal?.aborted) {
    const abortErr = new Error("Aborted");
    abortErr.name = "AbortError";
    return Promise.reject(abortErr);
  }
  return new Promise<void>((resolveSleep, rejectSleep) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolveSleep();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      const abortErr = new Error("Aborted");
      abortErr.name = "AbortError";
      rejectSleep(abortErr);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function formatStreamError(modelId: string, err: unknown): Error {
  const transientHint = isTransientProviderError(err)
    ? " · Временная перегрузка на стороне провайдера. Нажмите «Повторить» или выберите другую модель."
    : "";
  if (err instanceof Error) {
    const anyErr = err as Error & {
      statusCode?: number;
      responseBody?: string;
      data?: unknown;
    };
    const parts: string[] = [`[${modelId}]`];
    if (typeof anyErr.statusCode === "number") {
      parts.push(`HTTP ${anyErr.statusCode}`);
    }
    parts.push(anyErr.message || "Provider request failed");
    if (typeof anyErr.responseBody === "string" && anyErr.responseBody.trim()) {
      const compact = anyErr.responseBody.trim().slice(0, 400);
      if (!anyErr.message.includes(compact)) {
        parts.push(`— ${compact}`);
      }
    }
    return new Error(`${parts.join(" ")}${transientHint}`);
  }
  return new Error(`[${modelId}] ${String(err)}${transientHint}`);
}

// ---------------------------------------------------------------------------
// Helpers: Parsing, Priority Resolution, Cost, Provider Statuses
// ---------------------------------------------------------------------------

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

export interface VercelLlmRunnerOptions {
  getCatalog?: () => readonly ModelCatalogEntry[] | undefined;
  env?: Record<string, string | undefined>;
  transientRetryDelaysMs?: number[];
}

const DEFAULT_TRANSIENT_RETRY_DELAYS_MS = [5_000, 12_000];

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

  private async runClaudeCodeAgent<TOutput = string>(
    options: RunAgentOptions<TOutput>,
    modelName: string,
    startedAt: number,
  ): Promise<RunAgentResult<TOutput>> {
    if (options.signal?.aborted) {
      const abortErr = new Error("Aborted");
      abortErr.name = "AbortError";
      throw abortErr;
    }

    const cli = findClaudeCliCommand(this.env);
    if (!cli) {
      throw new Error(
        `[${options.modelId}] Официальный Claude Code CLI не найден. Установите его или укажите CLAUDE_CLI_PATH в .env.`,
      );
    }

    const effortLabel = options.reasoningEffort ? ` (effort: ${options.reasoningEffort})` : "";
    options.onStatus?.(`Запуск Claude Code OAuth (${modelName}${effortLabel})...`);

    const maxTurns = options.maxSteps === null ? null : Math.max(2, options.maxSteps ?? 25);
    const args: string[] = [
      ...cli.cmd,
      "-p",
      "--output-format",
      "stream-json",
      "--verbose",
      "--include-partial-messages",
      "--no-session-persistence",
      "--strict-mcp-config",
      "--mcp-config",
      JSON.stringify({ mcpServers: {} }),
      "--disable-slash-commands",
      "--no-chrome",
      "--model",
      modelName,
    ];

    if (maxTurns !== null) {
      args.push("--max-turns", String(maxTurns));
    }
    if (typeof options.maxBudgetUsd === "number" && options.maxBudgetUsd > 0) {
      args.push("--max-budget-usd", String(options.maxBudgetUsd));
    }

    if (options.reasoningEffort) {
      const cliEffort = options.reasoningEffort === "max" ? "high" : options.reasoningEffort;
      args.push("--effort", cliEffort);
    }

    if (options.system.trim()) {
      args.push("--system-prompt", options.system);
    }

    if (options.access === "full") {
      args.push("--tools", "Read,Edit,Write,Glob,Grep,Bash", "--permission-mode", "bypassPermissions");
    } else {
      // Allow StructuredOutput tool in dontAsk mode when --json-schema is active!
      const allowed = options.outputSchema ? "Read,Glob,Grep,StructuredOutput" : "Read,Glob,Grep";
      args.push("--tools", "Read,Glob,Grep", "--allowedTools", allowed, "--permission-mode", "dontAsk");
    }

    if (options.outputSchema) {
      const jsonSchema = z.toJSONSchema(options.outputSchema);
      args.push("--json-schema", JSON.stringify(jsonSchema));
    }

    const childEnv = buildClaudeCodeEnv(this.env);
    if (typeof options.maxOutputTokens === "number" && options.maxOutputTokens > 0) {
      childEnv.CLAUDE_CODE_MAX_OUTPUT_TOKENS = String(options.maxOutputTokens);
    }

    const proc = Bun.spawn(args, {
      cwd: options.cwd ?? process.cwd(),
      env: childEnv,
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
    });

    // Write prompt to stdin and close it
    try {
      proc.stdin.write(options.prompt);
      proc.stdin.end();
    } catch {
      // ignore if process exited early
    }

    const onAbort = () => {
      try {
        proc.kill();
      } catch {
        // already exited
      }
    };
    options.signal?.addEventListener("abort", onAbort, { once: true });

    let stderrText = "";
    const drainStderr = (async () => {
      const reader = proc.stderr.getReader();
      const decoder = new TextDecoder();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          stderrText += decoder.decode(value, { stream: true });
        }
      } catch {
        // stream closed
      } finally {
        reader.releaseLock();
      }
    })();

    let currentTurnText = "";
    const turnTexts: string[] = [];
    let stepNum = 0;
    const emittedToolCallIds = new Set<string>();
    const toolNameById = new Map<string, string>();

    interface ClaudeResultEvent {
      subtype?: string;
      is_error?: boolean;
      result?: string;
      structured_output?: unknown;
      errors?: string[];
      num_turns?: number;
      usage?: {
        input_tokens?: number;
        output_tokens?: number;
        cache_read_input_tokens?: number;
        cache_creation_input_tokens?: number;
      };
    }

    let resultEvent: ClaudeResultEvent | null = null;

    const handleJsonLine = (line: string) => {
      const trimmed = line.trim();
      if (!trimmed || !trimmed.startsWith("{")) return;

      let ev: Record<string, unknown>;
      try {
        ev = JSON.parse(trimmed) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = ev.type;

      if (type === "system" && ev.subtype === "init") {
        const modelLabel = typeof ev.model === "string" ? ev.model : modelName;
        options.onStatus?.(`Подключено к Claude Code OAuth (${modelLabel})`);
        return;
      }

      if (type === "stream_event" && ev.event && typeof ev.event === "object") {
        const inner = ev.event as Record<string, unknown>;
        const innerType = inner.type;

        if (innerType === "message_start") {
          if (currentTurnText.trim()) {
            turnTexts.push(currentTurnText.trim());
          }
          currentTurnText = "";
          stepNum += 1;
          return;
        }

        if (innerType === "content_block_delta" && inner.delta && typeof inner.delta === "object") {
          const delta = inner.delta as { type?: string; text?: string; thinking?: string };
          if (delta.type === "text_delta" && typeof delta.text === "string") {
            currentTurnText += delta.text;
            options.onTextDelta?.(delta.text);
          } else if (delta.type === "thinking_delta" && typeof delta.thinking === "string") {
            options.onReasoningDelta?.(delta.thinking);
          }
        }
        return;
      }

      if (type === "assistant" && ev.message && typeof ev.message === "object") {
        const msg = ev.message as { content?: unknown[] };
        if (Array.isArray(msg.content)) {
          for (const rawBlock of msg.content) {
            if (!rawBlock || typeof rawBlock !== "object") continue;
            const block = rawBlock as { type?: string; id?: string; name?: string; input?: unknown };
            if (block.type === "tool_use" && block.name && block.name !== "StructuredOutput") {
              const callId = block.id ?? `cc-${emittedToolCallIds.size + 1}`;
              if (!emittedToolCallIds.has(callId)) {
                emittedToolCallIds.add(callId);
                toolNameById.set(callId, block.name);
                options.onToolCall?.(block.name, block.input ?? {}, callId);
              }
            }
          }
        }
        return;
      }

      if (type === "user" && ev.message && typeof ev.message === "object") {
        const msg = ev.message as { content?: unknown[] };
        if (Array.isArray(msg.content)) {
          for (const rawBlock of msg.content) {
            if (!rawBlock || typeof rawBlock !== "object") continue;
            const block = rawBlock as {
              type?: string;
              tool_use_id?: string;
              content?: unknown;
              is_error?: boolean;
            };
            if (block.type === "tool_result" && block.tool_use_id) {
              const toolName = toolNameById.get(block.tool_use_id);
              if (!toolName) continue; // skip StructuredOutput internal tool result
              const ok = !block.is_error;
              const outputText = normalizeClaudeToolResultContent(block.content);
              options.onToolResult?.(
                toolName,
                ok ? { ok: true, output: outputText } : { ok: false, error: outputText || "Tool error" },
                block.tool_use_id,
              );
            }
          }
        }
        return;
      }

      if (type === "result") {
        resultEvent = ev as ClaudeResultEvent;
      }
    };

    try {
      const reader = proc.stdout.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            handleJsonLine(line);
          }
        }
        if (buffer.trim()) {
          handleJsonLine(buffer);
        }
      } finally {
        reader.releaseLock();
      }

      const [exitCode] = await Promise.all([proc.exited, drainStderr]);

      if (options.signal?.aborted) {
        const abortErr = new Error("Aborted");
        abortErr.name = "AbortError";
        throw abortErr;
      }

      const finalResultEvent = resultEvent as ClaudeResultEvent | null;
      const badSubtype =
        typeof finalResultEvent?.subtype === "string" &&
        finalResultEvent.subtype.length > 0 &&
        finalResultEvent.subtype !== "success";

      if (exitCode !== 0 || finalResultEvent?.is_error || badSubtype) {
        const detailParts: string[] = [];
        if (finalResultEvent?.subtype === "error_max_turns") {
          detailParts.push(
            `Превышен лимит шагов агента (${maxTurns ?? "∞"}) до формирования финального ответа. Увеличьте maxSteps или включите «Безлимит» в настройках задачи.`,
          );
        } else if (badSubtype) {
          detailParts.push(`Claude Code завершился со статусом ${finalResultEvent?.subtype}`);
        }
        if (Array.isArray(finalResultEvent?.errors) && finalResultEvent.errors.length > 0) {
          detailParts.push(finalResultEvent.errors.join("; "));
        }
        if (typeof finalResultEvent?.result === "string" && finalResultEvent.result.trim()) {
          detailParts.push(finalResultEvent.result.trim());
        }
        if (stderrText.trim()) {
          detailParts.push(stderrText.trim().slice(0, 400));
        }
        let detail = detailParts.join(" — ") || `Claude Code CLI exited with code ${exitCode}`;
        if (/not logged in|login|auth|unauthorized|invalid api key/i.test(detail)) {
          detail += " · Нажмите «Войти через Claude OAuth» в Настройках → Провайдеры.";
        }
        throw new Error(`[${options.modelId}] ${detail}`);
      }

      const cliResultText = typeof finalResultEvent?.result === "string" ? finalResultEvent.result.trim() : "";
      const lastTurnText = currentTurnText.trim();
      const rawFinalText = cliResultText || lastTurnText;

      const usage = finalResultEvent?.usage;
      const inputTokens =
        (usage?.input_tokens ?? 0) + (usage?.cache_read_input_tokens ?? 0) + (usage?.cache_creation_input_tokens ?? 0);
      const outputTokens = usage?.output_tokens ?? 0;
      const stepsCount = finalResultEvent?.num_turns ?? Math.max(1, stepNum);

      if (options.outputSchema) {
        let candidate: unknown = finalResultEvent?.structured_output;
        if (candidate === undefined || candidate === null) {
          const jsonSource = rawFinalText || turnTexts.at(-1) || "";
          try {
            candidate = extractJsonFromText(jsonSource);
          } catch (extractErr) {
            throw formatSchemaValidationError(options.modelId, extractErr);
          }
        }
        let parsedOutput: TOutput;
        try {
          parsedOutput = options.outputSchema.parse(candidate);
        } catch (parseErr) {
          throw formatSchemaValidationError(options.modelId, parseErr);
        }
        const prettyJson = JSON.stringify(parsedOutput, null, 2);
        if (!lastTurnText && turnTexts.length === 0) {
          options.onTextDelta?.(prettyJson);
        }
        return {
          text: rawFinalText || prettyJson,
          output: parsedOutput,
          modelId: options.modelId,
          inputTokens,
          outputTokens,
          costUsd: 0,
          durationMs: Date.now() - startedAt,
          stepsCount,
        };
      }

      if (!rawFinalText) {
        throw new Error(
          `[${options.modelId}] Агент завершил работу без финального текстового отчёта (возможно, остановился на вызове инструмента). Попробуйте запустить задачу снова.`,
        );
      }

      if (!lastTurnText && cliResultText) {
        options.onTextDelta?.(cliResultText);
      }

      return {
        text: rawFinalText,
        output: rawFinalText as TOutput,
        modelId: options.modelId,
        inputTokens,
        outputTokens,
        costUsd: 0,
        durationMs: Date.now() - startedAt,
        stepsCount,
      };
    } finally {
      options.signal?.removeEventListener("abort", onAbort);
    }
  }

  async runAgent<TOutput = string>(options: RunAgentOptions<TOutput>): Promise<RunAgentResult<TOutput>> {
    const startedAt = Date.now();
    const catalog = this.getCatalog?.();
    const parsed = parseModelId(options.modelId, catalog);

    if (parsed.provider === "claude-code") {
      return this.runClaudeCodeAgent(options, parsed.model, startedAt);
    }

    const model = createLanguageModel(options.modelId, catalog, this.env);
    const maxSteps = options.maxSteps === null ? 1000 : (options.maxSteps ?? 25);
    const maxOutputTokens =
      typeof options.maxOutputTokens === "number" && options.maxOutputTokens > 0
        ? options.maxOutputTokens
        : undefined;
    const tools = options.tools as ToolSet | undefined;
    const providerOptions = buildProviderOptions(parsed.provider, options.reasoningEffort);

    const effortLabel = options.reasoningEffort ? ` (effort: ${options.reasoningEffort})` : "";
    options.onStatus?.(`Подключение к ${options.modelId}${effortLabel}...`);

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
