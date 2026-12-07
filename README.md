# AI SDLC Orchestrator

Локальный веб-оркестратор для ежедневной разработки на **Bun + TypeScript + Hono + SQLite (Drizzle) + React 19 + Vite + Tailwind CSS v4**.

Позволяет параллельно запускать задачи в 5 режимах (`research`, `design`, `quick-fix`, `feature`, `audit`), изолировать правки через `git worktree`, контролировать качество через автоматический **Quality Gate** и **Reviewer** с чистым контекстом, утверждать планы в **HITL**, использовать подписки **Claude Pro/Max OAuth** и **ChatGPT Plus/Pro OAuth**, указывать конкретные файлы/папки через `@mention`, настраивать детальные лимиты (включая безлимит по шагам/токенам/бюджету), сравнивать эффективность LLM-моделей на вкладке аналитики и изучать устройство системы на вкладке **«Архитектура»** с анимированными схемами.

Интерфейс выполнен в дизайн-системе **Airy Cyber-Atelier** с поддержкой светлой (**Showroom Light**) и тёмной (**Obsidian Cyber-Atelier**) тем, парящей glass-навигацией, Bento-карточками и кастомным селектором моделей [`ModelSelect`](frontend/src/shared/ui/model-select.tsx) с превью персонажа и пиксельными метриками.

---

## 1. Быстрый старт

