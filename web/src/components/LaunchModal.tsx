import { ChevronDown, ChevronRight, Play, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AgentRole, ModeConfig, ModeId } from '../../../core/modes';
import type { PresetName, RoleModelMap } from '../../../core/types';
import {
  api,
  type CreateRunPayload,
  type InstructionsListResponse,
  type SettingsResponse,
} from '../api/client';

const ALL_ROLES: readonly { id: AgentRole; label: string }[] = [
  { id: 'scout', label: 'Scout (Разведка)' },
  { id: 'researcher', label: 'Researcher (Исследование)' },
  { id: 'planner', label: 'Planner (Планирование)' },
  { id: 'coder', label: 'Coder (Разработка)' },
  { id: 'reviewer', label: 'Reviewer (Ревью)' },
];

export interface LaunchModalProps {
  open: boolean;
  modes: ModeConfig[];
  onClose: () => void;
  onLaunched: (runId: string) => void;
}

export function LaunchModal({ open, modes, onClose, onLaunched }: LaunchModalProps) {
  const [settings, setSettings] = useState<SettingsResponse | null>(null);
  const [instructions, setInstructions] = useState<InstructionsListResponse | null>(null);

  const [selectedRepo, setSelectedRepo] = useState<string>('');
  const [customRepoPath, setCustomRepoPath] = useState<string>('');
  const [taskKey, setTaskKey] = useState<string>('');
  const [mode, setMode] = useState<ModeId>('feature');
  const [prompt, setPrompt] = useState<string>('');
  const [presetId, setPresetId] = useState<PresetName>('balanced');
  const [showOverrides, setShowOverrides] = useState(false);
  const [modelOverrides, setModelOverrides] = useState<RoleModelMap>({});
  const [selectedSkills, setSelectedSkills] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);

    Promise.all([api.getSettings(), api.getInstructions()])
      .then(([s, inst]) => {
        setSettings(s);
        setInstructions(inst);
        if (s.repos.length > 0 && !selectedRepo && !customRepoPath) {
          setSelectedRepo(s.repos[0]!.path);
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Не удалось загрузить настройки');
      });
  }, [open]);

  if (!open) return null;

  const effectiveRepoPath =
    selectedRepo === '__custom__' || !selectedRepo ? customRepoPath.trim() : selectedRepo;

  const toggleSkill = (id: string) => {
    setSelectedSkills((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!effectiveRepoPath) {
      setError('Укажите локальный путь к репозиторию.');
      return;
    }
    if (!taskKey.trim()) {
      setError('Укажите ключ задачи (например, FRONT-412).');
      return;
    }
    if (!prompt.trim()) {
      setError('Опишите задачу в поле промпта.');
      return;
    }

    const cleanedOverrides: RoleModelMap = {};
    for (const [role, modelId] of Object.entries(modelOverrides)) {
      if (modelId && modelId.trim()) {
        cleanedOverrides[role as AgentRole] = modelId.trim();
      }
    }

    const payload: CreateRunPayload = {
      taskKey: taskKey.trim(),
      mode,
      prompt: prompt.trim(),
      repoPath: effectiveRepoPath,
      presetId,
      modelOverrides: Object.keys(cleanedOverrides).length > 0 ? cleanedOverrides : undefined,
      extraPinnedSkills: selectedSkills.length > 0 ? selectedSkills : undefined,
    };

    setSubmitting(true);
    try {
      const { run } = await api.createRun(payload);
      setTaskKey('');
      setPrompt('');
      setModelOverrides({});
      setSelectedSkills([]);
      onLaunched(run.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка запуска задачи');
    } finally {
      setSubmitting(false);
    }
  };

  const repos = settings?.repos ?? [];
  const presets = settings?.model_presets ?? [];
  const catalog = settings?.model_catalog ?? [];
  const skills = instructions?.skills ?? [];

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Запуск новой задачи">
      <form className="modal-card" onSubmit={handleSubmit}>
        <div className="modal-header">
          <h2>Новая задача</h2>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Закрыть">
            <X size={14} />
          </button>
        </div>

        <div className="modal-body">
          {error && <div className="error-banner">{error}</div>}

          <div className="form-grid-2">
            <div className="field-group">
              <label className="field-label" htmlFor="launch-repo">
                Локальный репозиторий
              </label>
              {repos.length > 0 ? (
                <>
                  <select
                    id="launch-repo"
                    className="select"
                    value={selectedRepo || '__custom__'}
                    onChange={(e) => setSelectedRepo(e.target.value)}
                  >
                    {repos.map((r) => (
                      <option key={r.id} value={r.path}>
                        {r.name} ({r.path})
                      </option>
                    ))}
                    <option value="__custom__">Другой локальный путь...</option>
                  </select>
                  {(selectedRepo === '__custom__' || !selectedRepo) && (
                    <input
                      className="input mono"
                      placeholder="/Users/you/projects/frontend-app"
                      value={customRepoPath}
                      onChange={(e) => setCustomRepoPath(e.target.value)}
                    />
                  )}
                </>
              ) : (
                <input
                  id="launch-repo"
                  className="input mono"
                  placeholder="/Users/you/projects/frontend-app"
                  value={customRepoPath}
                  onChange={(e) => setCustomRepoPath(e.target.value)}
                />
              )}
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="launch-task-key">
                Номер задачи
              </label>
              <input
                id="launch-task-key"
                className="input mono"
                placeholder="FRONT-412"
                value={taskKey}
                onChange={(e) => setTaskKey(e.target.value)}
              />
            </div>
          </div>

          <div className="field-group">
            <span className="field-label">Режим работы</span>
            <div className="mode-grid">
              {modes.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`mode-card ${mode === m.id ? 'selected' : ''}`}
                  onClick={() => setMode(m.id)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                    <strong style={{ fontSize: 13 }}>{m.name}</strong>
                    <span
                      className={`badge ${m.badge === 'read-only' ? 'badge-readonly' : 'badge-writes'}`}
                    >
                      {m.badge === 'read-only' ? 'Read-Only' : 'Writes Code'}
                    </span>
                  </div>
                  <span style={{ fontSize: 11, color: 'var(--text-secondary)', lineHeight: 1.35 }}>
                    {m.description}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="launch-prompt">
              Описание задачи (промпт)
            </label>
            <textarea
              id="launch-prompt"
              className="textarea"
              placeholder="Опишите, что нужно исследовать, спроектировать или реализовать..."
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />
          </div>

          <div className="field-group">
            <span className="field-label">Пресет моделей</span>
            <div className="preset-row">
              {presets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`preset-btn ${presetId === p.id ? 'selected' : ''}`}
                  onClick={() => setPresetId(p.id)}
                >
                  <strong style={{ fontSize: 13 }}>{p.label}</strong>
                  {p.description && (
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      {p.description}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>

          <div className="field-group">
            <button
              type="button"
              className="accordion-trigger"
              onClick={() => setShowOverrides((v) => !v)}
            >
              <span>Переопределение моделей по ролям (на этот прогон)</span>
              {showOverrides ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
            </button>

            {showOverrides && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 10,
                  padding: 12,
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border)',
                  background: 'var(--bg-surface)',
                }}
              >
                {ALL_ROLES.map((role) => (
                  <div key={role.id} className="field-group">
                    <label className="field-label" htmlFor={`override-${role.id}`}>
                      {role.label}
                    </label>
                    <select
                      id={`override-${role.id}`}
                      className="select"
                      value={modelOverrides[role.id] ?? ''}
                      onChange={(e) =>
                        setModelOverrides((prev) => ({
                          ...prev,
                          [role.id]: e.target.value || undefined,
                        }))
                      }
                    >
                      <option value="">По пресету / умолчанию</option>
                      {catalog.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label} ({m.id})
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            )}
          </div>

          {skills.length > 0 && (
            <div className="field-group">
              <span className="field-label">Закрепить скиллы в контексте (Pinned Skills)</span>
              <div className="skills-grid">
                {skills.map((skill) => (
                  <label key={skill.id} className="skill-checkbox" title={skill.description}>
                    <input
                      type="checkbox"
                      checked={selectedSkills.includes(skill.id)}
                      onChange={() => toggleSkill(skill.id)}
                    />
                    <span className="mono">{skill.id}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose} disabled={submitting}>
            Отмена
          </button>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            <Play size={14} />
            {submitting ? 'Запуск...' : 'Запустить'}
          </button>
        </div>
      </form>
    </div>
  );
}
