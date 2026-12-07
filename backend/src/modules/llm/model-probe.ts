import { generateText, streamText } from "ai";
import type { ModelCatalogEntry, ProviderId } from "../../domain/types";
import { buildClaudeCodeEnv, findClaudeCliCommand } from "./claude-code-oauth";
import { classifyProviderError, type ModelCheckResult } from "./error-classifier";
import { DEFAULT_MODEL_CATALOG } from "./model-catalog";
import { createLanguageModel, getProviderStatuses } from "./provider-registry";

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
