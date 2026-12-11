import type { ReasoningEffort, RunStreamEvent, StageName } from "../../shared/api/contracts";

export type ToolFeedItem = {
  kind: "tool";
  key: string;
  stage: StageName;
  toolName: string;
  args: unknown;
  result?: unknown;
  ok?: boolean;
  callId?: string;
  ts: string;
};

export type StreamFeedItem =
  | {
      kind: "stage_start";
      key: string;
      stage: StageName;
      attempt: number;
      modelId?: string;
      effort?: ReasoningEffort;
      ts: string;
    }
  | {
      kind: "stage_end";
      key: string;
      stage: StageName;
      attempt: number;
      passed: boolean;
      durationMs: number;
      costUsd?: number;
      ts: string;
    }
  | { kind: "status"; key: string; stage: StageName; message: string; ts: string }
  | { kind: "user_message"; key: string; stage: StageName; text: string; ts: string }
  | { kind: "text"; key: string; stage: StageName; text: string; ts: string }
  | { kind: "reasoning"; key: string; stage: StageName; text: string; ts: string }
  | ToolFeedItem
  | {
      kind: "tool_batch";
      key: string;
      stage: StageName;
      tools: ToolFeedItem[];
      ts: string;
    }
  | {
      kind: "gate";
      key: string;
      command: string;
      chunks: Array<{ stream: "stdout" | "stderr"; chunk: string }>;
      ts: string;
    }
  | { kind: "error"; key: string; stage?: StageName; message: string; ts: string };

const READ_ONLY_TOOLS = new Set(["Read", "readFile", "Glob", "listFiles", "Grep", "searchCode"]);

export const TOOL_LABELS: Record<string, string> = {
  Read: "Чтение",
  readFile: "Чтение",
  Glob: "Файлы",
  listFiles: "Файлы",
  Grep: "Поиск",
  searchCode: "Поиск",
  Edit: "Правка",
  Write: "Запись",
  writeFile: "Запись",
  Bash: "Команда",
  runCommand: "Команда",
  loadSkill: "Скилл",
  Skill: "Скилл",
};

export function isSkillToolName(toolName: string): boolean {
  return toolName === "loadSkill" || toolName === "Skill";
}

export function extractSkillName(args: unknown, result?: unknown): string {
  if (args && typeof args === "object") {
    const a = args as Record<string, unknown>;
    for (const key of ["id", "skillId", "skill", "name"] as const) {
      const val = a[key];
      if (typeof val === "string" && val.trim()) {
        return val.trim();
      }
    }
  }
  if (result && typeof result === "object") {
    const r = result as Record<string, unknown>;
    for (const key of ["id", "skillId", "skill", "name"] as const) {
      const val = r[key];
      if (typeof val === "string" && val.trim()) {
        return val.trim();
      }
    }
  }
  return "";
}

export function getEventStage(ev: RunStreamEvent): StageName | null {
  if (ev.type === "hitl_waiting") return ev.stage ?? "hitl";
  if ("stage" in ev && ev.stage) return ev.stage;
  if (ev.type === "gate_output") return "gate";
  return null;
}

function isTransientStatusMessage(message: string): boolean {
  return /^(Шаг \d+|Готовит вызов |Подключение к |Подключено к |Запуск Claude Code)/i.test(message.trim());
}

export function shortenPath(rawPath: string, repoPath?: string): string {
  const cleaned = rawPath.trim();
  if (!cleaned) return "";
  if (repoPath) {
    const normRepo = repoPath.replace(/\/+$/, "");
    if (cleaned === normRepo) return ".";
    if (cleaned.startsWith(`${normRepo}/`)) {
      return cleaned.slice(normRepo.length + 1);
    }
  }
  if (cleaned.startsWith("/") && cleaned.length > 55) {
    const parts = cleaned.split("/").filter(Boolean);
    if (parts.length > 3) {
      return `.../${parts.slice(-3).join("/")}`;
    }
  }
  return cleaned;
}

