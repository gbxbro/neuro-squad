import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const CONFIG_DIR = dirname(fileURLToPath(import.meta.url));

/** Absolute path to the repository root (`backend/src/config` -> `../../..`). */
export const PROJECT_ROOT = resolve(CONFIG_DIR, "..", "..", "..");

export const DEFAULT_DB_PATH = process.env.ORCHESTRATOR_DB_PATH ?? join(PROJECT_ROOT, ".data", "orchestrator.db");
export const DEFAULT_RUNS_ROOT = join(PROJECT_ROOT, ".runs");
export const DEFAULT_WORKSPACES_ROOT = join(PROJECT_ROOT, ".workspaces");
export const DEFAULT_AGENTS_DIR = join(PROJECT_ROOT, "agents");
export const DEFAULT_SKILLS_DIR = join(PROJECT_ROOT, "skills");
export const DEFAULT_FRONTEND_DIST_DIR = join(PROJECT_ROOT, "frontend", "dist");
