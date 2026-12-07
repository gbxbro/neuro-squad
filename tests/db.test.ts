import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRunStore, openDatabase } from "../backend/src/modules/storage";

const tempDirs: string[] = [];

function createTempDbPath(): string {
  const dir = mkdtempSync(join(tmpdir(), "orch-db-test-"));
  tempDirs.push(dir);
  return join(dir, "test.db");
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("core/db (Drizzle + bun:sqlite)", () => {
  test("configures WAL mode, busy_timeout=5000, and foreign_keys=ON", () => {
    const dbPath = createTempDbPath();
    const conn = openDatabase(dbPath);
    try {
      const journal = conn.sqlite.query("PRAGMA journal_mode;").get() as { journal_mode: string };
      const timeout = conn.sqlite.query("PRAGMA busy_timeout;").get() as { timeout: number };
      const fk = conn.sqlite.query("PRAGMA foreign_keys;").get() as { foreign_keys: number };

      expect(journal.journal_mode.toLowerCase()).toBe("wal");
      expect(timeout.timeout).toBe(5000);
      expect(fk.foreign_keys).toBe(1);
    } finally {
      conn.close();
    }
  });

  test("writes, reads, filters, updates, and cascades runs and stage_runs", () => {
    const { store, conn } = createRunStore(":memory:", { ensureTables: true });
    try {
      const run = store.createRun({
        taskKey: "FRONT-412",
        mode: "feature",
        prompt: "Implement filter bar",
        repoPath: "/repos/web-app",
        branchName: "ai/FRONT-412",
        worktreePath: ".workspaces/web-app/run-1",
        currentStage: "scout",
      });

      expect(run.id).toBeTruthy();
      expect(run.status).toBe("running");
      expect(run.taskKey).toBe("FRONT-412");

      const fetched = store.getRun(run.id);
      expect(fetched).toEqual(run);

      const stage1 = store.createStageRun({
        runId: run.id,
        stage: "coder",
        attempt: 1,
        modelId: "anthropic/claude-sonnet-4-5",
        inputTokens: 12_000,
        outputTokens: 3_000,
        costUsd: 0.081,
        durationMs: 4200,
        passed: false,
      });

      const stage2 = store.createStageRun({
        runId: run.id,
        stage: "coder",
        attempt: 2,
        modelId: "anthropic/claude-sonnet-4-5",
        inputTokens: 15_000,
        outputTokens: 2_000,
        costUsd: 0.075,
        durationMs: 3100,
        passed: true,
      });

      const updatedStage = store.updateStageRun(stage1.id, { durationMs: 4500 });
      expect(updatedStage?.durationMs).toBe(4500);

      const stages = store.listStageRuns(run.id);
      expect(stages.map((s) => s.id)).toEqual([stage1.id, stage2.id]);

      const completedAt = Date.now();
      const updatedRun = store.updateRun(run.id, {
        status: "done",
        currentStage: null,
        outcomeRating: "accepted_as_is",
        worktreePath: null,
        totalMs: 7600,
        totalCostUsd: 0.156,
        finishedAt: completedAt,
        cleanedAt: completedAt,
      });
      expect(updatedRun?.status).toBe("done");
      expect(updatedRun?.outcomeRating).toBe("accepted_as_is");
      expect(updatedRun?.worktreePath).toBeNull();

      expect(store.listRuns({ mode: "feature" })).toHaveLength(1);
      expect(store.listRuns({ mode: "research" })).toHaveLength(0);

      expect(store.deleteRun(run.id)).toBe(true);
      expect(store.getRun(run.id)).toBeNull();
      expect(store.listStageRuns(run.id)).toEqual([]);
    } finally {
      conn.close();
    }
  });

  test("persists and upserts settings and computes analytics summary", () => {
    const { store, conn } = createRunStore(":memory:", { ensureTables: true });
    try {
      store.setSetting("role_defaults", { coder: "openai/gpt-4.1" });
      expect(store.getSetting<{ coder: string }>("role_defaults")).toEqual({
        coder: "openai/gpt-4.1",
      });

      store.setSetting("role_defaults", { coder: "anthropic/claude-sonnet-4-5" });
      expect(store.getSetting<{ coder: string }>("role_defaults")).toEqual({
        coder: "anthropic/claude-sonnet-4-5",
      });

      store.setSetting("limits", {
        maxSteps: 30,
        maxGateRetries: 3,
        maxReviewRounds: 2,
        maxConcurrentGates: 1,
        traceTtlDays: 14,
      });
      expect(Object.keys(store.getAllSettings()).sort()).toEqual(["limits", "role_defaults"]);

      const day1 = Date.UTC(2026, 4, 1, 10, 0, 0);
      const day2 = Date.UTC(2026, 4, 2, 12, 0, 0);

      const r1 = store.createRun({
        taskKey: "FRONT-1",
        mode: "quick-fix",
        prompt: "Fix button",
        repoPath: "/repos/app",
        status: "done",
      });
      store.updateRun(r1.id, { outcomeRating: "accepted_as_is", totalCostUsd: 0.1, finishedAt: day1 });
      store.createStageRun({
        runId: r1.id,
        stage: "coder",
        attempt: 1,
        modelId: "anthropic/claude-sonnet-4-5",
        costUsd: 0.1,
        durationMs: 2000,
        passed: true,
      });
      store.createStageRun({
        runId: r1.id,
        stage: "gate",
        attempt: 1,
        modelId: "deterministic/quality-gate",
        costUsd: 0,
        durationMs: 1500,
        passed: true,
      });

      const r2 = store.createRun({
        taskKey: "FRONT-2",
        mode: "quick-fix",
        prompt: "Fix modal",
        repoPath: "/repos/app",
        status: "done",
      });
      store.updateRun(r2.id, { outcomeRating: "edited", totalCostUsd: 0.2, finishedAt: day2 });
      store.createStageRun({
        runId: r2.id,
        stage: "coder",
        attempt: 1,
        modelId: "anthropic/claude-sonnet-4-5",
        costUsd: 0.2,
        durationMs: 4000,
        passed: false,
      });

      const analytics = store.getAnalytics({ mode: "quick-fix", repoPath: "/repos/app" });
      expect(analytics.totalRuns).toBe(2);
      expect(analytics.completedRuns).toBe(2);
      expect(analytics.totalCostUsd).toBe(0.3);
      expect(analytics.acceptedAsIsRate).toBe(0.5);

      expect(analytics.models).toHaveLength(1);
      expect(analytics.models[0]?.firstPassRate).toBe(0.5);
      expect(analytics.models[0]?.avgCostUsd).toBe(0.15);
      expect(analytics.models[0]?.acceptedAsIsRate).toBe(0.5);

      const coderStage = analytics.stageDurations.find((s) => s.stage === "coder");
      const gateStage = analytics.stageDurations.find((s) => s.stage === "gate");
      expect(coderStage?.avgDurationMs).toBe(3000);
      expect(gateStage?.avgDurationMs).toBe(1500);

      expect(analytics.dailyClosed).toEqual([
        { date: "2026-05-01", closed: 1, totalCostUsd: 0.1 },
        { date: "2026-05-02", closed: 1, totalCostUsd: 0.2 },
      ]);

      const acceptedOutcome = analytics.costByOutcome.find((o) => o.outcome === "accepted_as_is");
      const editedOutcome = analytics.costByOutcome.find((o) => o.outcome === "edited");
      expect(acceptedOutcome).toEqual({
        outcome: "accepted_as_is",
        count: 1,
        totalCostUsd: 0.1,
        avgCostUsd: 0.1,
      });
      expect(editedOutcome).toEqual({
        outcome: "edited",
        count: 1,
        totalCostUsd: 0.2,
        avgCostUsd: 0.2,
      });
    } finally {
      conn.close();
    }
  });
});