export function summarizeToolArgs(toolName: string, args: unknown, repoPath?: string): string {
  if (!args || typeof args !== "object") return "";
  const a = args as Record<string, unknown>;

  if (toolName === "readFile" || toolName === "Read") {
    const rawPath = typeof a.path === "string" ? a.path : typeof a.file_path === "string" ? a.file_path : "";
    const p = shortenPath(rawPath, repoPath);
    const range =
      typeof a.startLine === "number" || typeof a.endLine === "number"
        ? `:${a.startLine ?? 1}-${a.endLine ?? ""}`
        : typeof a.offset === "number"
          ? `:${a.offset}${typeof a.limit === "number" ? `+${a.limit}` : ""}`
          : "";
    return p ? `${p}${range}` : "";
  }
  if (toolName === "writeFile" || toolName === "Write" || toolName === "Edit") {
    const rawPath = typeof a.path === "string" ? a.path : typeof a.file_path === "string" ? a.file_path : "";
    return shortenPath(rawPath, repoPath);
  }
  if (toolName === "listFiles") {
    return typeof a.dir === "string" && a.dir ? shortenPath(a.dir, repoPath) : ".";
  }
  if (toolName === "Glob") {
    const pat = typeof a.pattern === "string" ? a.pattern : "";
    const p = typeof a.path === "string" && a.path ? ` в ${shortenPath(a.path, repoPath)}` : "";
    return `${pat}${p}`.trim();
  }
  if (toolName === "searchCode" || toolName === "Grep") {
    const q = typeof a.query === "string" ? `"${a.query}"` : typeof a.pattern === "string" ? `"${a.pattern}"` : "";
    const rawDir = typeof a.dir === "string" && a.dir ? a.dir : typeof a.path === "string" && a.path ? a.path : "";
    const dir = rawDir ? ` в ${shortenPath(rawDir, repoPath)}` : "";
    return `${q}${dir}`.trim();
  }
  if (toolName === "runCommand" || toolName === "Bash") {
    return typeof a.command === "string" ? a.command : "";
  }
  if (isSkillToolName(toolName)) {
    return extractSkillName(args);
  }

  const firstVal = Object.values(a).find((v) => typeof v === "string");
  return typeof firstVal === "string" ? shortenPath(firstVal, repoPath).slice(0, 60) : "";
}

export function summarizeToolResult(toolName: string, result: unknown): string {
  if (!result || typeof result !== "object") return "";
  const r = result as Record<string, unknown>;
  if (r.ok === false && typeof r.error === "string") {
    return r.error.slice(0, 70);
  }
  if (isSkillToolName(toolName)) {
    if (r.source === "repo") return "repo";
    return "";
  }
  if (toolName === "listFiles" && Array.isArray(r.files)) {
    return `${r.files.length} файл.`;
  }
  if (toolName === "searchCode" && Array.isArray(r.matches)) {
    return `${r.matches.length} совп.`;
  }
  if (toolName === "readFile" && typeof r.totalLines === "number") {
    return `${r.totalLines} стр.`;
  }
  if (toolName === "writeFile" && typeof r.bytesWritten === "number") {
    return `${r.bytesWritten} B`;
  }
  if (toolName === "runCommand" && typeof r.exitCode === "number") {
    return `exit ${r.exitCode}`;
  }
  if (typeof r.output === "string" && r.output.trim()) {
    const lines = r.output.trim().split("\n").length;
    return lines > 1 ? `${lines} стр.` : r.output.trim().slice(0, 48);
  }
  return "";
}

export function formatReadableErrorMessage(message: string): string {
  const trimmed = message.trim();
  if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
    try {
      const parsed = JSON.parse(trimmed) as Array<{ path?: Array<string | number>; message?: string }>;
      if (Array.isArray(parsed) && parsed.length > 0 && typeof parsed[0]?.message === "string") {
        const issues = parsed
          .map((issue) => {
            const field = Array.isArray(issue.path) && issue.path.length > 0 ? issue.path.join(".") : "schema";
            return `${field}: ${issue.message}`;
          })
          .join("; ");
        return `Ошибка валидации ответа модели: ${issues}`;
      }
    } catch {
      // keep original
    }
  }
  return trimmed;
}

