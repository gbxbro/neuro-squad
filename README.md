# AI SDLC Orchestrator

Локальный веб-оркестратор для ежедневной фронтенд-разработки на **Bun + TypeScript + Hono + SQLite (Drizzle) + React + Vite**.

Позволяет параллельно запускать задачи в 5 режимах (`research`, `design`, `quick-fix`, `feature`, `audit`), изолировать правки через `git worktree`, контролировать качество через автоматический **Quality Gate** и **Reviewer** с чистым контекстом, утверждать планы в **HITL** и сравнивать эффективность LLM-моделей на вкладке аналитики.

---

## 1. Быстрый старт

### Требования
- [Bun](https://bun.sh/) `>= 1.2`
- `git` в `PATH`
- Ключ хотя бы одного LLM-провайдера (`Anthropic`, `OpenAI`, `Google` или `OpenAI-compatible`)

### Установка и запуск

```bash
# 1. Установка зависимостей
bun install

# 2. Создайте .env из шаблона и добавьте API-ключи
cp .env.example .env

# 3. Накатите схему SQLite (.data/orchestrator.db в WAL-режиме)
bun run db:push
```

#### Режим разработки (backend + Vite HMR)
Откройте два терминала:

```bash
# Терминал 1: Hono API + SSE (http://localhost:3333)
bun run dev:server

# Терминал 2: React + Vite UI (http://localhost:5173 с прокси на /api)
bun run dev:web
```

#### Продакшн-режим (один процесс)

```bash
bun run build:web
bun run start
# Откройте http://localhost:3333
```

### Переменные окружения (`.env`)

| Переменная | Назначение | Где получить API-ключ |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | Anthropic (Claude Haiku/Sonnet/Opus 5.5, Fable 5.2) | https://platform.claude.com/keys/api-keys |
| `OPENAI_API_KEY` | OpenAI (GPT-6 Luna, GPT-6.1 Terra, GPT-6.2 Sol/Astra) | https://platform.openai.com/api-keys |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Google Gemini (Gemini 3.5/3.8 Flash, Gemini 4; есть Free Tier) | https://aistudio.google.com/api-keys |
| `OPENAI_COMPATIBLE_BASE_URL` | OpenRouter (`https://openrouter.ai/api/v1`) или локальный Ollama | https://openrouter.ai/settings/keys |
| `OPENAI_COMPATIBLE_API_KEY` | Ключ для OpenRouter / совместимого API | https://openrouter.ai/settings/keys |
| `PORT` | Порт сервера (по умолчанию `3333`) | — |
| `ORCHESTRATOR_DB_PATH` | Путь к SQLite-БД (по умолчанию `./.data/orchestrator.db`) | — |

> **Безопасность:** API-ключи читаются строго из `.env`, никогда не сохраняются в SQLite и не возвращаются на фронтенд (в UI отображается только статус наличия и последние 4 символа).

---

## 2. Режимы работы и эстафеты

| Режим | Тип | Стадии пайплайна | Когда использовать | Эстафета (Handoff) |
| --- | --- | --- | --- | --- |
| `research` | `Read-Only` | `scout -> researcher` | Изучить модуль, разобрать баг или архитектуру без правки кода | `-> design`, `-> feature`, `-> quick-fix` |
| `design` | `Read-Only` | `scout -> planner -> hitl` | Спроектировать фичу и согласовать `plan.json` до написания кода | `-> feature` (с готовым `plan.json`) |
| `quick-fix` | `Writes Code` | `scout -> coder -> gate -> reviewer` | Мелкий фикс или точечная доработка без отдельного планирования | — |
| `feature` | `Writes Code` | `scout -> planner -> hitl -> coder -> gate -> reviewer` | Полный цикл разработки фичи с утверждением плана и ревью | — |
| `audit` | `Read-Only` | `scout -> reviewer` | Независимый аудит текущей ветки/диффа | `-> quick-fix` |

---

## 3. Архитектура (`core/` + `web/`)

Плоская модульная архитектура без монореп, Docker и внешних брокеров очередей.

```text
ai-orchestrator/
├── agents/                 # Системные промпты ролей (YAML frontmatter + Markdown)
│   ├── scout.md
│   ├── researcher.md
│   ├── planner.md
│   ├── coder.md
│   └── reviewer.md
├── skills/                 # Общие командные скиллы (YAML frontmatter + Markdown)
│   ├── clean-typescript.md
│   └── unit-testing.md
├── core/                   # Серверное ядро на Bun
│   ├── modes.ts            # Декларативный реестр 5 режимов и их графов
│   ├── types.ts            # Zod-схемы и 4 интерфейса-контракта
│   ├── db.ts               # Drizzle ORM + bun:sqlite (WAL, RunStore)
│   ├── loader.ts           # Парсинг agents/*.md, skills/*.md и .agents/skills/
│   ├── llm.ts              # Vercel AI SDK роутер, 3 уровня приоритета, cost_usd
│   ├── tools.ts            # Безопасные тулзы (resolveSafePath + truncate)
│   ├── git.ts              # git worktree (.workspaces/<project>/<runId>) и diff
│   ├── gate.ts             # Quality Gate (автокоманды из repo-profile + Semaphore)
│   ├── pipeline.ts         # PipelineEngine + OrchestratorEventBus + trace.jsonl
│   ├── run-manager.ts      # RunManager (Map активных задач, AbortController, HITL, TTL)
│   └── server.ts           # Hono REST API, двухуровневый SSE и раздача web/dist
├── web/                    # React + Vite SPA (строго import type из core/)
│   └── src/
│       ├── api/            # REST-клиент и SSE-хуки
│       ├── components/     # Sidebar, LaunchModal, StageStepper, LiveStream, HitlPanel, ArtifactViewer
│       └── pages/          # WorkspacePage, AnalyticsPage, SettingsPage
├── .data/                  # SQLite БД (gitignored, постоянная аналитика)
├── .runs/                  # Холодные артефакты прогонов (trace.jsonl, plan.json, research.md)
└── .workspaces/            # Изолированные git worktree для пишущих режимов
```

### Схема взаимодействия

```mermaid
flowchart LR
  UI["web/ (React + Vite)"] -->|REST API| Server["core/server.ts (Hono)"]
  Server -->|SSE summary / run stream| UI
  Server --> RM["core/run-manager.ts"]
  RM --> Pipe["core/pipeline.ts (PipelineEngine)"]

  Pipe -.->|RunStore| DB["core/db.ts (SQLite WAL)"]
  Pipe -.->|LlmRunner| LLM["core/llm.ts (AI SDK)"]
  Pipe -.->|Workspace| GitGate["core/git.ts + core/gate.ts + core/tools.ts"]
  Pipe -.->|EventBus| Trace[".runs/<id>/trace.jsonl + SSE"]

  Loader["core/loader.ts"] --> Pipe
  Agents["agents/*.md + skills/*.md"] --> Loader
  TargetSkills["<repo>/.agents/skills/*.md"] --> Loader
```

### Ключевые архитектурные принципы

1. **Четыре интерфейса-контракта (`core/types.ts`):** `PipelineEngine` общается с внешним миром только через `RunStore`, `LlmRunner`, `Workspace` и `EventBus` — это позволяет гонять полный пайплайн в тестах на моках без реальных LLM и Git.
2. **Строгая граница `web/` <-> `core/`:** фронтенд импортирует из `core/` исключительно типы (`import type`).
3. **Трёхуровневый приоритет моделей:**
   1. `defaultModel` из `agents/<role>.md` (базовый в Git)
   2. Матрица `role_defaults` или выбранный пресет (`Эконом` / `Баланс` / `Максимум`) в SQLite
   3. Переопределение по ролям в модалке запуска конкретного прогона
4. **Двухуровневый SSE:**
   - `GET /api/events/summary` — лёгкий поток обновлений статусов всех прогонов для `Sidebar`.
   - `GET /api/runs/:id/stream` — полный поток стриминга текста, тулз и логов гейта с досылкой истории из `trace.jsonl` при переподключении.
5. **Hot/Cold хранение и очистка:**
   - Нажатие **«Готово»** записывает оценку результата (`accepted_as_is` / `edited` / `rejected`) в SQLite и удаляет `git worktree` (ветка `ai/<taskKey>` остаётся в репозитории).
   - Старые `.runs/<id>/` автоматически чистятся по TTL при старте сервера; агрегаты в SQLite (`runs`, `stage_runs`) остаются навсегда для аналитики.

---

## 4. Как добавлять режимы, агентов и скиллы

### 4.1. Добавление или редактирование агента (`agents/*.md`)
Промпты агентов можно редактировать прямо в браузере (**Настройки -> Редактор agents/ и skills/**) или в Git.

Формат файла `agents/<role>.md`:

```markdown
---
role: coder
defaultModel: anthropic/claude-sonnet-4-20250514
tools: [listFiles, searchCode, readFile, writeFile, runCommand, loadSkill]
maxSteps: 30
---

Вы — старший фронтенд-разработчик...
```

### 4.2. Добавление скиллов (глобальных и проектных)
Скиллы подключаются в два уровня:
- **Командные (общие для всех проектов):** `skills/<id>.md` в репозитории оркестратора.
- **Проектные (локальные для конкретного репозитория):** `<target-repo>/.agents/skills/<id>.md`.

При старте задачи `core/loader.ts` объединяет оба списка (если `id` совпадает, локальный скилл проекта имеет приоритет). В системный промпт попадает только оглавление (`id` + `description`), а полный текст агент подтягивает сам через инструмент `loadSkill(id)`.

Пример `skills/react-patterns.md`:

```markdown
---
id: react-patterns
description: Паттерны React 19, мемоизация, работа с формами и состоянием.
---

# React Patterns

- Избегайте избыточных `useEffect` для вычисляемого состояния.
- Держите состояние максимально близко к месту использования.
```

### 4.3. Добавление нового режима
1. Зарегистрируйте новый режим в [`core/modes.ts`](core/modes.ts): добавьте идентификатор в `ModeId`, объект конфигурации в `MODES` (`id`, `name`, `description`, `requiresWorktree`, `stages`, `handoffs`).
2. Добавьте обработчик новой цепочки стадий в [`core/pipeline.ts`](core/pipeline.ts) внутри `PipelineEngine.run()`.
3. Добавьте юнит-тест в [`tests/pipeline.test.ts`](tests/pipeline.test.ts) и проверьте `bun test` + `bun run typecheck`.

UI подхватит новый режим автоматически из `GET /api/modes`.

---

## 5. Шаблон подготовки целевого фронтенд-проекта

Чтобы агенты (`Scout`, `Researcher`, `Planner`, `Coder`, `Reviewer`) выдавали предсказуемый и качественный код в вашем фронтенд-репозитории, добавьте в его корень файл `AGENTS.md` и папку `docs/`. Оркестратор автоматически находит `AGENTS.md`, `CLAUDE.md` и `docs/` на этапе `Scout`.

### Рекомендуемая структура целевого проекта

```text
my-frontend-app/
├── AGENTS.md                   # Краткая инструкция для AI-агентов (до ~120 строк)
├── .agents/
│   └── skills/                 # Проектные скиллы (подключаются автоматически)
│       ├── ui-kit.md
│       └── api-client.md
└── docs/
    ├── architecture.md         # Слои приложения, роутинг, state management
    ├── conventions.md          # Стайлгайд, именование файлов, структура компонентов
    └── testing.md              # Как писать и запускать unit/e2e-тесты
```

### Готовый шаблон `AGENTS.md` (скопируйте в корень целевого проекта)

```markdown
# AGENTS.md — Инструкции для AI-агентов

## Стек проекта
- React 19 + TypeScript (strict) + Vite
- State / Data fetching: TanStack Query + Zustand (или укажите ваш стек)
- Стили / UI-кит: Tailwind CSS / дизайн-система из `src/shared/ui`
- Тесты: Vitest + React Testing Library

## Команды проверки (Quality Gate)
Перед сдачей задачи обязательно должны проходить:
- `npm run typecheck` (или `bun run typecheck`)
- `npm run lint`
- `npm run test`

## Архитектурные границы
- Бизнес-логика и запросы к API живут в `src/features/*` и `src/entities/*`, а не внутри UI-примитивов `src/shared/ui/*`.
- Запрещено импортировать из `features/*` внутрь `shared/*`.
- Все API-ответы типизируются и валидируются на границе клиента.

## Правила внесения изменений
1. Не рефакторите несвязанные файлы вне рамок текущей задачи.
2. Не добавляйте новые npm-зависимости без явного согласования в `plan.json`.
3. Для любой новой бизнес-логики или фикса бага добавляйте регрессионный юнит-тест.
4. Переиспользуйте существующие компоненты из `src/shared/ui` вместо дублирования вёрстки.

## Полезная документация
- Архитектура: `docs/architecture.md`
- Конвенции кода: `docs/conventions.md`
- Тестирование: `docs/testing.md`
```

---

## 6. Скрипты и проверка

```bash
bun run typecheck   # Проверка типов TypeScript (tsc --noEmit)
bun test            # Запуск всех юнит- и интеграционных тестов
bun run build:web   # Сборка фронтенда в web/dist
bun run db:push     # Применение схемы Drizzle к SQLite
```
