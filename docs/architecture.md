# Архитектура AI SDLC Orchestrator

Проект разделён на две полностью независимые части — **`backend/`** (сервер на Bun + Hono + SQLite) и **`frontend/`** (React 19 + Vite SPA) — со строгим однонаправленным графом зависимостей, **0 циклических импортов** и **100% `kebab-case`** именованием файлов.

> **Интерактивные анимированные схемы** также доступны прямо в веб-интерфейсе на вкладке **«Архитектура»** (`frontend/src/pages/architecture/architecture-page.tsx`).

---

## 1. Канонические точки входа и верхнеуровневая структура

| Часть | Точка входа | Архитектурный стиль | Назначение |
| --- | --- | --- | --- |
| **Frontend** | `frontend/src/main.tsx` (+ `frontend/index.html`) | Частичный **FSD** (Feature-Sliced Design) | UI, разделение хуков/состояния и JSX, SSE-клиенты, интерактивные схемы |
| **Backend** | `backend/src/index.ts` | **Layered Modular Monolith** | HTTP/SSE API, оркестрация SDLC-пайплайна, LLM/OAuth адаптеры, SQLite, Git worktree |
| **Контрактная граница** | `frontend/src/shared/api/contracts.ts` | Type-only bridge | Единственный файл фронтенда, импортирующий типы из `backend/src/` (строго `import type`) |

```text
ai-orchestrator/
├── backend/
│   └── src/
│       ├── index.ts                      # Точка входа сервера (env, DB init, Bun.serve, shutdown)
│       ├── app.ts                        # Composition Root (DI: storage, llm, workspace -> Hono)
│       ├── config/
│       │   └── paths.ts                  # Централизованные пути (.data, .runs, .workspaces, frontend/dist)
│       ├── domain/
│       │   ├── modes.ts                  # Декларативный реестр 5 режимов (research/design/quick-fix/feature/audit)
│       │   └── types.ts                  # Zod-схемы и порты (RunStore, LlmRunner, Workspace, EventBus)
│       ├── modules/                      # Изолированные инфраструктурные модули (0 кросс-импортов между собой)
│       │   ├── storage/                  # Drizzle ORM + bun:sqlite (WAL), RunRepository
│       │   ├── llm/                      # Каталог моделей, классификатор ошибок, Claude/ChatGPT OAuth, Vercel AI SDK
│       │   ├── workspace/                # Git worktree, Quality Gate + Semaphore, безопасные agent-tools
│       │   └── instructions/             # Загрузка/валидация agents/*.md, skills/*.md и <repo>/.agents/skills/
│       ├── application/                  # Use-cases и оркестрация (работают поверх портов domain)
│       │   ├── event-bus.ts              # Dual-SSE шина (summary + per-run trace.jsonl)
│       │   ├── repo-context.ts           # Построение контекста репо, @mentions и чтение артефактов
│       │   ├── pipeline-engine.ts        # Граф стадий, ретраи Quality Gate/Review, HITL-паузы
│       │   └── run-manager.ts            # Жизненный цикл параллельных прогонов, AbortController, TTL-очистка
│       └── api/                          # Тонкий HTTP/SSE транспорт (Hono + Zod)
│           ├── schemas.ts                # Валидация входных payload
│           └── routes/
│               ├── runs-routes.ts        # CRUD прогонов, /retry, /stop, /approve, /handoff, /complete, SSE
│               ├── settings-routes.ts    # Настройки, провайдеры, OAuth login, живая проверка моделей
│               ├── analytics-routes.ts   # SQLite-метрики моделей и стадий
│               ├── instructions-routes.ts# Редактор agents/*.md и skills/*.md
│               └── filesystem-routes.ts  # Выбор папки (Finder / web browser) и @mention-поиск файлов
│
├── frontend/
│   ├── index.html                        # HTML-оболочка Vite
│   └── src/
│       ├── main.tsx                      # Каноническая точка входа React
│       ├── app/
│       │   ├── app.tsx                   # Корневой layout (Sidebar + активная страница + LaunchTaskModal)
│       │   ├── hooks/
│       │   │   └── use-orchestrator-app.ts
│       │   └── styles/
│       │       └── global.css
│       ├── pages/                        # Страницы: логика в use-*.ts, рендер в *-page.tsx
│       │   ├── workspace/                # use-workspace-run.ts + workspace-page.tsx
│       │   ├── analytics/                # use-analytics.ts + analytics-page.tsx
│       │   ├── architecture/             # architecture-page.tsx (интерактивные схемы)
│       │   └── settings/                 # use-settings-state.ts + settings-page.tsx
│       ├── widgets/                      # Крупные самодостаточные UI-блоки
│       │   ├── sidebar/
│       │   ├── stage-stepper/
│       │   ├── live-stream/              # stream-grouper.ts + live-stream.tsx
│       │   ├── artifact-viewer/
│       │   ├── launch-task/              # use-launch-task-form.ts + launch-task-modal.tsx
│       │   └── architecture-diagram/     # architecture-data.ts + architecture-diagram.tsx
│       ├── features/                     # Переиспользуемые пользовательские сценарии
│       │   ├── directory-picker/         # use-directory-browser.ts + directory-picker-modal.tsx
│       │   └── hitl-approval/            # hitl-approval-panel.tsx
│       └── shared/                       # Инфраструктура без привязки к фичам
│           ├── api/                      # contracts.ts (type-only!) + http-client.ts
│           ├── hooks/                    # use-summary-stream.ts + use-run-stream.ts
│           ├── lib/                      # formatters.ts
│           └── ui/                       # markdown-view.tsx
│
├── agents/                               # Системные промпты ролей (Git)
├── skills/                               # Командные скиллы (Git)
├── scripts/check-models.ts               # CLI-проверка доступности всех моделей (`bun run check:models`)
└── tests/                                # 44 юнит- и интеграционных теста (`bun test`)
```

