# Архитектура Neuro Squad (AI SDLC Orchestrator)

Проект разделён на две полностью независимые части — **`backend/`** (сервер на Bun + Hono + SQLite) и **`frontend/`** (React 19 + Vite + Tailwind CSS v4 SPA) — со строгим однонаправленным графом зависимостей, **0 циклических импортов** и **100% `kebab-case`** именованием файлов.

---

## 1. Канонические точки входа и верхнеуровневая структура

| Часть | Точка входа | Архитектурный стиль | Назначение |
| --- | --- | --- | --- |
| **Frontend** | `frontend/src/main.tsx` (+ `frontend/index.html`) | Частичный **FSD** (Feature-Sliced Design) | Airy Cyber-Atelier UI (Studio Titanium Gray / Brushed Graphite Studio), разделение хуков/состояния и JSX, SSE-клиенты, Neural Squad & CharacterSelect |
| **Backend** | `backend/src/index.ts` | **Layered Modular Monolith** | HTTP/SSE API, оркестрация SDLC-пайплайна (auto & manual per-stage chat), LLM/OAuth адаптеры, SQLite, Git worktree |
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
│       │   ├── llm/                      # Каталог моделей, error-classifier, Claude/ChatGPT/Google Antigravity OAuth, Vercel AI SDK
│       │   ├── workspace/                # Git worktree, Quality Gate + Semaphore, безопасные agent-tools
│       │   └── instructions/             # Загрузка/валидация agents/*.md, skills/*.md и <repo>/.agents/skills/
│       ├── application/                  # Use-cases и оркестрация (работают поверх портов domain)
│       │   ├── event-bus.ts              # Dual-SSE шина (summary + per-run trace.jsonl)
│       │   ├── repo-context.ts           # Построение контекста репо, @mentions и чтение артефактов
│       │   ├── pipeline-engine.ts        # Граф стадий, manual/auto паузы и чат этапа, ретраи Quality Gate/Review
│       │   └── run-manager.ts            # Жизненный цикл параллельных прогонов, AbortController, TTL-очистка
│       └── api/                          # Тонкий HTTP/SSE транспорт (Hono + Zod)
│           ├── schemas.ts                # Валидация входных payload
│           └── routes/
│               ├── runs-routes.ts        # CRUD прогонов, /retry, /stop, /approve, /handoff, /complete, SSE
│               ├── settings-routes.ts    # Настройки, провайдеры, OAuth login (Claude/Codex/Antigravity), живая проверка моделей
│               ├── analytics-routes.ts   # SQLite-метрики моделей и стадий
│               ├── instructions-routes.ts# Редактор agents/*.md и skills/*.md
│               └── filesystem-routes.ts  # Выбор папки (Finder / web browser) и @mention-поиск файлов
│
├── frontend/
│   ├── index.html                        # HTML-оболочка Vite + anti-FOUC скрипт темы
│   └── src/
│       ├── main.tsx                      # Каноническая точка входа React (@fontsource + ThemeProvider)
│       ├── app/
│       │   ├── app.tsx                   # Корневой layout (floating header + Sidebar + страницы + lazy dev /ui-kit)
│       │   ├── hooks/
│       │   │   └── use-orchestrator-app.ts
│       │   └── styles/
│       │       └── global.css            # Tailwind CSS v4, Light/Dark токены, bg-aurora, surface-glass, motion keyframes
│       ├── pages/                        # Страницы: логика в use-*.ts, рендер в *-page.tsx
│       │   ├── workspace/                # use-workspace-run.ts + workspace-page.tsx
│       │   ├── analytics/                # use-analytics.ts + analytics-page.tsx (адаптивные Recharts)
│       │   ├── settings/                 # use-settings-state.ts + settings-page.tsx
│       │   └── ui-kit/                   # ui-kit-page.tsx (dev-only витрина компонентов, не попадает в prod)
│       ├── widgets/                      # Крупные самодостаточные UI-блоки
│       │   ├── sidebar/                  # Плавающая glass-панель очереди запусков
│       │   ├── stage-stepper/            # Шаги пайплайна, оценка «Готово», смена модели через ModelSelect
│       │   ├── live-stream/              # stream-grouper.ts + live-stream.tsx + поэтапный чат правок
│       │   ├── artifact-viewer/          # Просмотр артефактов, diff, plan.json и review-замечаний
│       │   └── launch-task/              # use-launch-task-form.ts + launch-task-modal.tsx + squad-slot.tsx
│       ├── features/                     # Переиспользуемые пользовательские сценарии
│       │   ├── directory-picker/         # use-directory-browser.ts + directory-picker-modal.tsx
│       │   └── hitl-approval/            # hitl-approval-panel.tsx
│       └── shared/                       # Инфраструктура и дизайн-система без привязки к фичам
│           ├── api/                      # contracts.ts (type-only!) + http-client.ts
│           ├── hooks/                    # use-summary-stream.ts + use-run-stream.ts
│           ├── lib/                      # assets.ts, character-roster.ts, cn.ts, effort-neon.ts, formatters.ts, model-options.ts, theme.tsx
│           └── ui/                       # badge, button, card (BentoCard), character-art, character-select,
│                                         # character-showcase, character-stage, command, effort-picker, input,
│                                         # logo-placeholder, markdown-view, model-select, neon-underglow,
│                                         # pixel-meter, popover, range-slider, select, stat-tile, tabs,
│                                         # textarea, theme-toggle, index.ts
│
├── public/assets/characters/             # 12 прозрачных PNG-персонажей семейств Claude/GPT/Gemini + character-placeholder.png
├── docs/screenshots/                     # 2x Retina WebP-скриншоты интерфейса для README
├── components.json                       # Конфигурация shadcn-примитивов (алиасы @/shared/ui, @/shared/lib)
├── agents/                               # Системные промпты ролей (Git)
├── skills/                               # Командные скиллы (Git)
├── scripts/check-models.ts               # CLI-проверка доступности всех моделей (`bun run check:models`)
└── tests/                                # 52 юнит- и интеграционных теста в 10 файлах (`bun test`)
```

---

## 2. Однонаправленные слои (Backend + Frontend)

```mermaid
flowchart TB
  subgraph FE["Frontend (Partial FSD + Airy Cyber-Atelier)"]
    direction TB
    FE_MAIN["main.tsx (Entrypoint, Fonts, ThemeProvider)"]
    FE_APP["app/ (app.tsx, use-orchestrator-app.ts, global.css)"]
    FE_PAGES["pages/ (workspace, analytics, settings, dev ui-kit)"]
    FE_WIDGETS["widgets/ (sidebar, stage-stepper, live-stream, artifact-viewer, launch-task)"]
    FE_FEATURES["features/ (directory-picker, hitl-approval)"]
    FE_SHARED["shared/ (api/http-client, hooks/*-stream, lib/{theme,character-roster,effort-neon,model-options}, ui/{BentoCard,CharacterSelect,ModelSelect,...})"]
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

