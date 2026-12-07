import {
  AlertTriangle,
  AtSign,
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  FolderOpen,
  FolderSearch,
  Gauge,
  LogIn,
  Play,
  Sliders,
  X,
} from "lucide-react";
import { DirectoryPickerModal } from "../../features/directory-picker/directory-picker-modal";
import type { ModeConfig, ReasoningEffort } from "../../shared/api/contracts";
import { EFFORT_OPTIONS } from "../../shared/lib/formatters";
import { findActiveAtMention, getFolderName, useLaunchTaskForm } from "./use-launch-task-form";

export interface LaunchTaskModalProps {
  open: boolean;
  modes: ModeConfig[];
  onClose: () => void;
  onLaunched: (runId: string) => void;
}

export function LaunchTaskModal({ open, modes, onClose, onLaunched }: LaunchTaskModalProps) {
  const form = useLaunchTaskForm({ open, modes, onClose, onLaunched });

  if (!open) return null;

  return (
    <>
      <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Запуск новой задачи">
        <form className="modal-card modal-card-wide" onSubmit={form.handleSubmit}>
          <div className="modal-header">
            <h2>Новая задача</h2>
            <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Закрыть">
              <X size={14} />
            </button>
          </div>

          <div className="modal-body">
            {form.error && <div className="error-banner">{form.error}</div>}

            <div className="form-grid-2">
              <div className="field-group">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                  <label className="field-label" htmlFor="launch-repo">
                    Директория проекта
                  </label>
                  <div style={{ display: "inline-flex", gap: 4 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ padding: "2px 8px", fontSize: 11 }}
                      disabled={form.pickingDir}
                      onClick={() => void form.handleNativePickDirectory()}
                      title="Открыть системный выбор папки (Finder)"
                    >
                      <FolderOpen size={12} />
                      {form.pickingDir ? "Выбор..." : "Выбрать папку"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ padding: "2px 8px", fontSize: 11 }}
                      onClick={() => form.setShowDirBrowser(true)}
                      title="Выбрать папку во встроенном проводнике"
                    >
                      <FolderSearch size={12} />
                      Обзор
                    </button>
                  </div>
                </div>

                {form.repos.length > 0 ? (
                  <>
                    <select
                      id="launch-repo"
                      className="select"
                      value={form.selectedRepo || "__custom__"}
                      onChange={(e) => form.setSelectedRepo(e.target.value)}
                    >
                      {form.repos.map((r) => (
                        <option key={r.id} value={r.path}>
                          {r.name}
                        </option>
                      ))}
                      <option value="__custom__">Другая директория...</option>
                    </select>
                    {form.selectedRepo && form.selectedRepo !== "__custom__" && (
                      <div
                        className="mono"
                        style={{ fontSize: 11, color: "var(--text-muted)", overflow: "hidden", textOverflow: "ellipsis" }}
                      >
                        {form.selectedRepo}
                      </div>
                    )}
                    {(form.selectedRepo === "__custom__" || !form.selectedRepo) && (
                      <input
                        className="input mono"
                        placeholder="Выберите кнопкой выше или введите путь..."
                        value={form.customRepoPath}
                        onChange={(e) => form.setCustomRepoPath(e.target.value)}
                      />
                    )}
                  </>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <input
                      id="launch-repo"
                      className="input mono"
                      placeholder="Нажмите «Выбрать папку» или «Обзор»..."
                      value={form.customRepoPath}
                      onChange={(e) => form.setCustomRepoPath(e.target.value)}
                    />
                  </div>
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
                  value={form.taskKey}
                  onChange={(e) => form.setTaskKey(e.target.value)}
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
                    className={`mode-card ${form.mode === m.id ? "selected" : ""}`}
                    onClick={() => form.setMode(m.id)}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
                      <strong style={{ fontSize: 13 }}>{m.name}</strong>
                      <span className={`badge ${m.badge === "read-only" ? "badge-readonly" : "badge-writes"}`}>
                        {m.badge === "read-only" ? "Read-Only" : "Writes Code"}
                      </span>
                    </div>
                    <span style={{ fontSize: 11, color: "var(--text-secondary)", lineHeight: 1.35 }}>{m.description}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="field-group">
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <label className="field-label" htmlFor="launch-prompt">
                  Описание задачи (промпт){" "}
                  <span style={{ fontWeight: 400, color: "var(--text-muted)" }}>— введите @ для ссылки на файл/папку</span>
                </label>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: "2px 8px", fontSize: 11 }}
                  disabled={!form.effectiveRepoPath}
                  onClick={form.handleTriggerAtButton}
                  title={form.effectiveRepoPath ? "Вставить ссылку на файл или папку проекта" : "Сначала выберите директорию"}
                >
                  <AtSign size={12} />
                  Файл / папка
                </button>
              </div>

              <div className="prompt-mention-wrap">
                <textarea
                  ref={form.promptRef}
                  id="launch-prompt"
                  className="textarea"
                  rows={4}
                  placeholder="Например: разбери @frontend/src/shared/ и найди проблемы типизации..."
                  value={form.prompt}
                  onChange={(e) => {
                    const val = e.target.value;
                    const pos = e.target.selectionStart ?? val.length;
                    form.setPrompt(val);
                    form.setAtAnchor(findActiveAtMention(val, pos));
                  }}
                  onClick={(e) => {
                    const el = e.currentTarget;
                    form.setAtAnchor(findActiveAtMention(el.value, el.selectionStart ?? el.value.length));
                  }}
                  onKeyDown={(e) => {
                    if (!form.atAnchor) return;
                    if (e.key === "ArrowDown") {
                      e.preventDefault();
                      form.setAtIndex((prev) => (form.atItems.length > 0 ? (prev + 1) % form.atItems.length : 0));
                    } else if (e.key === "ArrowUp") {
                      e.preventDefault();
                      form.setAtIndex((prev) =>
                        form.atItems.length > 0 ? (prev - 1 + form.atItems.length) % form.atItems.length : 0,
                      );
                    } else if ((e.key === "Enter" || e.key === "Tab") && form.atItems.length > 0) {
                      e.preventDefault();
                      const chosen = form.atItems[Math.min(form.atIndex, form.atItems.length - 1)];
                      if (chosen) form.insertAtItem(chosen);
                    } else if (e.key === "Escape") {
                      e.preventDefault();
                      form.setAtAnchor(null);
                    }
                  }}
                />

                {form.atAnchor && (
                  <div className="at-popover" role="listbox" aria-label="Файлы и папки проекта">
                    <div className="at-popover-header">
                      <span>
                        {form.effectiveRepoPath
                          ? `Файлы и папки (${getFolderName(form.effectiveRepoPath)})${form.atAnchor.query ? ` · поиск: ${form.atAnchor.query}` : ""}`
                          : "Сначала выберите директорию проекта"}
                      </span>
                      <span className="mono" style={{ fontSize: 10 }}>
                        ↑↓ · Enter · Esc
                      </span>
                    </div>
                    {!form.effectiveRepoPath ? (
                      <div className="at-popover-empty">Выберите директорию выше, чтобы искать файлы.</div>
                    ) : form.atLoading ? (
                      <div className="at-popover-empty">Поиск...</div>
                    ) : form.atItems.length === 0 ? (
                      <div className="at-popover-empty">Ничего не найдено по «{form.atAnchor.query}».</div>
                    ) : (
                      <div className="at-popover-list">
                        {form.atItems.map((item, idx) => (
                          <button
                            key={`${item.type}:${item.path}`}
                            type="button"
                            className={`at-popover-item ${idx === form.atIndex ? "active" : ""}`}
                            onMouseEnter={() => form.setAtIndex(idx)}
                            onMouseDown={(e) => {
                              e.preventDefault();
                              form.insertAtItem(item);
                            }}
                          >
                            {item.type === "dir" ? (
                              <Folder size={13} color="#818cf8" style={{ flexShrink: 0 }} />
                            ) : (
                              <FileText size={13} color="var(--text-secondary)" style={{ flexShrink: 0 }} />
                            )}
                            <span className="mono at-popover-path">
                              {item.path}
                              {item.type === "dir" ? "/" : ""}
                            </span>
                            <span className="at-popover-kind">{item.type === "dir" ? "папка" : "файл"}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {form.mentionedPaths.length > 0 && (
                <div className="mention-chips">
                  {form.mentionedPaths.map((m) => (
                    <span key={m} className="mention-chip mono">
                      {m.endsWith("/") ? <Folder size={11} color="#818cf8" /> : <FileText size={11} color="#94a3b8" />}
                      <span>@{m}</span>
                      <button
                        type="button"
                        className="mention-chip-remove"
                        onClick={() => form.handleRemoveMentionChip(m)}
                        aria-label={`Убрать @${m}`}
                      >
                        <X size={10} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="field-group">
              <span className="field-label">Пресет</span>
              <div className="preset-row">
                {form.presets.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`preset-btn ${form.selectedPreset === p.id ? "selected" : ""}`}
                    onClick={() => form.handleSelectPreset(p)}
                  >
                    <strong style={{ fontSize: 13 }}>{p.label}</strong>
                  </button>
                ))}
                <button
                  type="button"
                  className={`preset-btn ${form.selectedPreset === "custom" ? "selected" : ""}`}
                  onClick={() => form.setSelectedPreset("custom")}
                >
                  <strong style={{ fontSize: 13, display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <Sliders size={12} />
                    Кастом
                  </strong>
                </button>
              </div>

              {form.missingProviders.size > 0 && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: 8,
                    padding: "8px 10px",
                    borderRadius: "var(--radius-sm)",
                    background: "var(--amber-soft)",
                    border: "1px solid rgba(245, 158, 11, 0.45)",
                    color: "#fde68a",
                    fontSize: 12,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "flex-start", gap: 8, flex: 1 }}>
                    <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>
                      Для выбранных ролей провайдер не подключён:{" "}
                      <strong className="mono">{form.missingRoleEntries.map((m) => `${m.role} → ${m.provider}`).join(", ")}</strong>.{" "}
                      {form.missingProviders.has("claude-code") || form.missingProviders.has("openai-codex")
                        ? "Выполните вход через OAuth или смените модель ниже."
                        : "Выберите другой пресет или смените модель для этих ролей ниже (или добавьте ключ в `.env`)."}
                    </span>
                  </div>
                  <div style={{ display: "inline-flex", gap: 6 }}>
                    {form.missingProviders.has("claude-code") && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={form.loggingInClaude}
                        onClick={() => void form.handleClaudeOAuthLogin()}
                      >
                        <LogIn size={12} />
                        {form.loggingInClaude ? "Ждём браузер..." : "Войти Claude OAuth"}
                      </button>
                    )}
                    {form.missingProviders.has("openai-codex") && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={form.loggingInCodex}
                        onClick={() => void form.handleCodexOAuthLogin()}
                      >
                        <LogIn size={12} />
                        {form.loggingInCodex ? "Ждём браузер..." : "Войти ChatGPT OAuth"}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="field-group">
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  flexWrap: "wrap",
                }}
              >
                <span className="field-label">
                  Модели и effort по ролям{" "}
                  <span style={{ fontWeight: 400, color: "var(--text-muted)" }}>
                    ({form.showAllRoles ? "все 5 ролей" : `активные в режиме «${form.activeModeConfig?.name ?? form.mode}»`})
                  </span>
                </span>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <select
                    aria-label="Применить одну модель ко всем ролям"
                    className="select select-compact"
                    value=""
                    onChange={(e) => form.handleApplyModelToAll(e.target.value)}
                    style={{ width: "auto", minWidth: 190 }}
                  >
                    <option value="">Назначить всем ролям...</option>
                    {form.catalog.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label} ({m.provider})
                      </option>
                    ))}
                  </select>
                  <button type="button" className="btn btn-sm" onClick={() => form.setShowAllRoles((v) => !v)}>
                    {form.showAllRoles ? "Только роли режима" : "Все 5 ролей"}
                  </button>
                </div>
              </div>

              <div className="role-config-box">
                <div className="role-config-header">
                  <span>Роль</span>
                  <span>Модель</span>
                  <span>Effort</span>
                </div>
                {form.visibleRoles.map((role) => {
                  const currentModelId = form.roleModels[role.id];
                  const currentEffort = form.roleEfforts[role.id];
                  const isKnownInCatalog = form.catalog.some((m) => m.id === currentModelId);
                  const isUsedInMode = form.activeModeRoles.has(role.id);

                  return (
                    <div key={role.id} className={`role-config-row ${isUsedInMode ? "" : "role-config-row-muted"}`}>
                      <label className="role-config-label" htmlFor={`role-model-${role.id}`}>
                        <span>{role.label}</span>
                      </label>
                      <select
                        id={`role-model-${role.id}`}
                        className="select select-compact"
                        value={currentModelId}
                        onChange={(e) => form.handleRoleModelChange(role.id, e.target.value)}
                      >
                        {!isKnownInCatalog && currentModelId && <option value={currentModelId}>{currentModelId}</option>}
                        {form.catalog.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.provider === "claude-code" || m.provider === "openai-codex"
                              ? `${m.label} — Подписка`
                              : `${m.label} (${m.provider}) — $${m.inputCostPer1M}/$${m.outputCostPer1M}`}
                          </option>
                        ))}
                      </select>
                      <select
                        id={`role-effort-${role.id}`}
                        aria-label={`Effort для ${role.shortLabel}`}
                        className="select select-compact mono"
                        value={currentEffort}
                        onChange={(e) => form.handleRoleEffortChange(role.id, e.target.value as ReasoningEffort)}
                      >
                        {EFFORT_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="field-group">
              <button
                type="button"
                className="accordion-trigger"
                onClick={() => form.setLimitsOpen((v) => !v)}
                aria-expanded={form.limitsOpen}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                  {form.limitsOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  <Gauge size={14} color="#818cf8" />
                  <span>Лимиты задачи (шаги, токены, бюджет)</span>
                </span>
                <span className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
                  {form.limitsSummaryText}
                </span>
              </button>

              {form.limitsOpen && (
                <div className="limits-panel-box">
                  <div className="limits-grid">
                    <div className="limit-control-card">
                      <div className="limit-control-top">
                        <label className="field-label" htmlFor="run-lim-steps">
                          Макс. шагов агента
                        </label>
                        <label className="unlimited-toggle">
                          <input
                            type="checkbox"
                            checked={form.taskLimits.maxStepsUnlimited}
                            onChange={(e) => form.setTaskLimits({ ...form.taskLimits, maxStepsUnlimited: e.target.checked })}
                          />
                          <span>Безлимит</span>
                        </label>
                      </div>
                      <input
                        id="run-lim-steps"
                        type="number"
                        min={1}
                        disabled={form.taskLimits.maxStepsUnlimited}
                        className="input mono select-compact"
                        value={form.taskLimits.maxStepsUnlimited ? "" : form.taskLimits.maxSteps}
                        placeholder={form.taskLimits.maxStepsUnlimited ? "∞ Без ограничений" : "25"}
                        onChange={(e) => form.setTaskLimits({ ...form.taskLimits, maxSteps: e.target.value })}
                      />
                    </div>

                    <div className="limit-control-card">
                      <div className="limit-control-top">
                        <label className="field-label" htmlFor="run-lim-tokens">
                          Макс. токенов ответа
                        </label>
                        <label className="unlimited-toggle">
                          <input
                            type="checkbox"
                            checked={form.taskLimits.maxTokensUnlimited}
                            onChange={(e) => form.setTaskLimits({ ...form.taskLimits, maxTokensUnlimited: e.target.checked })}
                          />
                          <span>Авто / ∞</span>
                        </label>
                      </div>
                      <input
                        id="run-lim-tokens"
                        type="number"
                        min={256}
                        step={1024}
                        disabled={form.taskLimits.maxTokensUnlimited}
                        className="input mono select-compact"
                        value={form.taskLimits.maxTokensUnlimited ? "" : form.taskLimits.maxOutputTokens}
                        placeholder={form.taskLimits.maxTokensUnlimited ? "По умолчанию модели" : "16384"}
                        onChange={(e) => form.setTaskLimits({ ...form.taskLimits, maxOutputTokens: e.target.value })}
                      />
                    </div>

                    <div className="limit-control-card">
                      <div className="limit-control-top">
                        <label className="field-label" htmlFor="run-lim-budget">
                          Бюджет задачи (USD)
                        </label>
                        <label className="unlimited-toggle">
                          <input
                            type="checkbox"
                            checked={form.taskLimits.maxBudgetUnlimited}
                            onChange={(e) => form.setTaskLimits({ ...form.taskLimits, maxBudgetUnlimited: e.target.checked })}
                          />
                          <span>Безлимит</span>
                        </label>
                      </div>
                      <input
                        id="run-lim-budget"
                        type="number"
                        min={0.05}
                        step={0.5}
                        disabled={form.taskLimits.maxBudgetUnlimited}
                        className="input mono select-compact"
                        value={form.taskLimits.maxBudgetUnlimited ? "" : form.taskLimits.maxBudgetUsd}
                        placeholder={form.taskLimits.maxBudgetUnlimited ? "∞ Без ограничений" : "5.00"}
                        onChange={(e) => form.setTaskLimits({ ...form.taskLimits, maxBudgetUsd: e.target.value })}
                      />
                    </div>

                    <div className="limit-control-card">
                      <div className="limit-control-top">
                        <label className="field-label" htmlFor="run-lim-gate">
                          Повторов Quality Gate
                        </label>
                      </div>
                      <input
                        id="run-lim-gate"
                        type="number"
                        min={1}
                        className="input mono select-compact"
                        value={form.taskLimits.maxGateRetries}
                        onChange={(e) => form.setTaskLimits({ ...form.taskLimits, maxGateRetries: e.target.value })}
                      />
                    </div>

                    <div className="limit-control-card">
                      <div className="limit-control-top">
                        <label className="field-label" htmlFor="run-lim-review">
                          Кругов ревью
                        </label>
                      </div>
                      <input
                        id="run-lim-review"
                        type="number"
                        min={1}
                        className="input mono select-compact"
                        value={form.taskLimits.maxReviewRounds}
                        onChange={(e) => form.setTaskLimits({ ...form.taskLimits, maxReviewRounds: e.target.value })}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {form.skills.length > 0 && (
              <div className="field-group">
                <span className="field-label">Закрепить скиллы в контексте (Pinned Skills)</span>
                <div className="skills-grid">
                  {form.skills.map((skill) => (
                    <label key={skill.id} className="skill-checkbox" title={skill.description}>
                      <input
                        type="checkbox"
                        checked={form.selectedSkills.includes(skill.id)}
                        onChange={() => form.toggleSkill(skill.id)}
                      />
                      <span className="mono">{skill.id}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="modal-footer">
            <button type="button" className="btn" onClick={onClose} disabled={form.submitting}>
              Отмена
            </button>
            <button type="submit" className="btn btn-primary" disabled={form.submitting}>
              <Play size={14} />
              {form.submitting ? "Запуск..." : "Запустить"}
            </button>
          </div>
        </form>
      </div>

      <DirectoryPickerModal
        open={form.showDirBrowser}
        initialPath={form.effectiveRepoPath || undefined}
        onClose={() => form.setShowDirBrowser(false)}
        onSelect={(dirPath, dirName) => {
          void form.applyPickedDirectory(dirPath, dirName);
        }}
      />
    </>
  );
}
