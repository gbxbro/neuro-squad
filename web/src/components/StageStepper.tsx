import {
  CheckCircle2,
  Clock,
  Coins,
  GitBranch,
  Square,
  ThumbsDown,
  ThumbsUp,
  Wrench,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ModeConfig, StageName } from '../../../core/modes';
import type {
  OutcomeRating,
  RunRecord,
  StageRunRecord,
  SummaryEvent,
} from '../../../core/types';
import { formatDuration, formatUsd, STAGE_LABELS } from '../api/client';

export interface StageStepperProps {
  run: RunRecord;
  mode?: ModeConfig;
  stageRuns: StageRunRecord[];
  liveSummary?: SummaryEvent;
  onStop: () => Promise<void>;
  onComplete: (rating?: OutcomeRating) => Promise<void>;
  busyAction: string | null;
}

export function StageStepper({
  run,
  mode,
  stageRuns,
  liveSummary,
  onStop,
  onComplete,
  busyAction,
}: StageStepperProps) {
  const [now, setNow] = useState(Date.now());
  const [showCompleteMenu, setShowCompleteMenu] = useState(false);

  const effectiveStatus = liveSummary?.status ?? run.status;
  const effectiveStage = liveSummary ? liveSummary.currentStage : run.currentStage;
  const isRunning = effectiveStatus === 'running';
  const isStoppable = effectiveStatus === 'running' || effectiveStatus === 'waiting_hitl';
  const isCompletable = effectiveStatus !== 'done';

  useEffect(() => {
    if (!isRunning) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [isRunning]);

  const elapsedMs = isRunning
    ? Math.max(0, now - run.startedAt)
    : run.totalMs || (run.finishedAt ? Math.max(0, run.finishedAt - run.startedAt) : 0);

  const totalInputTokens = stageRuns.reduce((sum, sr) => sum + sr.inputTokens, 0);
  const totalOutputTokens = stageRuns.reduce((sum, sr) => sum + sr.outputTokens, 0);

  const stages: readonly StageName[] = mode?.stages ?? [];
  const activeStageIndex = effectiveStage ? stages.indexOf(effectiveStage) : -1;

  // Attempt counter for current or latest retried stage (e.g. Gate 2/3 or Reviewer 2/2)
  const latestAttemptStage =
    effectiveStage && effectiveStage !== 'hitl'
      ? stageRuns.filter((s) => s.stage === effectiveStage).at(-1)
      : stageRuns.at(-1);
  const maxAttemptsHint =
    latestAttemptStage?.stage === 'gate' || latestAttemptStage?.stage === 'coder'
      ? 3
      : latestAttemptStage?.stage === 'reviewer'
        ? 2
        : null;

  const getStepState = (stage: StageName, idx: number): string => {
    if (effectiveStatus === 'done' || effectiveStatus === 'ready') return 'completed';
    if (effectiveStage === stage) {
      if (effectiveStatus === 'waiting_hitl') return 'waiting';
      if (effectiveStatus === 'failed') return 'failed';
      return 'active';
    }
    const matchingRuns = stageRuns.filter((s) => s.stage === stage);
    if (matchingRuns.some((s) => s.passed === true)) return 'completed';
    if (activeStageIndex !== -1 && idx < activeStageIndex) return 'completed';
    if (effectiveStatus === 'failed' && matchingRuns.some((s) => s.passed === false)) {
      return 'failed';
    }
    return '';
  };

  return (
    <header className="stepper-header">
      <div className="stepper-top">
        <div className="run-headline">
          <div className="run-headline-row">
            <h1>{run.taskKey}</h1>
            {mode && (
              <span
                className={`badge ${mode.badge === 'read-only' ? 'badge-readonly' : 'badge-writes'}`}
              >
                {mode.name} · {mode.badge === 'read-only' ? 'Read-Only' : 'Writes Code'}
              </span>
            )}
            {latestAttemptStage && maxAttemptsHint && latestAttemptStage.attempt > 1 && (
              <span className="badge badge-hitl">
                Попытка {latestAttemptStage.attempt}/{maxAttemptsHint}
              </span>
            )}
          </div>

          <div className="run-subline">
            <span className="mono">{run.repoPath}</span>
            {run.branchName && (
              <span className="mono" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <GitBranch size={12} />
                {run.branchName}
              </span>
            )}
          </div>
        </div>

        <div className="stepper-controls">
          <span className="metric-chip" title="Затраченное время">
            <Clock size={13} />
            <span className="mono">{formatDuration(elapsedMs)}</span>
          </span>

          <span
            className="metric-chip"
            title={`Токены: ${totalInputTokens.toLocaleString()} in / ${totalOutputTokens.toLocaleString()} out`}
          >
            <Coins size={13} />
            <span className="mono">
              {formatUsd(run.totalCostUsd)} · {(totalInputTokens + totalOutputTokens).toLocaleString()} tok
            </span>
          </span>

          {isStoppable && (
            <button
              type="button"
              className="btn btn-danger btn-sm"
              disabled={busyAction !== null}
              onClick={onStop}
            >
              <Square size={12} />
              {busyAction === 'stop' ? 'Остановка...' : 'Стоп'}
            </button>
          )}

          {isCompletable && (
            <button
              type="button"
              className="btn btn-success btn-sm"
              disabled={busyAction !== null}
              onClick={() => setShowCompleteMenu((v) => !v)}
            >
              <CheckCircle2 size={13} />
              {busyAction === 'complete' ? 'Очистка...' : 'Готово'}
            </button>
          )}

          {showCompleteMenu && (
            <div className="complete-popover">
              <div className="complete-popover-title">
                Оцените результат (worktree и временные логи будут очищены):
              </div>
              <button
                type="button"
                className="btn btn-success btn-sm"
                onClick={() => {
                  setShowCompleteMenu(false);
                  void onComplete('accepted_as_is');
                }}
              >
                <ThumbsUp size={13} />
                Принято как есть
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setShowCompleteMenu(false);
                  void onComplete('edited');
                }}
              >
                <Wrench size={13} />
                Принято с правками
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => {
                  setShowCompleteMenu(false);
                  void onComplete('rejected');
                }}
              >
                <ThumbsDown size={13} />
                Отклонено
              </button>
              <button
                type="button"
                className="btn btn-sm"
                style={{ color: 'var(--text-muted)' }}
                onClick={() => {
                  setShowCompleteMenu(false);
                  void onComplete(undefined);
                }}
              >
                Закрыть без оценки
              </button>
            </div>
          )}
        </div>
      </div>

      {stages.length > 0 && (
        <div className="stepper-track" aria-label="Этапы выполнения">
          {stages.map((stage, idx) => {
            const state = getStepState(stage, idx);
            const pulsing = state === 'active' || state === 'waiting';
            return (
              <div key={stage} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <div className={`step-node ${state}`}>
                  <span className={`pulse-dot ${pulsing ? 'pulsing' : ''}`} />
                  <span>{STAGE_LABELS[stage]}</span>
                </div>
                {idx < stages.length - 1 && <span className="step-arrow">→</span>}
              </div>
            );
          })}
        </div>
      )}
    </header>
  );
}