export function groupStreamEvents(events: RunStreamEvent[]): StreamFeedItem[] {
  const rawItems: StreamFeedItem[] = [];
  const toolByCallId = new Map<string, ToolFeedItem>();

  events.forEach((ev, idx) => {
    const key = `${ev.type}-${idx}`;

    if (ev.type === "stage_start") {
      rawItems.push({
        kind: "stage_start",
        key,
        stage: ev.stage,
        attempt: ev.attempt,
        modelId: ev.modelId,
        effort: ev.effort,
        ts: ev.ts,
      });
      return;
    }

    if (ev.type === "stage_end") {
      rawItems.push({
        kind: "stage_end",
        key,
        stage: ev.stage,
        attempt: ev.attempt,
        passed: ev.passed,
        durationMs: ev.durationMs,
        costUsd: ev.costUsd,
        ts: ev.ts,
      });
      return;
    }

    if (ev.type === "status") {
      if (isTransientStatusMessage(ev.message)) return;
      rawItems.push({
        kind: "status",
        key,
        stage: ev.stage,
        message: ev.message,
        ts: ev.ts,
      });
      return;
    }

    if (ev.type === "user_message") {
      rawItems.push({
        kind: "user_message",
        key,
        stage: ev.stage,
        text: ev.text,
        ts: ev.ts,
      });
      return;
    }

    if (ev.type === "text_delta") {
      const last = rawItems.at(-1);
      if (last && last.kind === "text" && last.stage === ev.stage) {
        last.text += ev.text;
        last.ts = ev.ts;
      } else {
        rawItems.push({ kind: "text", key, stage: ev.stage, text: ev.text, ts: ev.ts });
      }
      return;
    }

    if (ev.type === "reasoning_delta") {
      const last = rawItems.at(-1);
      if (last && last.kind === "reasoning" && last.stage === ev.stage) {
        last.text += ev.text;
        last.ts = ev.ts;
      } else {
        rawItems.push({ kind: "reasoning", key, stage: ev.stage, text: ev.text, ts: ev.ts });
      }
      return;
    }

    if (ev.type === "tool_call") {
      const card: ToolFeedItem = {
        kind: "tool",
        key,
        stage: ev.stage,
        toolName: ev.toolName,
        args: ev.args,
        callId: ev.callId,
        ts: ev.ts,
      };
      rawItems.push(card);
      if (ev.callId) {
        toolByCallId.set(ev.callId, card);
      }
      return;
    }

    if (ev.type === "tool_result") {
      const existing = ev.callId ? toolByCallId.get(ev.callId) : undefined;
      if (existing) {
        existing.result = ev.result;
        existing.ok = ev.ok;
      } else {
        const match = [...rawItems]
          .reverse()
          .find(
            (item): item is ToolFeedItem =>
              item.kind === "tool" && item.toolName === ev.toolName && item.result === undefined,
          );
        if (match) {
          match.result = ev.result;
          match.ok = ev.ok;
        }
      }
      return;
    }

    if (ev.type === "gate_output") {
      const last = rawItems.at(-1);
      if (last && last.kind === "gate" && last.command === ev.command) {
        last.chunks.push({ stream: ev.stream, chunk: ev.chunk });
        last.ts = ev.ts;
      } else {
        rawItems.push({
          kind: "gate",
          key,
          command: ev.command,
          chunks: [{ stream: ev.stream, chunk: ev.chunk }],
          ts: ev.ts,
        });
      }
      return;
    }

    if (ev.type === "error") {
      rawItems.push({
        kind: "error",
        key,
        stage: ev.stage,
        message: formatReadableErrorMessage(ev.message),
        ts: ev.ts,
      });
    }
  });

  const collapsed: StreamFeedItem[] = [];
  let readRun: ToolFeedItem[] = [];

  const flushReadRun = () => {
    if (readRun.length >= 3) {
      const first = readRun[0]!;
      const last = readRun.at(-1)!;
      collapsed.push({
        kind: "tool_batch",
        key: `batch-${first.key}-${readRun.length}`,
        stage: first.stage,
        tools: readRun,
        ts: last.ts,
      });
    } else {
      for (const t of readRun) collapsed.push(t);
    }
    readRun = [];
  };

  for (const item of rawItems) {
    const isCompletedReadOnly =
      item.kind === "tool" && item.result !== undefined && item.ok !== false && READ_ONLY_TOOLS.has(item.toolName);

    if (isCompletedReadOnly) {
      if (readRun.length > 0 && readRun[0]!.stage !== item.stage) {
        flushReadRun();
      }
      readRun.push(item);
    } else {
      flushReadRun();
      collapsed.push(item);
    }
  }
  flushReadRun();

  return collapsed;
}