---

## 2. Однонаправленные слои (Backend + Frontend)

```mermaid
flowchart TB
  subgraph FE["Frontend (Partial FSD)"]
    direction TB
    FE_MAIN["main.tsx (Entrypoint)"]
    FE_APP["app/ (app.tsx, use-orchestrator-app.ts)"]
    FE_PAGES["pages/ (workspace, analytics, architecture, settings)"]
    FE_WIDGETS["widgets/ (sidebar, stage-stepper, live-stream, launch-task, architecture-diagram)"]
    FE_FEATURES["features/ (directory-picker, hitl-approval)"]
    FE_SHARED["shared/ (api/http-client, hooks/*-stream, lib/formatters, ui/markdown-view)"]
    FE_MAIN --> FE_APP --> FE_PAGES --> FE_WIDGETS --> FE_FEATURES --> FE_SHARED
  end

  subgraph BOUNDARY["Контрактная граница"]
    CONTRACTS["frontend/src/shared/api/contracts.ts\n(строго import type — 0 runtime-зависимостей)"]
  end

  subgraph BE["Backend (Layered Modular Monolith)"]
    direction TB
    BE_INDEX["index.ts (Entrypoint)"]
    BE_APP["app.ts (Composition Root / DI)"]
    BE_API["api/ (Hono routes + Zod schemas)"]
    BE_APPLICATION["application/ (run-manager, pipeline-engine, event-bus, repo-context)"]
    subgraph BE_MODS["modules/ (изолированы друг от друга)"]
      M_STORE["storage/"]
      M_LLM["llm/"]
      M_WS["workspace/"]
      M_INST["instructions/"]
    end
    BE_DOMAIN["domain/ (modes.ts, types.ts) & config/paths.ts"]
    BE_INDEX --> BE_APP --> BE_API --> BE_APPLICATION
    BE_APP --> BE_MODS
    BE_APPLICATION --> BE_MODS
    BE_MODS --> BE_DOMAIN
    BE_APPLICATION --> BE_DOMAIN
  end

  FE_SHARED -.->|"REST + SSE (HTTP)"| BE_API
  CONTRACTS -.->|"import type only"| BE_DOMAIN
  FE_SHARED --> CONTRACTS
```

