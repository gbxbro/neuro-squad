import { Hono } from "hono";
import { MODE_LIST } from "../../domain/modes";
import { ModeIdSchema, type RunStore } from "../../domain/types";

export function createAnalyticsRoutes(deps: { store: RunStore }): Hono {
  const app = new Hono();

  app.get("/api/health", (c) => c.json({ ok: true }));

  app.get("/api/modes", (c) => c.json({ modes: MODE_LIST }));


  app.get("/api/analytics", (c) => {
    const modeParam = c.req.query("mode");
    const repoPath = c.req.query("repoPath") || undefined;
    const mode = modeParam ? ModeIdSchema.parse(modeParam) : undefined;
    return c.json(deps.store.getAnalytics({ mode, repoPath }));
  });

  return app;
}
