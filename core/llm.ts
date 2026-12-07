import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { generateText, Output, stepCountIs, streamText, type LanguageModel, type ToolSet } from "ai";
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


// ---------------------------------------------------------------------------
// OpenAI ChatGPT Plus/Pro OAuth (Codex Backend via ~/.codex/auth.json)
// ---------------------------------------------------------------------------

const OPENAI_CODEX_CLIENT_ID = "app_EMoamEEZ73f0CkXaXp7hrann";
const OPENAI_CODEX_TOKEN_URL = "https://auth.openai.com/oauth/token";
const OPENAI_CODEX_AUTHORIZE_URL = "https://auth.openai.com/oauth/authorize";
const OPENAI_CODEX_BASE_URL = "https://chatgpt.com/backend-api/codex";
const OPENAI_CODEX_CALLBACK_PORT = 1455;
const OPENAI_CODEX_REDIRECT_URI = `http://localhost:${OPENAI_CODEX_CALLBACK_PORT}/auth/callback`;

interface CodexAuthFile {
  auth_mode?: string;
  OPENAI_API_KEY?: unknown;
  tokens?: {
    id_token?: string;
    access_token?: string;
    refresh_token?: string;
    account_id?: string;
  };
  last_refresh?: string;
}

export interface OpenAiCodexAuthStatus {
  configured: boolean;
  authPath: string | null;
  accountLabel: string | null;
  expired: boolean;
  hasRefreshToken: boolean;
}

function getCodexAuthPath(env: Record<string, string | undefined> = process.env): string | null {
  const explicit = env.CODEX_AUTH_PATH?.trim();
  if (explicit) return explicit;
  // Keep custom-env unit tests hermetic (do not probe host ~/.codex/auth.json)
  if (env !== process.env) return null;
  return join(homedir(), ".codex", "auth.json");
}