### Требования
- [Bun](https://bun.sh/) `>= 1.2`
- `git` в `PATH`
- Подключённый OAuth-аккаунт (**Claude Pro/Max** или **ChatGPT Plus/Pro**) **или** API-ключ любого провайдера (`Anthropic`, `OpenAI`, `Google`, `OpenAI-compatible`)

### Установка и запуск

```bash
# 1. Установка зависимостей
bun install

# 2. Создайте .env из шаблона (опционально, если используете API-ключи)
cp .env.example .env

# 3. Накатите схему SQLite (.data/orchestrator.db в WAL-режиме)
bun run db:push
```

#### Режим разработки (backend + Vite HMR)
Откройте два терминала:

```bash
# Терминал 1: Hono API + SSE (http://localhost:3333, entrypoint: backend/src/index.ts)
bun run dev:server

# Терминал 2: React + Vite UI (http://localhost:5173 с прокси на /api, entrypoint: frontend/src/main.tsx)
bun run dev:web
```

> **Dev-витрина UI-кита:** при запуске `bun run dev:web` доступна изолированная страница `http://localhost:5173/ui-kit` для проверки компонентов дизайн-системы и `ModelSelect` в обеих темах. В продакшн-сборку (`bun run build:web`) она не попадает.

#### Продакшн-режим (один процесс)

```bash
bun run build:web
bun run start
# Откройте http://localhost:3333
```

### Авторизация провайдеров (OAuth и `.env`)

| Провайдер | Способ подключения | Примечание |
| --- | --- | --- |
| `claude-code` | Кнопка **«Войти через Claude OAuth»** в Настройках / модалке запуска | Подписка Claude Pro/Max (`$0` доп. расходов за API) |
| `openai-codex` | Кнопка **«Войти через ChatGPT OAuth»** в Настройках / модалке запуска | Подписка ChatGPT Plus/Pro (`~/.codex/auth.json`, как в Zed) |
| `anthropic` | `ANTHROPIC_API_KEY` в `.env` | https://platform.claude.com/keys/api-keys |
| `openai` | `OPENAI_API_KEY` в `.env` | https://platform.openai.com/api-keys |
| `google` | `GOOGLE_GENERATIVE_AI_API_KEY` в `.env` | https://aistudio.google.com/api-keys |
| `openai-compatible` | `OPENAI_COMPATIBLE_BASE_URL` + `OPENAI_COMPATIBLE_API_KEY` в `.env` | OpenRouter или локальный Ollama |

Дополнительные переменные `.env`:
- `PORT` — порт сервера (по умолчанию `3333`)
- `ORCHESTRATOR_DB_PATH` — путь к SQLite БД (по умолчанию `./.data/orchestrator.db`)
- `CLAUDE_CLI_PATH` — кастомный путь к бинарнику Claude Code CLI (опционально)
- `CODEX_AUTH_PATH` — кастомный путь к `auth.json` для ChatGPT OAuth (по умолчанию `~/.codex/auth.json`)

> **Безопасность:** API-ключи и OAuth-токены никогда не сохраняются в SQLite и не передаются во фронтенд (в UI показывается только статус и последние 4 символа ключа).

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

## 3. Архитектура (`backend/` + `frontend/`)

Подробная документация, правила слоёв, дизайн-система и Mermaid-диаграммы вынесены в [`docs/architecture.md`](docs/architecture.md), а **интерактивные анимированные схемы потоков данных** доступны прямо в веб-интерфейсе на вкладке **«Архитектура»**.

Ключевые принципы:
- **Чёткое разделение на 2 части** с каноническими точками входа:
  - **Backend:** [`backend/src/index.ts`](backend/src/index.ts) — *Layered Modular Monolith* (`index → app → api → application → modules → domain/config`).
  - **Frontend:** [`frontend/src/main.tsx`](frontend/src/main.tsx) — *Partial FSD* (`main → app → pages → widgets → features → shared`), хуки и состояние вынесены из JSX в `use-*.ts`.
- **100% `kebab-case`** именование файлов во всём `backend/src/` и `frontend/src/`.
- **0 циклических зависимостей** и **0 runtime кросс-импортов** между фронтом и бэком — единственная точка обмена типами: [`frontend/src/shared/api/contracts.ts`](frontend/src/shared/api/contracts.ts) (строго `import type`).

```text
ai-orchestrator/
├── backend/src/
│   ├── index.ts                  # Точка входа сервера (env, DB, Bun.serve)
│   ├── app.ts                    # Composition Root (DI и сборка Hono-приложения)
│   ├── config/paths.ts           # Пути (.data, .runs, .workspaces, frontend/dist)
│   ├── domain/                   # modes.ts, types.ts (Zod-схемы и порты)
│   ├── modules/                  # Изолированные адаптеры: storage/, llm/, workspace/, instructions/
│   ├── application/              # event-bus.ts, repo-context.ts, pipeline-engine.ts, run-manager.ts
│   └── api/                      # schemas.ts + routes/{runs,settings,analytics,instructions,filesystem}-routes.ts
├── frontend/
│   ├── index.html                # HTML-точка входа Vite + anti-FOUC скрипт темы
│   └── src/
│       ├── main.tsx              # Каноническая точка входа React (шрифты + ThemeProvider)
│       ├── app/                  # app.tsx, hooks/use-orchestrator-app.ts, styles/global.css (Tailwind v4)
│       ├── pages/                # workspace/, analytics/, architecture/, settings/, ui-kit/ (dev-only)
│       ├── widgets/              # sidebar/, stage-stepper/, live-stream/, artifact-viewer/, launch-task/, architecture-diagram/
│       ├── features/             # directory-picker/, hitl-approval/
│       └── shared/
│           ├── api/              # contracts.ts (type-only), http-client.ts
│           ├── hooks/            # use-summary-stream.ts, use-run-stream.ts
│           ├── lib/              # assets.ts, cn.ts, formatters.ts, model-options.ts, theme.tsx
│           └── ui/               # BentoCard, Button, Badge, ModelSelect, PixelMeter, Select, Popover, Tabs, ThemeToggle, LogoPlaceholder, MarkdownView, ...
├── public/assets/                # Статические ассеты Vite (characters/character-placeholder.jpg и др.)
├── agents/                       # Системные промпты ролей (YAML frontmatter + Markdown)
├── skills/                       # Общие командные скиллы (YAML frontmatter + Markdown)
├── docs/architecture.md          # Подробное описание слоёв, дизайн-системы и Mermaid-схемы
├── scripts/check-models.ts       # CLI-проверка доступности моделей
└── tests/                        # Юнит- и интеграционные тесты
```

---

## 4. Дизайн-система и кастомизация UI

- **Темы (`Light` / `Dark` / `System`):** управляются через [`ThemeProvider`](frontend/src/shared/lib/theme.tsx) и [`ThemeToggle`](frontend/src/shared/ui/theme-toggle.tsx) в шапке (`localStorage["ai-orchestrator-theme"]`, класс `.dark` на `<html>`, без мигания при загрузке благодаря скрипту в [`frontend/index.html`](frontend/index.html)). Токены палитр и утилиты (`.bg-dot-matrix`, `.surface-glass`, `.bg-dither-subtle`) определены в [`frontend/src/app/styles/global.css`](frontend/src/app/styles/global.css).
- **Шрифты:** локально подключены через `@fontsource` в [`frontend/src/main.tsx`](frontend/src/main.tsx) — `Geist Variable` (UI), `Geist Mono Variable` (код/метрики/таблицы) и `Silkscreen` / `Pixelify Sans Variable` (пиксельные коды и микро-бейджи).
- **Персонажи для моделей в `ModelSelect`:** по умолчанию все модели каталога используют заглушку `public/assets/characters/character-placeholder.jpg`. Чтобы привязать индивидуальный арт, акцентный цвет или статы к конкретной модели по её `id`, добавьте запись в `MODEL_VISUAL_OVERRIDES` в [`frontend/src/shared/lib/model-options.ts`](frontend/src/shared/lib/model-options.ts).
- **Логотип:** в хедере используется изолированный компонент [`LogoPlaceholder`](frontend/src/shared/ui/logo-placeholder.tsx) — при появлении финального логотипа достаточно заменить его реализацию в одном файле.

---

## 5. Как добавлять режимы, агентов и скиллы

### 5.1. Агенты (`agents/*.md`)
Промпты агентов можно редактировать прямо в браузере (**Настройки -> Редактор agents/ и skills/**) или в Git:

```markdown
---
role: coder
defaultModel: anthropic/claude-sonnet-4-20250514
tools: [listFiles, searchCode, readFile, writeFile, runCommand, loadSkill]
maxSteps: 30
---

Вы — старший разработчик...
```

### 5.2. Скиллы (`skills/*.md` и `<repo>/.agents/skills/*.md`)
Загрузчик [`backend/src/modules/instructions/instruction-loader.ts`](backend/src/modules/instructions/instruction-loader.ts) объединяет командные скиллы оркестратора и локальные скиллы целевого проекта (локальные имеют приоритет при совпадении `id`).

### 5.3. Новый режим
1. Зарегистрируйте режим в [`backend/src/domain/modes.ts`](backend/src/domain/modes.ts).
2. Добавьте обработчик стадий в [`backend/src/application/pipeline-engine.ts`](backend/src/application/pipeline-engine.ts).
3. Добавьте тест в [`tests/pipeline.test.ts`](tests/pipeline.test.ts) и проверьте `bun test` + `bun run typecheck`.

---

## 6. Скрипты

```bash
bun run dev:server                  # Бэкенд в watch-режиме (backend/src/index.ts, порт 3333)
bun run dev:web                     # Фронтенд Vite HMR (frontend/, порт 5173; /ui-kit доступен в dev)
bun run build:web                   # Продакшн-сборка фронтенда в frontend/dist
bun run start                       # Запуск сервера + раздача frontend/dist
bun run check:models                # Живая проверка всех моделей каталога
bun run check:models openai-codex   # Проверка моделей конкретного провайдера (или по подстроке)
bun run typecheck                   # Проверка типов TypeScript (tsc --noEmit)
bun test                            # Запуск всех 46 юнит- и интеграционных тестов
bun run db:push                     # Применение схемы Drizzle к SQLite
```