## 3. SDLC-пайплайн, ручной/авто контроль, Dual-SSE и OAuth

```mermaid
flowchart LR
  User["Пользователь (LaunchTaskModal)"] -->|POST /api/runs| RM["RunManager"]
  RM --> PE["PipelineEngine"]

  subgraph STAGES["Граф стадий (auto / manual stageApprovalMode)"]
    direction LR
    Scout["Scout\n(кэш repo-profile)"] --> Planner["Planner / Researcher"]
    Planner -->|"manual: пауза + чат этапа"| HITL["HITL / Stage Chat\n(approve или правка артефакта)"]
    HITL -->|approve| Coder["Coder\n(git worktree)"]
    Coder --> Gate["Quality Gate\n(Semaphore + ретраи)"]
    Gate -->|"fail <= maxGateRetries"| Coder
    Gate -->|pass| Reviewer["Reviewer\n(чистый контекст)"]
    Reviewer -->|"blockers <= maxReviewRounds"| Coder
    Reviewer -->|approved| Ready["Ready / Done"]
  end

  PE --> STAGES
  PE -->|"Channel 1: /api/events/summary"| Sidebar["Sidebar (статусы всех задач)"]
  PE -->|"Channel 2: /api/runs/:id/stream + trace.jsonl"| Stream["LiveStream (32ms coalescing)"]
```

### Поэтапный контроль (`stageApprovalMode`)
- **`manual` (Вручную по этапам):** после завершения каждой стадии пайплайн сохраняет состояние в `stage-state.json` и переходит в `waiting_hitl`. Пользователь проверяет артефакты справа, при желании отправляет правку в поэтапный чат (`POST /api/runs/:id/approve` с `action: "revise"` — агент перезаписывает артефакт на месте) и утверждает переход к следующему этапу (`action: "approve"`).
- **`auto` (Автоматически):** все стадии режима выполняются непрерывно до финального статуса `ready` без ручных остановок.