function decodeJwtPayloadUnsafe(jwt: string | undefined): Record<string, unknown> | null {
  if (!jwt) return null;
  const parts = jwt.split(".");
  if (parts.length < 2 || !parts[1]) return null;
  try {
    return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function readCodexAuthFile(authPath: string): CodexAuthFile | null {
  if (!existsSync(authPath)) return null;
  try {
    return JSON.parse(readFileSync(authPath, "utf8")) as CodexAuthFile;
  } catch {
    return null;
  }
}

function writeCodexAuthFile(authPath: string, data: CodexAuthFile): void {
  mkdirSync(dirname(authPath), { recursive: true });
  const tmpPath = `${authPath}.tmp.${process.pid}.${Date.now()}`;
  writeFileSync(tmpPath, JSON.stringify(data, null, 2), { mode: 0o600 });
  renameSync(tmpPath, authPath);
}

export function getOpenAiCodexAuthStatus(
  env: Record<string, string | undefined> = process.env,
): OpenAiCodexAuthStatus {
  const authPath = getCodexAuthPath(env);
  if (!authPath) {
    return { configured: false, authPath: null, accountLabel: null, expired: false, hasRefreshToken: false };
  }

  const parsed = readCodexAuthFile(authPath);
  const accessToken = parsed?.tokens?.access_token?.trim();
  const refreshToken = parsed?.tokens?.refresh_token?.trim();
  if (!accessToken && !refreshToken) {
    return { configured: false, authPath, accountLabel: null, expired: false, hasRefreshToken: false };
  }

  const idPayload = decodeJwtPayloadUnsafe(parsed?.tokens?.id_token);
  const accPayload = decodeJwtPayloadUnsafe(accessToken);
  const expSec = typeof accPayload?.exp === "number" ? accPayload.exp : null;
  const expired = expSec !== null ? Date.now() >= expSec * 1000 - 60_000 : false;

  const authClaims =
    (idPayload?.["https://api.openai.com/auth"] as Record<string, unknown> | undefined) ??
    (accPayload?.["https://api.openai.com/auth"] as Record<string, unknown> | undefined);
  const email = typeof idPayload?.email === "string" ? idPayload.email.trim() : "";
  const plan = typeof authClaims?.chatgpt_plan_type === "string" ? authClaims.chatgpt_plan_type.trim() : "";
  const labelParts = [email, plan].filter(Boolean);
  const accountLabel = labelParts.length > 0 ? labelParts.join(" · ") : "ChatGPT Plus/Pro OAuth";

  // Configured if access_token is still valid OR we have a refresh_token to renew automatically
  const configured = Boolean((accessToken && !expired) || refreshToken);
  return {
    configured,
    authPath,
    accountLabel: configured ? accountLabel : null,
    expired,
    hasRefreshToken: Boolean(refreshToken),
  };
}

const activeCodexRefreshes = new Map<string, Promise<{ accessToken: string; accountId: string | null }>>();

async function ensureFreshCodexTokens(
  env: Record<string, string | undefined> = process.env,
  forceRefresh = false,
): Promise<{ accessToken: string; accountId: string | null }> {
  const authPath = getCodexAuthPath(env);
  if (!authPath) {
    throw new Error("ChatGPT OAuth не настроен. Нажмите «Войти через ChatGPT OAuth» в Настройках → Провайдеры.");
  }

  const existing = readCodexAuthFile(authPath);
  const accessToken = existing?.tokens?.access_token?.trim();
  const refreshToken = existing?.tokens?.refresh_token?.trim();
  const accountId = existing?.tokens?.account_id?.trim() || null;

  if (!accessToken && !refreshToken) {
    throw new Error("ChatGPT OAuth не авторизован (~/.codex/auth.json не найден). Нажмите «Войти через ChatGPT OAuth» в Настройках.");
  }

  const accPayload = decodeJwtPayloadUnsafe(accessToken);
  const expSec = typeof accPayload?.exp === "number" ? accPayload.exp : null;
  const needsRefresh = forceRefresh || !accessToken || (expSec !== null && Date.now() >= expSec * 1000 - 60_000);

  if (!needsRefresh && accessToken) {
    return { accessToken, accountId };
  }

  if (!refreshToken) {
    throw new Error("Сессия ChatGPT OAuth истекла и отсутствует refresh_token. Повторите вход через «Войти через ChatGPT OAuth».");
  }

  // Single-flight refresh lock per authPath so parallel requests never double-rotate refresh_token
  const inflight = activeCodexRefreshes.get(authPath);
  if (inflight) return inflight;

  const refreshPromise = (async () => {
    const res = await fetch(OPENAI_CODEX_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: OPENAI_CODEX_CLIENT_ID,
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        scope: "openid profile email",
      }),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(
        `Не удалось обновить токен ChatGPT OAuth (HTTP ${res.status}): ${body.slice(0, 200) || "требуется повторный вход"}. Нажмите «Войти через ChatGPT OAuth» в Настройках.`,
      );
    }

    const refreshed = (await res.json()) as {
      access_token?: string;
      id_token?: string;
      refresh_token?: string;
    };
    if (!refreshed.access_token) {
      throw new Error("OpenAI OAuth вернул ответ без access_token. Повторите вход через «Войти через ChatGPT OAuth».");
    }

    const latest = readCodexAuthFile(authPath) ?? { auth_mode: "chatgpt", OPENAI_API_KEY: null, tokens: {} };
    const newAuthPayload = decodeJwtPayloadUnsafe(refreshed.access_token);
    const claims = newAuthPayload?.["https://api.openai.com/auth"] as Record<string, unknown> | undefined;
    const resolvedAccountId =
      (typeof claims?.chatgpt_account_id === "string" && claims.chatgpt_account_id) ||
      latest.tokens?.account_id ||
      accountId ||
      null;

    latest.auth_mode = "chatgpt";
    latest.tokens = {
      ...(latest.tokens ?? {}),
      access_token: refreshed.access_token,
      ...(refreshed.id_token ? { id_token: refreshed.id_token } : {}),
      ...(refreshed.refresh_token ? { refresh_token: refreshed.refresh_token } : {}),
      ...(resolvedAccountId ? { account_id: resolvedAccountId } : {}),
    };
    latest.last_refresh = new Date().toISOString();
    writeCodexAuthFile(authPath, latest);

    return { accessToken: refreshed.access_token, accountId: resolvedAccountId };
  })().finally(() => {
    activeCodexRefreshes.delete(authPath);
  });

  activeCodexRefreshes.set(authPath, refreshPromise);
  return refreshPromise;
}

