import { Settings } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ProviderStatus } from '../../../core/types';
import { api } from '../api/client';

export function SettingsPage() {
  const [providers, setProviders] = useState<ProviderStatus[]>([]);

  useEffect(() => {
    api
      .getProviderStatuses()
      .then((res) => setProviders(res.providers))
      .catch(() => {});
  }, []);

  return (
    <div className="placeholder-page">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <Settings size={20} color="#818cf8" />
        <h1 style={{ margin: 0, fontSize: 20 }}>Настройки</h1>
      </div>
      <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
        Редактор каталога моделей, пресетов, локальных репо, лимитов и `.md` инструкций будет
        добавлен на Этапе 5. Статус провайдеров из `.env`:
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10 }}>
        {providers.map((p) => (
          <div
            key={p.provider}
            className="stream-card"
            style={{
              padding: 12,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div>
              <strong className="mono">{p.provider}</strong>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {p.maskedKey ?? p.baseUrl ?? 'Не задано в .env'}
              </div>
            </div>
            <span className={`badge ${p.configured ? 'badge-ready' : 'badge-stopped'}`}>
              {p.configured ? 'Настроен' : 'Нет ключа'}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
