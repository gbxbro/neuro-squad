import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../backend/src/app";
import { detectDeterministicRepoProfile, OrchestratorEventBus, RunManager } from "../backend/src/application";
import type {
  LlmRunner,
  Plan,
  Review,
  RunAgentOptions,
  RunAgentResult,
  RunRecord,
  StageName,
  Workspace,
} from "../backend/src/domain/types";
import { calculateCost, getProviderStatuses, resolveModel } from "../backend/src/modules/llm";
import { createRunStore } from "../backend/src/modules/storage";

const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function createSampleRepo(): string {
  const repoDir = createTempDir("orch-handoff-repo-");
  mkdirSync(join(repoDir, "src"), { recursive: true });
  writeFileSync(
    join(repoDir, "package.json"),
    JSON.stringify({ name: "handoff-demo", scripts: { test: "bun test" } }, null, 2),
  );
  writeFileSync(join(repoDir, "bun.lock"), "");
  writeFileSync(join(repoDir, "src", "index.ts"), "export const value = 1;\n");
  return repoDir;
}

function createMockWorkspace(worktreesRoot: string): Workspace {
  return {
    async prepareWorktree(params) {
      const wtPath = join(worktreesRoot, params.runId);
      mkdirSync(wtPath, { recursive: true });
      writeFileSync(join(wtPath, "package.json"), JSON.stringify({ name: "handoff-demo" }));
      return { worktreePath: wtPath, branchName: `ai/${params.taskKey}` };
    },
    async removeWorktree(params) {
      rmSync(params.worktreePath, { recursive: true, force: true });
    },
    async getDiff() {
      return "diff --git a/src/index.ts b/src/index.ts\n+export const value = 42;\n";
    },
    async runQualityGate() {
      return { passed: true, steps: [], totalDurationMs: 5 };
    },
  };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("stageApprovalMode: auto vs manual per-stage chat & handoff", () => {
  test("auto mode runs feature pipeline end-to-end without pausing at planner HITL", async () => {
    const repoDir = createSampleRepo();
    const runsRoot = createTempDir("orch-auto-runs-");
    const worktreesRoot = createTempDir("orch-auto-wt-");
    const { store, conn } = createRunStore(":memory:", { ensureTables: true });
    const eventBus = new OrchestratorEventBus(runsRoot);
    const executedRoles: string[] = [];

    const llm: LlmRunner = {
      resolveModel,
      calculateCost,
      getProviderStatuses: () => getProviderStatuses({ ANTHROPIC_API_KEY: "sk-ant-test1234" }),
      async runAgent<TOutput = string>(options: RunAgentOptions<TOutput>): Promise<RunAgentResult<TOutput>> {
        executedRoles.push(options.role);
        let output: unknown;
        if (options.role === "scout") {
          output = detectDeterministicRepoProfile(repoDir);
        } else if (options.role === "planner") {
          const plan: Plan = {
            status: "ready",
            summary: "Auto plan",
            steps: [{ id: "s1", title: "Update value", description: "Set value to 42", files: ["src/index.ts"] }],
            docsToRead: [],
            testCases: ["value === 42"],
            risks: [],
          };
          output = plan;
        } else if (options.role === "coder") {
          output = "# Summary\nUpdated value to 42.";
        } else {
          const review: Review = { approved: true, summary: "All good", issues: [] };
          output = review;
        }
        const text = typeof output === "string" ? output : JSON.stringify(output);
        return {
          text,
          output: output as TOutput,
          modelId: options.modelId,
          inputTokens: 100,
          outputTokens: 50,
          costUsd: 0.001,
          durationMs: 10,
          stepsCount: 1,
        };
      },
    };

    const workspace = createMockWorkspace(worktreesRoot);
    const runManager = new RunManager({ store, llm, workspace, eventBus, runsRoot });
    const app = createApp({ store, llm, workspace, eventBus, runManager });

    try {
      const createRes = await app.request("/api/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskKey: "AUTO-1",
          mode: "feature",
          stageApprovalMode: "auto",
          prompt: "Set value to 42",
          repoPath: repoDir,
        }),
      });
      expect(createRes.status).toBe(201);
      const { run } = (await createRes.json()) as { run: RunRecord };
      expect(run.stageApprovalMode).toBe("auto");

      await runManager.waitForRun(run.id);

      const finalRun = store.getRun(run.id);
      expect(finalRun?.status).toBe("ready");
      expect(executedRoles).toEqual(["scout", "planner", "coder", "reviewer"]);
    } finally {
      runManager.dispose();
      conn.close();
    }
  });

  test("manual mode in research pauses after every stage, allows per-stage chat revision overwriting artifacts, and approves to ready", async () => {
    const repoDir = createSampleRepo();
    const runsRoot = createTempDir("orch-manual-runs-");
    const worktreesRoot = createTempDir("orch-manual-wt-");
    const { store, conn } = createRunStore(":memory:", { ensureTables: true });
    const eventBus = new OrchestratorEventBus(runsRoot);

    const llm: LlmRunner = {
      resolveModel,
      calculateCost,
      getProviderStatuses: () => getProviderStatuses({ ANTHROPIC_API_KEY: "sk-ant-test1234" }),
      async runAgent<TOutput = string>(options: RunAgentOptions<TOutput>): Promise<RunAgentResult<TOutput>> {
        let output: unknown;
        if (options.role === "scout") {
          const base = detectDeterministicRepoProfile(repoDir);
          output = options.prompt.includes("добавь тег custom-tag")
            ? { ...base, stack: [...base.stack, "custom-tag"] }
            : base;
        } else {
          output = options.prompt.includes("добавь раздел про тесты")
            ? "# Research v2\n\n## Раздел про тесты\nВсе тесты зелёные."
            : "# Research v1\n\nПервичное исследование.";
        }
        const text = typeof output === "string" ? output : JSON.stringify(output);
        return {
          text,
          output: output as TOutput,
          modelId: options.modelId,
          inputTokens: 120,
          outputTokens: 60,
          costUsd: 0.001,
          durationMs: 10,
          stepsCount: 1,
        };
      },
    };

    const workspace = createMockWorkspace(worktreesRoot);
    const runManager = new RunManager({ store, llm, workspace, eventBus, runsRoot });
    const app = createApp({ store, llm, workspace, eventBus, runManager });

    try {
      const createRes = await app.request("/api/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskKey: "MAN-RES-1",
          mode: "research",
          stageApprovalMode: "manual",
          prompt: "Исследуй проект",
          repoPath: repoDir,
        }),
      });
      expect(createRes.status).toBe(201);
      const { run } = (await createRes.json()) as { run: RunRecord };
      await runManager.waitForRun(run.id);

      // 1. Paused after scout
      let detail = (await (await app.request(`/api/runs/${run.id}`)).json()) as {
        run: RunRecord;
        stageState?: { pausedStage: StageName | null; nextStage: StageName | null; approvedStages: StageName[] };
        artifacts: { repoProfile: { stack: string[] } | null; researchMd: string | null };
      };
      expect(detail.run.status).toBe("waiting_hitl");
      expect(detail.stageState).toEqual({ pausedStage: "scout", nextStage: "researcher", approvedStages: [] });
      expect(detail.artifacts.repoProfile).not.toBeNull();
      expect(detail.artifacts.researchMd).toBeNull();

      // 2. Revise scout via chat
      const reviseScoutRes = await app.request(`/api/runs/${run.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "revise", stage: "scout", feedback: "добавь тег custom-tag" }),
      });
      expect(reviseScoutRes.status).toBe(200);
      await runManager.waitForRun(run.id);

      detail = (await (await app.request(`/api/runs/${run.id}`)).json()) as typeof detail;
      expect(detail.run.status).toBe("waiting_hitl");
      expect(detail.stageState?.pausedStage).toBe("scout");
      expect(detail.artifacts.repoProfile?.stack).toContain("custom-tag");

      // Verify user_message was logged into trace.jsonl
      const traceContent = readFileSync(join(runsRoot, run.id, "trace.jsonl"), "utf8");
      expect(traceContent).toContain('"type":"user_message"');
      expect(traceContent).toContain("добавь тег custom-tag");

      // 3. Approve scout -> runs researcher -> pauses after researcher
      const approveScoutRes = await app.request(`/api/runs/${run.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "approve", stage: "scout" }),
      });
      expect(approveScoutRes.status).toBe(200);
      await runManager.waitForRun(run.id);

      detail = (await (await app.request(`/api/runs/${run.id}`)).json()) as typeof detail;
      expect(detail.run.status).toBe("waiting_hitl");
      expect(detail.stageState).toEqual({
        pausedStage: "researcher",
        nextStage: null,
        approvedStages: ["scout"],
      });
      expect(detail.artifacts.researchMd).toContain("Research v1");

      // 4. Revise researcher via chat -> overwrites research.md
      const reviseRes = await app.request(`/api/runs/${run.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "revise", stage: "researcher", feedback: "добавь раздел про тесты" }),
      });
      expect(reviseRes.status).toBe(200);
      await runManager.waitForRun(run.id);

      detail = (await (await app.request(`/api/runs/${run.id}`)).json()) as typeof detail;
      expect(detail.run.status).toBe("waiting_hitl");
      expect(detail.artifacts.researchMd).toContain("Research v2");
      expect(detail.artifacts.researchMd).not.toContain("Research v1");

      // 5. Approve final stage researcher -> immediately ready
      const finalApproveRes = await app.request(`/api/runs/${run.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "approve", stage: "researcher" }),
      });
      expect(finalApproveRes.status).toBe(200);
      await runManager.waitForRun(run.id);

      detail = (await (await app.request(`/api/runs/${run.id}`)).json()) as typeof detail;
      expect(detail.run.status).toBe("ready");
      expect(detail.stageState?.pausedStage).toBeNull();
    } finally {
      runManager.dispose();
      conn.close();
    }
  });

  test("manual mode in feature pauses at scout, planner, coder, reviewer and supports planner revision", async () => {
    const repoDir = createSampleRepo();
    const runsRoot = createTempDir("orch-manual-feat-runs-");
    const worktreesRoot = createTempDir("orch-manual-feat-wt-");
    const { store, conn } = createRunStore(":memory:", { ensureTables: true });
    const eventBus = new OrchestratorEventBus(runsRoot);

    const llm: LlmRunner = {
      resolveModel,
      calculateCost,
      getProviderStatuses: () => getProviderStatuses({ ANTHROPIC_API_KEY: "sk-ant-test1234" }),
      async runAgent<TOutput = string>(options: RunAgentOptions<TOutput>): Promise<RunAgentResult<TOutput>> {
        let output: unknown;
        if (options.role === "scout") {
          output = detectDeterministicRepoProfile(repoDir);
        } else if (options.role === "planner") {
          const updated = options.prompt.includes("добавь шаг валидации");
          const plan: Plan = {
            status: "ready",
            summary: updated ? "Обновлённый план с валидацией" : "Базовый план",
            steps: [
              { id: "s1", title: "Step 1", description: "Update index.ts", files: ["src/index.ts"] },
              ...(updated
                ? [{ id: "s2", title: "Validation", description: "Validate input", files: ["src/index.ts"] }]
                : []),
            ],
            docsToRead: [],
            testCases: [],
            risks: [],
          };
          output = plan;
        } else if (options.role === "coder") {
          output = "# Coder Summary\nDone.";
        } else {
          const review: Review = { approved: true, summary: "Clean diff", issues: [] };
          output = review;
        }
        const text = typeof output === "string" ? output : JSON.stringify(output);
        return {
          text,
          output: output as TOutput,
          modelId: options.modelId,
          inputTokens: 100,
          outputTokens: 50,
          costUsd: 0.001,
          durationMs: 10,
          stepsCount: 1,
        };
      },
    };

    const workspace = createMockWorkspace(worktreesRoot);
    const runManager = new RunManager({ store, llm, workspace, eventBus, runsRoot });
    const app = createApp({ store, llm, workspace, eventBus, runManager });

    try {
      const createRes = await app.request("/api/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskKey: "MAN-FEAT-1",
          mode: "feature",
          stageApprovalMode: "manual",
          prompt: "Сделай фичу",
          repoPath: repoDir,
        }),
      });
      const { run } = (await createRes.json()) as { run: RunRecord };
      await runManager.waitForRun(run.id);

      const getDetail = async () =>
        (await (await app.request(`/api/runs/${run.id}`)).json()) as {
          run: RunRecord;
          stageState?: { pausedStage: StageName | null; nextStage: StageName | null; approvedStages: StageName[] };
          artifacts: { plan: Plan | null; designMd: string | null; summaryMd: string | null; review: Review | null };
        };

      // Scout paused -> approve -> Planner paused
      expect((await getDetail()).stageState?.pausedStage).toBe("scout");
      await app.request(`/api/runs/${run.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "approve", stage: "scout" }),
      });
      await runManager.waitForRun(run.id);

      let d = await getDetail();
      expect(d.stageState).toEqual({ pausedStage: "planner", nextStage: "coder", approvedStages: ["scout"] });
      expect(d.artifacts.designMd).toContain("Базовый план");

      // Revise Planner via chat
      await app.request(`/api/runs/${run.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "revise", stage: "planner", feedback: "добавь шаг валидации" }),
      });
      await runManager.waitForRun(run.id);

      d = await getDetail();
      expect(d.stageState?.pausedStage).toBe("planner");
      expect(d.artifacts.plan?.summary).toBe("Обновлённый план с валидацией");
      expect(d.artifacts.designMd).toContain("Обновлённый план с валидацией");

      // Approve Planner -> Coder (+Gate) -> paused at coder
      await app.request(`/api/runs/${run.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "approve", stage: "planner" }),
      });
      await runManager.waitForRun(run.id);

      d = await getDetail();
      expect(d.stageState).toEqual({
        pausedStage: "coder",
        nextStage: "reviewer",
        approvedStages: ["scout", "planner"],
      });
      expect(d.artifacts.summaryMd).toContain("Coder Summary");

      // Approve Coder -> Reviewer -> paused at reviewer
      await app.request(`/api/runs/${run.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "approve", stage: "coder" }),
      });
      await runManager.waitForRun(run.id);

      d = await getDetail();
      expect(d.stageState).toEqual({
        pausedStage: "reviewer",
        nextStage: null,
        approvedStages: ["scout", "planner", "coder"],
      });
      expect(d.artifacts.review?.approved).toBe(true);

      // Approve Reviewer -> ready!
      await app.request(`/api/runs/${run.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "approve", stage: "reviewer" }),
      });
      await runManager.waitForRun(run.id);

      d = await getDetail();
      expect(d.run.status).toBe("ready");
    } finally {
      runManager.dispose();
      conn.close();
    }
  });
});
