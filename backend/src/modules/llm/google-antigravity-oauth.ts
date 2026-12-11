import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { z } from "zod";
import type { ReasoningEffort, RunAgentOptions, RunAgentResult } from "../../domain/types";

// ---------------------------------------------------------------------------
// Google Antigravity ACP (Google AI Pro / Ultra OAuth Subscription Provider)
// ---------------------------------------------------------------------------

export const ANTIGRAVITY_SUPPORTED_MODELS = new Set(["gemini-4-neon", "gemini-4-carbon", "gemini-4-hydrogen"]);

export interface AntigravityBinaryInfo {
  binaryPath: string;
  source: string;
}

export interface GoogleAntigravityAuthStatus {
  installed: boolean;
  configured: boolean;
  authMethod: string | null;
  accountLabel: string | null;
  cliSource: string | null;
}

let cachedTierLabel: string | null = null;

interface ActiveGoogleLogin {
  id: number;
  conn: AcpSessionConnection;
  timer: ReturnType<typeof setTimeout>;
}

let activeGoogleLogin: ActiveGoogleLogin | null = null;
let googleLoginSeq = 0;

export function isGoogleAntigravityLoginInProgress(): boolean {
  return activeGoogleLogin !== null;
}

function closeActiveGoogleLogin(expectedId?: number): void {
  if (!activeGoogleLogin) return;
  if (expectedId !== undefined && activeGoogleLogin.id !== expectedId) return;
  const current = activeGoogleLogin;
  activeGoogleLogin = null;
  clearTimeout(current.timer);
  current.conn.close();
}

function findNodeBinary(): string {
  return Bun.which("node") ?? process.execPath;
}

function getGeminiHome(env: Record<string, string | undefined>): string {
  const explicit = env.GEMINI_HOME?.trim();
  if (explicit) return explicit;
  return join(homedir(), ".gemini");
}

function readAntigravityAuthType(env: Record<string, string | undefined>): string | null {
  const settingsPath = join(getGeminiHome(env), "antigravity-acp", "settings.json");
  if (!existsSync(settingsPath)) return null;
  try {
    const parsed = JSON.parse(readFileSync(settingsPath, "utf8")) as {
      auth?: { type?: unknown };
    };
    return typeof parsed?.auth?.type === "string" && parsed.auth.type.trim() ? parsed.auth.type.trim() : null;
  } catch {
    return null;
  }
}

export function findAntigravityAcpBinary(
  env: Record<string, string | undefined> = process.env,
): AntigravityBinaryInfo | null {
  const explicit = env.ANTIGRAVITY_ACP_PATH?.trim();
  if (explicit) {
    if (!existsSync(explicit)) return null;
    return { binaryPath: explicit, source: "ANTIGRAVITY_ACP_PATH" };
  }

  // Keep custom-env unit tests hermetic (do not probe host filesystem/Zed)
  if (env !== process.env) {
    return null;
  }

  const onPath = Bun.which("agy_acp_server.par") ?? Bun.which("agy_acp_server");
  if (onPath) {
    return { binaryPath: onPath, source: "Antigravity ACP" };
  }

  const zedRegistryDirs = [
    join(homedir(), "Library", "Application Support", "Zed", "external_agents", "registry", "antigravity-acp"),
    join(homedir(), ".local", "share", "zed", "external_agents", "registry", "antigravity-acp"),
  ];

  for (const baseDir of zedRegistryDirs) {
    if (!existsSync(baseDir)) continue;
    try {
      const entries = readdirSync(baseDir)
        .filter((name) => name.startsWith("v_"))
        .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
      for (const entry of entries) {
        const binPath = join(baseDir, entry, "agy_acp_server.par");
        if (existsSync(binPath)) {
          const verMatch = entry.match(/^v_([^_]+)/);
          const ver = verMatch?.[1] ?? entry;
          return {
            binaryPath: binPath,
            source: `Zed Antigravity (${ver})`,
          };
        }
      }
    } catch {
      // ignore unreadable dir
    }
  }

  return null;
}