function createCodexOAuthFetch(env: Record<string, string | undefined>): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const prepareRequest = async (forceRefresh: boolean): Promise<RequestInit> => {
      const { accessToken, accountId } = await ensureFreshCodexTokens(env, forceRefresh);
      const headers = new Headers(init?.headers);
      headers.set("Authorization", `Bearer ${accessToken}`);
      if (accountId) {
        headers.set("chatgpt-account-id", accountId);
      }
      headers.set("OpenAI-Beta", "responses=experimental");
      headers.set("originator", "codex_cli_rs");

      let body = init?.body;
      if (typeof body === "string") {
        try {
          const json = JSON.parse(body) as Record<string, unknown>;
          json.store = false;
          if (!json.instructions || typeof json.instructions !== "string" || !json.instructions.trim()) {
            json.instructions = "You are a helpful software engineering assistant.";
          }
          // Codex ChatGPT backend does not accept max_output_tokens on /codex/responses
          delete json.max_output_tokens;
          body = JSON.stringify(json);
        } catch {
          // leave non-JSON body intact
        }
      }

      return { ...init, headers, body };
    };

    const reqInit = await prepareRequest(false);
    let response = await fetch(input, reqInit);

    // If token expired mid-flight, force-refresh once and retry
    if (response.status === 401) {
      const clonedText = await response.clone().text().catch(() => "");
      if (/token_expired|expired/i.test(clonedText)) {
        const retryInit = await prepareRequest(true);
        response = await fetch(input, retryInit);
      }
    }

    return response;
  }) as typeof fetch;
}

let activeCodexLoginServer: ReturnType<typeof Bun.serve> | null = null;

