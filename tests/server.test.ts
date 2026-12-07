import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRunStore } from "../core/db";
import { calculateCost, getProviderStatuses, resolveModel } from "../core/llm";
import { detectDeterministicRepoProfile, OrchestratorEventBus } from "../core/pipeline";
import { RunManager } from "../core/run-manager";
import { createApp } from "../core/server";
import type { LlmRunner, Plan, Review, RunAgentOptions, RunAgentResult, Workspace } from "../core/types";

const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function createSampleRepo(): string {
  const repoDir = createTempDir("orch-srv-repo-");
  mkdirSync(join(repoDir, "src"), { recursive: true });
  writeFileSync(
    join(repoDir, "package.json"),
    JSON.stringify({ name: "srv-demo", scripts: { test: "bun test" } }, null, 2),
  );
  writeFileSync(join(repoDir, "bun.lock"), "");
  writeFileSync(join(repoDir, "AGENTS.md"), "# Demo\nKeep it clean.\n");
  writeFileSync(join(repoDir, "src", "app.ts"), "export const a = 1;\n");
  return repoDir;
}

async function readSseUntil(url: string, predicate: (chunks: string) => boolean, timeoutMs = 3_000): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let collected = "";

  try {
    const res = await fetch(url, { signal: controller.signal });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");

    const reader = res.body!.getReader();
    const decoder = new TextDecoder();

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      collected += decoder.decode(value, { stream: true });
      if (predicate(collected)) {
        controller.abort();
        break;
      }
    }
  } catch (err) {
    if (!(err instanceof Error && err.name === "AbortError")) {
      throw err;
    }
  } finally {
    clearTimeout(timer);
  }

  return collected;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("core/server Hono REST API, RunManager, HITL & dual SSE", () => {
  test("supports parallel runs, both SSE channels, HITL approve/revise, handoff, and /complete cleanup over real HTTP", async () => {
    const repoDir = createSampleRepo();
    const runsRoot = createTempDir("orch-srv-runs-");
    const worktreesRoot = createTempDir("orch-srv-wt-");
    const { store, conn } = createRunStore(":memory:", { ensureTables: true });
    const eventBus = new OrchestratorEventBus(runsRoot);

    const removedWorktrees: string[] = [];

    const workspace: Workspace = {
      async prepareWorktree(params) {
        const wtPath = join(worktreesRoot, params.runId);
        mkdirSync(wtPath, { recursive: true });
        writeFileSync(join(wtPath, "package.json"), JSON.stringify({ name: "srv-demo" }));
        return { worktreePath: wtPath, branchName: `ai/${params.taskKey}` };
      },
      async removeWorktree(params) {
        removedWorktrees.push(params.worktreePath);
        rmSync(params.worktreePath, { recursive: true, force: true });
      },
      async getDiff() {
        return "diff --git a/src/app.ts b/src/app.ts\n+export const a = 2;\n";
      },
      async runQualityGate() {
        return { passed: true, steps: [], totalDurationMs: 5 };
      },
    };

    const llm: LlmRunner = {
      resolveModel,
      calculateCost,
      getProviderStatuses: () =>
        getProviderStatuses({
          ANTHROPIC_API_KEY: "sk-ant-testkey1234",
        }),
      async runAgent<TOutput = string>(options: RunAgentOptions<TOutput>): Promise<RunAgentResult<TOutput>> {
        // Small async delay so parallel runs overlap genuinely
        await Bun.sleep(25);
        options.onToolCall?.("readFile", { path: "src/app.ts" }, "call-1");
        options.onToolResult?.("readFile", { ok: true }, "call-1");
        options.onTextDelta?.(`[${options.role}] done`);

        let output: unknown;
        if (options.role === "scout") {
          output = detectDeterministicRepoProfile(repoDir);
        } else if (options.role === "researcher") {
          output = "# Research\nApp exports `a = 1`.";
        } else if (options.role === "planner") {
          const isRevised = options.prompt.includes("add unit test");
          const plan: Plan = {
            status: "ready",
            summary: isRevised ? "Revised plan with unit test" : "Initial plan",
            steps: [
              {
                id: "s1",
                title: isRevised ? "Update app + add test" : "Update app",
                description: "Change value of a",
                files: ["src/app.ts"],
              },
            ],
            docsToRead: [],
            testCases: ["a equals 2"],
            risks: [],
          };
          output = plan;
        } else if (options.role === "coder") {
          output = "Updated src/app.ts cleanly.";
        } else {
          const review: Review = { approved: true, summary: "LGTM", issues: [] };
          output = review;
        }

        const text = typeof output === "string" ? output : JSON.stringify(output);
        return {
          text,
          output: output as TOutput,
          modelId: options.modelId,
          inputTokens: 500,
          outputTokens: 200,
          costUsd: 0.005,
          durationMs: 25,
          stepsCount: 1,
        };
      },
    };

    const runManager = new RunManager({
      store,
      llm,
      workspace,
      eventBus,
      runsRoot,
    });

    const app = createApp({
      store,
      llm,
      workspace,
      eventBus,
      runManager,
      sseHeartbeatMs: 60_000,
    });

    const server = Bun.serve({
      port: 0,
      fetch: app.fetch,
      idleTimeout: 0,
    });
    const baseUrl = `http://127.0.0.1:${server.port}`;

    try {
      // 1. Check GET /api/modes, GET /api/providers/status, POST /api/providers/check
      const modesRes = await fetch(`${baseUrl}/api/modes`);
      expect(modesRes.status).toBe(200);
      const modesJson = (await modesRes.json()) as { modes: Array<{ id: string }> };
      expect(modesJson.modes).toHaveLength(5);

      const provRes = await fetch(`${baseUrl}/api/providers/status`);
      const provJson = (await provRes.json()) as {
        providers: Array<{ provider: string; configured: boolean; maskedKey: string | null }>;
      };
      const ant = provJson.providers.find((p) => p.provider === "anthropic");
      expect(ant).toEqual({ provider: "anthropic", configured: true, maskedKey: "****1234" });

      const checkRes = await fetch(`${baseUrl}/api/providers/check`, { method: "POST" });
      expect(checkRes.status).toBe(200);
      const checkJson = (await checkRes.json()) as {
        checkedAt: string;
        providers: Array<{
          provider: string;
          configured: boolean;
          maskedKey: string | null;
          checkedAt: string;
          message: string;
        }>;
      };
      expect(typeof checkJson.checkedAt).toBe("string");
      const antCheck = checkJson.providers.find((p) => p.provider === "anthropic");
      expect(antCheck?.configured).toBe(true);
      expect(antCheck?.maskedKey).toBe("****1234");
      expect(antCheck?.message).toContain("****1234");
      expect(JSON.stringify(checkJson)).not.toContain("sk-ant-testkey1234");

      // 2. Subscribe to global summary SSE BEFORE launching 2 parallel runs
      const summaryStreamPromise = readSseUntil(
        `${baseUrl}/api/events/summary`,
        (chunks) => chunks.includes('"status":"waiting_hitl"') && chunks.includes('"status":"ready"'),
        4_000,
      );

      // Give SSE subscription a moment to connect
      await Bun.sleep(30);

      // Launch 2 tasks in parallel: feature + research
      const [featStartRes, resStartRes] = await Promise.all([
        fetch(`${baseUrl}/api/runs`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            taskKey: "FRONT-101",
            mode: "feature",
            prompt: "Update app constant",
            repoPath: repoDir,
          }),
        }),
        fetch(`${baseUrl}/api/runs`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            taskKey: "FRONT-102",
            mode: "research",
            prompt: "Inspect app.ts",
            repoPath: repoDir,
          }),
        }),
      ]);

      expect(featStartRes.status).toBe(201);
      expect(resStartRes.status).toBe(201);
      const { run: featRun } = (await featStartRes.json()) as { run: { id: string } };
      const { run: researchRun } = (await resStartRes.json()) as { run: { id: string } };

      // Wait for both parallel runs to reach their initial resting states
      await Promise.all([runManager.waitForRun(featRun.id), runManager.waitForRun(researchRun.id)]);

      const summaryChunks = await summaryStreamPromise;
      expect(summaryChunks).toContain(featRun.id);
      expect(summaryChunks).toContain(researchRun.id);
      expect(summaryChunks).toContain('"status":"waiting_hitl"');
      expect(summaryChunks).toContain('"status":"ready"');

      // 3. Detailed per-run SSE replays trace.jsonl history
      const detailChunks = await readSseUntil(
        `${baseUrl}/api/runs/${researchRun.id}/stream`,
        (chunks) => chunks.includes("event: run_status") && chunks.includes('"status":"ready"'),
        3_000,
      );
      expect(detailChunks).toContain("event: stage_start");
      expect(detailChunks).toContain("event: tool_call");
      expect(detailChunks).toContain("event: run_status");

      // 4. HITL revise -> pauses again with revised plan -> then approve -> finishes ready
      const reviseRes = await fetch(`${baseUrl}/api/runs/${featRun.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "revise", feedback: "Please add unit test" }),
      });
      expect(reviseRes.status).toBe(200);
      await runManager.waitForRun(featRun.id);

      const pausedDetail = (await (await fetch(`${baseUrl}/api/runs/${featRun.id}`)).json()) as {
        run: { status: string };
        artifacts: { plan: Plan };
      };
      expect(pausedDetail.run.status).toBe("waiting_hitl");
      expect(pausedDetail.artifacts.plan.summary).toBe("Revised plan with unit test");

      // Approve the plan -> executes coder -> gate -> reviewer
      const approveRes = await fetch(`${baseUrl}/api/runs/${featRun.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "approve", plan: pausedDetail.artifacts.plan }),
      });
      expect(approveRes.status).toBe(200);
      await runManager.waitForRun(featRun.id);

      const readyFeat = (await (await fetch(`${baseUrl}/api/runs/${featRun.id}`)).json()) as {
        run: { status: string; worktreePath: string | null };
        stageRuns: unknown[];
        artifacts: { review: Review; diff: string };
      };
      expect(readyFeat.run.status).toBe("ready");
      expect(readyFeat.run.worktreePath).toBeTruthy();
      expect(readyFeat.artifacts.review.approved).toBe(true);
      expect(readyFeat.artifacts.diff).toContain("+export const a = 2;");

      // 5. Handoff research -> design
      const handoffRes = await fetch(`${baseUrl}/api/runs/${researchRun.id}/handoff`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      expect(handoffRes.status).toBe(201);
      const { run: handedOffRun } = (await handoffRes.json()) as {
        run: { id: string; mode: string };
      };
      expect(handedOffRun.mode).toBe("design");
      await runManager.waitForRun(handedOffRun.id);

      // 6. Complete feature run ("Готово") -> cleans worktree & .runs/<id>/, keeps SQLite analytics!
      const worktreeBeforeComplete = readyFeat.run.worktreePath!;
      const completeRes = await fetch(`${baseUrl}/api/runs/${featRun.id}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ outcomeRating: "accepted_as_is" }),
      });
      expect(completeRes.status).toBe(200);
      const { run: completedRun } = (await completeRes.json()) as {
        run: {
          status: string;
          outcomeRating: string | null;
          worktreePath: string | null;
          cleanedAt: number | null;
        };
      };

      expect(completedRun.status).toBe("done");
      expect(completedRun.outcomeRating).toBe("accepted_as_is");
      expect(completedRun.worktreePath).toBeNull();
      expect(completedRun.cleanedAt).not.toBeNull();
      expect(removedWorktrees).toContain(worktreeBeforeComplete);
      expect(existsSync(join(runsRoot, featRun.id))).toBe(false);

      // Analytics still contains completed run & stage_runs permanently
      const analytics = (await (await fetch(`${baseUrl}/api/analytics?mode=feature`)).json()) as {
        totalRuns: number;
        completedRuns: number;
        acceptedAsIsRate: number;
        dailyClosed: Array<{ date: string; closed: number }>;
        costByOutcome: Array<{ outcome: string; count: number }>;
      };
      expect(analytics.totalRuns).toBe(1);
      expect(analytics.completedRuns).toBe(1);
      expect(analytics.acceptedAsIsRate).toBe(1);
      expect(analytics.dailyClosed).toHaveLength(1);
      expect(analytics.costByOutcome.find((o) => o.outcome === "accepted_as_is")?.count).toBe(1);
    } finally {
      runManager.dispose();
      server.stop(true);
      conn.close();
    }
  });

  test("supports /stop, strict settings validation, instructions editor, TTL cleanup, and static web/dist", async () => {
    const repoDir = createSampleRepo();
    const runsRoot = createTempDir("orch-srv-runs-2-");
    const agentsDir = createTempDir("orch-srv-agents-");
    const skillsDir = createTempDir("orch-srv-skills-");
    const webDistDir = createTempDir("orch-srv-web-");

    writeFileSync(
      join(agentsDir, "scout.md"),
      `---
id: scout
defaultModel: anthropic/claude-haiku-4-5
access: read-only
maxSteps: 10
pinnedSkills: []
---
Scout body
`,
    );
    writeFileSync(
      join(skillsDir, "custom-skill.md"),
      `---
id: custom-skill
description: Sample skill
---
Rule 1
`,
    );
    writeFileSync(join(webDistDir, "index.html"), "<!doctype html><html><body>SPA</body></html>");

    const { store, conn } = createRunStore(":memory:", { ensureTables: true });
    const eventBus = new OrchestratorEventBus(runsRoot);

    const workspace: Workspace = {
      async prepareWorktree() {
        return { worktreePath: repoDir, branchName: "ai/stop" };
      },
      async removeWorktree() {},
      async getDiff() {
        return "";
      },
      async runQualityGate() {
        return { passed: true, steps: [], totalDurationMs: 1 };
      },
    };

    const slowLlm: LlmRunner = {
      resolveModel,
      calculateCost,
      getProviderStatuses: () => [],
      async runAgent<TOutput = string>(options: RunAgentOptions<TOutput>): Promise<RunAgentResult<TOutput>> {
        await new Promise<void>((resolveWait, rejectWait) => {
          const timer = setTimeout(resolveWait, 5_000);
          options.signal?.addEventListener(
            "abort",
            () => {
              clearTimeout(timer);
              const err = new Error("Aborted");
              err.name = "AbortError";
              rejectWait(err);
            },
            { once: true },
          );
        });
        return {
          text: "done",
          output: "done" as TOutput,
          modelId: options.modelId,
          inputTokens: 0,
          outputTokens: 0,
          costUsd: 0,
          durationMs: 1,
          stepsCount: 1,
        };
      },
    };

    const runManager = new RunManager({
      store,
      llm: slowLlm,
      workspace,
      eventBus,
      agentsDir,
      skillsDir,
      runsRoot,
    });

    const app = createApp({
      store,
      llm: slowLlm,
      workspace,
      eventBus,
      runManager,
      agentsDir,
      skillsDir,
      webDistDir,
    });

    try {
      // 1. Stop an in-flight run
      const startRes = await app.request("/api/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskKey: "STOP-1",
          mode: "research",
          prompt: "Long running task",
          repoPath: repoDir,
        }),
      });
      const { run: started } = (await startRes.json()) as { run: { id: string } };
      await Bun.sleep(20);

      const stopRes = await app.request(`/api/runs/${started.id}/stop`, { method: "POST" });
      expect(stopRes.status).toBe(200);
      const { run: stopped } = (await stopRes.json()) as { run: { status: string } };
      expect(stopped.status).toBe("stopped");
      await runManager.waitForRun(started.id);

      // 2. Settings GET/PUT rejects unknown secret keys
      const badSettings = await app.request("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ api_key: "sk-secret" }),
      });
      expect(badSettings.status).toBe(400);

      const okSettings = await app.request("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role_defaults: { coder: "openai/gpt-4.1" },
          limits: { traceTtlDays: 7 },
        }),
      });
      expect(okSettings.status).toBe(200);
      const savedSettings = (await okSettings.json()) as {
        role_defaults: Record<string, string>;
        limits: { traceTtlDays: number };
      };
      expect(savedSettings.role_defaults.coder).toBe("openai/gpt-4.1");
      expect(savedSettings.limits.traceTtlDays).toBe(7);

      // 3. Instructions GET/PUT validates frontmatter & persists .md
      const getSkill = await app.request("/api/instructions/skills/custom-skill");
      expect(getSkill.status).toBe(200);

      const putSkill = await app.request("/api/instructions/skills/custom-skill", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          raw: `---\nid: custom-skill\ndescription: Updated skill\n---\nUpdated rule\n`,
        }),
      });
      expect(putSkill.status).toBe(200);
      expect(readFileSync(join(skillsDir, "custom-skill.md"), "utf8")).toContain("Updated rule");

      const mismatchPut = await app.request("/api/instructions/skills/custom-skill", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          raw: `---\nid: wrong-id\ndescription: Mismatch\n---\nBody\n`,
        }),
      });
      expect(mismatchPut.status).toBe(400);

      // 4. TTL cleanup removes old .runs/<id> while keeping fresh ones and .cache
      const oldDir = join(runsRoot, "old-run-id");
      const freshDir = join(runsRoot, "fresh-run-id");
      const cacheDir = join(runsRoot, ".cache");
      mkdirSync(oldDir, { recursive: true });
      mkdirSync(freshDir, { recursive: true });
      mkdirSync(cacheDir, { recursive: true });
      const oldTrace = join(oldDir, "trace.jsonl");
      writeFileSync(oldTrace, "{}\n");
      writeFileSync(join(freshDir, "trace.jsonl"), "{}\n");
      const twentyDaysAgo = new Date(Date.now() - 20 * 86_400_000);
      utimesSync(oldTrace, twentyDaysAgo, twentyDaysAgo);

      const cleaned = runManager.cleanupExpiredRuns(14);
      expect(cleaned.removedRunIds).toEqual(["old-run-id"]);
      expect(existsSync(oldDir)).toBe(false);
      expect(existsSync(freshDir)).toBe(true);
      expect(existsSync(cacheDir)).toBe(true);

      // 5. Static web/dist SPA serving
      const spaRes = await app.request("/workspace/123");
      expect(spaRes.status).toBe(200);
      expect(await spaRes.text()).toContain("SPA");
    } finally {
      runManager.dispose();
      conn.close();
    }
  });
});
