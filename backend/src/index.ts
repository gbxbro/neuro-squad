import { OrchestratorEventBus, RunManager } from "./application";
import { createApp } from "./app";
import { DEFAULT_DB_PATH, DEFAULT_RUNS_ROOT } from "./config/paths";
import { LimitsConfigSchema, type ModelCatalogEntry } from "./domain/types";
import { createLlmRunner } from "./modules/llm";
import { createRunStore } from "./modules/storage";
import { createWorkspace } from "./modules/workspace";

export { createApp, type ServerDeps } from "./app";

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
  console.log(`[orchestrator] Backend listening on http://localhost:${server.port}`);
  process.on("SIGINT", () => {
    stop();
    process.exit(0);
  });
  process.on("SIGTERM", () => {
    stop();
    process.exit(0);
  });
}