export async function startOpenAiCodexOAuthLogin(
  env: Record<string, string | undefined> = process.env,
): Promise<{ started: boolean; message: string; authUrl?: string }> {
  const authPath = getCodexAuthPath(env) ?? join(homedir(), ".codex", "auth.json");
  const codeVerifier = randomBytes(32).toString("base64url");
  const codeChallenge = createHash("sha256").update(codeVerifier).digest("base64url");
  const state = randomBytes(16).toString("hex");

  const params = new URLSearchParams({
    response_type: "code",
    client_id: OPENAI_CODEX_CLIENT_ID,
    redirect_uri: OPENAI_CODEX_REDIRECT_URI,
    scope: "openid profile email offline_access",
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    id_token_add_organizations: "true",
    codex_cli_simplified_flow: "true",
    state,
  });
  const authUrl = `${OPENAI_CODEX_AUTHORIZE_URL}?${params.toString()}`;

  if (activeCodexLoginServer) {
    try {
      activeCodexLoginServer.stop(true);
    } catch {
      // ignore
    }
    activeCodexLoginServer = null;
  }

  let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
  const closeServer = () => {
    if (timeoutHandle) {
      clearTimeout(timeoutHandle);
      timeoutHandle = null;
    }
    if (activeCodexLoginServer) {
      try {
        activeCodexLoginServer.stop(true);
      } catch {
        // ignore
      }
      activeCodexLoginServer = null;
    }
  };

  try {
    activeCodexLoginServer = Bun.serve({
      port: OPENAI_CODEX_CALLBACK_PORT,
      hostname: "127.0.0.1",
      async fetch(req) {
        const url = new URL(req.url);
        if (url.pathname !== "/auth/callback") {
          return new Response("Not found", { status: 404 });
        }
        const errParam = url.searchParams.get("error");
        const code = url.searchParams.get("code");
        const returnedState = url.searchParams.get("state");

        if (errParam) {
          setTimeout(closeServer, 300);
          return new Response(`<h2>Ошибка авторизации ChatGPT OAuth: ${errParam}</h2>`, {
            status: 400,
            headers: { "Content-Type": "text/html; charset=utf-8" },
          });
        }
        if (!code || returnedState !== state) {
          return new Response("<h2>Некорректный state или отсутствует code.</h2>", {
            status: 400,
            headers: { "Content-Type": "text/html; charset=utf-8" },
          });
        }

        const tokenRes = await fetch(OPENAI_CODEX_TOKEN_URL, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            grant_type: "authorization_code",
            code,
            redirect_uri: OPENAI_CODEX_REDIRECT_URI,
            client_id: OPENAI_CODEX_CLIENT_ID,
            code_verifier: codeVerifier,
          }),
        });

        if (!tokenRes.ok) {
          const detail = await tokenRes.text().catch(() => "");
          setTimeout(closeServer, 300);
          return new Response(`<h2>Не удалось обменять код OAuth (HTTP ${tokenRes.status})</h2><pre>${detail}</pre>`, {
            status: 500,
            headers: { "Content-Type": "text/html; charset=utf-8" },
          });
        }

        const tokens = (await tokenRes.json()) as {
          access_token?: string;
          id_token?: string;
          refresh_token?: string;
        };

        const payload = decodeJwtPayloadUnsafe(tokens.access_token) ?? decodeJwtPayloadUnsafe(tokens.id_token);
        const claims = payload?.["https://api.openai.com/auth"] as Record<string, unknown> | undefined;
        const accountId = typeof claims?.chatgpt_account_id === "string" ? claims.chatgpt_account_id : undefined;

        writeCodexAuthFile(authPath, {
          auth_mode: "chatgpt",
          OPENAI_API_KEY: null,
          tokens: {
            id_token: tokens.id_token,
            access_token: tokens.access_token,
            refresh_token: tokens.refresh_token,
            account_id: accountId,
          },
          last_refresh: new Date().toISOString(),
        });

        setTimeout(closeServer, 500);
        return new Response(
          "<html><body style='font-family:system-ui;padding:32px;background:#0f172a;color:#e2e8f0'><h2>✓ ChatGPT OAuth подключён</h2><p>Можно закрыть эту вкладку и вернуться в AI SDLC Orchestrator.</p></body></html>",
          { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } },
        );
      },
    });
  } catch (err) {
    return {
      started: false,
      message: `Не удалось открыть порт ${OPENAI_CODEX_CALLBACK_PORT} для ChatGPT OAuth: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  timeoutHandle = setTimeout(closeServer, 5 * 60_000);

  // Open browser on macOS / Linux
  try {
    if (process.platform === "darwin") {
      Bun.spawn(["open", authUrl], { stdin: "ignore", stdout: "ignore", stderr: "ignore" });
    } else if (process.platform === "linux") {
      Bun.spawn(["xdg-open", authUrl], { stdin: "ignore", stdout: "ignore", stderr: "ignore" });
    }
  } catch {
    // Fallback: user can open authUrl from UI
  }

  return {
    started: true,
    authUrl,
    message:
      "Открыт браузер для входа в ChatGPT Plus/Pro (OAuth). Завершите авторизацию в браузере — статус обновится автоматически.",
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

export type ProviderErrorCategory =
  | "no_credits"
  | "free_tier_quota"
  | "quota_exceeded"
  | "auth_error"
  | "model_not_found"
  | "high_demand"
  | "rate_limit"
  | "bad_request"
  | "network"
  | "unknown";

export interface ClassifiedProviderError {
  category: ProviderErrorCategory;
  title: string;
  detail: string;
  httpStatus: number | null;
  errorCode: string | null;
  retryable: boolean;
}

export interface ModelCheckResult {
  modelId: string;
  label: string;
  provider: ProviderId;
  ok: boolean;
  status: "ok" | "not_configured" | ProviderErrorCategory;
  title: string;
  detail: string;
  httpStatus: number | null;
  errorCode: string | null;
  latencyMs: number;
}

interface RawErrorInfo {
  statusCode: number | null;
  code: string | null;
  message: string;
  responseBody: string;
}

function unwrapRawError(err: unknown, depth = 0): RawErrorInfo {
  if (!err || depth > 5) {
    return { statusCode: null, code: null, message: "", responseBody: "" };
  }
  if (typeof err === "string") {
    return { statusCode: null, code: null, message: err, responseBody: "" };
  }
  if (typeof err !== "object") {
    return { statusCode: null, code: null, message: String(err), responseBody: "" };
  }

  const anyErr = err as {
    statusCode?: unknown;
    code?: unknown;
    message?: unknown;
    responseBody?: unknown;
    lastError?: unknown;
    cause?: unknown;
    errors?: unknown[];
  };

  // Prefer the innermost API error (e.g. RetryError.lastError holds the real APICallError)
  if (anyErr.lastError) {
    const inner = unwrapRawError(anyErr.lastError, depth + 1);
    if (inner.statusCode !== null || inner.responseBody || inner.message) {
      return inner;
    }
  }
  if (Array.isArray(anyErr.errors) && anyErr.errors.length > 0) {
    const inner = unwrapRawError(anyErr.errors.at(-1), depth + 1);
    if (inner.statusCode !== null || inner.responseBody || inner.message) {
      return inner;
    }
  }

  let statusCode = typeof anyErr.statusCode === "number" ? anyErr.statusCode : null;
  let code = typeof anyErr.code === "string" && anyErr.code.trim() ? anyErr.code.trim() : null;
  let message = typeof anyErr.message === "string" ? anyErr.message.trim() : "";
  let responseBody = typeof anyErr.responseBody === "string" ? anyErr.responseBody.trim() : "";

  if (anyErr.cause && (statusCode === null || !responseBody)) {
    const causeInfo = unwrapRawError(anyErr.cause, depth + 1);
    if (statusCode === null) statusCode = causeInfo.statusCode;
    if (!code) code = causeInfo.code;
    if (!responseBody) responseBody = causeInfo.responseBody;
    if (!message) message = causeInfo.message;
  }

  // Extract structured fields cleanly from JSON responseBody (OpenAI, Anthropic, Google)
  if (responseBody && responseBody.startsWith("{")) {
    try {
      const parsed = JSON.parse(responseBody) as {
        error?: { code?: unknown; type?: unknown; status?: unknown; message?: unknown };
      };
      const apiErr = parsed?.error;
      if (apiErr && typeof apiErr === "object") {
        if (!code) {
          if (typeof apiErr.code === "string" && apiErr.code.trim()) code = apiErr.code.trim();
          else if (typeof apiErr.status === "string" && apiErr.status.trim()) code = apiErr.status.trim();
          else if (typeof apiErr.type === "string" && apiErr.type.trim()) code = apiErr.type.trim();
        }
        if (statusCode === null && typeof apiErr.code === "number") {
          statusCode = apiErr.code;
        }
        if (typeof apiErr.message === "string" && apiErr.message.trim()) {
          message = apiErr.message.trim();
        }
      }
    } catch {
      // Non-JSON responseBody
    }
  }

  return { statusCode, code, message, responseBody };
}

function condenseApiMessage(message: string): string {
  const cleaned = message
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 3)
    .join(" ");
  return cleaned.length > 360 ? `${cleaned.slice(0, 360)}...` : cleaned;
}

export function classifyProviderError(err: unknown): ClassifiedProviderError {
  const raw = unwrapRawError(err);
  const haystack = [raw.code ?? "", raw.message, raw.responseBody].join(" ");
  const detail = condenseApiMessage(raw.message || raw.responseBody);

  // 1. Zero balance / billing exhausted (OpenAI returns HTTP 429; Anthropic returns HTTP 400)
  if (
    raw.statusCode === 402 ||
    /credit_balance_exhausted|no credits remaining|credit balance is too low|payment required/i.test(haystack)
  ) {
    return {
      category: "no_credits",
      title: "Нет баланса на API-аккаунте",
      detail,
      httpStatus: raw.statusCode,
      errorCode: raw.code,
      retryable: false,
    };
  }

  // 2. Free-tier zero quota (Google Gemini Free Tier limit: 0)
  if (/free[_\s-]?tier|limit:\s*0/i.test(haystack) && /quota|429/i.test(`${haystack} ${raw.statusCode ?? ""}`)) {
    return {
      category: "free_tier_quota",
      title: "Модель недоступна на Free Tier (лимит 0)",
      detail,
      httpStatus: raw.statusCode,
      errorCode: raw.code,
      retryable: false,
    };
  }

  // 3. Account quota exhausted
  if (/insufficient_quota|exceeded your current quota/i.test(haystack)) {
    return {
      category: "quota_exceeded",
      title: "Исчерпана квота API-аккаунта",
      detail,
      httpStatus: raw.statusCode,
      errorCode: raw.code,
      retryable: false,
    };
  }

  // 4. Auth / invalid key
  if (
    raw.statusCode === 401 ||
    raw.statusCode === 403 ||
    /invalid[_\s-]?api[_\s-]?key|unauthorized|authentication failed|permission denied|not logged in/i.test(haystack)
  ) {
    return {
      category: "auth_error",
      title: "Ошибка авторизации / API-ключа",
      detail,
      httpStatus: raw.statusCode,
      errorCode: raw.code,
      retryable: false,
    };
  }

  // 5. Model not found
  if (
    raw.statusCode === 404 ||
    /model_not_found|is not found|does not exist/i.test(haystack)
  ) {
    return {
      category: "model_not_found",
      title: "Модель не найдена у провайдера",
      detail,
      httpStatus: raw.statusCode,
      errorCode: raw.code,
      retryable: false,
    };
  }

  // 6. Temporary provider overload / high demand (Google 503, Anthropic 529)
  if (
    raw.statusCode === 503 ||
    raw.statusCode === 529 ||
    /high demand|overloaded|service unavailable|\bUNAVAILABLE\b|temporarily unavailable/i.test(haystack)
  ) {
    return {
      category: "high_demand",
      title: "Перегрузка на стороне провайдера",
      detail,
      httpStatus: raw.statusCode,
      errorCode: raw.code,
      retryable: true,
    };
  }

  // 7. Temporary rate limit (429 AFTER ruling out no_credits and quota_exceeded)
  if (raw.statusCode === 429 || /rate[-\s]?limit|too many requests|resource[-\s]?exhausted/i.test(haystack)) {
    return {
      category: "rate_limit",
      title: "Превышен лимит запросов (Rate Limit)",
      detail,
      httpStatus: raw.statusCode,
      errorCode: raw.code,
      retryable: true,
    };
  }

  // 8. Bad request / schema error
  if (raw.statusCode === 400 || /invalid_request_error|invalid_json_schema/i.test(haystack)) {
    return {
      category: "bad_request",
      title: "Некорректный запрос к API",
      detail,
      httpStatus: raw.statusCode,
      errorCode: raw.code,
      retryable: false,
    };
  }

  // 9. Network / 5xx server failure
  if (
    raw.statusCode === 500 ||
    raw.statusCode === 502 ||
    raw.statusCode === 504 ||
    /ECONNRESET|ETIMEDOUT|socket hang up|fetch failed|timed out|AbortError/i.test(haystack)
  ) {
    return {
      category: "network",
      title: "Сетевая ошибка / сбой сервера провайдера",
      detail,
      httpStatus: raw.statusCode,
      errorCode: raw.code,
      retryable: true,
    };
  }

  return {
    category: "unknown",
    title: "Ошибка провайдера",
    detail,
    httpStatus: raw.statusCode,
    errorCode: raw.code,
    retryable: false,
  };
}

export function isBillingOrQuotaError(err: unknown): boolean {
  const cat = classifyProviderError(err).category;
  return cat === "no_credits" || cat === "free_tier_quota" || cat === "quota_exceeded";
}

export function isTransientProviderError(err: unknown): boolean {
  return classifyProviderError(err).retryable;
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

export function formatStreamError(modelId: string, err: unknown): Error {
  const c = classifyProviderError(err);
  const metaParts: string[] = [];
  if (c.httpStatus !== null) metaParts.push(`HTTP ${c.httpStatus}`);
  if (c.errorCode && c.errorCode !== String(c.httpStatus)) metaParts.push(c.errorCode);
  const meta = metaParts.length > 0 ? ` (${metaParts.join(" · ")})` : "";
  const lines = [`[${modelId}] ${c.title}${meta}`];
  if (c.detail) {
    lines.push(`Ответ API: ${c.detail}`);
  }
  return new Error(lines.join("\n"));
}

async function probeSingleModel(
  entry: ModelCatalogEntry,
  configuredProviders: Set<ProviderId>,
  catalog: readonly ModelCatalogEntry[],
  env: Record<string, string | undefined>,
): Promise<ModelCheckResult> {
  const startedAt = Date.now();
  if (!configuredProviders.has(entry.provider)) {
    return {
      modelId: entry.id,
      label: entry.label,
      provider: entry.provider,
      ok: false,
      status: "not_configured",
      title: entry.provider === "claude-code" ? "Нужен вход через OAuth" : "Провайдер не настроен в .env",
      detail: "",
      httpStatus: null,
      errorCode: null,
      latencyMs: 0,
    };
  }

  if (entry.provider === "claude-code") {
    const cli = findClaudeCliCommand(env);
    if (!cli) {
      return {
        modelId: entry.id,
        label: entry.label,
        provider: entry.provider,
        ok: false,
        status: "not_configured",
        title: "Claude Code CLI не найден",
        detail: "",
        httpStatus: null,
        errorCode: null,
        latencyMs: Date.now() - startedAt,
      };
    }
    try {
      const proc = Bun.spawn(
        [
          ...cli.cmd,
          "-p",
          "--output-format",
          "json",
          "--model",
          entry.model,
          "--max-turns",
          "1",
          "--no-session-persistence",
          "--strict-mcp-config",
          "--mcp-config",
          JSON.stringify({ mcpServers: {} }),
          "--disable-slash-commands",
          "--no-chrome",
        ],
        {
          stdin: "pipe",
          stdout: "pipe",
          stderr: "pipe",
          env: buildClaudeCodeEnv(env),
        },
      );
      proc.stdin.write("Reply with OK");
      proc.stdin.end();
      const timeoutId = setTimeout(() => {
        try {
          proc.kill();
        } catch {
          // ignore
        }
      }, 20_000);
      const [stdoutText, stderrText, exitCode] = await Promise.all([
        new Response(proc.stdout).text(),
        new Response(proc.stderr).text(),
        proc.exited,
      ]);
      clearTimeout(timeoutId);
      const latencyMs = Date.now() - startedAt;

      if (exitCode === 0) {
        try {
          const parsed = JSON.parse(stdoutText) as { is_error?: boolean; result?: string; errors?: string[] };
          if (!parsed.is_error) {
            return {
              modelId: entry.id,
              label: entry.label,
              provider: entry.provider,
              ok: true,
              status: "ok",
              title: "Работает",
              detail: typeof parsed.result === "string" && parsed.result.trim() ? parsed.result.trim().slice(0, 80) : "OK",
              httpStatus: null,
              errorCode: null,
              latencyMs,
            };
          }
          const c = classifyProviderError(parsed.errors?.join("; ") || parsed.result || "Claude Code error");
          return {
            modelId: entry.id,
            label: entry.label,
            provider: entry.provider,
            ok: false,
            status: c.category,
            title: c.title,
            detail: c.detail,
            httpStatus: c.httpStatus,
            errorCode: c.errorCode,
            latencyMs,
          };
        } catch {
          return {
            modelId: entry.id,
            label: entry.label,
            provider: entry.provider,
            ok: true,
            status: "ok",
            title: "Работает",
            detail: "OK",
            httpStatus: null,
            errorCode: null,
            latencyMs,
          };
        }
      }

      const c = classifyProviderError(stderrText.trim() || stdoutText.trim() || `Exit code ${exitCode}`);
      return {
        modelId: entry.id,
        label: entry.label,
        provider: entry.provider,
        ok: false,
        status: c.category,
        title: c.title,
        detail: c.detail,
        httpStatus: c.httpStatus,
        errorCode: c.errorCode,
        latencyMs,
      };
    } catch (err) {
      const c = classifyProviderError(err);
      return {
        modelId: entry.id,
        label: entry.label,
        provider: entry.provider,
        ok: false,
        status: c.category,
        title: c.title,
        detail: c.detail,
        httpStatus: c.httpStatus,
        errorCode: c.errorCode,
        latencyMs: Date.now() - startedAt,
      };
    }
  }

  try {
    const model = createLanguageModel(entry.id, catalog, env);
    if (entry.provider === "openai-codex") {
      const streamRes = streamText({
        model,
        system: "Be concise.",
        prompt: "Reply with OK",
        maxRetries: 0,
        providerOptions: { openai: { store: false, strictJsonSchema: false, reasoningEffort: "low" } },
        abortSignal: AbortSignal.timeout(15_000),
        onError: () => {},
      });
      let streamErr: unknown = null;
      for await (const part of streamRes.fullStream) {
        if (part.type === "error") {
          streamErr = part.error;
        }
      }
      if (streamErr) throw streamErr;
      const text = await streamRes.text;
      return {
        modelId: entry.id,
        label: entry.label,
        provider: entry.provider,
        ok: true,
        status: "ok",
        title: "Работает",
        detail: text.trim().slice(0, 80) || "OK",
        httpStatus: 200,
        errorCode: null,
        latencyMs: Date.now() - startedAt,
      };
    }

    const res = await generateText({
      model,
      prompt: "Reply with OK",
      maxOutputTokens: 16,
      maxRetries: 0,
      abortSignal: AbortSignal.timeout(15_000),
    });
    return {
      modelId: entry.id,
      label: entry.label,
      provider: entry.provider,
      ok: true,
      status: "ok",
      title: "Работает",
      detail: res.text.trim().slice(0, 80) || "OK",
      httpStatus: 200,
      errorCode: null,
      latencyMs: Date.now() - startedAt,
    };
  } catch (err) {
    const c = classifyProviderError(err);
    return {
      modelId: entry.id,
      label: entry.label,
      provider: entry.provider,
      ok: false,
      status: c.category,
      title: c.title,
      detail: c.detail,
      httpStatus: c.httpStatus,
      errorCode: c.errorCode,
      latencyMs: Date.now() - startedAt,
    };
  }
}

export async function probeCatalogModels(
  catalog: readonly ModelCatalogEntry[] = DEFAULT_MODEL_CATALOG,
  env: Record<string, string | undefined> = process.env,
): Promise<ModelCheckResult[]> {
  const statuses = getProviderStatuses(env);
  const configuredProviders = new Set<ProviderId>(statuses.filter((s) => s.configured).map((s) => s.provider));

  const results: ModelCheckResult[] = new Array(catalog.length);
  const concurrency = 6;
  let nextIndex = 0;

  const worker = async () => {
    while (true) {
      const idx = nextIndex++;
      if (idx >= catalog.length) return;
      results[idx] = await probeSingleModel(catalog[idx]!, configuredProviders, catalog, env);
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, catalog.length) }, () => worker()));
  return results;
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
  const openaiCodexAuth = getOpenAiCodexAuthStatus(env);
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
