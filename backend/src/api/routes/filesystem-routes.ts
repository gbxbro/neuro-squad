import { existsSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { Hono } from "hono";

export function createFilesystemRoutes(): Hono {
  const app = new Hono();

  const IGNORED_INDEX_DIRS = new Set([
    ".git",
    "node_modules",
    "dist",
    "build",
    ".next",
    ".nuxt",
    ".turbo",
    ".cache",
    "coverage",
    ".runs",
    ".venv",
    "__pycache__",
  ]);

  interface RepoFileItem {
    path: string;
    type: "file" | "dir";
  }

  const repoFileCache = new Map<string, { ts: number; items: RepoFileItem[] }>();
  const REPO_FILE_CACHE_TTL_MS = 15_000;
  const MAX_INDEXED_REPO_ITEMS = 4_000;

  function getIndexedRepoItems(repoPath: string): RepoFileItem[] {
    const abs = resolve(repoPath);
    const cached = repoFileCache.get(abs);
    if (cached && Date.now() - cached.ts < REPO_FILE_CACHE_TTL_MS) {
      return cached.items;
    }

    const items: RepoFileItem[] = [];
    const queue: string[] = [""];

    while (queue.length > 0 && items.length < MAX_INDEXED_REPO_ITEMS) {
      const relDir = queue.shift()!;
      const fullDir = relDir ? join(abs, relDir) : abs;
      let entries;
      try {
        entries = readdirSync(fullDir, { withFileTypes: true });
      } catch {
        continue;
      }

      entries.sort((a, b) => {
        if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
        return a.name.localeCompare(b.name);
      });

      for (const entry of entries) {
        if (items.length >= MAX_INDEXED_REPO_ITEMS) break;
        if (IGNORED_INDEX_DIRS.has(entry.name)) continue;
        if (entry.name.startsWith(".") && entry.name !== ".env.example" && entry.name !== ".agents") continue;

        const relPath = relDir ? `${relDir}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
          items.push({ path: relPath, type: "dir" });
          queue.push(relPath);
        } else if (entry.isFile()) {
          items.push({ path: relPath, type: "file" });
        }
      }
    }

    repoFileCache.set(abs, { ts: Date.now(), items });
    return items;
  }

  app.get("/api/repos/files", (c) => {
    const repoPath = c.req.query("repoPath")?.trim();
    const q = (c.req.query("q") ?? "").trim().toLowerCase();
    const limitParam = Number(c.req.query("limit") ?? 40);
    const limit = Number.isFinite(limitParam) ? Math.min(100, Math.max(1, limitParam)) : 40;

    if (!repoPath) {
      return c.json({ error: "Missing repoPath query parameter" }, 400);
    }

    const abs = resolve(repoPath);
    if (!existsSync(abs) || !statSync(abs).isDirectory()) {
      return c.json({ error: `Директория не найдена: ${repoPath}` }, 404);
    }

    const allItems = getIndexedRepoItems(abs);
    let matched: RepoFileItem[];

    if (!q) {
      // Show top-level directories and files first
      matched = allItems
        .slice()
        .sort((a, b) => {
          const depthA = a.path.split("/").length;
          const depthB = b.path.split("/").length;
          if (depthA !== depthB) return depthA - depthB;
          if (a.type !== b.type) return a.type === "dir" ? -1 : 1;
          return a.path.localeCompare(b.path);
        })
        .slice(0, limit);
    } else {
      const scored: Array<{ item: RepoFileItem; score: number }> = [];
      for (const item of allItems) {
        const lowerPath = item.path.toLowerCase();
        const lowerBase = basename(lowerPath);
        let score = 0;
        if (lowerBase === q) score = 100;
        else if (lowerBase.startsWith(q)) score = 80;
        else if (lowerPath.startsWith(q)) score = 70;
        else if (lowerBase.includes(q)) score = 50;
        else if (lowerPath.includes(q)) score = 30;
        else continue;

        if (item.type === "dir") score += 4;
        // Prefer shallower paths when scores tie
        score -= item.path.split("/").length * 0.5;
        scored.push({ item, score });
      }
      scored.sort((a, b) => b.score - a.score || a.item.path.localeCompare(b.item.path));
      matched = scored.slice(0, limit).map((s) => s.item);
    }

    return c.json({ repoPath: abs, items: matched });
  });

  app.get("/api/fs/browse", (c) => {
    const home = homedir();
    const rawPath = c.req.query("path")?.trim();
    const targetPath = rawPath ? resolve(rawPath.replace(/^~(?=$|\/)/, home)) : home;

    if (!existsSync(targetPath) || !statSync(targetPath).isDirectory()) {
      return c.json({ error: `Папка не найдена: ${targetPath}` }, 404);
    }

    const parent = dirname(targetPath);
    const parentPath = parent !== targetPath ? parent : null;

    const entries: Array<{ name: string; path: string; isGitRepo: boolean }> = [];
    try {
      const rawEntries = readdirSync(targetPath, { withFileTypes: true });
      for (const entry of rawEntries) {
        if (!entry.isDirectory()) continue;
        if (entry.name.startsWith(".")) continue;
        const full = join(targetPath, entry.name);
        entries.push({
          name: entry.name,
          path: full,
          isGitRepo: existsSync(join(full, ".git")),
        });
      }
    } catch {
      return c.json({ error: `Нет доступа к папке: ${targetPath}` }, 403);
    }

    entries.sort((a, b) => {
      if (a.isGitRepo !== b.isGitRepo) return a.isGitRepo ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

    const quickCandidates = [
      { name: "Desktop", path: join(home, "Desktop") },
      { name: "Projects", path: join(home, "Projects") },
      { name: "Documents", path: join(home, "Documents") },
      { name: "Home", path: home },
    ];
    const quickLinks = quickCandidates.filter((q) => existsSync(q.path));

    return c.json({
      currentPath: targetPath,
      currentName: basename(targetPath) || targetPath,
      isGitRepo: existsSync(join(targetPath, ".git")),
      parentPath,
      homePath: home,
      quickLinks,
      entries,
    });
  });

  app.post("/api/fs/pick-directory", async (c) => {
    if (process.platform !== "darwin") {
      return c.json({
        cancelled: true,
        unsupported: true,
        path: null,
        message: "Системный выбор папки поддерживается на macOS. Используйте встроенный «Обзор...».",
      });
    }

    const proc = Bun.spawn(
      [
        "osascript",
        "-e",
        'POSIX path of (choose folder with prompt "Выберите директорию проекта")',
      ],
      { stdout: "pipe", stderr: "pipe" },
    );

    const [stdoutText, stderrText, exitCode] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);

    if (exitCode !== 0) {
      // User clicked Cancel (-128) or dialog closed
      const isCancel = stderrText.includes("-128") || stderrText.toLowerCase().includes("cancel");
      return c.json({
        cancelled: true,
        path: null,
        message: isCancel ? "Выбор отменён" : stderrText.trim() || "Не удалось открыть диалог выбора папки",
      });
    }

    const picked = stdoutText.trim().replace(/\/+$/, "") || "/";
    return c.json({
      cancelled: false,
      path: picked,
      name: basename(picked) || picked,
      isGitRepo: existsSync(join(picked, ".git")),
    });
  });

  return app;
}
