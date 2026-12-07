import type { OutcomeRating, ReasoningEffort, RunStatus, StageName } from "../api/contracts";

export const EFFORT_OPTIONS: readonly { id: ReasoningEffort; label: string }[] = [
  { id: "low", label: "Low" },
  { id: "medium", label: "Medium" },
  { id: "high", label: "High" },
  { id: "max", label: "Max" },
];

export const STAGE_LABELS: Record<StageName, string> = {
  scout: "Разведка",
  researcher: "Исследование",
  planner: "Планирование",
  hitl: "Ждёт апрува",
  coder: "Разработка",
  gate: "Тестирование",
  reviewer: "Ревью",
};

export const STATUS_LABELS: Record<RunStatus, string> = {
  running: "Выполняется",
  waiting_hitl: "Ждёт апрува",
  ready: "Готово к проверке",
  done: "Готово",
  failed: "Ошибка",
  stopped: "Остановлено",
};

export const OUTCOME_LABELS: Record<OutcomeRating, string> = {
  accepted_as_is: "Принято как есть",
  edited: "С правками",
  rejected: "Отклонено",
};

export function formatDuration(ms: number): string {
  const safe = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins === 0) return `${secs}с`;
  return `${mins}м ${secs.toString().padStart(2, "0")}с`;
}

export function formatUsd(cost: number): string {
  if (cost === 0) return "$0.00";
  if (cost < 0.01) return `$${cost.toFixed(4)}`;
  return `$${cost.toFixed(3)}`;
}

export function getRunStageBadgeText(status: RunStatus, currentStage: StageName | null): string {
  if (status === "waiting_hitl") return "Ждёт апрува";
  if (status === "running" && currentStage) return STAGE_LABELS[currentStage];
  return STATUS_LABELS[status];
}
