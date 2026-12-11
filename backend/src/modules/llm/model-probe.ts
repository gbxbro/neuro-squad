import { generateText, streamText } from "ai";
import type { ModelCatalogEntry, ProviderId } from "../../domain/types";
import { buildClaudeCodeEnv, findClaudeCliCommand } from "./claude-code-oauth";
import { classifyProviderError, type ModelCheckResult } from "./error-classifier";
import {
  ANTIGRAVITY_SUPPORTED_MODELS,
  getGoogleAntigravityAuthStatus,
  probeGoogleAntigravityModel,
} from "./google-antigravity-oauth";
import { DEFAULT_MODEL_CATALOG } from "./model-catalog";
import { createLanguageModel, getProviderStatuses } from "./provider-registry";

function extractClaudeProbeError(stdoutText: string, stderrText: string, exitCode: number): string {
  const trimmedOut = stdoutText.trim();
  if (trimmedOut.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmedOut) as { result?: unknown; errors?: unknown[] };
      const errs = Array.isArray(parsed.errors)
        ? parsed.errors.filter((e): e is string => typeof e === "string" && e.trim().length > 0)
        : [];
      if (errs.length > 0) return errs.join("; ");
      if (typeof parsed.result === "string" && parsed.result.trim()) return parsed.result.trim();
    } catch {
      // fall through
    }
  }
  return stderrText.trim() || trimmedOut || `Exit code ${exitCode}`;
}

async function probeSingleModel(
  entry: ModelCatalogEntry,
  configuredProviders: Set<ProviderId>,
  catalog: readonly ModelCatalogEntry[],
  env: Record<string, string | undefined>,
): Promise<ModelCheckResult> {
  const startedAt = Date.now();
  if (!configuredProviders.has(entry.provider)) {
    const isOAuth =
      entry.provider === "claude-code" || entry.provider === "openai-codex" || entry.provider === "google-antigravity";
    return {
      modelId: entry.id,
      label: entry.label,
      provider: entry.provider,
      ok: false,
      status: "not_configured",
      title: isOAuth ? "Нужен вход через OAuth" : "Провайдер не настроен в .env",
      detail: "",
      httpStatus: null,
      errorCode: null,
      latencyMs: 0,
    };
  }

  if (entry.provider === "google-antigravity") {
    try {
      const probed = await probeGoogleAntigravityModel(entry.model, env);
      return {
        modelId: entry.id,
        label: entry.label,
        provider: entry.provider,
        ok: true,
        status: "ok",
        title: "Работает",
        detail: probed.tierLabel ? `${probed.tierLabel} · ${probed.text}` : probed.text,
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
              detail:
                typeof parsed.result === "string" && parsed.result.trim() ? parsed.result.trim().slice(0, 80) : "OK",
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

      const rawErr = extractClaudeProbeError(stdoutText, stderrText, exitCode);
      const c = classifyProviderError(rawErr);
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
        abortSignal: AbortSignal.timeout(20_000),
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
      ...(entry.provider === "google"
        ? {
            providerOptions: {
              google: {
                thinkingConfig: { thinkingLevel: "low" },
              },
            },
          }
        : {}),
      abortSignal: AbortSignal.timeout(25_000),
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
    const hasAntigravityFallback =
      entry.provider === "google" &&
      ANTIGRAVITY_SUPPORTED_MODELS.has(entry.model) &&
      (c.category === "free_tier_quota" || c.category === "quota_exceeded") &&
      getGoogleAntigravityAuthStatus(env).configured;

    return {
      modelId: entry.id,
      label: entry.label,
      provider: entry.provider,
      ok: hasAntigravityFallback,
      status: hasAntigravityFallback ? "ok" : c.category,
      title: hasAntigravityFallback ? "Работает (авто-фолбэк на Google AI Pro OAuth)" : c.title,
      detail: hasAntigravityFallback
        ? `AI Studio Free Tier (лимит 0) — при запуске автоматически используется подписка Google AI Pro (google-antigravity/${entry.model}).`
        : c.detail,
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
