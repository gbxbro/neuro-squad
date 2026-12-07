import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  schema: './core/db.ts',
  out: './.data/migrations',
  dialect: 'sqlite',
  dbCredentials: {
    url: process.env.ORCHESTRATOR_DB_PATH ?? './.data/orchestrator.db',
  },
});
