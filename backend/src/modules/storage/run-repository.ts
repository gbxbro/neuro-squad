import { and, desc, eq, type SQL } from "drizzle-orm";
import type { BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import {
  OUTCOME_RATINGS,
  SettingKeySchema,
  type AnalyticsSummary,
  type CreateRunInput,
  type CreateStageRunInput,
  type DailyClosedStat,
  type ModeId,
  type ModelAnalyticsEntry,
  type OutcomeCostStat,
  type OutcomeRating,
  type RunFilter,
  type RunRecord,
  type RunStatus,
  type RunStore,
  type SettingKey,
  type StageApprovalMode,
  type StageDurationStat,
  type StageName,
  type StageRunRecord,
  type UpdateRunInput,
  type UpdateStageRunInput,
} from "../../domain/types";
import {
  DEFAULT_DB_PATH,
  ensureSchema,
  openDatabase,
  runs,
  schema,
  settings,
  stageRuns,
  type DbConnection,
} from "./database";

// ---------------------------------------------------------------------------
// Row Mappers
// ---------------------------------------------------------------------------

function mapRunRow(row: typeof runs.$inferSelect): RunRecord {
  return {
    id: row.id,
    taskKey: row.taskKey,
    mode: row.mode as ModeId,
    prompt: row.prompt,
    repoPath: row.repoPath,
    branchName: row.branchName,
    worktreePath: row.worktreePath,
    status: row.status as RunStatus,
    currentStage: (row.currentStage as StageName | null) ?? null,
    stageApprovalMode: (row.stageApprovalMode as StageApprovalMode | null) ?? null,
    outcomeRating: (row.outcomeRating as OutcomeRating | null) ?? null,
    totalMs: row.totalMs,
    totalCostUsd: row.totalCostUsd,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
    cleanedAt: row.cleanedAt,
  };
}

function mapStageRunRow(row: typeof stageRuns.$inferSelect): StageRunRecord {
  return {
    id: row.id,
    runId: row.runId,
    stage: row.stage as StageName,
    attempt: row.attempt,
    modelId: row.modelId,
    inputTokens: row.inputTokens,
    outputTokens: row.outputTokens,
    costUsd: row.costUsd,
    durationMs: row.durationMs,
    passed: row.passed,
    startedAt: row.startedAt,
  };
}

// ---------------------------------------------------------------------------
// SqliteRunStore (implements RunStore)
// ---------------------------------------------------------------------------

export class SqliteRunStore implements RunStore {
  private readonly db: BunSQLiteDatabase<typeof schema>;

  constructor(db: BunSQLiteDatabase<typeof schema>) {
    this.db = db;
  }

  createRun(input: CreateRunInput): RunRecord {
    const id = input.id ?? crypto.randomUUID();
    const startedAt = input.startedAt ?? Date.now();

    this.db
      .insert(runs)
      .values({
        id,
        taskKey: input.taskKey,
        mode: input.mode,
        prompt: input.prompt,
        repoPath: input.repoPath,
        branchName: input.branchName ?? null,
        worktreePath: input.worktreePath ?? null,
        status: input.status ?? "running",
        currentStage: input.currentStage ?? null,
        stageApprovalMode: input.stageApprovalMode ?? null,
        outcomeRating: null,
        totalMs: 0,
        totalCostUsd: 0,
        startedAt,
        finishedAt: null,
        cleanedAt: null,
      })
      .run();

    const created = this.getRun(id);
    if (!created) {
      throw new Error(`Failed to read back created run ${id}`);
    }
    return created;
  }

  getRun(id: string): RunRecord | null {
    const row = this.db.select().from(runs).where(eq(runs.id, id)).get();
    return row ? mapRunRow(row) : null;
  }

  listRuns(filter?: RunFilter): RunRecord[] {
    const conditions: SQL[] = [];
    if (filter?.mode) {
      conditions.push(eq(runs.mode, filter.mode));
    }
    if (filter?.repoPath) {
      conditions.push(eq(runs.repoPath, filter.repoPath));
    }
    if (filter?.status) {
      conditions.push(eq(runs.status, filter.status));
    }

    const baseQuery = this.db.select().from(runs);
    const filteredQuery = conditions.length > 0 ? baseQuery.where(and(...conditions)) : baseQuery;
    const orderedQuery = filteredQuery.orderBy(desc(runs.startedAt));
    const rows = filter?.limit !== undefined ? orderedQuery.limit(filter.limit).all() : orderedQuery.all();

    return rows.map(mapRunRow);
  }

  updateRun(id: string, patch: UpdateRunInput): RunRecord | null {
    const updateValues: Partial<typeof runs.$inferInsert> = {};

    if (patch.branchName !== undefined) updateValues.branchName = patch.branchName;
    if (patch.worktreePath !== undefined) updateValues.worktreePath = patch.worktreePath;
    if (patch.status !== undefined) updateValues.status = patch.status;
    if (patch.currentStage !== undefined) updateValues.currentStage = patch.currentStage;
    if (patch.stageApprovalMode !== undefined) updateValues.stageApprovalMode = patch.stageApprovalMode;
    if (patch.outcomeRating !== undefined) updateValues.outcomeRating = patch.outcomeRating;
    if (patch.totalMs !== undefined) updateValues.totalMs = patch.totalMs;
    if (patch.totalCostUsd !== undefined) updateValues.totalCostUsd = patch.totalCostUsd;
    if (patch.finishedAt !== undefined) updateValues.finishedAt = patch.finishedAt;
    if (patch.cleanedAt !== undefined) updateValues.cleanedAt = patch.cleanedAt;

    if (Object.keys(updateValues).length > 0) {
      this.db.update(runs).set(updateValues).where(eq(runs.id, id)).run();
    }

    return this.getRun(id);
  }

  deleteRun(id: string): boolean {
    const existing = this.getRun(id);
    if (!existing) return false;
    this.db.delete(runs).where(eq(runs.id, id)).run();
    return true;
  }

  createStageRun(input: CreateStageRunInput): StageRunRecord {
    const id = input.id ?? crypto.randomUUID();
    const startedAt = input.startedAt ?? Date.now();

    this.db
      .insert(stageRuns)
      .values({
        id,
        runId: input.runId,
        stage: input.stage,
        attempt: input.attempt ?? 1,
        modelId: input.modelId,
        inputTokens: input.inputTokens ?? 0,
        outputTokens: input.outputTokens ?? 0,
        costUsd: input.costUsd ?? 0,
        durationMs: input.durationMs ?? 0,
        passed: input.passed ?? null,
        startedAt,
      })
      .run();

    const row = this.db.select().from(stageRuns).where(eq(stageRuns.id, id)).get();
    if (!row) {
      throw new Error(`Failed to read back created stage_run ${id}`);
    }
    return mapStageRunRow(row);
  }

  updateStageRun(id: string, patch: UpdateStageRunInput): StageRunRecord | null {
    const updateValues: Partial<typeof stageRuns.$inferInsert> = {};

    if (patch.inputTokens !== undefined) updateValues.inputTokens = patch.inputTokens;
    if (patch.outputTokens !== undefined) updateValues.outputTokens = patch.outputTokens;
    if (patch.costUsd !== undefined) updateValues.costUsd = patch.costUsd;
    if (patch.durationMs !== undefined) updateValues.durationMs = patch.durationMs;
    if (patch.passed !== undefined) updateValues.passed = patch.passed;

    if (Object.keys(updateValues).length > 0) {
      this.db.update(stageRuns).set(updateValues).where(eq(stageRuns.id, id)).run();
    }

    const row = this.db.select().from(stageRuns).where(eq(stageRuns.id, id)).get();
    return row ? mapStageRunRow(row) : null;
  }

  listStageRuns(runId: string): StageRunRecord[] {
    const rows = this.db.select().from(stageRuns).where(eq(stageRuns.runId, runId)).orderBy(stageRuns.startedAt).all();

    return rows.map(mapStageRunRow);
  }

  getSetting<T = unknown>(key: SettingKey): T | null {
    SettingKeySchema.parse(key);
    const row = this.db.select().from(settings).where(eq(settings.key, key)).get();
    if (!row) return null;
    return JSON.parse(row.valueJson) as T;
  }

  setSetting<T = unknown>(key: SettingKey, value: T): void {
    SettingKeySchema.parse(key);
    const now = Date.now();
    const valueJson = JSON.stringify(value);

    this.db
      .insert(settings)
      .values({ key, valueJson, updatedAt: now })
      .onConflictDoUpdate({
        target: settings.key,
        set: { valueJson, updatedAt: now },
      })
      .run();
  }

  getAllSettings(): Partial<Record<SettingKey, unknown>> {
    const rows = this.db.select().from(settings).all();
    const result: Partial<Record<SettingKey, unknown>> = {};
    for (const row of rows) {
      const parsedKey = SettingKeySchema.safeParse(row.key);
      if (parsedKey.success) {
        result[parsedKey.data] = JSON.parse(row.valueJson);
      }
    }
    return result;
  }

  getAnalytics(filter?: { mode?: ModeId; repoPath?: string }): AnalyticsSummary {
    const matchedRuns = this.listRuns({
      mode: filter?.mode,
      repoPath: filter?.repoPath,
    });

    const outcomeCounts: Record<OutcomeRating, number> = {
      accepted_as_is: 0,
      edited: 0,
      rejected: 0,
    };
    const outcomeCostTotals: Record<OutcomeRating, number> = {
      accepted_as_is: 0,
      edited: 0,
      rejected: 0,
    };

    const dailyMap = new Map<string, { closed: number; totalCostUsd: number }>();
    const runById = new Map<string, RunRecord>();

    let completedRuns = 0;
    let totalCostUsd = 0;
    let ratedCount = 0;

    for (const run of matchedRuns) {
      runById.set(run.id, run);
      totalCostUsd += run.totalCostUsd;

      if (run.status === "done" || run.status === "ready") {
        completedRuns += 1;
        const ts = run.finishedAt ?? run.startedAt;
        const day = new Date(ts).toISOString().slice(0, 10);
        const entry = dailyMap.get(day) ?? { closed: 0, totalCostUsd: 0 };
        entry.closed += 1;
        entry.totalCostUsd += run.totalCostUsd;
        dailyMap.set(day, entry);
      }

      if (run.outcomeRating) {
        outcomeCounts[run.outcomeRating] += 1;
        outcomeCostTotals[run.outcomeRating] += run.totalCostUsd;
        ratedCount += 1;
      }
    }

    const allStageRows =
      runById.size === 0
        ? []
        : this.db
            .select()
            .from(stageRuns)
            .all()
            .filter((s) => runById.has(s.runId))
            .map(mapStageRunRow);

    const modelMap = new Map<
      string,
      {
        totalStageRuns: number;
        firstPassCount: number;
        firstPassEligible: number;
        totalCostUsd: number;
        totalDurationMs: number;
        runIds: Set<string>;
      }
    >();

    const stageMap = new Map<StageName, { count: number; totalDurationMs: number }>();

    for (const sr of allStageRows) {
      const st = stageMap.get(sr.stage) ?? { count: 0, totalDurationMs: 0 };
      st.count += 1;
      st.totalDurationMs += sr.durationMs;
      stageMap.set(sr.stage, st);

      if (sr.modelId === "deterministic/quality-gate") {
        continue;
      }

      const m = modelMap.get(sr.modelId) ?? {
        totalStageRuns: 0,
        firstPassCount: 0,
        firstPassEligible: 0,
        totalCostUsd: 0,
        totalDurationMs: 0,
        runIds: new Set<string>(),
      };
      m.totalStageRuns += 1;
      m.totalCostUsd += sr.costUsd;
      m.totalDurationMs += sr.durationMs;
      m.runIds.add(sr.runId);
      if (sr.attempt === 1 && sr.passed !== null) {
        m.firstPassEligible += 1;
        if (sr.passed) {
          m.firstPassCount += 1;
        }
      }
      modelMap.set(sr.modelId, m);
    }

    const models: ModelAnalyticsEntry[] = Array.from(modelMap.entries()).map(([modelId, m]) => {
      let modelRatedRuns = 0;
      let modelAcceptedAsIs = 0;
      for (const runId of m.runIds) {
        const run = runById.get(runId);
        if (run?.outcomeRating) {
          modelRatedRuns += 1;
          if (run.outcomeRating === "accepted_as_is") {
            modelAcceptedAsIs += 1;
          }
        }
      }

      return {
        modelId,
        totalStageRuns: m.totalStageRuns,
        firstPassCount: m.firstPassCount,
        firstPassEligible: m.firstPassEligible,
        firstPassRate: m.firstPassEligible > 0 ? m.firstPassCount / m.firstPassEligible : 0,
        totalCostUsd: Number(m.totalCostUsd.toFixed(6)),
        avgCostUsd: m.totalStageRuns > 0 ? Number((m.totalCostUsd / m.totalStageRuns).toFixed(6)) : 0,
        avgDurationMs: m.totalStageRuns > 0 ? Math.round(m.totalDurationMs / m.totalStageRuns) : 0,
        ratedRuns: modelRatedRuns,
        acceptedAsIsRate: modelRatedRuns > 0 ? modelAcceptedAsIs / modelRatedRuns : 0,
      };
    });

    const stageDurations: StageDurationStat[] = Array.from(stageMap.entries()).map(([stage, st]) => ({
      stage,
      count: st.count,
      avgDurationMs: st.count > 0 ? Math.round(st.totalDurationMs / st.count) : 0,
    }));

    const dailyClosed: DailyClosedStat[] = Array.from(dailyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, stat]) => ({
        date,
        closed: stat.closed,
        totalCostUsd: Number(stat.totalCostUsd.toFixed(6)),
      }));

    const costByOutcome: OutcomeCostStat[] = OUTCOME_RATINGS.map((outcome) => {
      const count = outcomeCounts[outcome];
      const total = outcomeCostTotals[outcome];
      return {
        outcome,
        count,
        totalCostUsd: Number(total.toFixed(6)),
        avgCostUsd: count > 0 ? Number((total / count).toFixed(6)) : 0,
      };
    });

    return {
      totalRuns: matchedRuns.length,
      completedRuns,
      totalCostUsd: Number(totalCostUsd.toFixed(6)),
      outcomeCounts,
      acceptedAsIsRate: ratedCount > 0 ? outcomeCounts.accepted_as_is / ratedCount : 0,
      models,
      stageDurations,
      dailyClosed,
      costByOutcome,
    };
  }
}

export function createRunStore(
  dbPath: string = DEFAULT_DB_PATH,
  options?: { ensureTables?: boolean },
): { store: SqliteRunStore; conn: DbConnection } {
  const conn = openDatabase(dbPath);
  if (options?.ensureTables) {
    ensureSchema(conn.sqlite);
  }
  return {
    store: new SqliteRunStore(conn.db),
    conn,
  };
}
