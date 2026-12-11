import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { drizzle, type BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { DEFAULT_DB_PATH } from "../../config/paths";

export { DEFAULT_DB_PATH };

// ---------------------------------------------------------------------------
// Drizzle SQLite Schema
// ---------------------------------------------------------------------------

export const runs = sqliteTable("runs", {
  id: text("id").primaryKey(),
  taskKey: text("task_key").notNull(),
  mode: text("mode").notNull(),
  prompt: text("prompt").notNull(),
  repoPath: text("repo_path").notNull(),
  branchName: text("branch_name"),
  worktreePath: text("worktree_path"),
  status: text("status").notNull(),
  currentStage: text("current_stage"),
  stageApprovalMode: text("stage_approval_mode"),
  outcomeRating: text("outcome_rating"),
  totalMs: integer("total_ms").notNull().default(0),
  totalCostUsd: real("total_cost_usd").notNull().default(0),
  startedAt: integer("started_at").notNull(),
  finishedAt: integer("finished_at"),
  cleanedAt: integer("cleaned_at"),
});

export const stageRuns = sqliteTable("stage_runs", {
  id: text("id").primaryKey(),
  runId: text("run_id")
    .notNull()
    .references(() => runs.id, { onDelete: "cascade" }),
  stage: text("stage").notNull(),
  attempt: integer("attempt").notNull().default(1),
  modelId: text("model_id").notNull(),
  inputTokens: integer("input_tokens").notNull().default(0),
  outputTokens: integer("output_tokens").notNull().default(0),
  costUsd: real("cost_usd").notNull().default(0),
  durationMs: integer("duration_ms").notNull().default(0),
  passed: integer("passed", { mode: "boolean" }),
  startedAt: integer("started_at").notNull(),
});

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  valueJson: text("value_json").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const schema = { runs, stageRuns, settings };

// ---------------------------------------------------------------------------
// Connection Factory (WAL + busy_timeout=5000 + foreign_keys=ON)
// ---------------------------------------------------------------------------

export interface DbConnection {
  sqlite: Database;
  db: BunSQLiteDatabase<typeof schema>;
  close: () => void;
}

function migrateRunsTable(sqlite: Database): void {
  try {
    const cols = sqlite.query<{ name: string }, []>("PRAGMA table_info(runs)").all();
    if (cols.length > 0 && !cols.some((c) => c.name === "stage_approval_mode")) {
      sqlite.exec("ALTER TABLE runs ADD COLUMN stage_approval_mode TEXT;");
    }
  } catch {
    // Table may not exist yet before ensureSchema / drizzle-kit push
  }
}

export function openDatabase(dbPath: string = DEFAULT_DB_PATH): DbConnection {
  if (dbPath !== ":memory:") {
    mkdirSync(dirname(dbPath), { recursive: true });
  }

  const sqlite = new Database(dbPath, { create: true });
  sqlite.exec("PRAGMA journal_mode = WAL;");
  sqlite.exec("PRAGMA busy_timeout = 5000;");
  sqlite.exec("PRAGMA foreign_keys = ON;");

  migrateRunsTable(sqlite);

  const db = drizzle(sqlite, { schema });

  return {
    sqlite,
    db,
    close: () => sqlite.close(),
  };
}

/**
 * Ensures tables exist in an arbitrary SQLite connection (useful for `:memory:` unit tests).
 * For persistent `.data/orchestrator.db`, `bunx --bun drizzle-kit push` is the canonical migration step.
 */
export function ensureSchema(sqlite: Database): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS runs (
      id TEXT PRIMARY KEY NOT NULL,
      task_key TEXT NOT NULL,
      mode TEXT NOT NULL,
      prompt TEXT NOT NULL,
      repo_path TEXT NOT NULL,
      branch_name TEXT,
      worktree_path TEXT,
      status TEXT NOT NULL,
      current_stage TEXT,
      stage_approval_mode TEXT,
      outcome_rating TEXT,
      total_ms INTEGER NOT NULL DEFAULT 0,
      total_cost_usd REAL NOT NULL DEFAULT 0,
      started_at INTEGER NOT NULL,
      finished_at INTEGER,
      cleaned_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS stage_runs (
      id TEXT PRIMARY KEY NOT NULL,
      run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
      stage TEXT NOT NULL,
      attempt INTEGER NOT NULL DEFAULT 1,
      model_id TEXT NOT NULL,
      input_tokens INTEGER NOT NULL DEFAULT 0,
      output_tokens INTEGER NOT NULL DEFAULT 0,
      cost_usd REAL NOT NULL DEFAULT 0,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      passed INTEGER,
      started_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY NOT NULL,
      value_json TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);

  migrateRunsTable(sqlite);
}
