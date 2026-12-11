import { Hono } from "hono";
import {
  LimitsConfigSchema,
  type LlmRunner,
  type ModelCatalogEntry,
  type ModelPreset,
  type RepoEntry,
  type RoleEffortMap,
  type RoleModelMap,
  type RoleTemperatureMap,
  type RunStore,
} from "../../domain/types";
import {
  DEFAULT_MODEL_CATALOG,
  DEFAULT_MODEL_PRESETS,
  DEFAULT_ROLE_EFFORTS,
  isGoogleAntigravityLoginInProgress,
  probeCatalogModels,
  startClaudeCodeOAuthLogin,
  startGoogleAntigravityOAuthLogin,
  startOpenAiCodexOAuthLogin,
} from "../../modules/llm";
import { UpdateSettingsBodySchema } from "../schemas";

export function buildSettingsResponse(store: RunStore) {
  const storedCatalog = store.getSetting<ModelCatalogEntry[]>("model_catalog");
  let catalog: ModelCatalogEntry[];
  if (storedCatalog) {
    catalog = [...storedCatalog];
    const codexDefaults = DEFAULT_MODEL_CATALOG.filter((m) => m.provider === "openai-codex");
    const claudeCodeDefaults = DEFAULT_MODEL_CATALOG.filter((m) => m.provider === "claude-code");
    if (!catalog.some((m) => m.provider === "openai-codex")) {
      catalog = [...codexDefaults, ...catalog];
    }
    if (!catalog.some((m) => m.provider === "claude-code")) {
      catalog = [...claudeCodeDefaults, ...catalog];
    }
    const antigravityDefaults = DEFAULT_MODEL_CATALOG.filter((m) => m.provider === "google-antigravity");
    if (!catalog.some((m) => m.provider === "google-antigravity")) {
      catalog = [...antigravityDefaults, ...catalog];
    }
  } else {
    catalog = [...DEFAULT_MODEL_CATALOG];
  }
  const presets = store.getSetting<ModelPreset[]>("model_presets") ?? [...DEFAULT_MODEL_PRESETS];
  const roleDefaults = store.getSetting<RoleModelMap>("role_defaults") ?? {};
  const roleEfforts: RoleEffortMap = {
    ...DEFAULT_ROLE_EFFORTS,
    ...(store.getSetting<RoleEffortMap>("role_efforts") ?? {}),
  };
  const roleTemperatures: RoleTemperatureMap = store.getSetting<RoleTemperatureMap>("role_temperatures") ?? {};
  const repos = store.getSetting<RepoEntry[]>("repos") ?? [];
  const limits = LimitsConfigSchema.parse(store.getSetting("limits") ?? {});

  return {
    model_catalog: catalog,
    model_presets: presets,
    role_defaults: roleDefaults,
    role_efforts: roleEfforts,
    role_temperatures: roleTemperatures,
    repos,
    limits,
  };
}

export function createSettingsRoutes(deps: { store: RunStore; llm: LlmRunner }): Hono {
  const app = new Hono();

  app.get("/api/settings", (c) => {
    return c.json(buildSettingsResponse(deps.store));
  });

  app.put("/api/settings", async (c) => {
    const raw = await c.req.json();
    const body = UpdateSettingsBodySchema.parse(raw);

    if (body.model_catalog !== undefined) {
      deps.store.setSetting("model_catalog", body.model_catalog);
    }
    if (body.model_presets !== undefined) {
      deps.store.setSetting("model_presets", body.model_presets);
    }
    if (body.role_defaults !== undefined) {
      deps.store.setSetting("role_defaults", body.role_defaults);
    }
    if (body.role_efforts !== undefined) {
      deps.store.setSetting("role_efforts", body.role_efforts);
    }
    if (body.role_temperatures !== undefined) {
      deps.store.setSetting("role_temperatures", body.role_temperatures);
    }
    if (body.repos !== undefined) {
      deps.store.setSetting("repos", body.repos);
    }
    if (body.limits !== undefined) {
      const current = LimitsConfigSchema.parse(deps.store.getSetting("limits") ?? {});
      deps.store.setSetting("limits", LimitsConfigSchema.parse({ ...current, ...body.limits }));
    }

    return c.json(buildSettingsResponse(deps.store));
  });

  app.get("/api/providers/status", (c) => {
    return c.json({ providers: deps.llm.getProviderStatuses() });
  });

  app.post("/api/providers/claude-code/login", async (c) => {
    const res = await startClaudeCodeOAuthLogin();
    if (!res.started) {
      return c.json({ error: res.message }, 400);
    }
    return c.json(res);
  });

  app.post("/api/providers/openai-codex/login", async (c) => {
    const res = await startOpenAiCodexOAuthLogin();
    if (!res.started) {
      return c.json({ error: res.message }, 400);
    }
    return c.json(res);
  });

  app.post("/api/providers/google-antigravity/login", async (c) => {
    const res = await startGoogleAntigravityOAuthLogin();
    if (!res.started) {
      return c.json({ error: res.message }, 400);
    }
    return c.json(res);
  });

  app.post("/api/providers/check", (c) => {
    const checkedAt = new Date().toISOString();
    const providers = deps.llm.getProviderStatuses().map((p) => {
      let message: string;
      if (p.provider === "claude-code") {
        if (p.configured) {
          message = `OAuth подключён${p.accountLabel ? ` (${p.accountLabel})` : ""}`;
        } else if (p.baseUrl) {
          message = `CLI найден (${p.baseUrl}) — нажмите «Войти через Claude OAuth»`;
        } else {
          message = "Claude Code CLI не найден";
        }
      } else if (p.provider === "openai-codex") {
        if (p.configured) {
          message = `ChatGPT OAuth подключён${p.accountLabel ? ` (${p.accountLabel})` : ""}`;
        } else {
          message = "Нажмите «Войти через ChatGPT OAuth» (использует подписку ChatGPT Plus/Pro)";
        }
      } else if (p.provider === "google-antigravity") {
        if (isGoogleAntigravityLoginInProgress()) {
          message = "Ожидание завершения входа Google OAuth в браузере...";
        } else if (p.configured) {
          message = `Google AI Pro OAuth подключён${p.accountLabel ? ` (${p.accountLabel})` : ""}${p.baseUrl ? ` · ${p.baseUrl}` : ""}`;
        } else if (p.baseUrl) {
          message = `Antigravity ACP найден (${p.baseUrl}) — нажмите «Войти через Google OAuth»`;
        } else {
          message = "Antigravity ACP не найден (установите в Zed или задайте ANTIGRAVITY_ACP_PATH)";
        }
      } else if (p.configured) {
        message =
          p.provider === "openai-compatible"
            ? `Endpoint configured (${p.baseUrl})`
            : `API key detected (${p.maskedKey})`;
      } else {
        message = "Not configured in .env";
      }

      return {
        ...p,
        checkedAt,
        message,
      };
    });
    return c.json({ providers, checkedAt });
  });

  app.post("/api/models/check", async (c) => {
    const checkedAt = new Date().toISOString();
    const settings = buildSettingsResponse(deps.store);
    const models = await probeCatalogModels(settings.model_catalog);
    return c.json({ models, checkedAt });
  });

  return app;
}
