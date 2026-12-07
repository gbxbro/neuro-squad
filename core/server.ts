import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { z } from "zod";
import { createRunStore, DEFAULT_DB_PATH } from "./db";
import { createWorkspace } from "./gate";
import { createLlmRunner, DEFAULT_MODEL_CATALOG, DEFAULT_MODEL_PRESETS } from "./llm";
import { DEFAULT_AGENTS_DIR, DEFAULT_SKILLS_DIR, loadAgents, loadSkills, parseMarkdownFrontmatter } from "./loader";
import { MODE_LIST } from "./modes";
import { DEFAULT_RUNS_ROOT, OrchestratorEventBus } from "./pipeline";
import { RunManager, RunManagerError } from "./run-manager";
import { resolveSafePath } from "./tools";
import {
  AgentFrontmatterSchema,
  LimitsConfigSchema,
  ModeIdSchema,
  ModelCatalogEntrySchema,
  ModelPresetSchema,
  OutcomeRatingSchema,
  PlanSchema,
  PresetNameSchema,
  RepoEntrySchema,
  RoleModelMapSchema,
  RunStatusSchema,
  SkillFrontmatterSchema,
  StageNameSchema,
  type EventBus,
  type LlmRunner,
  type ModelCatalogEntry,
  type ModelPreset,
  type RepoEntry,
  type RoleModelMap,
  type RunStore,
  type RunStreamEvent,
  type Workspace,
} from "./types";

const MODULE_DIR = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_WEB_DIST_DIR = resolve(MODULE_DIR, "..", "web", "dist");

// ---------------------------------------------------------------------------
// Request Validation Schemas
// ---------------------------------------------------------------------------

const CreateRunBodySchema = z.object({
  taskKey: z.string().trim().min(1),
  mode: ModeIdSchema,
  prompt: z.string().trim().min(1),
  repoPath: z.string().trim().min(1),
  baseBranch: z.string().trim().min(1).optional(),
  presetId: PresetNameSchema.optional(),
  modelOverrides: RoleModelMapSchema.optional(),
  extraPinnedSkills: z.array(z.string().min(1)).optional(),
  startFromStage: StageNameSchema.optional(),
  approvedPlan: PlanSchema.optional(),
});

const ApproveRunBodySchema = z
  .object({
    action: z.enum(["approve", "revise"]).optional(),
    plan: PlanSchema.optional(),
    feedback: z.string().optional(),
    answers: z.record(z.string(), z.string()).optional(),
  })
  .default({});

const HandoffRunBodySchema = z
  .object({
    taskKey: z.string().trim().min(1).optional(),
    prompt: z.string().trim().min(1).optional(),
    presetId: PresetNameSchema.optional(),
    modelOverrides: RoleModelMapSchema.optional(),
    extraPinnedSkills: z.array(z.string().min(1)).optional(),
  })
  .default({});

const CompleteRunBodySchema = z
  .object({
    outcomeRating: OutcomeRatingSchema.optional(),
  })
  .default({});

// Strictly bounded to non-secret SettingKey values (Rule 4: never store API keys in SQLite)
const UpdateSettingsBodySchema = z
  .object({
    model_catalog: z.array(ModelCatalogEntrySchema).optional(),
    model_presets: z.array(ModelPresetSchema).optional(),
    role_defaults: RoleModelMapSchema.optional(),
    repos: z.array(RepoEntrySchema).optional(),
    limits: LimitsConfigSchema.partial().optional(),
  })
  .strict();

const UpdateInstructionBodySchema = z.object({
  raw: z.string().min(1),
});

const InstructionTypeSchema = z.enum(["agents", "skills"]);
const SAFE_INSTRUCTION_ID = /^[a-zA-Z0-9._-]+$/;

// ---------------------------------------------------------------------------
// Server Dependencies & App Factory
// ---------------------------------------------------------------------------

export interface ServerDeps {
  store: RunStore;
  llm: LlmRunner;
  workspace: Workspace;
  eventBus: EventBus;
  runManager: RunManager;
  agentsDir?: string;
  skillsDir?: string;
  webDistDir?: string;
  sseHeartbeatMs?: number;
}

