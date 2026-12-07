import { BarChart3 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AnalyticsSummary } from '../../../core/types';
import { api, formatUsd } from '../api/client';

export function AnalyticsPage() {
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);

  useEffect(() => {
    api
      .getAnalytics()
      .then(setSummary)
      .catch(() => {});
  }, []);

  return (
    <div className="placeholder-page">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <BarChart3 size={20} color="#818cf8" />
        <h1 style={{ margin: 0, fontSize: 20 }}>Аналитика</h1>
      </div>
      <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
        Полноценные графики (First-Pass Rate, среднее время по этапам, стоимость vs оценка) будут
        собраны на Этапе 5. Текущая сводка из SQLite:
      </p>

      {summary && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
          <div className="stream-card" style={{ padding: 14 }}>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Всего прогонов</div>
            <div style={{ fontSize: 24, fontWeight: 700 }}>{summary.totalRuns}</div>
          </div>
          <div className="stream-card" style={{ padding: 14 }}>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Завершено</div>
            <div style={{ fontSize: 24, fontWeight: 700 }}>{summary.completedRuns}</div>
          </div>
          <div className="stream-card" style={{ padding: 14 }}>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Суммарный расход</div>
            <div style={{ fontSize: 24, fontWeight: 700 }} className="mono">
              {formatUsd(summary.totalCostUsd)}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
