import {
  CheckCircle2,
  ExternalLink,
  FileCode,
  FolderGit2,
  FolderOpen,
  FolderSearch,
  KeyRound,
  LogIn,
  Plus,
  RefreshCw,
  Save,
  Settings,
  Sliders,
  Trash2,
} from "lucide-react";
import { DirectoryPickerModal } from "../../features/directory-picker/directory-picker-modal";
import type { ProviderId, ReasoningEffort } from "../../shared/api/contracts";
import { EFFORT_OPTIONS } from "../../shared/lib/formatters";
import { PROVIDER_META, PROVIDERS, ROLES, useSettingsState } from "./use-settings-state";

export function SettingsPage() {
  const s = useSettingsState();

  return (
    <div className="page-scroll">
      <div className="page-header">
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Settings size={20} color="#818cf8" />
            <h1 style={{ margin: 0, fontSize: 20 }}>Настройки оркестратора</h1>
          </div>
          <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 4 }}>
            Подписки Claude Pro/Max и ChatGPT Plus/Pro работают через официальный OAuth (как в Zed); API-ключи читаются
            только из `.env`; промпты и скиллы — в Git (`agents/*.md`, `skills/*.md`).
          </div>
        </div>
      </div>

      <div className="settings-tabs">
        <button
          type="button"
          className={`btn btn-sm ${s.section === "providers" ? "btn-primary" : ""}`}
          onClick={() => s.setSection("providers")}
        >
          <KeyRound size={13} />
          Провайдеры и OAuth
        </button>
        <button
          type="button"
          className={`btn btn-sm ${s.section === "models" ? "btn-primary" : ""}`}
          onClick={() => s.setSection("models")}
        >
          <Sliders size={13} />
          Модели и пресеты
        </button>
        <button
          type="button"
          className={`btn btn-sm ${s.section === "repos" ? "btn-primary" : ""}`}
          onClick={() => s.setSection("repos")}
        >
          <FolderGit2 size={13} />
          Репозитории
        </button>
        <button
          type="button"
          className={`btn btn-sm ${s.section === "limits" ? "btn-primary" : ""}`}
          onClick={() => s.setSection("limits")}
        >
          <Settings size={13} />
          Лимиты и TTL
        </button>
        <button
          type="button"
          className={`btn btn-sm ${s.section === "instructions" ? "btn-primary" : ""}`}
          onClick={() => s.setSection("instructions")}
        >
          <FileCode size={13} />
          Редактор agents/ и skills/
        </button>
      </div>

      {s.error && <div className="error-banner">{s.error}</div>}
      {s.notice && (
        <div className="success-banner">
          <CheckCircle2 size={14} />
          <span>{s.notice}</span>
        </div>
      )}

      {s.section === "providers" && (
        <div className="chart-card" style={{ gap: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <div className="chart-title">Провайдеры (OAuth и .env)</div>
              <div className="chart-subtitle">
                Токены и секреты никогда не сохраняются в SQLite и не передаются во фронтенд. После правки `.env`
                перезапустите сервер.
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-sm"
                disabled={s.checkingProviders || s.checkingModels}
                onClick={() => void s.handleCheckProviders()}
              >
                <RefreshCw size={13} />
                {s.checkingProviders ? "Обновление..." : "Обновить ключи"}
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={s.checkingModels}
                onClick={() => void s.handleCheckModels()}
                title="Отправить реальный тестовый запрос ко всем моделям каталога"
              >
                <RefreshCw size={13} />
                {s.checkingModels ? "Проверка моделей..." : "Проверить все модели"}
              </button>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 10 }}>
            {s.providers.map((p) => {
              const check = s.providerChecks[p.provider];
              const meta = PROVIDER_META[p.provider];
              const isClaudeCode = p.provider === "claude-code";
              const isOpenAiCodex = p.provider === "openai-codex";
              const isOAuthProvider = isClaudeCode || isOpenAiCodex;

              return (
                <div
                  key={p.provider}
                  className="stream-card"
                  style={{
                    padding: 14,
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                    borderColor: isOAuthProvider ? "rgba(99, 102, 241, 0.45)" : undefined,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <strong className="mono">{meta.label}</strong>
                      {isClaudeCode && p.baseUrl && (
                        <span className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
                          · {p.baseUrl}
                        </span>
                      )}
                    </div>
                    <span className={`badge ${p.configured ? "badge-ready" : "badge-stopped"}`}>
                      {p.configured ? "Подключён" : isOAuthProvider ? "Нужен вход" : "Не задан"}
                    </span>
                  </div>

                  {isClaudeCode ? (
                    <div className="mono" style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                      {p.configured
                        ? `OAuth активен: ${p.accountLabel ?? "Claude Pro/Max"}`
                        : p.baseUrl
                          ? "Официальный CLI найден — войдите через браузер один раз"
                          : "CLI не найден — установите @anthropic-ai/claude-code или укажите CLAUDE_CLI_PATH"}
                    </div>
                  ) : isOpenAiCodex ? (
                    <div className="mono" style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                      {p.configured
                        ? `OAuth активен: ${p.accountLabel ?? "ChatGPT Plus/Pro"}`
                        : "Нажмите кнопку ниже — откроется вход OpenAI в браузере (сохраняется в ~/.codex/auth.json)"}
                    </div>
                  ) : (
                    <div className="mono" style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                      {p.maskedKey ?? p.baseUrl ?? `Задайте ${meta.envVar} в .env`}
                    </div>
                  )}

                  <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{meta.hint}</div>

                  {isClaudeCode ? (
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4 }}>
                      <button
                        type="button"
                        className={`btn btn-sm ${p.configured ? "" : "btn-primary"}`}
                        disabled={s.loggingInClaude || !p.baseUrl}
                        onClick={() => void s.handleClaudeOAuthLogin()}
                      >
                        <LogIn size={13} />
                        {s.loggingInClaude
                          ? "Ожидание входа в браузере..."
                          : p.configured
                            ? "Переавторизоваться через OAuth"
                            : "Войти через Claude OAuth"}
                      </button>
                    </div>
                  ) : isOpenAiCodex ? (
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4 }}>
                      <button
                        type="button"
                        className={`btn btn-sm ${p.configured ? "" : "btn-primary"}`}
                        disabled={s.loggingInCodex}
                        onClick={() => void s.handleOpenAiCodexOAuthLogin()}
                      >
                        <LogIn size={13} />
                        {s.loggingInCodex
                          ? "Ожидание входа в браузере..."
                          : p.configured
                            ? "Переавторизоваться через OAuth"
                            : "Войти через ChatGPT OAuth"}
                      </button>
                    </div>
                  ) : (
                    meta.keyUrl && (
                      <a
                        href={meta.keyUrl}
                        target="_blank"
                        rel="noreferrer"
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 5,
                          fontSize: 12,
                          color: "#818cf8",
                          textDecoration: "none",
                          marginTop: 2,
                        }}
                      >
                        <ExternalLink size={12} />
                        <span>Получить ключ: {meta.keyLabel}</span>
                      </a>
                    )
                  )}
                  {check && <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{check.message}</div>}
                </div>
              );
            })}
          </div>

          {s.modelChecks && (
            <div style={{ marginTop: 8 }}>
              <div className="chart-title" style={{ marginBottom: 8 }}>
                Результаты реальной проверки моделей ({s.modelChecks.filter((m) => m.ok).length} /{" "}
                {s.modelChecks.length} работают)
              </div>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Модель</th>
                    <th>Статус</th>
                    <th>Ответ API / подробности</th>
                    <th style={{ textAlign: "right" }}>Время</th>
                  </tr>
                </thead>
                <tbody>
                  {s.modelChecks.map((m) => {
                    const badgeClass = m.ok
                      ? "badge-ready"
                      : m.status === "not_configured"
                        ? "badge-stopped"
                        : m.status === "high_demand" || m.status === "rate_limit" || m.status === "network"
                          ? "badge-hitl"
                          : "badge-failed";
                    return (
                      <tr key={m.modelId}>
                        <td>
                          <div style={{ fontWeight: 500 }}>{m.label}</div>
                          <div className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
                            {m.modelId}
                          </div>
                        </td>
                        <td style={{ whiteSpace: "nowrap" }}>
                          <span className={`badge ${badgeClass}`}>{m.ok ? "Работает" : m.title}</span>
                        </td>
                        <td style={{ fontSize: 12, color: "var(--text-secondary)", maxWidth: 420 }}>
                          {m.httpStatus && !m.ok && (
                            <span className="mono" style={{ marginRight: 6, color: "var(--text-primary)" }}>
                              HTTP {m.httpStatus}
                            </span>
                          )}
                          {m.detail || "—"}
                        </td>
                        <td className="mono" style={{ textAlign: "right", fontSize: 11, whiteSpace: "nowrap" }}>
                          {m.latencyMs > 0 ? `${m.latencyMs}ms` : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {s.section === "models" && s.settings && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="chart-card">
            <div className="chart-title">Каталог моделей и тарифы ($ / 1M токенов)</div>
            <table className="data-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Название</th>
                  <th>Input / 1M</th>
                  <th>Output / 1M</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {s.catalog.map((m) => (
                  <tr key={m.id}>
                    <td className="mono">{m.id}</td>
                    <td>{m.label}</td>
                    <td className="mono">${m.inputCostPer1M}</td>
                    <td className="mono">${m.outputCostPer1M}</td>
                    <td style={{ textAlign: "right" }}>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => void s.handleDeleteModel(m.id)}
                        title="Удалить модель"
                      >
                        <Trash2 size={12} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="inline-add-grid">
              <select
                className="select"
                value={s.newModel.provider}
                onChange={(e) => s.setNewModel({ ...s.newModel, provider: e.target.value as ProviderId })}
              >
                {PROVIDERS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
              <input
                className="input mono"
                placeholder="model-name"
                value={s.newModel.model}
                onChange={(e) => s.setNewModel({ ...s.newModel, model: e.target.value })}
              />
              <input
                className="input"
                placeholder="Отображаемое имя"
                value={s.newModel.label}
                onChange={(e) => s.setNewModel({ ...s.newModel, label: e.target.value })}
              />
              <input
                className="input mono"
                type="number"
                step="0.01"
                placeholder="In $/1M"
                value={s.newModel.inputCostPer1M}
                onChange={(e) => s.setNewModel({ ...s.newModel, inputCostPer1M: e.target.value })}
              />
              <input
                className="input mono"
                type="number"
                step="0.01"
                placeholder="Out $/1M"
                value={s.newModel.outputCostPer1M}
                onChange={(e) => s.setNewModel({ ...s.newModel, outputCostPer1M: e.target.value })}
              />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={s.saving}
                onClick={() => void s.handleAddModel()}
              >
                <Plus size={13} />
                Добавить
              </button>
            </div>
          </div>

          <div className="chart-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <div className="chart-title">Матрица дефолтных моделей и пресеты</div>
                <div className="chart-subtitle">Уровень приоритета 2 (перекрывает `defaultModel` из `agents/*.md`)</div>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={s.saving}
                onClick={() =>
                  void s.saveSettingsPatch(
                    {
                      role_defaults: s.settings!.role_defaults,
                      role_efforts: s.settings!.role_efforts,
                      model_presets: s.settings!.model_presets,
                    },
                    "Матрица моделей и пресеты сохранены.",
                  )
                }
              >
                <Save size={13} />
                Сохранить матрицу
              </button>
            </div>

            <table className="data-table">
              <thead>
                <tr>
                  <th>Роль</th>
                  <th>По умолчанию (`role_defaults`)</th>
                  {s.settings.model_presets.map((p) => (
                    <th key={p.id}>{p.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ROLES.map((role) => {
                  const agentDefaultId = s.instructions?.agents.find((a) => a.id === role)?.defaultModel;
                  const agentDefaultLabel =
                    s.catalog.find((m) => m.id === agentDefaultId)?.label ?? agentDefaultId ?? `agents/${role}.md`;
                  return (
                    <tr key={role}>
                      <td className="mono" style={{ fontWeight: 600 }}>
                        {role}
                      </td>
                      <td>
                        <div className="matrix-cell-stack">
                          <select
                            className="select select-compact"
                            value={s.settings!.role_defaults[role] ?? ""}
                            onChange={(e) => s.handleUpdateRoleDefault(role, e.target.value)}
                          >
                            <option value="">По файлу: {agentDefaultLabel}</option>
                            {s.catalog.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.label}
                              </option>
                            ))}
                          </select>
                          <select
                            className="select select-compact mono"
                            aria-label={`Effort по умолчанию для ${role}`}
                            value={s.settings!.role_efforts[role] ?? "medium"}
                            onChange={(e) => s.handleUpdateRoleEffort(role, e.target.value as ReasoningEffort)}
                          >
                            {EFFORT_OPTIONS.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                Effort: {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </td>
                      {s.settings!.model_presets.map((preset, pIdx) => (
                        <td key={preset.id}>
                          <div className="matrix-cell-stack">
                            <select
                              className="select select-compact"
                              value={preset.roles[role] ?? ""}
                              onChange={(e) => s.handleUpdatePresetRole(pIdx, role, e.target.value)}
                            >
                              {!preset.roles[role] && <option value="">—</option>}
                              {s.catalog.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.label}
                                </option>
                              ))}
                            </select>
                            <select
                              className="select select-compact mono"
                              aria-label={`Effort для ${role} в пресете ${preset.label}`}
                              value={preset.efforts?.[role] ?? s.settings!.role_efforts[role] ?? "medium"}
                              onChange={(e) =>
                                s.handleUpdatePresetEffort(pIdx, role, e.target.value as ReasoningEffort)
                              }
                            >
                              {EFFORT_OPTIONS.map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                  Effort: {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {s.section === "repos" && s.settings && (
        <div className="chart-card" style={{ gap: 14 }}>
          <div>
            <div className="chart-title">Локальные фронтенд-репозитории</div>
            <div className="chart-subtitle">
              Сохранённые проекты отображаются в выпадающем списке при запуске новой задачи.
            </div>
          </div>

          {s.settings.repos.length === 0 ? (
            <div style={{ fontSize: 13, color: "var(--text-muted)" }}>Список репозиториев пока пуст.</div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Название</th>
                  <th>Локальный путь</th>
                  <th>Ветка</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {s.settings.repos.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <strong>{r.name}</strong>
                    </td>
                    <td className="mono">{r.path}</td>
                    <td className="mono">{r.defaultBranch ?? "HEAD"}</td>
                    <td style={{ textAlign: "right" }}>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => void s.handleDeleteRepo(r.id)}
                      >
                        <Trash2 size={12} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-sm"
                disabled={s.pickingRepoDir}
                onClick={() => void s.handlePickRepoDirectory()}
              >
                <FolderOpen size={13} />
                {s.pickingRepoDir ? "Выбор папки..." : "Выбрать папку (Finder)"}
              </button>
              <button type="button" className="btn btn-sm" onClick={() => s.setShowRepoDirBrowser(true)}>
                <FolderSearch size={13} />
                Обзор папок
              </button>
              <span style={{ fontSize: 11, color: "var(--text-muted)" }}>Название и путь подставятся автоматически</span>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 2fr 120px auto",
                gap: 8,
                alignItems: "center",
              }}
            >
              <input
                className="input"
                placeholder="Название (напр. Web App)"
                value={s.newRepo.name}
                onChange={(e) => s.setNewRepo({ ...s.newRepo, name: e.target.value })}
              />
              <input
                className="input mono"
                placeholder="Выберите папку кнопкой выше или введите путь"
                value={s.newRepo.path}
                onChange={(e) => s.setNewRepo({ ...s.newRepo, path: e.target.value })}
              />
              <input
                className="input mono"
                placeholder="main"
                value={s.newRepo.defaultBranch}
                onChange={(e) => s.setNewRepo({ ...s.newRepo, defaultBranch: e.target.value })}
              />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={s.saving}
                onClick={() => void s.handleAddRepo()}
              >
                <Plus size={13} />
                Добавить
              </button>
            </div>
          </div>
        </div>
      )}

      {s.section === "limits" && s.settings && (
        <div className="chart-card" style={{ maxWidth: 740, gap: 14 }}>
          <div>
            <div className="chart-title">Лимиты выполнения по умолчанию и TTL очистки</div>
            <div className="chart-subtitle">
              Эти значения подставляются в новые задачи (их можно переопределить при запуске каждой задачи).
            </div>
          </div>

          <div className="limits-grid">
            <div className="limit-control-card">
              <div className="limit-control-top">
                <label className="field-label" htmlFor="lim-steps">
                  Макс. шагов агента (`maxSteps`)
                </label>
                <label className="unlimited-toggle">
                  <input
                    type="checkbox"
                    checked={s.settings.limits.maxSteps === null}
                    onChange={(e) => s.handleToggleNullableLimit("maxSteps", e.target.checked, 25)}
                  />
                  <span>Безлимит</span>
                </label>
              </div>
              <input
                id="lim-steps"
                type="number"
                min={1}
                disabled={s.settings.limits.maxSteps === null}
                className="input mono"
                value={s.settings.limits.maxSteps ?? ""}
                placeholder={s.settings.limits.maxSteps === null ? "∞ Без ограничений" : "25"}
                onChange={(e) => s.handleLimitChange("maxSteps", e.target.value)}
              />
            </div>

            <div className="limit-control-card">
              <div className="limit-control-top">
                <label className="field-label" htmlFor="lim-tokens">
                  Макс. токенов ответа (`maxOutputTokens`)
                </label>
                <label className="unlimited-toggle">
                  <input
                    type="checkbox"
                    checked={s.settings.limits.maxOutputTokens === null}
                    onChange={(e) => s.handleToggleNullableLimit("maxOutputTokens", e.target.checked, 16384)}
                  />
                  <span>Авто / ∞</span>
                </label>
              </div>
              <input
                id="lim-tokens"
                type="number"
                min={256}
                step={1024}
                disabled={s.settings.limits.maxOutputTokens === null}
                className="input mono"
                value={s.settings.limits.maxOutputTokens ?? ""}
                placeholder={s.settings.limits.maxOutputTokens === null ? "По умолчанию модели" : "16384"}
                onChange={(e) => s.handleLimitChange("maxOutputTokens", e.target.value)}
              />
            </div>

            <div className="limit-control-card">
              <div className="limit-control-top">
                <label className="field-label" htmlFor="lim-budget">
                  Бюджет на задачу, $ (`maxBudgetUsd`)
                </label>
                <label className="unlimited-toggle">
                  <input
                    type="checkbox"
                    checked={s.settings.limits.maxBudgetUsd === null}
                    onChange={(e) => s.handleToggleNullableLimit("maxBudgetUsd", e.target.checked, 5)}
                  />
                  <span>Безлимит</span>
                </label>
              </div>
              <input
                id="lim-budget"
                type="number"
                min={0.05}
                step={0.5}
                disabled={s.settings.limits.maxBudgetUsd === null}
                className="input mono"
                value={s.settings.limits.maxBudgetUsd ?? ""}
                placeholder={s.settings.limits.maxBudgetUsd === null ? "∞ Без ограничений" : "5.00"}
                onChange={(e) => s.handleLimitChange("maxBudgetUsd", e.target.value)}
              />
            </div>

            <div className="limit-control-card">
              <div className="limit-control-top">
                <label className="field-label" htmlFor="lim-gate">
                  Попыток Quality Gate (`maxGateRetries`)
                </label>
              </div>
              <input
                id="lim-gate"
                type="number"
                min={1}
                className="input mono"
                value={s.settings.limits.maxGateRetries}
                onChange={(e) => s.handleLimitChange("maxGateRetries", e.target.value)}
              />
            </div>

            <div className="limit-control-card">
              <div className="limit-control-top">
                <label className="field-label" htmlFor="lim-review">
                  Кругов ревью (`maxReviewRounds`)
                </label>
              </div>
              <input
                id="lim-review"
                type="number"
                min={1}
                className="input mono"
                value={s.settings.limits.maxReviewRounds}
                onChange={(e) => s.handleLimitChange("maxReviewRounds", e.target.value)}
              />
            </div>

            <div className="limit-control-card">
              <div className="limit-control-top">
                <label className="field-label" htmlFor="lim-conc">
                  Семафор гейтов (`maxConcurrentGates`)
                </label>
              </div>
              <input
                id="lim-conc"
                type="number"
                min={1}
                className="input mono"
                value={s.settings.limits.maxConcurrentGates}
                onChange={(e) => s.handleLimitChange("maxConcurrentGates", e.target.value)}
              />
            </div>

            <div className="limit-control-card">
              <div className="limit-control-top">
                <label className="field-label" htmlFor="lim-ttl">
                  TTL очистки `.runs/` в днях (`traceTtlDays`)
                </label>
              </div>
              <input
                id="lim-ttl"
                type="number"
                min={1}
                className="input mono"
                value={s.settings.limits.traceTtlDays}
                onChange={(e) => s.handleLimitChange("traceTtlDays", e.target.value)}
              />
            </div>
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={s.saving}
              onClick={() => void s.saveSettingsPatch({ limits: s.settings!.limits }, "Лимиты сохранены.")}
            >
              <Save size={13} />
              Сохранить лимиты
            </button>
          </div>
        </div>
      )}

      {s.section === "instructions" && s.instructions && (
        <div className="editor-layout">
          <div className="chart-card" style={{ gap: 10 }}>
            <div className="field-label">Агенты (`agents/*.md`)</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {s.instructions.agents.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className={`btn btn-sm ${s.docType === "agents" && s.docId === a.id ? "btn-primary" : ""}`}
                  style={{ justifyContent: "flex-start" }}
                  onClick={() => void s.loadInstructionDoc("agents", a.id)}
                >
                  <span className="mono">{a.id}.md</span>
                </button>
              ))}
            </div>

            <div className="field-label" style={{ marginTop: 8 }}>
              Скиллы (`skills/*.md`)
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {s.instructions.skills.map((sk) => (
                <button
                  key={sk.id}
                  type="button"
                  className={`btn btn-sm ${s.docType === "skills" && s.docId === sk.id ? "btn-primary" : ""}`}
                  style={{ justifyContent: "flex-start" }}
                  onClick={() => void s.loadInstructionDoc("skills", sk.id)}
                >
                  <span className="mono">{sk.id}.md</span>
                </button>
              ))}
            </div>

            <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
              <input
                className="input mono"
                placeholder="new-skill-id"
                value={s.newSkillId}
                onChange={(e) => s.setNewSkillId(e.target.value)}
              />
              <button type="button" className="btn btn-sm" title="Создать новый скилл" onClick={s.handleCreateNewSkill}>
                <Plus size={13} />
              </button>
            </div>
          </div>

          <div className="chart-card" style={{ gap: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong className="mono">{s.docId ? `${s.docType}/${s.docId}.md` : "Выберите файл слева"}</strong>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={!s.docId || s.saving}
                onClick={() => void s.handleSaveInstruction()}
              >
                <Save size={13} />
                {s.saving ? "Сохранение..." : "Сохранить .md"}
              </button>
            </div>

            <textarea
              className="textarea mono"
              style={{ minHeight: 420 }}
              value={s.docRaw}
              onChange={(e) => s.setDocRaw(e.target.value)}
              placeholder="YAML frontmatter + Markdown..."
            />
          </div>
        </div>
      )}

      <DirectoryPickerModal
        open={s.showRepoDirBrowser}
        initialPath={s.newRepo.path || undefined}
        onClose={() => s.setShowRepoDirBrowser(false)}
        onSelect={(dirPath, dirName) => {
          s.setNewRepo((prev) => ({
            ...prev,
            path: dirPath,
            name: prev.name.trim() || dirName,
          }));
        }}
      />
    </div>
  );
}