export function getGoogleAntigravityAuthStatus(
  env: Record<string, string | undefined> = process.env,
): GoogleAntigravityAuthStatus {
  const bin = findAntigravityAcpBinary(env);
  if (!bin) {
    return {
      installed: false,
      configured: false,
      authMethod: null,
      accountLabel: null,
      cliSource: null,
    };
  }

  const authType = readAntigravityAuthType(env);
  const configured = authType === "oauth-personal" || authType === "oauth-business";
  const defaultLabel = authType === "oauth-business" ? "Gemini Enterprise OAuth" : "Google AI Pro OAuth";

  return {
    installed: true,
    configured,
    authMethod: configured ? authType : null,
    accountLabel: configured ? (cachedTierLabel ?? defaultLabel) : null,
    cliSource: bin.source,
  };
}

function buildAntigravityEnv(env: Record<string, string | undefined>): Record<string, string> {
  const clean: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) continue;
    // Strip AI Studio API keys so Antigravity uses the user's Google AI Pro OAuth subscription.
    if (key === "GOOGLE_GENERATIVE_AI_API_KEY" || key === "GEMINI_API_KEY") continue;
    clean[key] = value;
  }
  clean.PYTHONUNBUFFERED = "1";
  return clean;
}

function mapThinkingLevel(modelName: string, effort?: ReasoningEffort): string {
  if (!effort) return "medium";
  if (effort === "max") {
    // gemini-4-carbon supports low | medium | high (not xhigh)
    return modelName === "gemini-4-carbon" ? "high" : "xhigh";
  }
  return effort;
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

function formatSchemaValidationError(modelId: string, err: unknown): Error {
  if (err instanceof z.ZodError) {
    const summary = err.issues.map((i) => `${i.path.length > 0 ? i.path.join(".") : "root"}: ${i.message}`).join("; ");
    return new Error(`[${modelId}] Ответ модели не соответствует ожидаемой схеме: ${summary}`);
  }
  return err instanceof Error ? new Error(`[${modelId}] ${err.message}`) : new Error(`[${modelId}] ${String(err)}`);
}

/**
 * Tiny Node.js POSIX-pipe bridge for `agy_acp_server.par`.
 * On macOS, Bun creates socketpairs for child stdio while Python's `asyncio.connect_write_pipe`
 * requires real unidirectional OS pipes (which Node's `child_process.spawn` creates natively).
 * This bridge forwards stdin/stdout/stderr 1:1 and guarantees atomic child termination on exit.
 */
const NODE_ACP_PIPE_BRIDGE = `
const { spawn } = require("node:child_process");
const bin = process.argv[1];
const cwd = process.argv[2];
const child = spawn(bin, [], { cwd, env: process.env, stdio: ["pipe", "pipe", "pipe"] });
process.stdin.pipe(child.stdin);
child.stdout.pipe(process.stdout);
child.stderr.pipe(process.stderr);
const killChild = () => { try { child.kill("SIGKILL"); } catch {} };
process.on("SIGTERM", () => { killChild(); process.exit(0); });
process.on("SIGINT", () => { killChild(); process.exit(0); });
process.stdin.on("end", killChild);
process.stdin.on("close", killChild);
child.on("exit", (code) => process.exit(code ?? 0));
child.on("error", (err) => { process.stderr.write(String(err) + "\\n"); process.exit(1); });
`;

interface AcpSessionConnection {
  rpc<T = Record<string, unknown>>(method: string, params: Record<string, unknown>, timeoutMs?: number): Promise<T>;
  notify(method: string, params: Record<string, unknown>): Promise<void>;
  close(): void;
  getStderr(): string;
}

interface AcpHandlers {
  onUpdate?: (update: Record<string, unknown>) => void;
  onPermissionRequest?: (params: Record<string, unknown>) => { optionId: string } | { cancelled: true };
}

function openAntigravityAcpConnection(
  binaryPath: string,
  env: Record<string, string | undefined>,
  handlers: AcpHandlers,
): AcpSessionConnection {
  const proc = Bun.spawn([findNodeBinary(), "-e", NODE_ACP_PIPE_BRIDGE, binaryPath, dirname(binaryPath)], {
    cwd: dirname(binaryPath),
    env: buildAntigravityEnv(env),
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
  });

  let closed = false;
  let nextId = 1;
  let stderrText = "";
  const pending = new Map<
    number,
    {
      resolve: (value: unknown) => void;
      reject: (err: Error) => void;
      timer: ReturnType<typeof setTimeout> | null;
    }
  >();

  const rejectAllPending = (err: Error) => {
    for (const [id, entry] of pending) {
      if (entry.timer) clearTimeout(entry.timer);
      entry.reject(err);
      pending.delete(id);
    }
  };

  const writeLine = async (payload: Record<string, unknown>) => {
    if (closed) throw new Error("Antigravity ACP connection is closed");
    proc.stdin.write(`${JSON.stringify(payload)}\n`);
    await proc.stdin.flush();
  };

  // Drain stderr in background (keep last 4KB for diagnostics)
  void (async () => {
    const reader = proc.stderr.getReader();
    const decoder = new TextDecoder();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        stderrText = (stderrText + chunk).slice(-4000);
      }
    } catch {
      // closed
    } finally {
      reader.releaseLock();
    }
  })();

  // Read NDJSON JSON-RPC messages from stdout
  void (async () => {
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

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line || !line.startsWith("{")) continue;
          let msg: Record<string, unknown>;
          try {
            msg = JSON.parse(line) as Record<string, unknown>;
          } catch {
            continue;
          }

          if (typeof msg.id === "number" && !msg.method && pending.has(msg.id)) {
            const entry = pending.get(msg.id)!;
            pending.delete(msg.id);
            if (entry.timer) clearTimeout(entry.timer);
            if (msg.error && typeof msg.error === "object") {
              const errObj = msg.error as { message?: string; code?: number; data?: unknown };
              const detail = errObj.message || JSON.stringify(errObj);
              entry.reject(new Error(detail));
            } else {
              entry.resolve(msg.result);
            }
            continue;
          }

          if (msg.method === "session/update" && msg.params && typeof msg.params === "object") {
            const update = (msg.params as { update?: unknown }).update;
            if (update && typeof update === "object") {
              handlers.onUpdate?.(update as Record<string, unknown>);
            }
            continue;
          }

          if (msg.method === "session/request_permission" && msg.id !== undefined) {
            const params = (msg.params && typeof msg.params === "object" ? msg.params : {}) as Record<string, unknown>;
            const decision = handlers.onPermissionRequest?.(params) ?? { cancelled: true as const };
            const outcome =
              "cancelled" in decision ? { outcome: "cancelled" } : { outcome: "selected", optionId: decision.optionId };
            void writeLine({ jsonrpc: "2.0", id: msg.id, result: { outcome } }).catch(() => {});
          }
        }
      }
    } catch {
      // stream ended
    } finally {
      reader.releaseLock();
      const exitCode = await proc.exited.catch(() => -1);
      if (!closed) {
        const tail = stderrText
          .split("\n")
          .filter((l) => l.trim() && !l.includes("SyntaxWarning"))
          .slice(-4)
          .join(" | ");
        rejectAllPending(
          new Error(`Antigravity ACP завершился неожиданно (code ${exitCode})${tail ? `: ${tail}` : ""}`),
        );
      }
    }
  })();

  return {
    rpc<T = Record<string, unknown>>(method: string, params: Record<string, unknown>, timeoutMs?: number): Promise<T> {
      const id = nextId++;
      return new Promise<T>((resolve, reject) => {
        const timer =
          timeoutMs && timeoutMs > 0
            ? setTimeout(() => {
                if (!pending.has(id)) return;
                pending.delete(id);
                reject(
                  new Error(`Таймаут запроса ${method} к Google Antigravity ACP (${Math.round(timeoutMs / 1000)}с)`),
                );
              }, timeoutMs)
            : null;
        pending.set(id, {
          resolve: (val) => resolve(val as T),
          reject,
          timer,
        });
        writeLine({ jsonrpc: "2.0", id, method, params }).catch((err) => {
          if (pending.has(id)) {
            const entry = pending.get(id)!;
            if (entry.timer) clearTimeout(entry.timer);
            pending.delete(id);
            reject(err instanceof Error ? err : new Error(String(err)));
          }
        });
      });
    },
    async notify(method: string, params: Record<string, unknown>): Promise<void> {
      await writeLine({ jsonrpc: "2.0", method, params });
    },
    close(): void {
      if (closed) return;
      closed = true;
      rejectAllPending(new Error("Connection closed"));
      try {
        proc.stdin.end();
      } catch {
        // ignore
      }
      try {
        proc.kill();
      } catch {
        // ignore
      }
    },
    getStderr(): string {
      return stderrText;
    },
  };
}

