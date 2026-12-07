import { existsSync } from "node:fs";
import { DEFAULT_DB_PATH } from "../backend/src/config/paths";
import { ModelCatalogEntrySchema, type ModelCatalogEntry } from "../backend/src/domain/types";
import { DEFAULT_MODEL_CATALOG, getProviderStatuses, probeCatalogModels } from "../backend/src/modules/llm";
import { createRunStore } from "../backend/src/modules/storage";

const ANSI = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  red: "\x1b[31m",
  cyan: "\x1b[36m",
};

function loadCatalog(): ModelCatalogEntry[] {
  if (existsSync(DEFAULT_DB_PATH)) {
    try {
      const { store, conn } = createRunStore(DEFAULT_DB_PATH, { ensureTables: false });
      try {
        const raw = store.getSetting("model_catalog");
        const parsed = ModelCatalogEntrySchema.array().safeParse(raw);
        if (parsed.success && parsed.data.length > 0) {
          let catalog = [...parsed.data];
          if (!catalog.some((m) => m.provider === "openai-codex")) {
            catalog = [...DEFAULT_MODEL_CATALOG.filter((m) => m.provider === "openai-codex"), ...catalog];
          }
          if (!catalog.some((m) => m.provider === "claude-code")) {
            catalog = [...DEFAULT_MODEL_CATALOG.filter((m) => m.provider === "claude-code"), ...catalog];
          }
          return catalog;
        }
      } finally {
        conn.close();
      }
    } catch {
      // Fall back to default catalog if DB is unreadable
    }
  }
  return [...DEFAULT_MODEL_CATALOG];
}

const filters = process.argv
  .slice(2)
  .map((arg) => arg.trim().toLowerCase())
  .filter(Boolean);
const allCatalog = loadCatalog();
const targetCatalog =
  filters.length > 0
    ? allCatalog.filter((entry) =>
        filters.some(
          (f) =>
            entry.id.toLowerCase().includes(f) ||
            entry.provider.toLowerCase().includes(f) ||
            entry.label.toLowerCase().includes(f),
        ),
      )
    : allCatalog;

if (targetCatalog.length === 0) {
  console.error(`Не найдено моделей по фильтру: ${filters.join(", ")}`);
  process.exit(1);
}

console.log(`${ANSI.bold}Провайдеры:${ANSI.reset}`);
for (const p of getProviderStatuses(process.env)) {
  const icon = p.configured ? `${ANSI.green}✓${ANSI.reset}` : `${ANSI.dim}○${ANSI.reset}`;
  const info =
    p.provider === "claude-code"
      ? p.configured
        ? `OAuth (${p.accountLabel ?? "подключён"})`
        : p.baseUrl
          ? `CLI найден (${p.baseUrl}), нужен вход`
          : "CLI не найден"
      : p.provider === "openai-codex"
        ? p.configured
          ? `OAuth (${p.accountLabel ?? "подключён"})`
          : "нужен вход (ChatGPT OAuth)"
        : p.configured
          ? (p.maskedKey ?? p.baseUrl ?? "настроен")
          : "не задан в .env";
  console.log(`  ${icon} ${p.provider.padEnd(18)} ${ANSI.dim}${info}${ANSI.reset}`);
}

console.log(
  `\n${ANSI.bold}Проверка моделей (${targetCatalog.length} шт.)${filters.length > 0 ? ` [фильтр: ${filters.join(", ")}]` : ""}...${ANSI.reset}\n`,
);

const results = await probeCatalogModels(targetCatalog, process.env);

const maxIdLen = Math.max(...results.map((r) => r.modelId.length), 24);
for (const r of results) {
  const isWarn = r.status === "high_demand" || r.status === "rate_limit" || r.status === "network";
  const badge = r.ok
    ? `${ANSI.green}✓ OK${ANSI.reset}`
    : r.status === "not_configured"
      ? `${ANSI.dim}○ ПРОПУСК${ANSI.reset}`
      : isWarn
        ? `${ANSI.yellow}⚠ ${r.title}${ANSI.reset}`
        : `${ANSI.red}✕ ${r.title}${ANSI.reset}`;

  const http =
    !r.ok && r.httpStatus
      ? `${ANSI.dim}[HTTP ${r.httpStatus}${r.errorCode && r.errorCode !== String(r.httpStatus) ? ` · ${r.errorCode}` : ""}]${ANSI.reset} `
      : "";
  const ms = r.latencyMs > 0 ? `${ANSI.dim}(${r.latencyMs}ms)${ANSI.reset}` : "";
  console.log(`  ${ANSI.cyan}${r.modelId.padEnd(maxIdLen)}${ANSI.reset}  ${badge} ${http}${ms}`);
  if (!r.ok && r.detail) {
    console.log(`  ${" ".repeat(maxIdLen)}  ${ANSI.dim}↳ ${r.detail}${ANSI.reset}`);
  }
}

const okCount = results.filter((r) => r.ok).length;
const failCount = results.filter((r) => !r.ok && r.status !== "not_configured").length;
const skipCount = results.filter((r) => r.status === "not_configured").length;

console.log(
  `\n${ANSI.bold}Итого:${ANSI.reset} ${ANSI.green}${okCount} работают${ANSI.reset}, ${failCount > 0 ? ANSI.red : ANSI.dim}${failCount} с ошибкой${ANSI.reset}${skipCount > 0 ? `, ${ANSI.dim}${skipCount} пропущено${ANSI.reset}` : ""}`,
);

if (okCount === 0 && failCount > 0) {
  process.exit(1);
}
