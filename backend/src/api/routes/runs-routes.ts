import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import type { RunManager } from "../../application/run-manager";
import { ModeIdSchema, RunStatusSchema, type EventBus, type RunStore, type RunStreamEvent } from "../../domain/types";
import {
  ApproveRunBodySchema,
  CompleteRunBodySchema,
  CreateRunBodySchema,
  HandoffRunBodySchema,
  RetryRunBodySchema,
} from "../schemas";

export function createRunsRoutes(deps: {
  store: RunStore;
  eventBus: EventBus;
  runManager: RunManager;
  heartbeatMs: number;
}): Hono {
  const app = new Hono();
  const { heartbeatMs } = deps;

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
      stageState: deps.runManager.getRunStageState(run),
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
      stageApprovalMode: body.stageApprovalMode,
      presetId: body.presetId,
      modelOverrides: body.modelOverrides,
      effortOverrides: body.effortOverrides,
      temperatureOverrides: body.temperatureOverrides,
      limitsOverride: body.limitsOverride,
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

  app.post("/api/runs/:id/retry", async (c) => {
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

    const body = RetryRunBodySchema.parse(raw);
    const run = deps.runManager.retryRun(id, body);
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

  return app;
}
