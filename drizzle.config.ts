import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./backend/src/modules/storage/database.ts",
  out: "./.data/migrations",
  dialect: "sqlite",
  dbCredentials: {
    url: process.env.ORCHESTRATOR_DB_PATH ?? "./.data/orchestrator.db",
  },
});