### Инварианты архитектуры

1. **Backend — Layered Modular Monolith:**
   - Зависимости идут строго вниз: `index → app → api → application → modules → domain / config`.
   - `domain/` и `config/` — чистые листья графа, не зависят ни от каких других слоёв.
   - Инфраструктурные модули внутри `modules/` (`storage`, `llm`, `workspace`, `instructions`) **не импортируют друг друга** — их склеивает `app.ts` (Composition Root) и оркестрирует `application/`.
   - `api/routes/*` содержат только валидацию (Zod), вызов `application/` и формирование HTTP/SSE ответа — никакой бизнес-логики пайплайна в роутах.

2. **Frontend — Partial FSD:**
   - Зависимости идут строго вниз: `main → app → pages → widgets → features → shared`.
   - Запрещены импорты вверх (например, `shared` → `features`) и перекрёстные импорты между слайсами одного слоя (`pages/A` → `pages/B`, `features/A` → `features/B`, `widgets/A` → `widgets/B`).
   - Логика, состояния, запросы и эффекты вынесены в отдельные хуки (`use-*.ts`) рядом со страницами, виджетами и фичами, а `.tsx` файлы отвечают за отображение.
   - `frontend/src/shared/api/contracts.ts` — единственная точка, где разрешён импорт из `backend/src/`, и только через `import type`.

3. **Нейминг и циклы:**
   - 100% файлов в `backend/src/` и `frontend/src/` названы в `kebab-case`.
   - 0 циклических зависимостей во всём проекте.

---

## 3. SDLC-пайплайн, Dual-SSE и OAuth

```mermaid
flowchart LR
  User["Пользователь (LaunchTaskModal)"] -->|POST /api/runs| RM["RunManager"]
  RM --> PE["PipelineEngine"]

  subgraph STAGES["Граф стадий"]
    direction LR
    Scout["Scout\n(кэш repo-profile)"] --> Planner["Planner / Researcher"]
    Planner -->|feature / design| HITL["HITL пауза\n(утверждение плана)"]
    HITL -->|approve / revise| Coder["Coder\n(git worktree)"]
    Coder --> Gate["Quality Gate\n(Semaphore + ретраи)"]
    Gate -->|fail ≤ maxGateRetries| Coder
    Gate -->|pass| Reviewer["Reviewer\n(чистый контекст)"]
    Reviewer -->|blockers ≤ maxReviewRounds| Coder
    Reviewer -->|approved| Ready["Ready / Done"]
  end

  PE --> STAGES
  PE -->|"Channel 1: /api/events/summary"| Sidebar["Sidebar (статусы всех задач)"]
  PE -->|"Channel 2: /api/runs/:id/stream + trace.jsonl"| Stream["LiveStream (32ms coalescing)"]
```

### Авторизация LLM и диагностика ошибок
- **Подписки OAuth (`$0` API-расходов):**
  - `claude-code` — Claude Pro/Max через официальный Claude Code OAuth CLI.
  - `openai-codex` — ChatGPT Plus/Pro через OpenAI OAuth (`~/.codex/auth.json`, автоматический refresh токена).
- **API-ключи из `.env`:** `anthropic`, `openai`, `google`, `openai-compatible` (OpenRouter / Ollama). Ключи никогда не пишутся в SQLite и не отправляются в браузер (в UI отображается только маска последних 4 символов).
- **Классификатор ошибок (`backend/src/modules/llm/error-classifier.ts`):** не подменяет ошибки общими фразами, а точно различает `insufficient_quota`, `auth_failed`, `model_not_found`, `high_demand`, `rate_limit`, `network` и выводит реальный HTTP-статус и причину.
