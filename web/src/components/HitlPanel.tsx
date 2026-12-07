import { Check, MessageSquare, RotateCcw, ShieldAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Plan } from '../../../core/types';
import type { ApproveRunPayload } from '../api/client';

export interface HitlPanelProps {
  plan: Plan;
  busy: boolean;
  onSubmit: (payload: ApproveRunPayload) => Promise<void>;
}

export function HitlPanel({ plan, busy, onSubmit }: HitlPanelProps) {
  const [planJsonText, setPlanJsonText] = useState(() => JSON.stringify(plan, null, 2));
  const [feedback, setFeedback] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [parseError, setParseError] = useState<string | null>(null);

  useEffect(() => {
    setPlanJsonText(JSON.stringify(plan, null, 2));
    setFeedback('');
    setAnswers({});
    setParseError(null);
  }, [plan]);

  if (plan.status === 'needs_clarification') {
    const handleSendAnswers = async () => {
      await onSubmit({
        action: 'revise',
        answers,
        feedback: feedback.trim() || undefined,
      });
    };

    return (
      <div className="hitl-panel">
        <div className="hitl-header">
          <div className="hitl-title">
            <MessageSquare size={16} />
            Планировщику нужны уточнения
          </div>
        </div>

        <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{plan.summary}</div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {plan.questions.map((q, idx) => (
            <div
              key={q.id}
              style={{
                padding: 10,
                borderRadius: 'var(--radius-sm)',
                border: '1px solid var(--border)',
                background: 'var(--bg-surface)',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <strong style={{ fontSize: 13 }}>
                {idx + 1}. {q.question}
              </strong>
              {q.context && (
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{q.context}</span>
              )}
              {q.options && q.options.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {q.options.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      className={`btn btn-sm ${answers[q.id] === opt ? 'btn-primary' : ''}`}
                      onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              )}
              <input
                className="input"
                placeholder="Ваш ответ..."
                value={answers[q.id] ?? ''}
                onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
              />
            </div>
          ))}
        </div>

        <textarea
          className="textarea"
          placeholder="Дополнительный комментарий (необязательно)..."
          value={feedback}
          onChange={(e) => setFeedback(e.target.value)}
        />

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() => void handleSendAnswers()}
          >
            <RotateCcw size={14} />
            {busy ? 'Отправка...' : 'Отправить ответы планировщику'}
          </button>
        </div>
      </div>
    );
  }

  const handleApprove = async () => {
    setParseError(null);
    let parsed: Plan;
    try {
      parsed = JSON.parse(planJsonText) as Plan;
    } catch (err) {
      setParseError(err instanceof Error ? `Ошибка JSON: ${err.message}` : 'Некорректный JSON');
      return;
    }

    await onSubmit({
      action: 'approve',
      plan: parsed,
    });
  };

  const handleRevise = async () => {
    if (!feedback.trim()) {
      setParseError('Введите комментарий, что нужно изменить в плане.');
      return;
    }
    setParseError(null);
    await onSubmit({
      action: 'revise',
      feedback: feedback.trim(),
    });
  };

  return (
    <div className="hitl-panel">
      <div className="hitl-header">
        <div className="hitl-title">
          <ShieldAlert size={16} />
          HITL: Утвердите или отредактируйте plan.json
        </div>
      </div>

      {parseError && <div className="error-banner">{parseError}</div>}

      <div style={{ fontSize: 13, color: 'var(--text-primary)' }}>{plan.summary}</div>

      <div className="field-group">
        <label className="field-label" htmlFor="hitl-plan-editor">
          Редактируемый plan.json ({plan.steps.length} шагов)
        </label>
        <textarea
          id="hitl-plan-editor"
          className="textarea mono"
          style={{ minHeight: 220 }}
          value={planJsonText}
          onChange={(e) => setPlanJsonText(e.target.value)}
        />
      </div>

      <div className="field-group">
        <label className="field-label" htmlFor="hitl-feedback">
          Комментарий для переделки (если план нужно пересмотреть)
        </label>
        <textarea
          id="hitl-feedback"
          className="textarea"
          style={{ minHeight: 64 }}
          placeholder="Например: добавь обработку пустого списка и покрой это юнит-тестом..."
          value={feedback}
          onChange={(e) => setFeedback(e.target.value)}
        />
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() => void handleRevise()}
        >
          <RotateCcw size={14} />
          Переделать с комментарием
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy}
          onClick={() => void handleApprove()}
        >
          <Check size={14} />
          {busy ? 'Запуск...' : 'Утвердить'}
        </button>
      </div>
    </div>
  );
}