function extractGoogleOAuthUrl(stderr: string): string | undefined {
  const matches = stderr.match(/https:\/\/accounts\.google\.com\/o\/oauth2\/[^\s"'<>]+/g);
  return matches?.at(-1);
}

export async function startGoogleAntigravityOAuthLogin(
  env: Record<string, string | undefined> = process.env,
): Promise<{ started: boolean; message: string; authUrl?: string }> {
  const bin = findAntigravityAcpBinary(env);
  if (!bin) {
    return {
      started: false,
      message:
        "Google Antigravity ACP не найден. Установите Google Antigravity в Zed или укажите ANTIGRAVITY_ACP_PATH в .env.",
    };
  }

  closeActiveGoogleLogin();
  cachedTierLabel = null;

  const loginId = ++googleLoginSeq;
  // Suppress Python webbrowser double-launch; we extract the exact OAuth URL and open it once cleanly.
  const loginEnv: Record<string, string | undefined> = {
    ...env,
    BROWSER: "/usr/bin/true",
  };
  const conn = openAntigravityAcpConnection(bin.binaryPath, loginEnv, {});
  const timer = setTimeout(() => closeActiveGoogleLogin(loginId), 5 * 60_000);
  activeGoogleLogin = { id: loginId, conn, timer };

  try {
    await conn.rpc(
      "initialize",
      {
        protocolVersion: 1,
        clientCapabilities: {},
        clientInfo: { name: "ai-orchestrator-oauth", version: "1.0.0" },
      },
      20_000,
    );

    const runAuthenticateAndWaitForUrl = async (): Promise<{
      authUrl?: string;
      settledEarly: boolean;
      error?: string;
    }> => {
      let settledEarly = false;
      let earlyError: string | undefined;

      const authPromise = conn
        .rpc("authenticate", { methodId: "oauth-personal" }, 5 * 60_000)
        .then(() => {
          settledEarly = true;
          closeActiveGoogleLogin(loginId);
        })
        .catch((err) => {
          settledEarly = true;
          earlyError = err instanceof Error ? err.message : String(err);
          closeActiveGoogleLogin(loginId);
        });

      void authPromise;

      const deadline = Date.now() + 6_000;
      while (Date.now() < deadline) {
        const foundUrl = extractGoogleOAuthUrl(conn.getStderr());
        if (foundUrl) {
          return { authUrl: foundUrl, settledEarly: false };
        }
        if (settledEarly) {
          return { settledEarly: true, error: earlyError };
        }
        await Bun.sleep(150);
      }

      return { authUrl: extractGoogleOAuthUrl(conn.getStderr()), settledEarly };
    };

    let attempt = await runAuthenticateAndWaitForUrl();

    // If ACP short-circuited because an existing session is cached, logout and trigger a fresh browser OAuth consent.
    if (attempt.settledEarly && !attempt.authUrl && !attempt.error) {
      const freshConn = openAntigravityAcpConnection(bin.binaryPath, loginEnv, {});
      const freshTimer = setTimeout(() => closeActiveGoogleLogin(loginId), 5 * 60_000);
      activeGoogleLogin = { id: loginId, conn: freshConn, timer: freshTimer };

      await freshConn.rpc(
        "initialize",
        {
          protocolVersion: 1,
          clientCapabilities: {},
          clientInfo: { name: "ai-orchestrator-oauth", version: "1.0.0" },
        },
        20_000,
      );
      await freshConn.rpc("logout", {}, 5_000).catch(() => freshConn.rpc("auth/logout", {}, 5_000).catch(() => {}));

      let settledEarly = false;
      let earlyError: string | undefined;
      void freshConn
        .rpc("authenticate", { methodId: "oauth-personal" }, 5 * 60_000)
        .then(() => {
          settledEarly = true;
          closeActiveGoogleLogin(loginId);
        })
        .catch((err) => {
          settledEarly = true;
          earlyError = err instanceof Error ? err.message : String(err);
          closeActiveGoogleLogin(loginId);
        });

      const deadline = Date.now() + 6_000;
      let foundUrl: string | undefined;
      while (Date.now() < deadline) {
        foundUrl = extractGoogleOAuthUrl(freshConn.getStderr());
        if (foundUrl || settledEarly) break;
        await Bun.sleep(150);
      }
      attempt = { authUrl: foundUrl, settledEarly, error: earlyError };
    }

    if (attempt.error) {
      closeActiveGoogleLogin(loginId);
      return {
        started: false,
        message: `Не удалось запустить Google OAuth: ${attempt.error}`,
      };
    }

    if (attempt.authUrl && env === process.env) {
      try {
        if (process.platform === "darwin") {
          Bun.spawn(["open", attempt.authUrl], { stdin: "ignore", stdout: "ignore", stderr: "ignore" });
        } else if (process.platform === "linux") {
          Bun.spawn(["xdg-open", attempt.authUrl], { stdin: "ignore", stdout: "ignore", stderr: "ignore" });
        }
      } catch {
        // Fallback: URL is returned to UI
      }
    }

    return {
      started: true,
      ...(attempt.authUrl ? { authUrl: attempt.authUrl } : {}),
      message:
        "Открыт браузер для входа в Google AI Pro (Antigravity OAuth). Завершите авторизацию в браузере — статус обновится автоматически.",
    };
  } catch (err) {
    closeActiveGoogleLogin(loginId);
    return {
      started: false,
      message: `Не удалось запустить Google OAuth: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

const READ_ONLY_TOOL_KINDS = new Set(["read", "search", "fetch", "think"]);

export async function runGoogleAntigravityAgent<TOutput = string>(
  options: RunAgentOptions<TOutput>,
  modelName: string,
  startedAt: number,
  env: Record<string, string | undefined> = process.env,
): Promise<RunAgentResult<TOutput>> {
  if (options.signal?.aborted) {
    const abortErr = new Error("Aborted");
    abortErr.name = "AbortError";
    throw abortErr;
  }

  const bin = findAntigravityAcpBinary(env);
  if (!bin) {
    throw new Error(
      `[${options.modelId}] Google Antigravity ACP не найден. Откройте Antigravity в Zed хотя бы раз или укажите ANTIGRAVITY_ACP_PATH в .env.`,
    );
  }

  const thinkingLevel = mapThinkingLevel(modelName, options.reasoningEffort);
  options.onStatus?.(`Запуск Google AI Pro OAuth (${modelName}, thinking: ${thinkingLevel})...`);

  let turnText = "";
  let stepCount = 0;
  const toolNamesById = new Map<string, string>();
  let sessionId: string | null = null;

  const isReadOnly = options.access !== "full";

  const conn = openAntigravityAcpConnection(bin.binaryPath, env, {
    onUpdate(update) {
      const kind = update.sessionUpdate;
      if (kind === "agent_message_chunk") {
        const content = update.content as { type?: string; text?: string } | undefined;
        if (content?.type === "text" && typeof content.text === "string" && content.text.length > 0) {
          turnText += content.text;
          options.onTextDelta?.(content.text);
        }
        return;
      }

      if (kind === "agent_thought_chunk") {
        const content = update.content as { type?: string; text?: string } | undefined;
        if (content?.type === "text" && typeof content.text === "string" && content.text.length > 0) {
          options.onReasoningDelta?.(content.text);
        }
        return;
      }

      if (kind === "tool_call") {
        const callId = typeof update.toolCallId === "string" ? update.toolCallId : `agy-${stepCount + 1}`;
        const rawTitle = typeof update.title === "string" ? update.title : "tool";
        const toolName = rawTitle.replace(/^Running\s+/i, "").trim() || rawTitle;
        toolNamesById.set(callId, toolName);
        stepCount += 1;
        options.onToolCall?.(toolName, update.rawInput ?? {}, callId);
        return;
      }

      if (kind === "tool_call_update") {
        const callId = typeof update.toolCallId === "string" ? update.toolCallId : undefined;
        const status = typeof update.status === "string" ? update.status : "";
        if (callId && (status === "completed" || status === "failed" || status === "error")) {
          const toolName = toolNamesById.get(callId) ?? "tool";
          const ok = status === "completed";
          const rawOut = update.rawOutput ?? update.content ?? (ok ? "OK" : "Tool failed");
          options.onToolResult?.(
            toolName,
            ok
              ? { ok: true, output: rawOut }
              : { ok: false, error: typeof rawOut === "string" ? rawOut : JSON.stringify(rawOut) },
            callId,
          );
        }
      }
    },

    onPermissionRequest(params) {
      const opts = Array.isArray(params.options) ? (params.options as Array<{ optionId?: string; kind?: string }>) : [];
      const toolCall = (params.toolCall && typeof params.toolCall === "object" ? params.toolCall : {}) as {
        kind?: string;
        title?: string;
      };
      const toolKind = typeof toolCall.kind === "string" ? toolCall.kind.toLowerCase() : "";

      if (isReadOnly && !READ_ONLY_TOOL_KINDS.has(toolKind)) {
        const rejectOpt = opts.find((o) => o.kind === "reject_once" || o.kind === "reject_always");
        return rejectOpt?.optionId ? { optionId: rejectOpt.optionId } : { cancelled: true };
      }

      const allowOpt = opts.find((o) => o.kind === "allow_once" || o.kind === "allow_always") ?? opts[0];
      return allowOpt?.optionId ? { optionId: allowOpt.optionId } : { cancelled: true };
    },
  });

  const onAbort = () => {
    if (sessionId) {
      void conn.notify("session/cancel", { sessionId }).catch(() => {});
    }
    conn.close();
  };
  options.signal?.addEventListener("abort", onAbort, { once: true });

  try {
    await conn.rpc(
      "initialize",
      {
        protocolVersion: 1,
        clientCapabilities: {},
        clientInfo: { name: "ai-orchestrator", version: "1.0.0" },
      },
      20_000,
    );

    const systemParts: string[] = [];
    if (options.system.trim()) systemParts.push(options.system.trim());
    if (isReadOnly) {
      systemParts.push(
        "CRITICAL CONSTRAINT: You are running in STRICT READ-ONLY mode. NEVER create, edit, or delete files and NEVER execute shell commands.",
      );
    }
    if (options.outputSchema) {
      const jsonSchema = z.toJSONSchema(options.outputSchema);
      systemParts.push(
        [
          "CRITICAL OUTPUT FORMAT:",
          "Your FINAL response MUST be ONLY a single valid JSON object (no markdown fences, no commentary before or after) conforming strictly to this JSON Schema:",
          JSON.stringify(jsonSchema),
        ].join("\n"),
      );
    }

    const session = await conn.rpc<{
      sessionId: string;
      _meta?: { antigravity?: { tier?: { name?: string } } };
    }>(
      "session/new",
      {
        cwd: options.cwd ?? process.cwd(),
        mcpServers: [],
        ...(systemParts.length > 0
          ? { _meta: { antigravity: { systemPrompt: { append: systemParts.join("\n\n") } } } }
          : {}),
      },
      30_000,
    );
    sessionId = session.sessionId;

    const tierName = session._meta?.antigravity?.tier?.name;
    if (typeof tierName === "string" && tierName.trim()) {
      cachedTierLabel = `${tierName.trim()} OAuth`;
    }

    await conn.rpc("session/set_config_option", { sessionId, configId: "model", value: modelName }, 10_000);
    await conn.rpc(
      "session/set_config_option",
      { sessionId, configId: "thinking_level", value: thinkingLevel },
      10_000,
    );
    await conn.rpc(
      "session/set_config_option",
      { sessionId, configId: "mode", value: isReadOnly ? "default" : "yolo" },
      10_000,
    );

    options.onStatus?.(`Подключено к ${tierName ?? "Google AI Pro"} OAuth (${modelName})`);

    interface AcpPromptResult {
      stopReason?: string;
      usage?: {
        inputTokens?: number;
        outputTokens?: number;
        thoughtTokens?: number;
        cachedReadTokens?: number;
      };
    }

    const promptText = options.outputSchema
      ? `${options.prompt}\n\nIMPORTANT: End with ONLY the raw valid JSON object matching the required schema (no extra text or markdown fences).`
      : options.prompt;

    const firstRes = await conn.rpc<AcpPromptResult>("session/prompt", {
      sessionId,
      prompt: [{ type: "text", text: promptText }],
    });

    if (options.signal?.aborted) {
      const abortErr = new Error("Aborted");
      abortErr.name = "AbortError";
      throw abortErr;
    }

    let inputTokens = firstRes.usage?.inputTokens ?? 0;
    let outputTokens = firstRes.usage?.outputTokens ?? 0;

    if (options.outputSchema) {
      const tryParse = (raw: string): { ok: true; value: TOutput } | { ok: false; err: unknown } => {
        try {
          const extracted = extractJsonFromText(raw);
          return { ok: true, value: options.outputSchema!.parse(extracted) };
        } catch (err) {
          return { ok: false, err };
        }
      };

      let parsed = tryParse(turnText);
      if (!parsed.ok) {
        // One lightweight repair turn on the same session to guarantee valid structured output
        const errHint =
          parsed.err instanceof z.ZodError
            ? parsed.err.issues.map((i) => `${i.path.join(".") || "root"}: ${i.message}`).join("; ")
            : parsed.err instanceof Error
              ? parsed.err.message
              : String(parsed.err);
        options.onStatus?.(`Уточнение JSON-формата ответа (${modelName})...`);
        turnText = "";
        const repairRes = await conn.rpc<AcpPromptResult>("session/prompt", {
          sessionId,
          prompt: [
            {
              type: "text",
              text: `Your previous response did not match the required JSON Schema (${errHint}). Reply NOW with ONLY the single valid JSON object (no markdown fences, no commentary).`,
            },
          ],
        });
        inputTokens += repairRes.usage?.inputTokens ?? 0;
        outputTokens += repairRes.usage?.outputTokens ?? 0;
        parsed = tryParse(turnText);
      }

      if (!parsed.ok) {
        throw formatSchemaValidationError(options.modelId, parsed.err);
      }

      return {
        text: turnText.trim() || JSON.stringify(parsed.value, null, 2),
        output: parsed.value,
        modelId: options.modelId,
        inputTokens,
        outputTokens,
        costUsd: 0,
        durationMs: Date.now() - startedAt,
        stepsCount: Math.max(1, stepCount),
      };
    }

    const finalText = turnText.trim();
    if (!finalText) {
      throw new Error(
        `[${options.modelId}] Агент завершил работу без финального текстового отчёта. Попробуйте повторить этап.`,
      );
    }

    return {
      text: finalText,
      output: finalText as TOutput,
      modelId: options.modelId,
      inputTokens,
      outputTokens,
      costUsd: 0,
      durationMs: Date.now() - startedAt,
      stepsCount: Math.max(1, stepCount),
    };
  } catch (err) {
    if (options.signal?.aborted) {
      const abortErr = new Error("Aborted");
      abortErr.name = "AbortError";
      throw abortErr;
    }
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.startsWith(`[${options.modelId}]`)) {
      throw err instanceof Error ? err : new Error(msg);
    }
    throw new Error(`[${options.modelId}] ${msg}`);
  } finally {
    options.signal?.removeEventListener("abort", onAbort);
    conn.close();
  }
}

export async function probeGoogleAntigravityModel(
  modelName: string,
  env: Record<string, string | undefined> = process.env,
): Promise<{ ok: boolean; text: string; tierLabel: string | null }> {
  const bin = findAntigravityAcpBinary(env);
  if (!bin) {
    throw new Error("Google Antigravity ACP не найден");
  }

  let reply = "";
  const conn = openAntigravityAcpConnection(bin.binaryPath, env, {
    onUpdate(update) {
      if (update.sessionUpdate === "agent_message_chunk") {
        const content = update.content as { type?: string; text?: string } | undefined;
        if (content?.type === "text" && typeof content.text === "string") {
          reply += content.text;
        }
      }
    },
  });

  try {
    await conn.rpc(
      "initialize",
      {
        protocolVersion: 1,
        clientCapabilities: {},
        clientInfo: { name: "ai-orchestrator-probe", version: "1.0.0" },
      },
      15_000,
    );
    const session = await conn.rpc<{
      sessionId: string;
      _meta?: { antigravity?: { tier?: { name?: string } } };
    }>("session/new", { cwd: process.cwd(), mcpServers: [] }, 20_000);

    const tierName = session._meta?.antigravity?.tier?.name ?? null;
    if (tierName) cachedTierLabel = `${tierName} OAuth`;

    await conn.rpc(
      "session/set_config_option",
      { sessionId: session.sessionId, configId: "model", value: modelName },
      8_000,
    );
    await conn.rpc(
      "session/set_config_option",
      { sessionId: session.sessionId, configId: "thinking_level", value: "low" },
      8_000,
    );
    await conn.rpc(
      "session/set_config_option",
      { sessionId: session.sessionId, configId: "mode", value: "default" },
      8_000,
    );

    await conn.rpc(
      "session/prompt",
      {
        sessionId: session.sessionId,
        prompt: [{ type: "text", text: "Reply with strictly OK. Do not call any tools." }],
      },
      25_000,
    );

    return {
      ok: true,
      text: reply.trim().slice(0, 80) || "OK",
      tierLabel: tierName,
    };
  } finally {
    conn.close();
  }
}
