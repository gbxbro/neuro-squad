# Neuro Squad — AI SDLC Orchestrator

> Локальный мультиагентный веб-оркестратор для ежедневной разработки на **Bun + TypeScript + Hono + SQLite (Drizzle) + React 19 + Vite + Tailwind CSS v4**.

Собирайте собственный **отряд нейроагентов** из моделей **Claude**, **OpenAI GPT** и **Google Gemini** (через личные OAuth-подписки с `$0` доп. расходов или API-ключи), запускайте задачи параллельно в 5 SDLC-режимах, изолируйте правки в отдельных `git worktree`, контролируйте каждый этап через **интерактивный чат-ревью** или полностью автономно, проверяйте код автоматическим **Quality Gate** и независимым **Reviewer** с чистым контекстом и отслеживайте эффективность моделей в встроенной аналитике.

<p align="center">
  <img src="docs/screenshots/workspace-light.webp" alt="Рабочее пространство Neuro Squad в светлой теме Studio Titanium Gray" width="100%" />
</p>

---

## Возможности продукта

- **Отряд агентов и экран выбора персонажей (`Neural Squad`)** — каждая модель представлена уникальным персонажем (`public/assets/characters/*.png`), тиром (`S/A/B/C-TIER`), уровнем силы (`PWR`), пиксельными метриками (`LOGIC`, `SPEED`, контекст), неоновой подсветкой уровня рассуждений (`reasoning effort`: `LOW / MED / HIGH / MAX`) и температурой.
- **5 режимов SDLC и эстафеты (`Handoff`)** — `research`, `design`, `quick-fix`, `feature` и `audit` с бесшовной передачей артефактов (`research.md`, `plan.json`, `design.md`, `audit.md`) между задачами.
- **Два режима контроля пайплайна (`manual` / `auto`)**:
  - **Вручную по этапам (`manual`)** — пауза после каждого этапа, просмотр артефактов справа и **интерактивный чат прямо внутри этапа** с перезаписью результата перед передачей дальше.
  - **Автоматически (`auto`)** — сквозной прогон цепочки агентов без ручных пауз.
- **3 OAuth-подписки (`$0` API) + 4 API-провайдера** — официальная авторизация **Claude Pro/Max**, **ChatGPT Plus/Pro (Codex)** и **Google AI Pro / Ultra (Antigravity ACP)**, а также API-ключи `Anthropic`, `OpenAI`, `Google` и `OpenAI-compatible` (OpenRouter / Ollama).
- **Изоляция и контроль качества** — автоматический `git worktree` на ветке `ai/<taskKey>`, **Quality Gate** (`typecheck`, `lint`, `test`, `build`) с семафором и авто-ретраями, **Reviewer** в чистом контексте без истории Coder.
- **Точное наведение и гибкие лимиты** — `@mention`-подсказки файлов и директорий целевого репозитория, выбор пресетов (`economy` / `balanced` / `maximum` / custom), настройка шагов, токенов и бюджета (включая безлимит).
- **Аналитика в SQLite** — постоянные метрики `runs` и `stage_runs` (First-Pass Rate моделей, длительность по стадиям, доля «Принято как есть», расходы и динамика закрытых задач).

---

## Галерея интерфейса

### 1. Сборка отряда агентов и выбор персонажа

Формируйте состав отряда под каждый этап (`Scout`, `Planner`, `Coder`, `Reviewer`) в модалке запуска с живым превью героя, неоновой подсветкой `reasoning effort` и полноэкранным экраном выбора персонажей с фильтрацией по фракциям, тирам и характеристикам.

<p align="center">
  <img src="docs/screenshots/launch-squad-light.webp" alt="Модалка запуска задачи и отряд агентов с Gemini 4 Carbon в светлой теме" width="100%" />
</p>

<p align="center">
  <img src="docs/screenshots/character-select-light.webp" alt="Полноэкранный выбор персонажа Gemini 4 Carbon с тирами, фильтрами и метриками" width="100%" />
</p>

### 2. HITL-проверка плана и поэтапный чат

В ручном режиме оркестратор ставит паузу после каждого этапа: можно проверить артефакт справа, внести правки прямо в чате этапа и одним кликом передать задачу следующему агенту.

<p align="center">
  <img src="docs/screenshots/workspace-hitl-light.webp" alt="HITL-проверка плана и поэтапный чат в светлой теме" width="100%" />
</p>

### 3. Аналитика моделей и настройки провайдеров

Сравнивайте First-Pass Rate, скорость по стадиям, стоимость и качество моделей на реальных задачах. В настройках собраны OAuth-подключения, пресеты ролей, репозитории, лимиты/TTL и встроенный редактор `agents/*.md` и `skills/*.md`.

<p align="center">
  <img src="docs/screenshots/analytics-light.webp" alt="Дашборд аналитики моделей и прогонов в светлой теме" width="100%" />
