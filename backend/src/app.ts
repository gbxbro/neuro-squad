import { existsSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { Hono } from "hono";
import { z } from "zod";
import { createAnalyticsRoutes } from "./api/routes/analytics-routes";
import { createFilesystemRoutes } from "./api/routes/filesystem-routes";
import { createInstructionsRoutes } from "./api/routes/instructions-routes";
import { createRunsRoutes } from "./api/routes/runs-routes";
import { createSettingsRoutes } from "./api/routes/settings-routes";
import { RunManagerError, type RunManager } from "./application/run-manager";
import { DEFAULT_AGENTS_DIR, DEFAULT_FRONTEND_DIST_DIR, DEFAULT_SKILLS_DIR } from "./config/paths";
import type { EventBus, LlmRunner, RunStore, Workspace } from "./domain/types";
import { resolveSafePath } from "./modules/workspace";

export { DEFAULT_FRONTEND_DIST_DIR };

export interface ServerDeps {
  store: RunStore;
  llm: LlmRunner;
  workspace: Workspace;
  eventBus: EventBus;
  runManager: RunManager;
  agentsDir?: string;
  skillsDir?: string;
  frontendDistDir?: string;
  /** @deprecated alias for frontendDistDir kept for test compatibility */
  webDistDir?: string;
  sseHeartbeatMs?: number;
}

function formatZodError(err: z.ZodError): string {
  return err.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ");
}

export function createApp(deps: ServerDeps): Hono {
  const app = new Hono();
  const agentsDir = resolve(deps.agentsDir ?? DEFAULT_AGENTS_DIR);
  const skillsDir = resolve(deps.skillsDir ?? DEFAULT_SKILLS_DIR);
  const frontendDistDir = resolve(deps.frontendDistDir ?? deps.webDistDir ?? DEFAULT_FRONTEND_DIST_DIR);
  const heartbeatMs = deps.sseHeartbeatMs ?? 15_000;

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

  app.route("/", createAnalyticsRoutes({ store: deps.store }));
  app.route(
    "/",
    createRunsRoutes({
      store: deps.store,
      eventBus: deps.eventBus,
      runManager: deps.runManager,
      heartbeatMs,
    }),
  );
  app.route("/", createSettingsRoutes({ store: deps.store, llm: deps.llm }));
  app.route("/", createInstructionsRoutes({ agentsDir, skillsDir }));
  app.route("/", createFilesystemRoutes());

  // Production static assets (`frontend/dist`) + SPA fallback
  app.get("*", (c) => {
    if (c.req.path.startsWith("/api/")) {
      return c.json({ error: "Not found" }, 404);
    }

    if (!existsSync(frontendDistDir)) {
      return c.text("Orchestrator API is running. Build frontend with `bun run build:web`.", 200);
    }

    const reqPath = c.req.path === "/" ? "index.html" : c.req.path.replace(/^\/+/, "");
    try {
      const candidate = resolveSafePath(frontendDistDir, reqPath);
      if (existsSync(candidate) && statSync(candidate).isFile()) {
        const isHtml = candidate.endsWith(".html");
        return new Response(Bun.file(candidate), {
          headers: isHtml ? { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" } : undefined,
        });
      }
    } catch {
      return c.text("Forbidden", 403);
    }

    if (c.req.path.startsWith("/assets/")) {
      return c.text("Not found", 404);
    }

    const indexPath = join(frontendDistDir, "index.html");
    if (existsSync(indexPath)) {
      return new Response(Bun.file(indexPath), {
        headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" },
      });
    }

    return c.text("Not found", 404);
  });

  return app;
}