### Авторизация LLM и диагностика ошибок
- **Подписки OAuth (`$0` API-расходов):**
  - `claude-code` — Claude Pro/Max через официальный Claude Code OAuth CLI (`claude-code-oauth.ts`).
  - `openai-codex` — ChatGPT Plus/Pro через OpenAI Codex OAuth (`openai-codex-oauth.ts`, `~/.codex/auth.json`, автоматический refresh токена).
  - `google-antigravity` — Google AI Pro / Ultra через Google Antigravity OAuth ACP (`google-antigravity-oauth.ts`, модели `gemini-4-neon`, `gemini-4-carbon`, `gemini-4-hydrogen`).
- **API-ключи из `.env`:** `anthropic`, `openai`, `google`, `openai-compatible` (OpenRouter / Ollama). Ключи никогда не пишутся в SQLite и не отправляются в браузер (в UI отображается только маска последних 4 символов).
- **Классификатор ошибок (`backend/src/modules/llm/error-classifier.ts`):** точно различает `insufficient_quota`, `auth_failed`, `model_not_found`, `high_demand`, `rate_limit`, `network` и выводит реальный HTTP-статус и причину.

---

## 4. Дизайн-система Airy Cyber-Atelier & Neural Squad UI

- **Стек UI:** Tailwind CSS v4 (`@tailwindcss/vite`, `tw-animate-css`), Radix UI примитивы (`Popover`, `Select`, `Tabs`, `Slot`), `cmdk`, `class-variance-authority`, `lucide-react`, `recharts`.
- **Темы (Light & Dark):**
  - Светлая (**Studio Titanium Gray**) и тёмная (**Brushed Graphite Studio**) темы заданы семантическими CSS-переменными в `frontend/src/app/styles/global.css` (`:root` и `.dark`): студийный градиент с микро-шумом (`.bg-aurora`), матовое стекло (`.surface-glass`, `.surface-glass-strong`, `.surface-pill`, `.surface-field`, `.surface-tile`), лаймовый сигнал `--signal` и динамические токены `--model-accent*`.
  - Контекст темы (`frontend/src/shared/lib/theme.tsx`) поддерживает режимы `light | dark | system` с сохранением в `localStorage` и anti-FOUC inline-скриптом в `frontend/index.html`.
  - Графики Recharts (`analytics-page.tsx`) подписываются на `useTheme().resolvedTheme` и автоматически перестраивают палитру.
- **Типографика:** локальные бандлы `@fontsource-variable/manrope` + `@fontsource-variable/geist` (`--font-sans`), `@fontsource-variable/geist-mono` (`--font-mono`) и `@fontsource/silkscreen` (`--font-pixel`).
- **Ключевые кастомные компоненты (`frontend/src/shared/ui/` и `widgets/launch-task/`):**
  - `BentoCard` (`card.tsx`) — стеклянная карточка с опциональными техническими кодами (`techCode`) и угловыми прицелами (`crosshairs`).
  - `SquadSlot` (`widgets/launch-task/squad-slot.tsx`) — карточка бойца отряда для каждой роли с портретом персонажа, тиром (`S/A/B/C-TIER`) и неоновой полосой (`effort-neon.ts`), где цвет отражает `reasoning effort`, а мягкость свечения — `temperature`.
  - `CharacterSelect` (`character-select.tsx`) и `CharacterShowcase` (`character-showcase.tsx`) — полноэкранный экран выбора персонажа с фильтрами по фракциям/тирам, сортировкой, клавиатурной навигацией (`←/→`, `↑/↓`, `Enter`, `Esc`), `EffortPicker`, `RangeSlider` температуры и `PixelMeter` (`LOGIC`, `SPEED`, `PWR`).
  - `ModelSelect` (`model-select.tsx`) — компактный селектор на базе `Popover + cmdk` с превью-карточкой персонажа (`previewSide="right" | "left"`), используется в `stage-stepper.tsx`, `settings-page.tsx` и быстрых переопределениях.
  - `character-roster.ts` и `model-options.ts` — единый маппер `ModelCatalogEntry → ModelOption` с drop-in конвенцией `public/assets/characters/<character-key>.png` (один герой разделяется между OAuth и API каналами одной модели) и fallback на `character-placeholder.png`.
  - `LogoPlaceholder` (`logo-placeholder.tsx`) — изолированный бренд-блок (`Orchestrator — Neural Squad Studio`) в шапке.
- **Dev-витрина (`/ui-kit`):** подключается лениво через `React.lazy` строго при `import.meta.env.DEV` в `frontend/src/app/app.tsx` и полностью исключена из продакшн-бандла `frontend/dist`.