</p>

<p align="center">
  <img src="docs/screenshots/settings-light.webp" alt="Настройки OAuth-подписок и API-провайдеров" width="100%" />
</p>

### 4. Поддержка тёмной темы (**Brushed Graphite Studio**)

Полная адаптация всех экранов, карточек и графиков под светлую (**Studio Titanium Gray**), тёмную (**Brushed Graphite Studio**) и системную темы без мигания при загрузке.

<p align="center">
  <img src="docs/screenshots/workspace-dark.webp" alt="Рабочее пространство Neuro Squad в тёмной теме Brushed Graphite Studio" width="100%" />
</p>

---

## 1. Быстрый старт

### Требования
- [Bun](https://bun.sh/) `>= 1.2`
- `git` в `PATH`
- Подключённый OAuth-аккаунт (**Claude Pro/Max**, **ChatGPT Plus/Pro** или **Google AI Pro/Ultra**) **или** API-ключ любого провайдера (`Anthropic`, `OpenAI`, `Google`, `OpenAI-compatible`)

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

> **Dev-витрина UI-кита:** при запуске `bun run dev:web` доступна изолированная страница `http://localhost:5173/ui-kit` для проверки компонентов дизайн-системы, `ModelSelect` и `CharacterShowcase` в обеих темах. В продакшн-сборку (`bun run build:web`) она не попадает.

#### Продакшн-режим (один процесс)

```bash
bun run build:web
bun run start
# Откройте http://localhost:3333
```

### Авторизация провайдеров (OAuth и `.env`)

| Провайдер | Способ подключения | Примечание |
| --- | --- | --- |
| `claude-code` | Кнопка **«Войти через OAuth»** в Настройках / модалке запуска | Подписка Claude Pro/Max (`$0` доп. расходов за API) |
| `openai-codex` | Кнопка **«Войти через OAuth»** в Настройках / модалке запуска | Подписка ChatGPT Plus/Pro (`~/.codex/auth.json`, авто-refresh) |
| `google-antigravity` | Кнопка **«Войти через OAuth»** в Настройках / модалке запуска | Подписка Google AI Pro / Ultra через Antigravity ACP (`$0` API) |
| `anthropic` | `ANTHROPIC_API_KEY` в `.env` | https://platform.claude.com/keys/api-keys |
| `openai` | `OPENAI_API_KEY` в `.env` | https://platform.openai.com/api-keys |
| `google` | `GOOGLE_GENERATIVE_AI_API_KEY` в `.env` | https://aistudio.google.com/api-keys |
| `openai-compatible` | `OPENAI_COMPATIBLE_BASE_URL` + `OPENAI_COMPATIBLE_API_KEY` в `.env` | OpenRouter или локальный Ollama |

Дополнительные переменные `.env`:
- `PORT` — порт сервера (по умолчанию `3333`)
- `ORCHESTRATOR_DB_PATH` — путь к SQLite БД (по умолчанию `./.data/orchestrator.db`)
- `CLAUDE_CLI_PATH` — кастомный путь к бинарнику Claude Code CLI (опционально)
- `CODEX_AUTH_PATH` — кастомный путь к `auth.json` для ChatGPT OAuth (по умолчанию `~/.codex/auth.json`)
- `ANTIGRAVITY_ACP_PATH` — кастомный путь к серверу Google Antigravity ACP (опционально; находится автоматически в `PATH` или реестре Zed)
- `GEMINI_HOME` — кастомная директория настроек Gemini/Antigravity (по умолчанию `~/.gemini`)

> **Безопасность:** API-ключи и OAuth-токены никогда не сохраняются в SQLite и не передаются во фронтенд (в UI отображается только статус подключения и последние 4 символа ключа).

---

## 2. Режимы работы и эстафеты

| Режим | Тип | Стадии пайплайна | Когда использовать | Эстафета (Handoff) |
| --- | --- | --- | --- | --- |
| `research` | `Read-Only` | `scout -> researcher` | Изучить модуль, разобрать баг или архитектуру без правки кода | `-> design`, `-> feature`, `-> quick-fix` |
| `design` | `Read-Only` | `scout -> planner -> hitl` | Спроектировать фичу и согласовать `plan.json` до написания кода | `-> feature` (с готовым `plan.json`) |
| `quick-fix` | `Writes Code` | `scout -> coder -> gate -> reviewer` | Мелкий фикс или точечная доработка без отдельного планирования | — |
| `feature` | `Writes Code` | `scout -> planner -> hitl -> coder -> gate -> reviewer` | Полный цикл разработки фичи с утверждением плана и ревью | — |
| `audit` | `Read-Only` | `scout -> reviewer` | Независимый аудит текущей ветки/диффа | `-> quick-fix` |

В любом режиме можно выбрать **способ передачи между этапами**:
- `manual` (**Вручную по этапам**) — пауза после каждого шага с возможностью уточнить результат в чате этапа и перезаписать артефакты перед переходом дальше.
- `auto` (**Автоматически**) — непрерывный прогон всей цепочки до финала без ручных подтверждений.

---

## 3. Архитектура (`backend/` + `frontend/`)

Подробная документация, правила слоёв, дизайн-система и Mermaid-диаграммы вынесены в [`docs/architecture.md`](docs/architecture.md).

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
│       ├── pages/                # workspace/, analytics/, settings/, ui-kit/ (dev-only)
│       ├── widgets/              # sidebar/, stage-stepper/, live-stream/, artifact-viewer/, launch-task/
│       ├── features/             # directory-picker/, hitl-approval/
│       └── shared/
│           ├── api/              # contracts.ts (type-only), http-client.ts
│           ├── hooks/            # use-summary-stream.ts, use-run-stream.ts
│           ├── lib/              # assets.ts, character-roster.ts, cn.ts, effort-neon.ts, formatters.ts, model-options.ts, theme.tsx
│           └── ui/               # BentoCard, Button, Badge, CharacterSelect, CharacterShowcase, CharacterStage,
│                                 # EffortPicker, ModelSelect, NeonUnderglow, PixelMeter, RangeSlider, StatTile, ...
├── public/assets/characters/     # Прозрачные PNG-персонажи семейств Claude / GPT / Gemini + character-placeholder.png
├── agents/                       # Системные промпты ролей (YAML frontmatter + Markdown)
├── skills/                       # Общие командные скиллы (YAML frontmatter + Markdown)
├── docs/
│   ├── architecture.md           # Подробное описание слоёв, дизайн-системы и Mermaid-схемы
│   └── screenshots/              # Актуальные 2x Retina-скриншоты продукта
├── scripts/check-models.ts       # CLI-проверка доступности моделей
└── tests/                        # 52 юнит- и интеграционных теста (10 файлов)
```

---

## 4. Дизайн-система и кастомизация UI

- **Темы (`Light` / `Dark` / `System`):** светлая **Studio Titanium Gray** и тёмная **Brushed Graphite Studio** управляются через [`ThemeProvider`](frontend/src/shared/lib/theme.tsx) и [`ThemeToggle`](frontend/src/shared/ui/theme-toggle.tsx) (`localStorage["ai-orchestrator-theme"]`, класс `.dark` на `<html>`, без мигания благодаря inline-скрипту в [`frontend/index.html`](frontend/index.html)). Палитра, фоновый градиент `.bg-aurora`, матовое стекло (`.surface-glass`, `.surface-pill`, `.surface-field`, `.surface-tile`) и лаймовый сигнал `--signal` определены в [`frontend/src/app/styles/global.css`](frontend/src/app/styles/global.css).
- **Шрифты:** локально подключены через `@fontsource` в [`frontend/src/main.tsx`](frontend/src/main.tsx) — `Manrope Variable` + `Geist Variable` (UI и кириллица), `Geist Mono Variable` (код/метрики/таблицы) и `Silkscreen` (пиксельные бейджи, тиры и коды юнитов).
- **Персонажи моделей (`Drop-in PNG`):** для каждого семейства моделей (`claude-opus`, `claude-sonnet`, `claude-haiku`, `gpt-astra`, `gpt-sol`, `gpt-terra`, `gpt-luna`, `gemini-carbon`, `gemini-neon`, `gemini-hydrogen`, `gemini-flash`, `gemini-flash-lite`) достаточно положить прозрачный PNG в `public/assets/characters/<character-key>.png` — маппер [`character-roster.ts`](frontend/src/shared/lib/character-roster.ts) автоматически подхватит арт для всех каналов доступа (OAuth и API). Дополнительные статы и акцентные цвета можно переопределить через `MODEL_VISUAL_OVERRIDES` в [`frontend/src/shared/lib/model-options.ts`](frontend/src/shared/lib/model-options.ts).
- **Логотип:** в хедере используется изолированный компонент [`LogoPlaceholder`](frontend/src/shared/ui/logo-placeholder.tsx) — при необходимости бренд и SVG-знак меняются в одном файле.

---

## 5. Как добавлять режимы, агентов и скиллы

### 5.1. Агенты (`agents/*.md`)
Промпты агентов можно редактировать прямо в браузере (**Настройки -> Редактор agents/ и skills/**) или в Git:

```markdown
---
id: coder
defaultModel: anthropic/claude-sonnet-5-5
access: full
maxSteps: 35
pinnedSkills:
  - clean-typescript
  - unit-testing
---

You are **Coder**, an autonomous software engineer working inside an isolated `git worktree` branch...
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
bun test                            # Запуск всех 52 юнит- и интеграционных тестов (10 файлов)
bun run db:push                     # Применение схемы Drizzle к SQLite
```
