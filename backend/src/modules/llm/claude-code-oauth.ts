import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import type { RunAgentOptions, RunAgentResult } from "../../domain/types";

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

export function buildClaudeCodeEnv(env: Record<string, string | undefined>): Record<string, string> {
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

  // Auto-discover the newer native Claude Code CLI bundled in Zed registry (claude-acp)
  const zedRegistryClaudeDirs = [
    join(homedir(), "Library", "Application Support", "Zed", "external_agents", "registry", "claude-acp"),
    join(homedir(), ".local", "share", "zed", "external_agents", "registry", "claude-acp"),
  ];
  for (const baseDir of zedRegistryClaudeDirs) {
    if (!existsSync(baseDir)) continue;
    try {
      const entries = readdirSync(baseDir)
        .filter((name) => name.startsWith("v_"))
        .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
      for (const entry of entries) {
        const nativeBin = join(baseDir, entry, "claude");
        if (existsSync(nativeBin)) {
          const verMatch = entry.match(/^v_([^_]+)/);
          const ver = verMatch?.[1] ?? entry;
          return {
            cmd: [nativeBin],
            source: `Zed Claude Code (${ver})`,
          };
        }
      }
    } catch {
      // Ignore unreadable directory
    }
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

export async function runClaudeCodeAgent<TOutput = string>(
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

    const cli = findClaudeCliCommand(env);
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

    const childEnv = buildClaudeCodeEnv(env);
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