function formatZodError(err: z.ZodError): string {
  return err.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ");
}

function buildSettingsResponse(store: RunStore) {
  const catalog = store.getSetting<ModelCatalogEntry[]>("model_catalog") ?? [...DEFAULT_MODEL_CATALOG];
  const presets = store.getSetting<ModelPreset[]>("model_presets") ?? [...DEFAULT_MODEL_PRESETS];
  const roleDefaults = store.getSetting<RoleModelMap>("role_defaults") ?? {};
  const repos = store.getSetting<RepoEntry[]>("repos") ?? [];
  const limits = LimitsConfigSchema.parse(store.getSetting("limits") ?? {});

  return {
    model_catalog: catalog,
    model_presets: presets,
    role_defaults: roleDefaults,
    repos,
    limits,
  };
}

export function createApp(deps: ServerDeps): Hono {
  const app = new Hono();
  const agentsDir = resolve(deps.agentsDir ?? DEFAULT_AGENTS_DIR);
  const skillsDir = resolve(deps.skillsDir ?? DEFAULT_SKILLS_DIR);
  const webDistDir = resolve(deps.webDistDir ?? DEFAULT_WEB_DIST_DIR);
  const heartbeatMs = deps.sseHeartbeatMs ?? 15_000;

  // Global error mapping for Zod & RunManagerError
  app.onError((err, c) => {
    if (err instanceof RunManagerError) {
      return c.json({ error: err.message }, err.statusCode);
    }
    if (err instanceof z.ZodError) {
      return c.json({ error: formatZodError(err) }, 400);
    }
    const message = err instanceof Error ? err.message : String(err);
    return c.json({ error: message }, 500);
  });

  // -------------------------------------------------------------------------
  // Health & Modes
  // -------------------------------------------------------------------------

  app.get("/api/health", (c) => c.json({ ok: true }));

  app.get("/api/modes", (c) => c.json({ modes: MODE_LIST }));

  // -------------------------------------------------------------------------
  // Runs CRUD & Lifecycle
  // -------------------------------------------------------------------------

  app.get("/api/runs", (c) => {
    const modeParam = c.req.query("mode");
    const statusParam = c.req.query("status");
    const repoPath = c.req.query("repoPath") || undefined;
    const limitParam = c.req.query("limit");

    const mode = modeParam ? ModeIdSchema.parse(modeParam) : undefined;
    const status = statusParam ? RunStatusSchema.parse(statusParam) : undefined;
    const limit = limitParam ? Number(limitParam) : undefined;

    const runs = deps.store.listRuns({
      mode,
      status,
      repoPath,
      limit: Number.isFinite(limit) && (limit as number) > 0 ? limit : undefined,
    });

    return c.json({
      runs,
      activeRunIds: deps.runManager.getActiveRunIds(),
    });
  });

  app.get("/api/runs/:id", (c) => {
    const id = c.req.param("id");
    const run = deps.store.getRun(id);
    if (!run) {
      return c.json({ error: `Run not found: ${id}` }, 404);
    }

    return c.json({
      run,
      stageRuns: deps.store.listStageRuns(id),
      artifacts: deps.runManager.getRunArtifacts(id),
      active: deps.runManager.isActive(id),
    });
  });

  app.post("/api/runs", async (c) => {
    const raw = await c.req.json();
    const body = CreateRunBodySchema.parse(raw);

    const run = deps.runManager.startRun({
      taskKey: body.taskKey,
      mode: body.mode,
      prompt: body.prompt,
      repoPath: body.repoPath,
      baseBranch: body.baseBranch,
      presetId: body.presetId,
      modelOverrides: body.modelOverrides,
      extraPinnedSkills: body.extraPinnedSkills,
      startFromStage: body.startFromStage,
      approvedPlan: body.approvedPlan,
    });

    return c.json({ run }, 201);
  });

  app.post("/api/runs/:id/stop", (c) => {
    const id = c.req.param("id");
    const run = deps.runManager.stopRun(id);
    if (!run) {
      return c.json({ error: `Run not found: ${id}` }, 404);
    }
    return c.json({ run });
  });

  app.post("/api/runs/:id/approve", async (c) => {
    const id = c.req.param("id");
    let raw: unknown = {};
    try {
      const text = await c.req.text();
      if (text.trim()) {
        raw = JSON.parse(text);
      }
    } catch {
      return c.json({ error: "Invalid JSON body" }, 400);
    }

    const body = ApproveRunBodySchema.parse(raw);
    const run = deps.runManager.approveRun(id, body);
    return c.json({ run });
  });

  app.post("/api/runs/:id/handoff", async (c) => {
    const id = c.req.param("id");
    let raw: unknown = {};
    try {
      const text = await c.req.text();
      if (text.trim()) {
        raw = JSON.parse(text);
      }
    } catch {
      return c.json({ error: "Invalid JSON body" }, 400);
    }

    const body = HandoffRunBodySchema.parse(raw);
    const run = deps.runManager.handoffRun(id, body);
    return c.json({ run }, 201);
  });

  app.post("/api/runs/:id/complete", async (c) => {
    const id = c.req.param("id");
    let raw: unknown = {};
    try {
      const text = await c.req.text();
      if (text.trim()) {
        raw = JSON.parse(text);
      }
    } catch {
      return c.json({ error: "Invalid JSON body" }, 400);
    }

    const body = CompleteRunBodySchema.parse(raw);
    const run = await deps.runManager.completeRun(id, body);
    if (!run) {
      return c.json({ error: `Run not found: ${id}` }, 404);
    }
    return c.json({ run });
  });

  // -------------------------------------------------------------------------
  // Dual-Level SSE Streams
  // -------------------------------------------------------------------------

  // Channel 1: Lightweight global summary stream for sidebar status badges
  app.get("/api/events/summary", (c) => {
    c.header("Cache-Control", "no-cache");
    c.header("X-Accel-Buffering", "no");

    return streamSSE(c, async (stream) => {
      let closed = false;
      let writeQueue: Promise<void> = Promise.resolve();

      const enqueue = (event: string, data: unknown) => {
        if (closed) return;
        writeQueue = writeQueue
          .then(() =>
            stream.writeSSE({
              event,
              data: JSON.stringify(data),
            }),
          )
          .catch(() => {
            closed = true;
          });
      };

      const unsubscribe = deps.eventBus.subscribeSummary((summaryEvent) => {
        enqueue("summary", summaryEvent);
      });

      // Emit current snapshots immediately on connect
      for (const snapshot of deps.runManager.getActiveSummaries()) {
        enqueue("summary", snapshot);
      }

      const heartbeat = setInterval(() => {
        enqueue("ping", { ts: new Date().toISOString() });
      }, heartbeatMs);

      await new Promise<void>((resolveAbort) => {
        stream.onAbort(() => {
          closed = true;
          clearInterval(heartbeat);
          unsubscribe();
          resolveAbort();
        });
      });
    });
  });

  // Channel 2: Detailed per-run stream (replays trace.jsonl first, then streams live)
  app.get("/api/runs/:id/stream", (c) => {
    const runId = c.req.param("id");
    const run = deps.store.getRun(runId);
    if (!run) {
      return c.json({ error: `Run not found: ${runId}` }, 404);
    }

    c.header("Cache-Control", "no-cache");
    c.header("X-Accel-Buffering", "no");

    return streamSSE(c, async (stream) => {
      let closed = false;
      let replaying = true;
      const bufferedLive: RunStreamEvent[] = [];
      let writeQueue: Promise<void> = Promise.resolve();

      const enqueueEvent = (ev: RunStreamEvent) => {
        if (closed) return;
        writeQueue = writeQueue
          .then(() =>
            stream.writeSSE({
              event: ev.type,
              data: JSON.stringify(ev),
            }),
          )
          .catch(() => {
            closed = true;
          });
      };

      // Subscribe BEFORE reading trace.jsonl so zero live events are lost during replay
      const unsubscribe = deps.eventBus.subscribeRun(runId, (ev) => {
        if (replaying) {
          bufferedLive.push(ev);
        } else {
          enqueueEvent(ev);
        }
      });

      const history = deps.runManager.getTrace(runId);
      const historyKeys = new Set<string>();
      for (const ev of history) {
        historyKeys.add(JSON.stringify(ev));
        enqueueEvent(ev);
      }

      replaying = false;
      for (const ev of bufferedLive) {
        const key = JSON.stringify(ev);
        if (!historyKeys.has(key)) {
          enqueueEvent(ev);
        }
      }
      bufferedLive.length = 0;

      const heartbeat = setInterval(() => {
        if (closed) return;
        writeQueue = writeQueue
          .then(() =>
            stream.writeSSE({
              event: "ping",
              data: JSON.stringify({ ts: new Date().toISOString() }),
            }),
          )
          .catch(() => {
            closed = true;
          });
      }, heartbeatMs);

      await new Promise<void>((resolveAbort) => {
        stream.onAbort(() => {
          closed = true;
          clearInterval(heartbeat);
          unsubscribe();
          resolveAbort();
        });
      });
    });
  });

  // -------------------------------------------------------------------------
  // Analytics, Settings, Providers, Instructions Editor
  // -------------------------------------------------------------------------

  app.get("/api/analytics", (c) => {
    const modeParam = c.req.query("mode");
    const repoPath = c.req.query("repoPath") || undefined;
    const mode = modeParam ? ModeIdSchema.parse(modeParam) : undefined;
    return c.json(deps.store.getAnalytics({ mode, repoPath }));
  });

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

  app.post("/api/providers/check", (c) => {
    const checkedAt = new Date().toISOString();
    const providers = deps.llm.getProviderStatuses().map((p) => ({
      ...p,
      checkedAt,
      message: p.configured
        ? p.provider === "openai-compatible"
          ? `Endpoint configured (${p.baseUrl})`
          : `API key detected (${p.maskedKey})`
        : "Not configured in .env",
    }));
    return c.json({ providers, checkedAt });
  });

  app.get("/api/instructions", (c) => {
    const repoPath = c.req.query("repoPath") || undefined;
    const agents = Array.from(loadAgents(agentsDir).values()).map((a) => ({
      id: a.id,
      defaultModel: a.defaultModel,
      access: a.access,
      maxSteps: a.maxSteps,
      pinnedSkills: a.pinnedSkills,
    }));
    const skills = Array.from(loadSkills({ builtinDir: skillsDir, repoPath }).values()).map((s) => ({
      id: s.id,
      description: s.description,
      source: s.source,
    }));
    return c.json({ agents, skills });
  });

  app.get("/api/instructions/:type/:id", (c) => {
    const type = InstructionTypeSchema.parse(c.req.param("type"));
    const id = c.req.param("id");
    if (!SAFE_INSTRUCTION_ID.test(id)) {
      return c.json({ error: `Invalid instruction id: ${id}` }, 400);
    }

    const baseDir = type === "agents" ? agentsDir : skillsDir;
    const filePath = resolveSafePath(baseDir, `${id}.md`);
    if (!existsSync(filePath)) {
      return c.json({ error: `Instruction not found: ${type}/${id}` }, 404);
    }

    const raw = readFileSync(filePath, "utf8");
    const { data, content } = parseMarkdownFrontmatter(raw, filePath);
    const frontmatter = type === "agents" ? AgentFrontmatterSchema.parse(data) : SkillFrontmatterSchema.parse(data);

    return c.json({ type, id, frontmatter, content, raw });
  });

  app.put("/api/instructions/:type/:id", async (c) => {
    const type = InstructionTypeSchema.parse(c.req.param("type"));
    const id = c.req.param("id");
    if (!SAFE_INSTRUCTION_ID.test(id)) {
      return c.json({ error: `Invalid instruction id: ${id}` }, 400);
    }

    const body = UpdateInstructionBodySchema.parse(await c.req.json());
    const { data, content } = parseMarkdownFrontmatter(body.raw);
    const frontmatter = type === "agents" ? AgentFrontmatterSchema.parse(data) : SkillFrontmatterSchema.parse(data);

    if (frontmatter.id !== id) {
      return c.json({ error: `Frontmatter id "${frontmatter.id}" must match route id "${id}"` }, 400);
    }

    const baseDir = type === "agents" ? agentsDir : skillsDir;
    mkdirSync(baseDir, { recursive: true });
    const filePath = resolveSafePath(baseDir, `${id}.md`);
    writeFileSync(filePath, body.raw, "utf8");

    return c.json({ type, id, frontmatter, content, raw: body.raw });
  });

  // -------------------------------------------------------------------------
  // Production Static Assets (`web/dist`) + SPA Fallback
  // -------------------------------------------------------------------------

  app.get("*", (c) => {
    if (c.req.path.startsWith("/api/")) {
      return c.json({ error: "Not found" }, 404);
    }

    if (!existsSync(webDistDir)) {
      return c.text("Orchestrator API is running. Build web UI with `bun run build:web`.", 200);
    }

    const reqPath = c.req.path === "/" ? "index.html" : c.req.path.replace(/^\/+/, "");
    try {
      const candidate = resolveSafePath(webDistDir, reqPath);
      if (existsSync(candidate) && statSync(candidate).isFile()) {
        return new Response(Bun.file(candidate));
      }
    } catch {
      return c.text("Forbidden", 403);
    }

    const indexPath = join(webDistDir, "index.html");
    if (existsSync(indexPath)) {
      return new Response(Bun.file(indexPath), {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }

    return c.text("Not found", 404);
  });

  return app;
}

// ---------------------------------------------------------------------------
// Production / Dev Server Bootstrap
// ---------------------------------------------------------------------------

export function startServer(options?: { port?: number; dbPath?: string; runsRoot?: string }) {
  const port = options?.port ?? Number(process.env.PORT ?? 3333);
  const { store, conn } = createRunStore(options?.dbPath ?? DEFAULT_DB_PATH, {
    ensureTables: true,
  });

  const limits = LimitsConfigSchema.parse(store.getSetting("limits") ?? {});
  const llm = createLlmRunner({
    getCatalog: () => store.getSetting<ModelCatalogEntry[]>("model_catalog") ?? undefined,
  });
  const workspace = createWorkspace({
    maxConcurrentGates: limits.maxConcurrentGates,
  });
  const eventBus = new OrchestratorEventBus(options?.runsRoot ?? DEFAULT_RUNS_ROOT);
  const runManager = new RunManager({
    store,
    llm,
    workspace,
    eventBus,
    runsRoot: options?.runsRoot ?? DEFAULT_RUNS_ROOT,
  });

  // Non-blocking background TTL cleanup of stale `.runs/` folders on startup
  queueMicrotask(() => {
    try {
      const cleaned = runManager.cleanupExpiredRuns();
      if (cleaned.removedRunIds.length > 0) {
        console.log(`[orchestrator] TTL cleanup removed ${cleaned.removedRunIds.length} expired run folder(s).`);
      }
    } catch (err) {
      console.error("[orchestrator] TTL cleanup warning:", err);
    }
  });

  const app = createApp({
    store,
    llm,
    workspace,
    eventBus,
    runManager,
  });

  const server = Bun.serve({
    port,
    fetch: app.fetch,
    idleTimeout: 0,
  });

  const stop = () => {
    runManager.dispose();
    server.stop(true);
    conn.close();
  };

  return { server, app, store, runManager, stop };
}

if (import.meta.main) {
  const { server, stop } = startServer();
  console.log(`[orchestrator] Listening on http://localhost:${server.port}`);
  process.on("SIGINT", () => {
    stop();
    process.exit(0);
  });
  process.on("SIGTERM", () => {
    stop();
    process.exit(0);
  });
}
